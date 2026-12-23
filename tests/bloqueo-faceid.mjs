// «Proteger con Face ID»: el ajuste solo existe en la app de iPhone, la capa tapa el juego al abrirlo y al
// volver tras más de un minuto, nadie lo activa ni lo quita sin autenticarse, y si el iPhone ya no puede
// autenticar la protección se retira sola. También las piezas nativas: plugin en el proyecto, registrado y
// con su texto de permiso.
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { read } from "./lib/comun.mjs";

const espera = () => new Promise(resolve => setTimeout(resolve, 0));
async function monta({ ios = true, activo = false, idioma, disponible = { enabled: true, type: "faceID" }, autentica = async () => ({ ok: true }) } = {}) {
  const { window: w } = new JSDOM('<main id="app"></main>', { url: "https://example.com", runScripts: "outside-only" });
  const llamadas = { autentica: 0 }, oyentes = [];
  w.CONTINUUM = { escapeHtml: s => String(s), Storage: { getItem: k => w.localStorage.getItem(k), setItem: (k, v) => w.localStorage.setItem(k, v), removeItem: k => w.localStorage.removeItem(k) } };
  if (activo) w.localStorage.setItem("continuum-faceid-v1", "1");
  if (idioma) w.ContinuumLanguage = { current: idioma };
  w.Capacitor = { isNativePlatform: () => ios, getPlatform: () => ios ? "ios" : "web", Plugins: {
    BiometricLock: { availability: async () => disponible, authenticate: async args => { llamadas.autentica++; llamadas.motivo = args?.reason; llamadas.idioma = args?.language; return autentica(); } },
    App: { addListener: (nombre, fn) => { if (nombre === "appStateChange") oyentes.push(fn); } }
  } };
  w.eval(read("js/jugador/bloqueo.js"));
  await espera(); await espera();
  return { w, llamadas, estado: isActive => oyentes.forEach(fn => fn({ isActive })) };
}
const capa = w => w.document.querySelector(".bloqueo-faceid");

