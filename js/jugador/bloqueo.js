// «Proteger con Face ID» (solo en la app de iPhone): con el ajuste activado, al abrir el juego o al volver a
// él tras un rato fuera, una capa tapa la pantalla hasta que el sistema reconoce la cara (o, si falla, el
// código del iPhone). El ajuste se guarda solo en este dispositivo. El plugin nativo es
// ios/App/App/BiometricLockPlugin.swift.
(function () {
  "use strict";
  const CT = window.CONTINUUM;
  const CLAVE = "continuum-faceid-v1";
  // Volver a la app antes de este tiempo no vuelve a pedir la cara (cambiar un momento a WhatsApp, por ejemplo).
  const GRACIA_MS = 60 * 1000;
  const plugin = () => window.Capacitor?.isNativePlatform?.() && window.Capacitor.getPlatform?.() === "ios" ? window.Capacitor.Plugins?.BiometricLock : null;
  let info = { enabled: false, type: "none" };
  let fueraDesde = 0, capa = null, comprobando = false;

  const activo = () => { try { return CT.Storage.getItem(CLAVE) === "1"; } catch { return false; } };
  const nombre = () => ({ faceID: "Face ID", touchID: "Touch ID", opticID: "Optic ID" }[info.type] || "el código del iPhone");

  async function autentica(motivo, reason) {
    const p = plugin();
    if (!p) return false;
    const en = window.ContinuumLanguage?.current === 'en';
    try { await p.authenticate({ reason: en ? reason : motivo, language: en ? "en" : "es" }); return true; }
    catch { return false; }
  }

  function quita() {
    capa?.remove(); capa = null;
    const app = document.getElementById("app"); if (app) app.inert = false;
  }

  async function desbloquea() {
    if (comprobando) return;
    comprobando = true;
    const boton = capa?.querySelector("[data-bloqueo-desbloquear]");
    if (boton) boton.disabled = true;
    const ok = await autentica("Desbloquea Continuum", "Unlock Continuum");
    comprobando = false;
    if (ok) { quita(); return; }
    if (boton) { boton.disabled = false; boton.focus(); }
    const aviso = capa?.querySelector("[data-bloqueo-aviso]");
    if (aviso) aviso.textContent = "No se ha podido comprobar. Vuelve a intentarlo.";
  }

  function bloquea() {
    if (capa || !activo() || !plugin()) return;
    capa = document.createElement("div");
    capa.className = "bloqueo-faceid";
    capa.setAttribute("role", "dialog"); capa.setAttribute("aria-modal", "true"); capa.setAttribute("aria-labelledby", "bloqueo-titulo");
    capa.innerHTML = `<section class="bloqueo-faceid-panel">
      <img class="bloqueo-faceid-emblema" src="assets/continuum-emblem-800.webp" alt="" width="800" height="533" decoding="async">
      <h1 id="bloqueo-titulo">Continuum está protegido</h1>
      <p>Usa ${CT.escapeHtml(nombre())} para entrar.</p>
      <button class="btn btn-primary btn-block" data-bloqueo-desbloquear>Desbloquear</button>
      <p class="hint" role="status" data-bloqueo-aviso></p>
    </section>`;
    document.body.append(capa);
    const app = document.getElementById("app"); if (app) app.inert = true;
    capa.querySelector("[data-bloqueo-desbloquear]").addEventListener("click", desbloquea);
    capa.querySelector("[data-bloqueo-desbloquear]").focus();
    void desbloquea();
  }

  // El interruptor de Ajustes. Activarlo o desactivarlo también pide la cara: así nadie lo quita sin ser tú.
  function ajuste() {
    if (!plugin() || !info.enabled) return "";
    const etiqueta = info.type === "none" ? "Proteger con el código del iPhone" : `Proteger con ${nombre()}`;
    return `<section class="settings-section settings-security">
        <div class="settings-section-heading"><span aria-hidden="true">03</span><div><h2>Seguridad</h2><p>Que nadie más abra el juego en tu iPhone.</p></div></div>
        <label class="opt-row"><span>${CT.escapeHtml(etiqueta)} <small>Se pide al abrir el juego o al volver a él tras un minuto fuera</small></span><input type="checkbox" data-faceid-toggle ${activo() ? "checked" : ""}></label>
        <p class="hint" role="status" data-faceid-aviso></p>
      </section>`;
  }

  document.addEventListener("change", async event => {
    const caja = event.target.closest?.("[data-faceid-toggle]");
    if (!caja) return;
    const quiere = caja.checked;
    caja.disabled = true;
    const ok = quiere
      ? await autentica("Activa la protección de Continuum", "Turn on protection for Continuum")
      : await autentica("Quita la protección de Continuum", "Turn off protection for Continuum");
    caja.disabled = false;
    const aviso = document.querySelector("[data-faceid-aviso]");
    if (!ok) { caja.checked = !quiere; if (aviso) aviso.textContent = "No se ha cambiado: no se pudo comprobar tu identidad."; return; }
    try { if (quiere) CT.Storage.setItem(CLAVE, "1"); else CT.Storage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
    if (aviso) aviso.textContent = quiere ? `Listo: se pedirá ${nombre()} al abrir el juego.` : "Protección quitada.";
  });

  function vigila() {
    const App = window.Capacitor?.Plugins?.App;
    if (!App?.addListener) return;
    App.addListener("appStateChange", ({ isActive }) => {
      if (!isActive) { fueraDesde = Date.now(); return; }
      if (fueraDesde && Date.now() - fueraDesde > GRACIA_MS) bloquea();
      fueraDesde = 0;
    });
  }

  CT.Bloqueo = { ajuste, activo, bloquea, get info() { return info; }, GRACIA_MS };

  const p = plugin();
  if (p) {
    // Se tapa ya, antes de saber qué ofrece el iPhone: el juego no debe verse ni un instante.
    if (activo()) bloquea();
    p.availability().then(r => {
      info = { enabled: r?.enabled === true, type: r?.type || "none" };
      // Si el iPhone ya no tiene ni Face ID ni código, no hay con qué desbloquear: la protección se retira sola
      // para no dejar a nadie fuera de su propio juego.
      if (!info.enabled) { try { CT.Storage.removeItem(CLAVE); } catch { /* sin almacenamiento */ } quita(); return; }
      if (capa) { const t = capa.querySelector("p"); if (t) t.textContent = `Usa ${nombre()} para entrar.`; }
    }).catch(() => {});
    vigila();
  }
})();
