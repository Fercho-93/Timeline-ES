// Los avisos push del móvil («te toca» en los duelos) tienen un interruptor por plataforma (deployment.nativePush):
// sin google-services.json en Android ni aps-environment en iPhone, pedir permiso y llamar a register() falla o
// cierra la app. Apagado, push.js no toca el plugin. Encendido, al abrir la app (start) no se pregunta nada y solo
// se renueva el registro si ya había permiso; el permiso se pide con la pregunta del juego (pregunta, tras la del
// ranking) o al crear o aceptar un duelo (ask), salvo que se contestara «Ahora no».
import assert from "node:assert/strict";
import fs from "node:fs";

const read = name => fs.readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const deployment = read("js/nube/deployment.js");
const plataformas = deployment.match(/nativePush:\s*Object\.freeze\(\{\s*ios:\s*(true|false),\s*android:\s*(true|false)\s*\}\)/);
assert.ok(plataformas, "nativePush lleva un interruptor por plataforma");
// iPhone solo se enciende con su permiso de avisos firmado en la app; Android, con su configuración de Firebase.
if (plataformas[1] === "true") assert.match(read("ios/App/App/App.entitlements"), /aps-environment/, "con los avisos del iPhone encendidos, App.entitlements lleva aps-environment");
if (plataformas[2] === "true") assert.ok(fs.existsSync(new URL("../android/app/google-services.json", import.meta.url)), "con los avisos de Android encendidos, hace falta android/app/google-services.json");

// js/nube/push.js importa Firebase desde internet: se sustituyen los import por piezas falsas para ejecutarlo aquí.
const fuente = read("js/nube/push.js")
  .replace(/^import \{ auth, db \} from '\.\/firebase-client\.js';$/m, "const auth = {}, db = {};")
  .replace(/^import \{[^}]*\} from '(?:\.\.\/)+vendor\/firebase\/[^']*';$/m, "const doc = (...ruta) => ruta.slice(1).join('/'), serverTimestamp = () => 0, setDoc = async (ruta, data) => firestore.push(['set', ruta, data]), deleteDoc = async ruta => firestore.push(['delete', ruta]);");
assert.ok(!/^import /m.test(fuente), "el test debe poder sustituir todos los import de js/nube/push.js");

