// Avisos al móvil de los duelos por turnos («te toca»), en las versiones nativas de las Stores. Las Cloud
// Functions (functions/index.js) envían por Firebase Cloud Messaging a los tokens que este archivo guarda en
// playerProfiles/{uid}/pushTokens. En navegador se conserva el aviso local que ya ofrece duelo-turnos.js.
//
// El permiso se pide al crear o aceptar un duelo (`ask`), que es cuando el aviso tiene sentido, y no al abrir la
// app. Al abrirla (`start`) solo se renueva el registro si ya se había dado. Cada plataforma tiene su interruptor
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

// Al crear o aceptar un duelo: pide permiso la primera vez. Si se negó, no se insiste (lo cambia Ajustes del móvil).
export async function ask() {
  if (!enabled()) return false;
  const push = plugin();
  if (!push) return false;
  let permission = await push.checkPermissions().catch(() => null);
  if (String(permission?.receive || '').startsWith('prompt')) permission = await push.requestPermissions().catch(() => null);
  if (permission?.receive !== 'granted') return false;
  return register(push);
}

CT.PushNotifications = { start, ask };
