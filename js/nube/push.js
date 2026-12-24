// Avisos al móvil, en las versiones nativas de las Stores, de dos tipos con su interruptor cada uno en Ajustes:
// - Duelos («te retan», «te toca», «ha terminado», «se ha rendido»): las Cloud Functions (functions/index.js) envían
//   por Firebase Cloud Messaging a los tokens que este archivo guarda en playerProfiles/{uid}/pushTokens. Apagarlos
//   borra el token de este móvil: el servidor deja de tener adónde mandarlos.
// - Reto diario: los programa el propio móvil (plugin LocalNotifications), sin servidor. A las 9:00, el reto nuevo;
//   a las 20:00, si aún no está hecho, un recordatorio (el reto cambia a medianoche, en la hora del móvil). Se
//   programan los próximos días al abrir la app, al volver a ella y al terminar el reto, que quita el de ese día.
// En navegador se conserva el aviso local que ya ofrece duelo-turnos.js.
//
// Al registrarse, tras la pregunta del ranking, el juego pregunta con su propio diálogo si quieres avisos (`pregunta`),
// y solo si dices que sí sale el permiso del iPhone. Quien ya jugaba lo ve una vez al volver a Inicio. Si no se
// contestó, el permiso se pide al crear o aceptar un duelo (`ask`); si se dijo «Ahora no», no se insiste: se
// activan desde Ajustes del juego (`ajuste`). Al abrir la app (`start`) solo se renueva el registro si ya había
// permiso. Cada plataforma tiene su interruptor
// en deployment.js (`nativePush`): sin google-services.json (Android) o sin aps-environment (iPhone), registrar el
// dispositivo falla o cierra la app.
import { auth, db } from './firebase-client.js';
import { deleteDoc, doc, serverTimestamp, setDoc } from '../../vendor/firebase/firebase-firestore.js';

const CT = window.CONTINUUM;
let registering = null, token = null, savedFor = null;
const language = () => window.ContinuumLanguage?.current === 'en' ? 'en' : 'es';
const native = () => window.Capacitor?.isNativePlatform?.() === true;
const platform = () => window.Capacitor?.getPlatform?.() === 'ios' ? 'ios' : 'android';
const enabled = () => native() && CT.Deployment?.nativePush?.[platform()] === true;
// En la app los plugins están en `Capacitor.Plugins`: `registerPlugin` es de @capacitor/core, que el juego no carga
// (va sin empaquetador). Pedirlos solo por `registerPlugin` dejaba el iPhone sin permiso y sin ningún aviso.
const nativo = name => window.Capacitor?.Plugins?.[name] || window.Capacitor?.registerPlugin?.(name);
const plugin = () => nativo('PushNotifications');
const KEY = 'continuum-avisos-v1';
const lee = key => { try { return CT.Storage?.getItem(key) ?? null; } catch { return null; } };
const guarda = (key, value) => { try { CT.Storage?.setItem(key, value); } catch { /* sin almacenamiento */ } };
const respuesta = () => { const v = lee(KEY); return v === 'si' || v === 'no' ? v : null; };
const responde = value => guarda(KEY, value);
// Los dos interruptores de Ajustes: encendidos salvo que se apaguen.
const KEY_DUELOS = 'continuum-avisos-duelos-v1', KEY_RETO = 'continuum-avisos-reto-v1';
const duelosActivos = () => lee(KEY_DUELOS) !== 'no';
const retoActivo = () => lee(KEY_RETO) !== 'no';
const tokenId = value => String(value || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120) || 'device';

