// La partida online en curso (una mesa de Retos rápidos o Grandes colecciones por internet, o una sala de
// «Cada uno en su móvil»). Se apunta mientras se juega y se borra al terminar o al abandonarla: así quien sale
// de la mesa, cambia de app o cierra el juego encuentra «Volver a la partida» en el inicio y en «Jugar online».
// La partida sigue en el servidor mientras tanto (si se agota tu plazo, la mesa juega tu turno por ti para no
// pararse). Los duelos por turnos no pasan por aquí: ya tienen su lista, «Tus duelos».
(function () {
  "use strict";
  const CT = window.CONTINUUM;
  const KEY = "continuum-partida-en-curso-v1";
  // Pasado un día, la mesa ya habrá terminado sin ti o se habrá borrado: no se ofrece.
  const CADUCA_MS = 24 * 60 * 60 * 1000;
  const TIPOS = ["quick", "sala"];
  const valido = e => e && TIPOS.includes(e.tipo) && typeof e.code === "string" && /^[A-Z2-9]{8,10}$/.test(e.code)
    && Number.isFinite(e.at) && Date.now() - e.at < CADUCA_MS;

  function lee() {
    try {
      const entrada = JSON.parse(CT.Storage.getItem(KEY) || "null");
      return valido(entrada) ? entrada : null;
    } catch { return null; }
  }
  // `titulo`: lo que se lee en el botón («Retos rápidos», el nombre de un mazo…). `mode`: el mazo de una sala.
  function guarda({ tipo, code, mode = null, titulo = "" }) {
    const entrada = { tipo, code: String(code || "").toUpperCase(), mode, titulo: String(titulo || "").slice(0, 60), at: Date.now() };
    if (!valido(entrada)) return;
    const antes = lee();
    // Sin cambios, solo se renueva la hora de vez en cuando (cada jugada llega aquí).
    if (antes && antes.code === entrada.code && antes.titulo === entrada.titulo && Date.now() - antes.at < 60000) return;
    try { CT.Storage.setItem(KEY, JSON.stringify(entrada)); } catch { /* sesión privada: solo hasta cerrar */ }
  }
  function borra(code) {
    const antes = lee();
    if (code && antes && antes.code !== String(code).toUpperCase()) return;
    try { CT.Storage.removeItem(KEY); } catch { /* nada guardado */ }
  }
  // El botón, para el inicio y para «Jugar online». No se ofrece mientras ya se está dentro de esa partida.
  function boton() {
    const e = lee();
    if (!e) return "";
    const titulo = e.titulo ? ` <small>${CT.escapeHtml(e.titulo)}</small>` : "";
    return `<button type="button" class="btn btn-primary btn-block partida-en-curso" data-action="resume-online">Volver a la partida${titulo} <span aria-hidden="true">→</span></button>`;
  }

  CT.PartidaEnCurso = { lee, guarda, borra, boton };
})();
