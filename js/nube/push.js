// Avisos al móvil de los duelos por turnos («te toca»), en las versiones nativas de las Stores. Las Cloud
// Functions (functions/index.js) envían por Firebase Cloud Messaging a los tokens que este archivo guarda en
// playerProfiles/{uid}/pushTokens. En navegador se conserva el aviso local que ya ofrece duelo-turnos.js.
//
// Al registrarse, tras la pregunta del ranking, el juego pregunta con su propio diálogo si quieres avisos (`pregunta`),
// y solo si dices que sí sale el permiso del iPhone. Quien ya jugaba lo ve una vez al volver a Inicio. Si no se
// contestó, el permiso se pide al crear o aceptar un duelo (`ask`); si se dijo «Ahora no», no se insiste: se
// activan desde Ajustes del juego (`ajuste`). Al abrir la app (`start`) solo se renueva el registro si ya había
// permiso. Cada plataforma tiene su interruptor
// en deployment.js (`nativePush`): sin google-services.json (Android) o sin aps-environment (iPhone), registrar el
// dispositivo falla o cierra la app.
import { auth, db } from './firebase-client.js';
import { doc, serverTimestamp, setDoc } from '../../vendor/firebase/firebase-firestore.js';

const CT = window.CONTINUUM;
let registering = null, token = null, savedFor = null;
const native = () => window.Capacitor?.isNativePlatform?.() === true;
const platform = () => window.Capacitor?.getPlatform?.() === 'ios' ? 'ios' : 'android';
const enabled = () => native() && CT.Deployment?.nativePush?.[platform()] === true;
const plugin = () => window.Capacitor?.registerPlugin?.('PushNotifications');
const KEY = 'continuum-avisos-v1';
const respuesta = () => { try { const v = CT.Storage?.getItem(KEY); return v === 'si' || v === 'no' ? v : null; } catch { return null; } };
const responde = value => { try { CT.Storage?.setItem(KEY, value); } catch { /* sin almacenamiento */ } };
const tokenId = value => String(value || '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 120) || 'device';

// El token puede llegar antes que la sesión (al abrir la app): se guarda en cuanto haya cuenta, y otra vez si cambia.
async function saveToken() {
  const uid = auth.currentUser?.uid || CT.Accounts?.user?.uid;
  if (!uid || !token || savedFor === `${uid}:${token}`) return;
  await setDoc(doc(db, 'playerProfiles', uid, 'pushTokens', tokenId(token)), { token, platform: platform(), updatedAt: serverTimestamp() }, { merge: true });
  savedFor = `${uid}:${token}`;
}

function register(push) {
  registering ||= (async () => {
    await push.addListener('registration', event => { token = event.value; saveToken().catch(() => {}); });
    await push.addListener('registrationError', () => {});
    // Tocar el aviso abre el duelo: el de duelos por turnos o la sala del duelo de Retos rápidos.
    await push.addListener('pushNotificationActionPerformed', event => {
      const data = event.notification?.data || {};
      if (data.type === 'quick-duel' && data.duelId) window.dispatchEvent(new CustomEvent('continuum:quick-duel-open', { detail: { code: data.duelId } }));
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
  return register(push);
}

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
    <p>Te mandamos un aviso cuando alguien te reta a un duelo, cuando te toca jugar y cuando termina la partida o tu rival se rinde. Nada de publicidad.</p>
    <p class="hint">Si dices que sí, el iPhone te pedirá permiso. Puedes cambiarlo cuando quieras en Ajustes del juego o en Ajustes del iPhone → Continuum → Notificaciones.</p>
    <div class="actions actions-columna"><button class="btn btn-primary" data-avisos-action="si">Sí, avisarme</button><button class="btn btn-ghost" data-avisos-action="no">Ahora no</button></div></section></div>`);
  CT.openDialog?.(app.lastElementChild, true);
  return true;
}

// Ajustes del juego: qué está decidido y cómo cambiarlo. El permiso, una vez dado o negado, solo lo cambia el iPhone.
export async function ajuste(nodo) {
  if (!nodo) return;
  if (!enabled()) { (nodo.closest('details') || nodo).hidden = true; return; }
  const permiso = await permisoActual();
  const texto = permiso === 'granted'
    ? 'Activados: te avisamos cuando te retan a un duelo, cuando te toca y cuando termina. Para quitarlos: Ajustes del iPhone → Continuum → Notificaciones.'
    : sinDecidir(permiso) ? 'Desactivados. Actívalos para saber cuándo te retan a un duelo, cuándo te toca y cuándo termina.'
    : 'Desactivados en el iPhone. Para activarlos: Ajustes del iPhone → Continuum → Notificaciones.';
  const boton = sinDecidir(permiso) ? '<button type="button" class="btn btn-secondary" data-avisos-action="activar">Activar avisos</button>'
    : '<button type="button" class="btn btn-secondary" data-avisos-action="ajustes-iphone">Abrir Ajustes del iPhone</button>';
  nodo.innerHTML = `<p class="hint" style="text-align:left">${texto}</p>${boton}`;
}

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

CT.PushNotifications = { start, ask, pregunta, ajuste };