// El token puede llegar antes que la sesión (al abrir la app): se guarda en cuanto haya cuenta, y otra vez si cambia.
async function saveToken() {
  const uid = auth.currentUser?.uid || CT.Accounts?.user?.uid;
  if (!uid || !token) return;
  const lang = duelosActivos() ? language() : null;
  const key = `${uid}:${token}:${lang || 'off'}`;
  if (savedFor?.key === key) return savedFor.write;
  const ref = doc(db, 'playerProfiles', uid, 'pushTokens', tokenId(token));
  // Firestore encola los cambios en orden aunque no haya red. Si se cambia dos veces de idioma
  // antes de confirmar la primera escritura, cuenta la última petición.
  const write = lang ? setDoc(ref, { token, platform: platform(), language: lang, updatedAt: serverTimestamp() }, { merge: true }) : deleteDoc(ref);
  savedFor = { key, write };
  try { await write; }
  catch (error) {
    if (savedFor?.write === write) savedFor = null;
    throw error;
  }
}

function register(push) {
  registering ||= (async () => {
    await push.addListener('registration', event => { token = event.value; saveToken().catch(() => {}); });
    await push.addListener('registrationError', () => {});
    // Con el juego abierto, un aviso de duelo pone al día la portada y «Tus duelos».
    await push.addListener('pushNotificationReceived', () => window.dispatchEvent(new CustomEvent('continuum:duels-changed')));
    // Tocar el aviso abre el duelo: el de duelos por turnos o la sala del duelo de Retos rápidos. Un reto nuevo abre
    // «Tus duelos»: entrar en la sala sería aceptarlo.
    await push.addListener('pushNotificationActionPerformed', event => {
      const data = event.notification?.data || {};
      if (data.type === 'quick-invite') window.dispatchEvent(new CustomEvent('continuum:duels-list'));
      else if (data.type === 'quick-duel' && data.duelId) window.dispatchEvent(new CustomEvent('continuum:quick-duel-open', { detail: { code: data.duelId } }));
      else if (data.duelId) window.dispatchEvent(new CustomEvent('continuum:turn-duel-open', { detail: { duelId: data.duelId } }));
    });
    auth.onAuthStateChanged?.(() => saveToken().catch(() => {}));
    await push.register();
    return true;
  })().catch(() => { registering = null; return false; });
  return registering;
}

// Al abrir la app: sin preguntar nada. Si ya se dio permiso, se renueva el token (puede cambiar).
export async function start() {
  if (!enabled()) return false;
  const push = plugin();
  if (!push) return false;
  const permission = await push.checkPermissions().catch(() => null);
  if (permission?.receive !== 'granted') return false;
  programaReto();
  return register(push);
}

// Al crear o aceptar un duelo: pide permiso la primera vez. Si se negó, o se contestó «Ahora no» en la pregunta del
// juego, no se insiste (lo cambian Ajustes del juego o del iPhone). `activar` es el «sí» de esa pregunta o de Ajustes.
export async function ask(activar = false) {
  if (!enabled()) return false;
  if (activar) responde('si');
  else if (respuesta() === 'no') return false;
  const push = plugin();
  if (!push) return false;
  let permission = await push.checkPermissions().catch(() => null);
  if (String(permission?.receive || '').startsWith('prompt')) permission = await push.requestPermissions().catch(() => null);
  if (permission?.receive !== 'granted') return false;
  programaReto();
  return register(push);
}