{
  const { w } = await monta({ ios: false, activo: true });
  assert.equal(w.CONTINUUM.Bloqueo.ajuste(), "", "en la web y en Android no hay ajuste");
  assert.equal(capa(w), null, "ni capa, aunque quede el ajuste de otra instalación");
}
{
  const { w } = await monta();
  assert.match(w.CONTINUUM.Bloqueo.ajuste(), /Proteger con Face ID/, "en iPhone el ajuste dice Face ID");
  assert.equal(capa(w), null, "sin activarlo, no se pide nada al abrir");
}
{
  const { w, llamadas } = await monta({ activo: true });
  assert.equal(llamadas.autentica, 1, "con el ajuste, al abrir se pide la cara sin tocar nada");
  assert.deepEqual([llamadas.motivo, llamadas.idioma], ["Desbloquea Continuum", "es"]);
  assert.equal(capa(w), null, "y al reconocerla se quita la capa");
  assert.equal(w.document.getElementById("app").inert, false, "el juego vuelve a responder");
}
{
  const { w, llamadas } = await monta({ activo: true, idioma: "en" });
  assert.deepEqual([llamadas.motivo, llamadas.idioma], ["Unlock Continuum", "en"]);
  w.document.body.innerHTML += w.CONTINUUM.Bloqueo.ajuste();
  const caja = w.document.querySelector("[data-faceid-toggle]");
  for (const [valor, motivo] of [[false, "Turn off protection for Continuum"], [true, "Turn on protection for Continuum"]]) {
    caja.checked = valor;
    caja.dispatchEvent(new w.Event("change", { bubbles: true }));
    await espera();
    assert.deepEqual([llamadas.motivo, llamadas.idioma], [motivo, "en"]);
  }
  w.ContinuumLanguage.current = "es";
  w.CONTINUUM.Bloqueo.bloquea();
  assert.deepEqual([llamadas.motivo, llamadas.idioma], ["Desbloquea Continuum", "es"]);
}
{
  let falla = true;
  const { w } = await monta({ activo: true, autentica: async () => { if (falla) throw Object.assign(Error("no"), { code: "biometric/cancelled" }); return { ok: true }; } });
  assert.ok(capa(w), "si no se reconoce, la capa sigue tapando el juego");
  assert.equal(w.document.getElementById("app").inert, true, "y el juego no responde debajo");
  assert.match(capa(w).textContent, /Continuum está protegido/);
  assert.match(capa(w).querySelector("[data-bloqueo-aviso]").textContent, /Vuelve a intentarlo/);
  falla = false; capa(w).querySelector("[data-bloqueo-desbloquear]").click(); await espera(); await espera();
  assert.equal(capa(w), null, "«Desbloquear» lo vuelve a intentar");
}
{
  const { w, llamadas, estado } = await monta({ activo: true });
  const ahora = Date.now; let reloj = ahora();
  w.Date.now = Date.now = () => reloj;
  estado(false); reloj += 30 * 1000; estado(true);
  assert.equal(capa(w), null, "volver antes de un minuto no vuelve a pedir la cara");
  estado(false); reloj += 61 * 1000; estado(true); await espera(); await espera();
  assert.equal(llamadas.autentica, 2, "tras más de un minuto fuera se vuelve a pedir");
  Date.now = ahora;
}
{
  const { w } = await monta({ activo: true, disponible: { enabled: false, type: "none" }, autentica: async () => { throw Error("sin código"); } });
  assert.equal(capa(w), null, "si el iPhone ya no tiene ni Face ID ni código, la capa se quita");
  assert.equal(w.localStorage.getItem("continuum-faceid-v1"), null, "y la protección se retira para no dejar a nadie fuera");
  assert.equal(w.CONTINUUM.Bloqueo.ajuste(), "", "sin nada con qué autenticar, no se ofrece el ajuste");
}
{
  let acepta = false;
  const { w, llamadas } = await monta({ autentica: async () => { if (!acepta) throw Error("no"); return { ok: true }; } });
  w.document.body.innerHTML += w.CONTINUUM.Bloqueo.ajuste();
  const caja = w.document.querySelector("[data-faceid-toggle]");
  caja.checked = true; caja.dispatchEvent(new w.Event("change", { bubbles: true })); await espera(); await espera();
  assert.equal(caja.checked, false, "sin reconocer la cara, el ajuste no se activa");
  assert.equal(w.localStorage.getItem("continuum-faceid-v1"), null);
  acepta = true; caja.checked = true; caja.dispatchEvent(new w.Event("change", { bubbles: true })); await espera(); await espera();
  assert.equal(w.localStorage.getItem("continuum-faceid-v1"), "1", "reconocida, queda activado");
  assert.match(llamadas.motivo, /Activa/);
  acepta = false; caja.checked = false; caja.dispatchEvent(new w.Event("change", { bubbles: true })); await espera(); await espera();
  assert.equal(w.localStorage.getItem("continuum-faceid-v1"), "1", "quitarlo también pide la cara: nadie lo quita sin ser tú");
  assert.equal(caja.checked, true);
}
{
  // El ajuste se lee al abrir, antes de saber qué cuenta hay: tiene que ser del dispositivo, no de la cuenta (si no,
  // se guardaba en la cuenta y al abrir se buscaba en otro sitio, y la protección nunca saltaba). Lo mismo la
  // marca de la pantalla de entrada, que si no volvía a salir con cada invitado nuevo.
  const { window: w } = new JSDOM("", { url: "https://example.com", runScripts: "outside-only" });
  const fisico = new Map();
  w.CONTINUUM = { Storage: { getItem: k => fisico.get(k) ?? null, setItem: (k, v) => { fisico.set(k, v); return true; }, removeItem: k => fisico.delete(k) } };
  w.eval(read("js/jugador/account-storage.js"));
  const S = w.CONTINUUM.Storage;
  S.setItem("continuum-faceid-v1", "1"); S.setItem("continuum-entrada-elegida-v1", "apple");
  w.CONTINUUM.AccountStorage.use("cuenta-apple");
  assert.equal(S.getItem("continuum-faceid-v1"), "1", "Face ID: lo guardado antes de abrir la cuenta se lee dentro");
  assert.equal(S.getItem("continuum-entrada-elegida-v1"), "apple", "la entrada elegida no depende de la cuenta");
  S.setItem("continuum-otra-cosa-v1", "x");
  w.CONTINUUM.AccountStorage.use("otro-invitado");
  assert.equal(S.getItem("continuum-otra-cosa-v1"), null, "lo demás sigue siendo de cada cuenta");
  assert.equal(S.getItem("continuum-faceid-v1"), "1", "y Face ID sigue activo con otra cuenta en el mismo móvil");
}
{
  const plist = read("ios/App/App/Info.plist"), proyecto = read("ios/App/App.xcodeproj/project.pbxproj"), vista = read("ios/App/App/MainViewController.swift"), swift = read("ios/App/App/BiometricLockPlugin.swift");
  assert.match(plist, /<key>NSFaceIDUsageDescription<\/key>\s*<string>[^<]*Face ID[^<]*<\/string>/, "iOS exige explicar para qué se usa Face ID");
  assert.match(proyecto, /BiometricLockPlugin\.swift in Sources \*\/,/, "el plugin se compila con la app");
  assert.match(vista, /registerPluginInstance\(BiometricLockPlugin\(\)\)/, "y se registra en la vista principal");
  assert.match(swift, /\.deviceOwnerAuthentication,/, "con el código del iPhone como alternativa a la cara");
  assert.match(swift, /jsName = "BiometricLock"/);
}
console.log("Proteger con Face ID: ajuste solo en iPhone, capa al abrir y al volver, cambios con la cara y sin dejar a nadie fuera: OK");