// El puente nativo de Capacitor no define `registerPlugin`: si un día lo hiciera, esta prueba avisa de que cambió.
for (const puente of ["ios/Capacitor/Capacitor/assets/native-bridge.js", "android/capacitor/src/main/assets/native-bridge.js"]) {
  const ruta = new URL(`../node_modules/@capacitor/${puente}`, import.meta.url);
  if (fs.existsSync(ruta)) assert.doesNotMatch(fs.readFileSync(ruta, "utf8"), /registerPlugin/, `${puente} no trae registerPlugin`);
}
let carga = 0;
const firestore = globalThis.firestore = [];
async function modulo(nativePush, permiso, plataforma = "ios", guardado = {}) {
  const llamadas = [], programados = [];
  const metodo = (nombre, valor) => async () => { llamadas.push(nombre); return valor; };
  globalThis.window = {
    CONTINUUM: { Deployment: { nativePush }, Storage: { getItem: key => guardado[key] ?? null, setItem: (key, value) => { guardado[key] = value; } } },
    Capacitor: {
      isNativePlatform: () => true, getPlatform: () => plataforma,
      // Como en la app de verdad: los plugins están en `Plugins` y no existe `registerPlugin` (es de @capacitor/core,
      // que el juego no carga). Simularlo aquí escondió que el iPhone no recibía ningún aviso.
      Plugins: Object.fromEntries(["PushNotifications", "LocalNotifications"].map(nombre => [nombre, {
        checkPermissions: metodo("checkPermissions", { receive: permiso }), requestPermissions: metodo("requestPermissions", { receive: "granted" }),
        addListener: async (nombre, oyente) => { llamadas.push("addListener"); if (nombre === "registration") globalThis.__registro = oyente; if (nombre === "pushNotificationActionPerformed") globalThis.__toque = oyente; }, register: metodo("register"),
        cancel: metodo("cancel"), schedule: async opciones => { llamadas.push("schedule"); programados.push(...opciones.notifications); }
      }]))
    }
  };
  const avisos = await import(`data:text/javascript;base64,${Buffer.from(fuente + `\n// ${carga++}`).toString("base64")}`);
  return { avisos, llamadas, programados };
}

// Apagado: ni al abrir ni al crear un duelo se toca el plugin.
for (const accion of ["start", "ask"]) {
  const { avisos, llamadas } = await modulo({ ios: false, android: false }, "prompt");
  assert.equal(await avisos[accion](), false, `apagado, ${accion}() no registra nada`);
  assert.deepEqual(llamadas, [], `apagado, ${accion}() no pide permiso ni llama a register()`);
}
// Encendido solo en iPhone: Android sigue sin tocarlo.
{
  const { avisos, llamadas } = await modulo({ ios: true, android: false }, "prompt", "android");
  assert.equal(await avisos.ask(), false);
  assert.deepEqual(llamadas, [], "cada plataforma tiene su interruptor");
}
// Encendido, al abrir la app sin permiso aún: no se pregunta.
{
  const { avisos, llamadas } = await modulo({ ios: true, android: false }, "prompt");
  assert.equal(await avisos.start(), false, "al abrir la app no se pide permiso");
  assert.ok(!llamadas.includes("requestPermissions") && !llamadas.includes("register"), "al abrir la app no se pide permiso ni se registra");
}
// Encendido, al abrir la app con permiso ya dado: se renueva el registro.
{
  const { avisos, llamadas } = await modulo({ ios: true, android: false }, "granted");
  assert.equal(await avisos.start(), true);
  assert.ok(llamadas.includes("register") && !llamadas.includes("requestPermissions"), "con permiso dado se registra sin volver a preguntar");
}
// Encendido, al crear o aceptar un duelo: se pide permiso la primera vez y se registra una sola vez.
{
  const { avisos, llamadas } = await modulo({ ios: true, android: false }, "prompt");
  assert.equal(await avisos.ask(), true, "al crear o aceptar un duelo se pide permiso");
  assert.ok(llamadas.includes("requestPermissions") && llamadas.includes("register"));
  await avisos.ask();
  assert.equal(llamadas.filter(nombre => nombre === "register").length, 1, "el dispositivo se registra una sola vez");
}
// Si se negó, no se insiste.
{
  const { avisos, llamadas } = await modulo({ ios: true, android: false }, "denied");
  assert.equal(await avisos.ask(), false);
  assert.ok(!llamadas.includes("requestPermissions") && !llamadas.includes("register"), "si se negó el permiso, no se vuelve a preguntar");
}

// «Ahora no» en la pregunta del juego: al crear un duelo no se insiste; desde Ajustes (ask(true)) sí se pide.
{
  const guardado = { "continuum-avisos-v1": "no" };
  const { avisos, llamadas } = await modulo({ ios: true, android: false }, "prompt", "ios", guardado);
  assert.equal(await avisos.ask(), false, "tras «Ahora no», crear un duelo no pide permiso");
  assert.ok(!llamadas.includes("requestPermissions"));
  assert.equal(await avisos.ask(true), true, "activar desde Ajustes pide permiso");
  assert.equal(guardado["continuum-avisos-v1"], "si", "y guarda la respuesta");
}
// La pregunta del juego: solo con el registro terminado (ranking contestado), en iPhone y sin decisión previa.
{
  const nodos = [];
  globalThis.document = { querySelector: () => null, getElementById: () => ({ insertAdjacentHTML: (_, html) => nodos.push(html), lastElementChild: {} }), addEventListener: () => {} };
  const sinRegistro = await modulo({ ios: true, android: false }, "prompt");
  window.CONTINUUM.Accounts = { ready: true, rankingPublico: null };
  assert.equal(await sinRegistro.avisos.pregunta(), false, "sin contestar el ranking aún no se pregunta");
  const conRegistro = await modulo({ ios: true, android: false }, "prompt");
  window.CONTINUUM.Accounts = { ready: true, rankingPublico: false };
  assert.equal(await conRegistro.avisos.pregunta(), true, "terminado el registro, se pregunta");
  assert.match(nodos.join(""), /¿Quieres que te avisemos\?/);
  assert.ok(!conRegistro.llamadas.includes("requestPermissions"), "el permiso del iPhone solo sale si se dice que sí");
  assert.equal(await conRegistro.avisos.pregunta(), false, "una sola vez");
  const yaDecidido = await modulo({ ios: true, android: false }, "granted");
  window.CONTINUUM.Accounts = { ready: true, rankingPublico: true };
  assert.equal(await yaDecidido.avisos.pregunta(), false, "con el permiso ya decidido no se pregunta");
  const contestado = await modulo({ ios: true, android: false }, "prompt", "ios", { "continuum-avisos-v1": "no" });
  window.CONTINUUM.Accounts = { ready: true, rankingPublico: true };
  assert.equal(await contestado.avisos.pregunta(), false, "contestada una vez, no se repite");
  const android = await modulo({ ios: true, android: false }, "prompt", "android");
  window.CONTINUUM.Accounts = { ready: true, rankingPublico: true };
  assert.equal(await android.avisos.pregunta(), false, "sin avisos en la plataforma, no se pregunta");
  delete globalThis.document;
}

// Reto diario: avisos programados en el móvil a las 9:00 y a las 20:00 de los próximos 7 días.
{
  const reto = await import("node:fs").then(() => fs.readFileSync(new URL("../js/jugador/reto-diario.js", import.meta.url), "utf8"));
  const guardado = {};
  const { avisos, programados } = await modulo({ ios: true, android: false }, "granted", "ios", guardado);
  new Function("window", reto)(window);
  const ahora = new Date(2026, 11, 14, 10, 30);
  const clave = d => d.toLocaleDateString("sv-SE");
  const hora = aviso => `${clave(aviso.schedule.at)} ${aviso.schedule.at.getHours()}:00`;
  let lista = avisos.avisosReto(ahora, {});
  assert.equal(lista.length, 13, "a las 10:30, el de la mañana de hoy ya pasó: 1 + 6 × 2");
  assert.equal(hora(lista[0]), "2026-12-14 20:00", "hoy solo queda el recordatorio de las 20:00");
  assert.equal(hora(lista[1]), "2026-12-15 9:00");
  assert.ok(lista.every(aviso => avisos.RETO_IDS.includes(aviso.id)) && new Set(lista.map(a => a.id)).size === lista.length, "identificadores propios y distintos");
  assert.ok(lista.every(aviso => aviso.sound === "default"), "con sonido");
  // Hecho hoy: no hay recordatorio hoy; mañana el de la tarde recuerda la racha.
  const registro = { lastDay: "2026-12-14", streak: 5, days: { "2026-12-14": { hits: 7 } } };
  lista = avisos.avisosReto(ahora, registro);
  assert.equal(lista.length, 12);
  assert.equal(hora(lista[0]), "2026-12-15 9:00");
  assert.match(lista[1].body, /racha de 5 días/);
  assert.doesNotMatch(lista[3].body, /racha/, "pasado mañana la racha ya no sigue viva");
  // Hoy sin hacer con racha de ayer: el de la tarde la menciona. Pasadas las 20:00 ya no hay aviso de hoy.
  assert.match(avisos.avisosReto(ahora, { lastDay: "2026-12-13", streak: 1, days: { "2026-12-13": {} } })[0].body, /racha de 1 día\./);
  assert.equal(hora(avisos.avisosReto(new Date(2026, 11, 14, 21), {})[0]), "2026-12-15 9:00");
  assert.equal(avisos.avisosReto(new Date(2026, 11, 14, 7), {}).length, 14, "antes de las 9:00 entran los dos de hoy");
  window.ContinuumLanguage = { current: "en" };
  const ingles = avisos.avisosReto(ahora, registro);
  const entrega = ({ title, body, ...resto }) => resto;
  assert.deepEqual(ingles.map(entrega), lista.map(entrega), "el idioma no cambia horarios, sonidos, identificadores ni acciones");
  assert.equal(ingles[0].title, "New Daily Challenge");
  assert.match(ingles[0].body, /surprise deck/);
  assert.match(ingles[1].body, /5-day streak/);
  assert.doesNotMatch(ingles[3].body, /streak/);
  assert.match(avisos.avisosReto(ahora, { lastDay: "2026-12-13", streak: 1, days: { "2026-12-13": {} } })[0].body, /1-day streak/);
  window.ContinuumLanguage.current = "es";
  // Programar: cancela los suyos y programa; con el interruptor apagado, solo cancela.
  await avisos.programaReto();
  assert.ok(programados.length >= 12);
  programados.length = 0;
  await avisos.cambia("reto", false);
  assert.equal(guardado["continuum-avisos-reto-v1"], "no");
  assert.equal(programados.length, 0, "apagado, no se programa nada");
}
// Tocar un aviso: un reto nuevo abre «Tus duelos» (entrar en la sala sería aceptarlo); «te toca» abre la sala.
{
  const { avisos } = await modulo({ ios: true, android: false }, "granted");
  const eventos = [];
  window.dispatchEvent = evento => eventos.push([evento.type, evento.detail?.code]);
  await avisos.start();
  globalThis.__toque({ notification: { data: { type: "quick-invite", duelId: "ABC" } } });
  globalThis.__toque({ notification: { data: { type: "quick-duel", duelId: "ABC" } } });
  assert.deepEqual(eventos, [["continuum:duels-list", undefined], ["continuum:quick-duel-open", "ABC"]]);
}
// Interruptor de duelos: apagado borra el token del móvil en la cuenta; encendido lo vuelve a guardar.
{
  const guardado = {};
  const { avisos } = await modulo({ ios: true, android: false }, "granted", "ios", guardado);
  window.CONTINUUM.Accounts = { user: { uid: "u1" } };
  await avisos.start();
  const registro = globalThis.__registro;
  firestore.length = 0;
  if (registro) {
    registro({ value: "tok-123456789" });
    await new Promise(r => setTimeout(r, 0));
    const esperado = ["set", "playerProfiles/u1/pushTokens/tok-123456789", { token: "tok-123456789", platform: "ios", updatedAt: 0, language: "es" }];
    assert.deepEqual(firestore.at(-1), esperado);
    await avisos.cambia("duelos", false);
    assert.deepEqual(firestore.at(-1), ["delete", "playerProfiles/u1/pushTokens/tok-123456789"], "apagar los duelos borra el token");
    await avisos.cambia("duelos", true);
    assert.deepEqual(firestore.at(-1), esperado, "encenderlos lo vuelve a guardar");
  }
  assert.ok(registro, "el registro del token llega por el oyente «registration»");
}
// Al cambiar de idioma se actualizan los avisos ya autorizados, sin pedir permiso ni registrar de nuevo.
{
  globalThis.document = new EventTarget();
  const { avisos, llamadas, programados } = await modulo({ ios: true, android: false }, "granted");
  new Function("window", read("js/jugador/reto-diario.js"))(window);
  window.CONTINUUM.Accounts = { user: { uid: "u1" } };
  const idioma = current => {
    window.ContinuumLanguage = { current };
    document.dispatchEvent(new Event("continuum:language"));
  };
  await avisos.start();
  globalThis.__registro({ value: "tok-123456789" });
  await new Promise(resolve => setTimeout(resolve, 0));
  programados.length = firestore.length = 0;
  idioma("en");
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(firestore.at(-1)[2].language, "en");
  assert.ok(programados.length >= 12 && programados.every(aviso => /Daily Challenge/.test(aviso.title)));
  idioma("es"); idioma("en"); // Ni siquiera hay que esperar la confirmación de la escritura anterior.
  assert.deepEqual(firestore.map(([, , data]) => data.language), ["en", "es", "en"]);
  await avisos.cambia("duelos", false);
  await avisos.cambia("reto", false);
  programados.length = firestore.length = 0;
  idioma("es");
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(firestore, [], "los duelos apagados no se vuelven a activar");
  assert.deepEqual(programados, [], "el reto apagado no se vuelve a activar");
  assert.equal(llamadas.filter(nombre => nombre === "register").length, 1);
  assert.ok(!llamadas.includes("requestPermissions"));
  delete globalThis.document;
}

console.log("Avisos push del móvil: interruptor por plataforma, pregunta tras el ranking, «Ahora no» respetado, permiso al entrar en un duelo, avisos del reto diario e interruptores: OK");