// ── Reto diario: avisos programados en el móvil ──────────────────────────────────────
const local = () => nativo('LocalNotifications');
const DIAS = 7, MANANA = 9, TARDE = 20;
// Identificadores propios (dos por día) para cancelar solo los del reto, nunca otros avisos.
export const RETO_IDS = Array.from({ length: DIAS * 2 }, (_, i) => 9100 + i);
function registroReto() {
  try { return JSON.parse(lee('hilo-retos-v1') || '{}')?.retoDiario || {}; } catch { return {}; }
}
// Los avisos de los próximos días, según lo jugado: sin el de un día ya hecho y sin los que ya pasaron. El de la
// tarde recuerda la racha que se perdería (la que sigue viva ese día si no se juega nada más).
export function avisosReto(ahora = new Date(), registro = registroReto()) {
  const Reto = CT.RetoDiario, lista = [];
  if (!Reto) return lista;
  const en = language() === 'en';
  for (let d = 0; d < DIAS; d++) {
    const fecha = new Date(ahora);
    fecha.setHours(12, 0, 0, 0);
    fecha.setDate(fecha.getDate() + d);
    const dia = Reto.clave(fecha);
    if (registro.days?.[dia]) continue;
    const manana = new Date(fecha), tarde = new Date(fecha);
    manana.setHours(MANANA, 0, 0, 0); tarde.setHours(TARDE, 0, 0, 0);
    const extra = { type: 'daily', day: dia };
    if (manana > ahora) lista.push({
      id: RETO_IDS[d * 2],
      title: en ? 'New Daily Challenge' : 'Nuevo reto diario',
      body: en ? 'Today’s surprise deck is ready. How many cards can you get right?' : 'Tu mazo sorpresa de hoy ya está listo. ¿Cuántas cartas aciertas?',
      schedule: { at: manana, allowWhileIdle: true }, sound: 'default', extra
    });
    if (tarde > ahora) {
      const racha = Reto.racha(registro, dia);
      let body = en ? 'You have 4 hours left to play today’s Daily Challenge.' : 'Te quedan 4 horas para hacer el reto diario de hoy.';
      if (racha > 0) body = en
        ? `You have 4 hours left to play today’s challenge. Keep your ${racha}-day streak going!`
        : `Te quedan 4 horas para el reto de hoy. No pierdas tu racha de ${racha} ${racha === 1 ? 'día' : 'días'}.`;
      lista.push({ id: RETO_IDS[d * 2 + 1], title: en ? 'You haven’t finished the Daily Challenge yet' : 'Aún no has hecho el reto diario', body, schedule: { at: tarde, allowWhileIdle: true }, sound: 'default', extra });
    }
  }
  return lista;
}
// Vuelve a programar desde cero (de uno en uno, para que dos llamadas seguidas no se pisen).
let programando = Promise.resolve(false);
export function programaReto() {
  programando = programando.then(async () => {
    const plugin = local();
    if (!enabled() || !plugin?.schedule || !CT.RetoDiario) return false;
    await plugin.cancel({ notifications: RETO_IDS.map(id => ({ id })) }).catch(() => {});
    if (!retoActivo() || await permisoActual() !== 'granted') return false;
    const notifications = avisosReto();
    if (notifications.length) await plugin.schedule({ notifications });
    return true;
  }).catch(() => false);
  return programando;
}
// Al volver a la app (puede haber cambiado el día o haberse jugado el reto en otro móvil) y al terminar el reto.
globalThis.document?.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') programaReto(); });
globalThis.document?.addEventListener('continuum:reto-diario', () => setTimeout(programaReto, 0));
globalThis.document?.addEventListener('continuum:language', () => {
  if (!enabled()) return;
  if (duelosActivos()) saveToken().catch(() => {});
  programaReto();
});

const permisoActual = async () => String((await plugin()?.checkPermissions?.().catch(() => null))?.receive || '');
const sinDecidir = permiso => permiso.startsWith('prompt');

// La pregunta del juego, como la del ranking: una vez, cuando ya se contestó la del ranking (fin del registro), sin
// otro diálogo abierto y solo si el iPhone aún no tiene decisión. Con menos de 14 años sin permiso no hay duelos.
let preguntado = false;
export async function pregunta() {
  if (preguntado || !enabled() || respuesta() || CT.Edad?.permiteOnline?.() === false) return false;
  if (CT.Accounts?.ready !== true || CT.Accounts.rankingPublico == null) return false;
  if (document.querySelector('.overlay, .edad-overlay')) return false;
  preguntado = true;
  if (!sinDecidir(await permisoActual())) return false;
  if (document.querySelector('.overlay, .edad-overlay')) { preguntado = false; return false; }
  const app = document.getElementById('app') || document.body;
  app.insertAdjacentHTML('beforeend', `<div class="overlay"><section class="modal avisos-consent" role="dialog" aria-modal="true" aria-labelledby="avisos-consent-title"><h2 id="avisos-consent-title">¿Quieres que te avisemos?</h2>
    <p>Cada mañana a las 9:00, cuando hay reto diario nuevo, y a las 20:00 si aún no lo has hecho. Y en los duelos, cuando te retan, cuando te toca y cuando terminan o tu rival se rinde. Nada de publicidad.</p>
    <p class="hint">Si dices que sí, el iPhone te pedirá permiso. En Ajustes del juego eliges cuáles quieres, y en Ajustes del iPhone → Continuum → Notificaciones puedes quitarlos todos.</p>
    <div class="actions actions-columna"><button class="btn btn-primary" data-avisos-action="si">Sí, avisarme</button><button class="btn btn-ghost" data-avisos-action="no">Ahora no</button></div></section></div>`);
  CT.openDialog?.(app.lastElementChild, true);
  return true;
}

