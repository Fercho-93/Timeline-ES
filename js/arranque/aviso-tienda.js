// Aviso de versión nueva en la App Store. La app lleva la web dentro y no se actualiza sola
// (updates.js solo sirve a la web), así que al abrirse, y al volver a primer plano si ha pasado
// una hora, pregunta a Apple qué versión hay publicada y la compara con la instalada. Si la de la
// tienda es mayor, sale un aviso con «Actualizar» (abre la ficha en la App Store) y «Ahora no»
// (calla esa versión unos días). No bloquea nada: para obligar está el cartel remoto (app-config.js).
// Solo iPhone: Google Play no ofrece una consulta pública equivalente.
(function () {
  "use strict";
  const CT = window.CONTINUUM;
  const APP_ID = "6810414464";
  const LOOKUP = `https://itunes.apple.com/lookup?id=${APP_ID}&country=es`;
  const STORE = `https://apps.apple.com/es/app/id${APP_ID}`;
  const KEY = "continuum.avisoTienda";
  const QUIET = 3 * 24 * 60 * 60 * 1000;
  const EVERY = 60 * 60 * 1000;
  let started = false, lastCheck = 0, checking = false;

  // «1.0.10» > «1.0.9». Lo que no es una versión numérica nunca cuenta como más nueva.
  function newer(store, installed) {
    const parse = v => /^\d+(\.\d+)*$/.test(String(v || "").trim()) ? String(v).trim().split(".").map(Number) : null;
    const a = parse(store), b = parse(installed);
    if (!a || !b) return false;
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
    }
    return false;
  }

  function silenced(version, now = Date.now()) {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "null");
      return saved?.version === version && now - saved.at < QUIET;
    } catch { return false; }
  }

  function plugins() {
    const cap = window.Capacitor;
    if (!cap?.isNativePlatform?.() || cap.getPlatform?.() !== "ios") return null;
    const get = name => cap.Plugins?.[name] || cap.registerPlugin?.(name);
    const app = get("App"), http = get("CapacitorHttp");
    return app?.getInfo && http?.get ? { app, http } : null;
  }

  // La petición va por el lado nativo (CapacitorHttp): no la frenan la CSP ni el CORS de la página.
  // Cada consulta lleva su marca de tiempo y pide no usar caché: si no, el iPhone puede devolver la
  // respuesta guardada de antes de publicarse la versión nueva y el aviso tarda horas en salir.
  async function storeVersion(http) {
    const response = await http.get({
      url: `${LOOKUP}&t=${Date.now()}`, headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      responseType: "json", connectTimeout: 8000, readTimeout: 8000
    });
    let data = response?.data;
    if (typeof data === "string") data = JSON.parse(data);
    return data?.results?.[0]?.version || "";
  }

  function show(version) {
    if (document.getElementById("store-update-notice")) return;
    const box = document.createElement("aside");
    box.id = "store-update-notice"; box.className = "system-notice";
    box.setAttribute("role", "status");
    const label = document.createElement("span");
    label.textContent = `Hay una versión nueva de Continuum (${version}) en la App Store.`;
    const update = document.createElement("a");
    update.className = "btn btn-primary"; update.href = STORE; update.target = "_blank"; update.rel = "noopener";
    update.textContent = "Actualizar";
    const later = document.createElement("button");
    later.type = "button"; later.className = "btn btn-secondary"; later.textContent = "Ahora no";
    later.addEventListener("click", () => {
      try { localStorage.setItem(KEY, JSON.stringify({ version, at: Date.now() })); } catch { /* sin almacenamiento: solo se cierra */ }
      box.remove();
    });
    box.append(label, update, later);
    CT.Storage.noticeHost().append(box);
  }

  // Cualquier fallo (sin red, respuesta rara) se ignora: el juego sigue como siempre.
  async function check() {
    const native = plugins();
    if (!native || checking) return;
    checking = true; lastCheck = Date.now();
    try {
      const [info, store] = await Promise.all([native.app.getInfo(), storeVersion(native.http)]);
      if (newer(store, info?.version) && !silenced(store)) show(store);
      else if (!newer(store, info?.version)) document.getElementById("store-update-notice")?.remove();
    } catch { lastCheck = 0; /* sin respuesta: se reintenta al volver a la app, sin esperar una hora */ }
    finally { checking = false; }
  }

  function start() {
    if (started || !plugins()) return false;
    started = true;
    void check();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && Date.now() - lastCheck > EVERY) void check();
    });
    return true;
  }

  CT.AvisoTienda = { start, check, newer, silenced };
})();
