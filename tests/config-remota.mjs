// Cartel remoto (js/nube/app-config.js): pide actualizar a una versión antigua, pausa el online sin tocar el modo sin
// conexión, y ante cualquier fallo de lectura deja el juego como está. Firebase se simula; se ejecuta el archivo real.
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const read = name => fs.readFileSync(new URL(`../${name}`, import.meta.url), "utf8");

// El módulo está cableado: se carga desde js/juego/app.js, index.html, el build móvil y la precarga del service worker.
assert.match(read("js/juego/app.js"), /import\('\.\.\/nube\/app-config\.js'\)/, "js/juego/app.js debe cargar js/nube/app-config.js");
assert.match(read("js/juego/app.js"), /appConfigReady\.then\(module => module\?\.start\?\.\(\)\)/, "js/juego/app.js debe arrancar el cartel remoto");
assert.match(read("index.html"), /src="js\/nube\/app-config\.js"/, "index.html debe listar js/nube/app-config.js");
assert.match(read("service-worker-258.js"), /"\.\/js\/nube\/app-config\.js"/, "el service worker debe precargar js/nube/app-config.js");

const fuente = read("js/nube/app-config.js")
  .replace(/^import \{ auth, db \} from '\.\/firebase-client\.js';$/m, "const { auth, db } = globalThis.__fake;")
  .replace(/^import \{[^}]*\} from '(?:\.\.\/)+vendor\/firebase\/[^']*';$/m, "const { doc, getDocFromServer, disableNetwork, enableNetwork } = globalThis.__fake;");
assert.ok(!/^import /m.test(fuente), "el test debe poder sustituir todos los import de js/nube/app-config.js");

