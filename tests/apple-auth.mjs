import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
const read = file => fs.readFileSync(file, 'utf8');
function setup({enabled = true, ios = true, apple = false} = {}) {
  const dom = new JSDOM('<main id="app"></main>', {url:'https://example.com', runScripts:'outside-only', virtualConsole:new VirtualConsole()});
  const w = dom.window, data = new Map();
  w.CONTINUUM = {escapeHtml:s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),Storage:{getItem:k=>w.localStorage.getItem(k),setItem:(k,v)=>w.localStorage.setItem(k,v),removeItem:k=>w.localStorage.removeItem(k)},isSessionActive:()=>false,Scene:{apply(){}}};
  for (const file of ['js/interfaz/a11y.js','js/jugador/reto-diario.js','js/jugador/account-storage.js','js/jugador/avatares.js']) w.eval(read(file));
  const u = {uid:'guest',isAnonymous:!apple,providerData:apple?[{providerId:'apple.com'}]:[],getIdToken:async()=>''};
  const auth = {currentUser:u,authStateReady:async()=>{}};
  let listener;
  const spent = new Set();
  const calls = {order:[],authorize:0,link:0,login:0,logout:0,reauth:0,revoke:[],deleted:0,batch:0};
  data.set('playerProfiles/guest',{alias:'Player 1234',avatar:'compass',season:'launch-1',privacyVersion:1});
  w.Capacitor = {isNativePlatform:()=>ios,getPlatform:()=>ios?'ios':'web',Plugins:{AppleSignIn:{availability:async()=>({enabled}),authorize:async()=>{calls.authorize++;return {idToken:'apple-token',rawNonce:'random-request-nonce',authorizationCode:'codigo-apple'};}}}};
  const snap = key => ({exists:()=>data.has(key),data:()=>data.get(key)});
  Object.assign(w,{auth,db:{},firebaseApp:{id:'app'},appleReloads:0,browserLocalPersistence:{},setPersistence:async()=>{},signInAnonymously:async()=>({user:u}),onAuthStateChanged:(_,fn)=>{listener=fn;},doc:(_,...parts)=>parts.join('/'),getDocFromServer:async key=>snap(key),serverTimestamp:()=>123,
    runTransaction:async(_,fn)=>fn({get:async key=>snap(key),set:(key,value)=>data.set(key,value),delete:key=>data.delete(key)}),
    OAuthProvider:class {constructor(id){assert.equal(id,'apple.com');}credential(value){assert.equal(value.rawNonce,'random-request-nonce');return value;}static credentialFromError(error){return error.credential||null;}},
    linkWithCredential:async(user,credential)=>{calls.link++;spent.add(credential);assert.equal(credential.idToken,'apple-token');user.providerData=[{providerId:'apple.com'}];user.isAnonymous=false;listener?.(user);return {user};},
    signInWithCredential:async(_,credential)=>{calls.login++;calls.order.push('login');calls.loginToken=credential.idToken;assert.ok(!spent.has(credential),'nunca se reutiliza el token de Apple ya gastado al vincular');if(w.loginFails)throw Error('falla');auth.currentUser={...u,uid:'existing-apple',providerData:[{providerId:'apple.com'}]};listener?.(auth.currentUser);return {user:auth.currentUser};},
    signOut:async()=>{calls.logout++;auth.currentUser=null;listener?.(null);},
    reauthenticateWithCredential:async(user,credential)=>{calls.reauth++;assert.equal(credential.idToken,'apple-token');},
    revokeAccessToken:async(_,code)=>{calls.revoke.push(code);if(w.revokeFails)throw Error('sin red al revocar');},
    // Como el Firebase real: borrar un usuario acaba en auth.signOut() y cierra la sesión activa, sea quien sea.
    deleteUser:async()=>{calls.deleted++;calls.order.push('delete');auth.currentUser=null;listener?.(null);},
    writeBatch:()=>({set(){},delete(){},update(){},commit:async()=>{calls.batch++;}})
  });
  const source=read('js/nube/accounts.js').replace(/^import .*;\n/gm,'').replace('export async function startAccounts','async function startAccounts').replaceAll('location.reload()','window.appleReloads++');
  w.eval(source+'\nwindow.appleTest={startAccounts,signInApple,signOutApple,deleteScreen,removeAccount,setLoader:f=>{loadFunctions=f;}};');
  return {w,dom,data,auth,calls};
}
// Al vincular una cuenta que ya tenía progreso, el juego pregunta cuál conservar.
async function conEleccion(w, choice) {
  const pending = w.appleTest.signInApple();
  for (let i = 0; i < 50 && !w.document.querySelector('[data-choose]'); i++) await new Promise(r => setTimeout(r, 0));
  w.document.querySelector(`[data-choose="${choice}"]`).click();
  return pending;
}
{
  // Sin Apple en el dispositivo (web, Android): se juega como invitado y no hay botón.
  const {w,dom,calls}=setup({enabled:false});await w.appleTest.startAccounts(()=>{});
  assert.doesNotMatch(w.CONTINUUM.Accounts.card(),/data-account-action="apple"/);
  await assert.rejects(w.appleTest.signInApple(),/disponible/);assert.equal(calls.authorize,0);dom.window.close();
}
{
  // Cualquier invitado de iPhone puede entrar con Apple: ya no hace falta estar autorizado.
  const {w,dom}=setup();await w.appleTest.startAccounts(()=>{});
  assert.match(w.CONTINUUM.Accounts.card(),/data-account-action="apple">.*<span>Continuar con Apple<\/span>/s);
  assert.match(w.CONTINUUM.Accounts.card(),/account-apple-logo/,'el botón lleva el logotipo de Apple, como piden sus pautas');
  assert.doesNotMatch(w.CONTINUUM.Accounts.card(),/prueba|beta|autorizad/i);dom.window.close();
}
{
  const {w,dom,calls}=setup();await w.appleTest.startAccounts(()=>{});
  w.Capacitor.Plugins.AppleSignIn.authorize=async()=>{throw Object.assign(Error('cancelado'),{code:'apple/cancelled'});};
  await assert.rejects(w.appleTest.signInApple(),/cancelado/);assert.equal(calls.link,0);assert.equal(w.auth.currentUser.isAnonymous,true);dom.window.close();
}
{
  const {w,dom,calls,auth}=setup();await w.appleTest.startAccounts(()=>{});await w.appleTest.signInApple();
  assert.equal(calls.link,1);assert.equal(auth.currentUser.uid,'guest');assert.equal(w.appleReloads,1);
  assert.equal(w.sessionStorage.getItem('continuum-repinta'),'1','la carga tras la hoja de Apple avisa a la intro para repintar');
  assert.equal(w.document.getElementById('app').inert,undefined,'el observador no recarga durante el cambio de sesión');
  assert.equal(w.localStorage.getItem('apple-token'),null);dom.window.close();
}
{
  const {w,dom,calls}=setup();await w.appleTest.startAccounts(()=>{});
  w.linkWithCredential=async()=>{throw Object.assign(Error('existente'),{code:'auth/credential-already-in-use',credential:{idToken:'credencial-de-la-cuenta'}});};
  await conEleccion(w,'cuenta');assert.equal(calls.login,1);assert.equal(calls.logout,0);
  assert.equal(w.auth.currentUser.uid,'existing-apple');assert.equal(w.localStorage.getItem('continuum-apple-auth-notice'),null);
  // El invitado descartado no se queda huérfano: se borran sus datos y su usuario.
  assert.equal(calls.batch,1,'se borran perfil, alias y progreso del invitado');assert.equal(calls.deleted,1,'y su usuario de Firebase');dom.window.close();
}
{
  const {w,dom,data,calls}=setup();await w.appleTest.startAccounts(()=>{});
  w.linkWithCredential=async()=>{throw Object.assign(Error('existente'),{code:'auth/credential-already-in-use',credential:{idToken:'credencial-de-la-cuenta'}});};
  await conEleccion(w,'cuenta');assert.equal(calls.login,1);assert.equal(calls.logout,0);assert.equal(w.auth.currentUser.uid,'existing-apple');
  assert.equal(w.localStorage.getItem('continuum-progress-handoff'),null,'quedarse con el de la cuenta no aparta nada');dom.window.close();
}
{
  // Desde la pantalla de entrada (antes de jugar) el invitado está recién creado: no se vincula, se entra con
  // Apple directamente, en su cuenta si ya existía, con una sola hoja de Apple y sin preguntar nada.
  const {w,dom,calls}=setup();await w.appleTest.startAccounts(()=>{});
  assert.equal(w.CONTINUUM.Accounts.appleDisponible,true,'un invitado de iPhone ve la opción de Apple');
  assert.match(w.CONTINUUM.Accounts.appleButton('data-action="entrada-apple"'),/class="btn account-apple" data-action="entrada-apple">.*account-apple-logo.*Continuar con Apple/s);
  await w.CONTINUUM.Accounts.entraConApple();
  assert.equal(calls.link,0,'no intenta vincular el invitado vacío');
  assert.equal(calls.authorize,1,'una sola hoja de Apple');
  assert.equal(calls.login,1);assert.equal(calls.loginToken,'apple-token');assert.equal(w.auth.currentUser.uid,'existing-apple');
  assert.equal(w.document.querySelector('[data-choose]'),null,'no pregunta con qué progreso quedarse');
  assert.equal(calls.batch,1,'se borran los datos del invitado');assert.equal(calls.deleted,1,'y su usuario');
  assert.deepEqual(calls.order,['delete','login'],'el invitado se borra antes de entrar: borrarlo después cerraba la sesión de Apple');
  assert.equal(w.auth.currentUser.uid,'existing-apple','y la sesión de Apple sigue abierta');
  assert.equal(w.localStorage.getItem('continuum-progress-handoff'),null,'no aparta el progreso vacío del invitado');dom.window.close();
}
{
  // Si Apple falla cuando el invitado ya se ha borrado, no queda sesión: se recarga y el juego crea otro invitado.
  const {w,dom}=setup();await w.appleTest.startAccounts(()=>{});
  w.loginFails=true;
  await w.CONTINUUM.Accounts.entraConApple();
  assert.equal(w.auth.currentUser,null);assert.equal(w.appleReloads,1,'recarga para empezar con un invitado nuevo');dom.window.close();
}
{
  // Lo que pasó en el iPhone: al vincular desde el Atlas una cuenta de Apple que ya existe, el error de Firebase
  // no trae la credencial de esa cuenta. En vez de fallar, se pide a Apple una autorización nueva y se entra.
  const {w,dom,calls}=setup();await w.appleTest.startAccounts(()=>{});
  w.linkWithCredential=async(user,credential)=>{calls.link++;throw Object.assign(Error('existente'),{code:'auth/credential-already-in-use'});};
  await conEleccion(w,'cuenta');
  assert.equal(calls.authorize,2,'segunda hoja de Apple, con su propio nonce');
  assert.equal(calls.login,1);assert.equal(w.auth.currentUser.uid,'existing-apple');assert.equal(w.appleReloads,1);dom.window.close();
}
{
  const {w,dom}=setup({enabled:false});await w.appleTest.startAccounts(()=>{});
  assert.equal(w.CONTINUUM.Accounts.appleDisponible,false,'sin Apple en el dispositivo no hay entrada con Apple');dom.window.close();
}
{
  // Quedarse con el progreso del móvil: se aparta para subirlo a la cuenta tras recargar.
  const {w,dom,data,calls}=setup();await w.appleTest.startAccounts(()=>{});
  w.CONTINUUM.Storage.setItem('hilo-perfil-v1',JSON.stringify({totals:{hits:42}}));
  w.linkWithCredential=async()=>{throw Object.assign(Error('existente'),{code:'auth/credential-already-in-use',credential:{idToken:'credencial-de-la-cuenta'}});};
  await conEleccion(w,'movil');assert.equal(calls.login,1);
  assert.match(JSON.parse(w.localStorage.getItem('continuum-progress-handoff')).progress,/"hits":42/);dom.window.close();
}
{
  // Cancelar la elección no cambia de cuenta.
  const {w,dom,calls}=setup();await w.appleTest.startAccounts(()=>{});
  w.linkWithCredential=async()=>{throw Object.assign(Error('existente'),{code:'auth/credential-already-in-use',credential:{idToken:'credencial-de-la-cuenta'}});};
  await assert.rejects(conEleccion(w,''),/Cancelado/);assert.equal(calls.login,0);assert.equal(w.auth.currentUser.uid,'guest');dom.window.close();
}
{
  const {w,dom}=setup();await w.appleTest.startAccounts(()=>{});
  w.auth.currentUser.getIdToken=async()=>{throw Error('sin red después de vincular');};
  await w.appleTest.signInApple();assert.equal(w.appleReloads,1,'un cambio ya aplicado se reabre, nunca reutiliza el perfil anterior');dom.window.close();
}
{
  const {w,dom,calls}=setup({apple:true});await w.appleTest.startAccounts(()=>{});
  assert.match(w.CONTINUUM.Accounts.card(),/data-account-action="signout"/);assert.doesNotMatch(w.CONTINUUM.Accounts.card(),/data-account-action="apple"/);
  await w.appleTest.signOutApple();assert.equal(calls.logout,1);dom.window.close();
}
{
  // Eliminar una cuenta de Apple: Apple confirma, se revoca el acceso y solo entonces se borran los datos.
  const {w,dom,calls}=setup({apple:true});await w.appleTest.startAccounts(()=>{});
  w.appleTest.deleteScreen();assert.match(w.document.body.textContent+w.document.getElementById('app').textContent,/Apple te pedirá confirmar/);
  await w.appleTest.removeAccount();
  assert.equal(calls.authorize,1);assert.equal(calls.reauth,1);assert.deepEqual(calls.revoke,['codigo-apple']);
  assert.equal(calls.batch,1);assert.equal(calls.deleted,1);dom.window.close();
}
{
  // Con la función del servidor disponible, ella borra datos y acceso: el móvil solo cierra la sesión.
  const {w,dom,calls}=setup({apple:true});await w.appleTest.startAccounts(()=>{});
  const served=[];
  w.appleTest.setLoader(async()=>({getFunctions:(app,region)=>{assert.equal(app.id,'app');return region;},httpsCallable:(region,name)=>async()=>{served.push([region,name]);if(region!=='europe-southwest1')throw Error('región equivocada');return {data:{deleted:true}};}}));
  await w.appleTest.removeAccount();
  assert.deepEqual(served,[['europe-southwest1','deleteMyAccount']],'se llama a la función en Madrid');
  assert.deepEqual(calls.revoke,['codigo-apple'],'Apple se revoca antes, en el móvil');
  assert.equal(calls.batch,0);assert.equal(calls.deleted,0);assert.equal(calls.logout,1);dom.window.close();
}
{
  // Mientras las Functions sigan en la región anterior (sin volver a publicar), se usa esa.
  const {w,dom,calls}=setup({apple:true});await w.appleTest.startAccounts(()=>{});
  const served=[];
  w.appleTest.setLoader(async()=>({getFunctions:(_,region)=>region,httpsCallable:(region)=>async()=>{served.push(region);if(region==='europe-southwest1')throw Object.assign(Error('internal'),{code:'functions/internal'});return {data:{deleted:true}};}}));
  await w.appleTest.removeAccount();
  assert.deepEqual(served,['europe-southwest1','europe-west1']);
  assert.equal(calls.batch,0);assert.equal(calls.deleted,0);dom.window.close();
}
{
  // Si la función no está disponible (sin publicar, sin red), se borra desde el móvil como siempre.
  const {w,dom,calls}=setup({apple:true});await w.appleTest.startAccounts(()=>{});
  w.appleTest.setLoader(async()=>({getFunctions:()=>'f',httpsCallable:()=>async()=>{throw Object.assign(Error('not-found'),{code:'functions/not-found'});}}));
  await w.appleTest.removeAccount();
  assert.equal(calls.batch,1);assert.equal(calls.deleted,1);dom.window.close();
}
{
  // Si Apple no puede revocar, no se borra nada: la persona puede reintentarlo.
  const {w,dom,calls}=setup({apple:true});await w.appleTest.startAccounts(()=>{});w.revokeFails=true;
  await assert.rejects(w.appleTest.removeAccount(),/revocar/);assert.equal(calls.batch,0);assert.equal(calls.deleted,0);dom.window.close();
}
{
  // Sin código de autorización no se puede revocar: se aborta antes de borrar.
  const {w,dom,calls}=setup({apple:true});await w.appleTest.startAccounts(()=>{});
  w.Capacitor.Plugins.AppleSignIn.authorize=async()=>({idToken:'apple-token',rawNonce:'random-request-nonce'});
  await assert.rejects(w.appleTest.removeAccount(),/No se ha borrado nada/);assert.equal(calls.batch,0);assert.equal(calls.deleted,0);dom.window.close();
}
{
  // Si entrar con la cuenta existente falla cuando el invitado ya se ha borrado, se recarga (nace otro invitado) y
  // el progreso del móvil que se eligió conservar sigue apartado para él: no se pierde.
  const {w,dom}=setup();await w.appleTest.startAccounts(()=>{});
  w.linkWithCredential=async()=>{throw Object.assign(Error('existente'),{code:'auth/credential-already-in-use',credential:{idToken:'credencial-de-la-cuenta'}});};
  w.loginFails=true;await conEleccion(w,'movil');
  assert.equal(w.appleReloads,1);assert.ok(w.localStorage.getItem('continuum-progress-handoff'),'el progreso del móvil sigue apartado');dom.window.close();
}
console.log('Apple: abierto a todos, vinculación, reentrada, salida y borrado con revocación correctos.');
