// Los avisos push del móvil («te toca» en los duelos) tienen un interruptor por plataforma (deployment.nativePush):
// sin google-services.json en Android ni aps-environment en iPhone, pedir permiso y llamar a register() falla o
// cierra la app. Apagado, push.js no toca el plugin. Encendido, al abrir la app (start) no se pregunta nada y solo
// se renueva el registro si ya había permiso; el permiso se pide al crear o aceptar un duelo (ask).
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
  .replace(/^import \{[^}]*\} from '(?:\.\.\/)+vendor\/firebase\/[^']*';$/m, "const doc = () => ({}), serverTimestamp = () => 0, setDoc = async () => {};");
assert.ok(!/^import /m.test(fuente), "el test debe poder sustituir todos los import de js/nube/push.js");

let carga = 0;
async function modulo(nativePush, permiso, plataforma = "ios") {
  const llamadas = [];
  const metodo = (nombre, valor) => async () => { llamadas.push(nombre); return valor; };
  globalThis.window = {
    CONTINUUM: { Deployment: { nativePush } },
    Capacitor: {
      isNativePlatform: () => true, getPlatform: () => plataforma,
      registerPlugin: () => ({
        checkPermissions: metodo("checkPermissions", { receive: permiso }), requestPermissions: metodo("requestPermissions", { receive: "granted" }),
        addListener: metodo("addListener"), register: metodo("register")
      })
    }
  };
  const avisos = await import(`data:text/javascript;base64,${Buffer.from(fuente + `\n// ${carga++}`).toString("base64")}`);
  return { avisos, llamadas };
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

console.log("Avisos push del móvil: interruptor por plataforma, sin preguntar al abrir y permiso al entrar en un duelo: OK");