let n = 0;
async function cargar({ version = "continuum-v100", native = false, config, fallo = false, sinSesion = false }) {
  const dom = new JSDOM("<!doctype html><body></body>");
  const llamadas = [], ctl = { config };
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  window.CONTINUUM = { APP_VERSION: version };
  if (native) window.Capacitor = { isNativePlatform: () => true };
  globalThis.__fake = {
    auth: { authStateReady: async () => {}, currentUser: sinSesion ? null : { uid: "ana" } },
    db: {},
    doc: (_db, ...ruta) => ruta.join("/"),
    getDocFromServer: async ruta => { llamadas.push(`get ${ruta}`); if (fallo) throw new Error("unavailable"); return { exists: () => ctl.config !== undefined, data: () => ctl.config }; },
    disableNetwork: async () => { llamadas.push("disableNetwork"); },
    enableNetwork: async () => { llamadas.push("enableNetwork"); }
  };
  const modulo = await import(`data:text/javascript;base64,${Buffer.from(`${fuente}\n// ${n++}`).toString("base64")}`);
  return { modulo, llamadas, ctl, body: dom.window.document.body };
}

// evaluate y buildOf
{
  const { modulo } = await cargar({});
  assert.equal(modulo.buildOf("continuum-v749"), 749);
  assert.equal(modulo.buildOf("raro"), 0);
  assert.equal(modulo.buildOf(undefined), 0);
  const ev = (config, build = 100) => modulo.evaluate(config, build);
  assert.equal(ev(null).mode, "ok", "sin documento no pasa nada");
  assert.equal(ev({}).mode, "ok");
  assert.equal(ev({ minBuild: 100 }).mode, "ok", "la versión mínima igual a la actual es válida");
  assert.equal(ev({ minBuild: 101 }).mode, "update", "una versión por debajo del mínimo debe actualizar");
  assert.equal(ev({ minBuild: "999" }).mode, "ok", "un minBuild que no es entero se ignora");
  assert.equal(ev({ minBuild: 999 }, 0).mode, "ok", "sin versión reconocible nunca se bloquea");
  assert.equal(ev({ onlineEnabled: false }).mode, "paused");
  assert.equal(ev({ onlineEnabled: "no" }).mode, "ok", "solo false pausa");
  assert.equal(ev({ minBuild: 200, onlineEnabled: false }).mode, "update", "actualizar manda sobre pausar");
  assert.equal(ev({ onlineEnabled: false, message: "x".repeat(500) }).message.length, 200, "el mensaje se recorta");
  assert.equal(ev({ minBuild: 200, updateUrl: "http://inseguro" }).url, "", "solo enlaces https");
  assert.equal(ev({ minBuild: 200, updateUrl: "https://apps.apple.com/x" }).url, "https://apps.apple.com/x");
}

// Sin cartel: no se toca nada.
{
  const { modulo, llamadas, body } = await cargar({ config: undefined });
  assert.equal((await modulo.check()).mode, "ok");
  assert.deepEqual(llamadas, ["get appConfig/current"], "sin cartel solo se lee");
  assert.equal(body.children.length, 0, "sin cartel no se pinta nada");
}

// Pausa: aviso visible, sin bloquear, y el online se apaga una sola vez.
{
  const { modulo, llamadas, ctl, body } = await cargar({ config: { onlineEnabled: false, message: "Volvemos a las 18:00." } });
  assert.equal((await modulo.check()).mode, "paused");
  assert.ok(llamadas.includes("disableNetwork"), "la pausa desactiva la red de Firestore");
  const aviso = body.querySelector(".app-config-banner");
  assert.ok(aviso && aviso.textContent === "Volvemos a las 18:00.", "se muestra el mensaje del cartel");
  assert.equal(aviso.getAttribute("role"), "status");
  assert.equal(body.querySelector(".app-config-update"), null, "la pausa no bloquea con una pantalla");
  // Al quitar el cartel, el siguiente chequeo reabre el online y retira el aviso.
  ctl.config = undefined;
  assert.equal((await modulo.check()).mode, "ok");
  assert.ok(llamadas.includes("enableNetwork"), "al levantar la pausa se vuelve a conectar");
  assert.equal(body.querySelector(".app-config-banner"), null, "al levantar la pausa desaparece el aviso");
}

// Actualizar: en web enlaza a la página de rescate; en la app, al enlace de la tienda o solo texto; siempre se puede seguir sin conexión.
{
  const web = await cargar({ config: { minBuild: 500 } });
  assert.equal((await web.modulo.check()).mode, "update");
  assert.ok(web.llamadas.includes("disableNetwork"), "una versión antigua no usa el servidor");
  const dialogo = web.body.querySelector(".app-config-update");
  assert.equal(dialogo.getAttribute("role"), "alertdialog");
  assert.equal(dialogo.querySelector("a").getAttribute("href"), "actualizar.html");
  dialogo.querySelector("button").click();
  assert.equal(web.body.querySelector(".app-config-update"), null, "«Seguir sin conexión» cierra el aviso");

  const tienda = await cargar({ native: true, config: { minBuild: 500, updateUrl: "https://apps.apple.com/app/continuum" } });
  await tienda.modulo.check();
  assert.equal(tienda.body.querySelector("a").getAttribute("href"), "https://apps.apple.com/app/continuum");

  const sinEnlace = await cargar({ native: true, config: { minBuild: 500 } });
  await sinEnlace.modulo.check();
  assert.equal(sinEnlace.body.querySelector("a"), null, "en la app sin enlace no se inventa uno");
  assert.ok(sinEnlace.body.querySelector("button"), "pero se puede seguir sin conexión");
}

// Cambiar el idioma vuelve a pintar el aviso que se ve, sin reconectar ni reabrir el que se cerró.
{
  const { modulo, llamadas, ctl, body } = await cargar({ config: { onlineEnabled: false, message: "Pausa", messageEn: "Back at 6 <b>pm</b>" } });
  const idioma = current => {
    window.ContinuumLanguage = { current };
    document.dispatchEvent(new window.Event("continuum:language"));
  };
  await modulo.check();
  assert.equal(body.textContent, "Pausa");
  idioma("en");
  assert.equal(body.textContent, "Back at 6 <b>pm</b>");
  assert.equal(body.querySelector("b"), null, "el mensaje de la consola se trata como texto");
  assert.equal(window.CONTINUUM.AppConfig.state.message, body.textContent);
  assert.equal(modulo.evaluate({ onlineEnabled: false, messageEn: "x".repeat(300) }, 100).message.length, 200);
  for (const messageEn of [null, 8, "", "   "]) {
    assert.equal(modulo.evaluate({ ...ctl.config, messageEn }, 100).message, "Pausa", "sin traducción sigue disponible el mensaje original");
  }
  idioma("es");
  assert.equal(body.textContent, "Pausa");
  assert.deepEqual(llamadas, ["get appConfig/current", "disableNetwork"]);
  ctl.config = { minBuild: 200, messageEn: "Update before Friday." };
  idioma("en");
  await modulo.check();
  assert.equal(body.querySelector("p").textContent, "Update before Friday.");
  assert.equal(body.querySelector("a").textContent, "Update");
  assert.equal(body.querySelector("a").getAttribute("href"), "actualizar.en.html");
  assert.equal(body.querySelector("button").textContent, "Continue offline");
  body.querySelector("button").click();
  idioma("es");
  assert.equal(body.children.length, 0);
  assert.equal(llamadas.filter(fn => fn === "get appConfig/current").length, 2);
}

// Fallos: sin red, sin sesión o sin permiso el juego sigue igual.
{
  const caido = await cargar({ fallo: true, config: { onlineEnabled: false } });
  assert.equal((await caido.modulo.check()).mode, "ok", "si no se puede leer, no se pausa");
  assert.ok(!caido.llamadas.includes("disableNetwork"));
  assert.equal(caido.body.children.length, 0);
  const anonimo = await cargar({ sinSesion: true, config: { onlineEnabled: false } });
  assert.equal((await anonimo.modulo.check()).mode, "ok", "sin sesión no se lee ni se pausa");
  assert.deepEqual(anonimo.llamadas, []);
}

// Menor sin permiso (js/jugador/edad.js): ni se lee el cartel ni se conecta; se retira del ranking antes de cortar.
{
  const menor = await cargar({ config: undefined });
  const retiradas = [];
  window.CONTINUUM.Edad = { permiteOnline: () => false, fijar: valor => retiradas.push(`edad ${valor}`) };
  window.CONTINUUM.Accounts = { rankingPublico: true, setRanking: async valor => { retiradas.push(`ranking ${valor}`); } };
  assert.equal((await menor.modulo.check()).mode, "minor");
  assert.ok(!menor.llamadas.includes("get appConfig/current"), "a un menor sin permiso no se le abre la conexión ni para leer el cartel");
  assert.ok(menor.llamadas.includes("disableNetwork"), "se corta la conexión con el servidor");
  assert.deepEqual(retiradas, ["ranking false"], "si estaba en el ranking, se retira antes de cortar");
  const aviso = menor.body.querySelector(".app-config-minor");
  assert.match(aviso.textContent, /permiso de tu madre, padre o tutor/);
  aviso.querySelectorAll("button")[0].click();
  assert.deepEqual(retiradas, ["ranking false", "edad permiso"], "«Ya tengo su permiso» cambia la edad declarada");
  aviso.querySelectorAll("button")[1].click();
  assert.equal(menor.body.querySelector(".app-config-minor"), null, "«Entendido» quita el aviso");
  // Con permiso, vuelve a conectar y a leer el cartel.
  window.CONTINUUM.Edad.permiteOnline = () => true;
  assert.equal((await menor.modulo.check()).mode, "ok");
  assert.ok(menor.llamadas.includes("enableNetwork") && menor.llamadas.includes("get appConfig/current"));
}
assert.match(read("js/nube/app-config.js"), /await CT\.Edad\?\.preguntar\?\.\(\);[\s\S]*await check\(\);/, "la edad se pregunta antes del primer chequeo");

console.log("Cartel remoto: actualizar, pausar el online, levantar la pausa, menores sin permiso y no hacer nada ante fallos: OK");
