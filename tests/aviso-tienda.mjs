// Aviso de versión nueva en la App Store (js/arranque/aviso-tienda.js): solo en la app de iPhone,
// compara la versión de la tienda con la instalada, se calla unos días con «Ahora no» y no hace nada si falla.
import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";

const read = name => fs.readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
assert.match(read("index.html"), /src="js\/arranque\/aviso-tienda\.js"/, "index.html debe cargar el aviso");
assert.match(read("service-worker-258.js"), /"\.\/js\/arranque\/aviso-tienda\.js"/, "el service worker (y la app) deben llevar el aviso");
assert.match(read("js/juego/app.js"), /CT\.AvisoTienda\?\.start\(\)/, "app.js debe arrancar el aviso");
const fuente = read("js/arranque/aviso-tienda.js");
assert.match(fuente, /const EVERY = 60 \* 60 \* 1000;/, "al volver a primer plano, vuelve a preguntar si ha pasado una hora");

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function cargar({ platform = "ios", native = true, installed = "1.0.2", store = "1.0.3", fallo = false, data } = {}) {
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", url: "http://localhost/" });
  const w = dom.window, pedidas = [], cabeceras = [];
  const host = w.document.createElement("div"); w.document.body.append(host);
  w.CONTINUUM = { Storage: { noticeHost: () => host } };
  w.Capacitor = {
    isNativePlatform: () => native, getPlatform: () => platform,
    Plugins: {
      App: { getInfo: async () => ({ version: installed, build: "1" }) },
      CapacitorHttp: { get: async options => { pedidas.push(options.url); cabeceras.push(options.headers || {}); if (fallo) throw new Error("offline"); return { status: 200, data: data ?? { resultCount: 1, results: [{ version: store }] } }; } }
    }
  };
  w.eval(fuente);
  return { w, pedidas, cabeceras, aviso: () => w.document.getElementById("store-update-notice") };
}

// Comparación de versiones.
{
  const { newer } = cargar().w.CONTINUUM.AvisoTienda;
  assert.equal(newer("1.0.3", "1.0.2"), true);
  assert.equal(newer("1.0.10", "1.0.9"), true, "se compara por números, no como texto");
  assert.equal(newer("1.1", "1.0.9"), true);
  assert.equal(newer("1.0.2", "1.0.2"), false);
  assert.equal(newer("1.0.2", "1.0.3"), false, "una tienda atrasada (TestFlight por delante) no avisa");
  assert.equal(newer("1.0", "1.0.0"), false);
  assert.equal(newer("", "1.0.2"), false);
  assert.equal(newer("1.0.3", undefined), false);
  assert.equal(newer("1.0.3-beta", "1.0.2"), false);
}

// Versión nueva en la tienda: aviso con enlace a la ficha.
{
  const { w, pedidas, cabeceras, aviso } = cargar();
  assert.equal(w.CONTINUUM.AvisoTienda.start(), true);
  await tick(); await tick();
  assert.equal(pedidas.length, 1);
  assert.match(pedidas[0], /^https:\/\/itunes\.apple\.com\/lookup\?id=6810414464&country=es&t=\d+$/, "cada consulta lleva marca de tiempo para no recibir una respuesta guardada");
  assert.equal(cabeceras[0]["Cache-Control"], "no-cache", "pide a Apple y al iPhone que no usen caché");
  assert.ok(aviso(), "debe avisar");
  assert.match(aviso().textContent, /1\.0\.3/);
  const enlace = aviso().querySelector("a");
  assert.equal(enlace.href, "https://apps.apple.com/es/app/id6810414464");
  assert.equal(enlace.target, "_blank", "la ficha se abre fuera de la app");
  assert.equal(w.CONTINUUM.AvisoTienda.start(), false, "solo arranca una vez");
  // «Ahora no» lo cierra y lo calla para esa versión.
  [...aviso().querySelectorAll("button")].find(b => /Ahora no/.test(b.textContent)).click();
  assert.equal(aviso(), null);
  await w.CONTINUUM.AvisoTienda.check();
  assert.equal(aviso(), null, "callado: no vuelve a salir enseguida");
  assert.equal(w.CONTINUUM.AvisoTienda.silenced("1.0.3"), true);
  assert.equal(w.CONTINUUM.AvisoTienda.silenced("1.0.4"), false, "una versión más nueva vuelve a avisar");
  assert.equal(w.CONTINUUM.AvisoTienda.silenced("1.0.3", Date.now() + 4 * 24 * 3600 * 1000), false, "pasados unos días vuelve a avisar");
}

// La respuesta puede llegar como texto.
{
  const { w, aviso } = cargar({ data: JSON.stringify({ results: [{ version: "2.0" }] }) });
  await w.CONTINUUM.AvisoTienda.check();
  assert.ok(aviso());
}

// Sin versión nueva, sin red o fuera de la app de iPhone: nada.
for (const [caso, opciones] of [["al día", { store: "1.0.2" }], ["sin red", { fallo: true }], ["sin resultados", { data: { results: [] } }]]) {
  const { w, aviso } = cargar(opciones);
  w.CONTINUUM.AvisoTienda.start(); await tick(); await tick();
  assert.equal(aviso(), null, caso);
}
for (const [caso, opciones] of [["web", { native: false }], ["Android", { platform: "android" }]]) {
  const { w, pedidas } = cargar(opciones);
  assert.equal(w.CONTINUUM.AvisoTienda.start(), false, caso);
  await tick();
  assert.equal(pedidas.length, 0, `${caso}: no pregunta a Apple`);
}

console.log("Aviso de la App Store: OK");