// Ajustes del juego: qué está decidido y cómo cambiarlo. El permiso, una vez dado o negado, solo lo cambia el iPhone.
export async function ajuste(nodo) {
  if (!nodo) return;
  if (!enabled()) { (nodo.closest('details') || nodo).hidden = true; return; }
  const permiso = await permisoActual();
  if (permiso === 'granted') {
    nodo.innerHTML = `<label class="opt-row"><span>Reto diario <small>A las 9:00, el reto nuevo; a las 20:00, si aún no lo has hecho</small></span><input type="checkbox" data-avisos-toggle="reto" ${retoActivo() ? 'checked' : ''}></label>
      <label class="opt-row"><span>Duelos <small>Cuando te retan, cuando te toca y cuando terminan</small></span><input type="checkbox" data-avisos-toggle="duelos" ${duelosActivos() ? 'checked' : ''}></label>
      <p class="hint" style="text-align:left">Para quitar todos los avisos: Ajustes del iPhone → Continuum → Notificaciones.</p>
      <button type="button" class="btn btn-secondary" data-avisos-action="ajustes-iphone">Abrir Ajustes del iPhone</button>`;
    return;
  }
  const texto = sinDecidir(permiso) ? 'Desactivados. Actívalos para saber cuándo hay reto diario nuevo y qué pasa en tus duelos.'
    : 'Desactivados en el iPhone. Para activarlos: Ajustes del iPhone → Continuum → Notificaciones.';
  const boton = sinDecidir(permiso) ? '<button type="button" class="btn btn-secondary" data-avisos-action="activar">Activar avisos</button>'
    : '<button type="button" class="btn btn-secondary" data-avisos-action="ajustes-iphone">Abrir Ajustes del iPhone</button>';
  nodo.innerHTML = `<p class="hint" style="text-align:left">${texto}</p>${boton}`;
}

// Los interruptores de Ajustes. Duelos: guarda o borra el token de este móvil. Reto diario: reprograma o cancela.
export async function cambia(tipo, activo) {
  if (tipo === 'reto') { guarda(KEY_RETO, activo ? 'si' : 'no'); return programaReto(); }
  if (tipo !== 'duelos') return false;
  guarda(KEY_DUELOS, activo ? 'si' : 'no');
  if (activo && !registering) return start();
  await saveToken().catch(() => {});
  return true;
}
globalThis.document?.addEventListener('change', event => {
  const caja = event.target.closest?.('[data-avisos-toggle]');
  if (caja) cambia(caja.dataset.avisosToggle, caja.checked).catch(() => {});
});

globalThis.document?.addEventListener('click', event => {
  const accion = event.target.closest?.('[data-avisos-action]')?.dataset.avisosAction;
  if (!accion) return;
  event.preventDefault();
  if (accion === 'si' || accion === 'no') {
    CT.closeDialog?.();
    if (accion === 'no') responde('no');
    else ask(true).catch(() => {});
  } else if (accion === 'activar') {
    ask(true).catch(() => false).then(() => ajuste(document.querySelector('[data-avisos-ajuste]')));
  } else if (accion === 'ajustes-iphone') {
    location.href = 'app-settings:';
  }
});

CT.PushNotifications = { start, ask, pregunta, ajuste, cambia, programaReto };
