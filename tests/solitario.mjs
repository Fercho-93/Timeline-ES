import { ok, fail } from "./lib/comun.mjs";
import { arrancarJuego } from "./lib/dom.mjs";
// Modo solitario, reto diario y confirmación antes de colocar, sobre el DOM real.
// El reto diario alterna cada día entre Grandes colecciones (días pares contados desde 1970) y
// Retos rápidos (impares). Esta prueba recorre el de colecciones: en un día impar se adelanta el reloj
// un día, en la prueba y en la ventana, para que el resultado no dependa de la fecha.
const DESFASE = Math.floor(Date.UTC(...new Date().toLocaleDateString("sv-SE").split("-").map((n, i) => Number(n) - (i === 1 ? 1 : 0))) / 86400000) % 2 ? 86400000 : 0;
const relojDesfasado = Base => class extends Base { constructor(...a) { super(...(a.length ? a : [Base.now() + DESFASE])); } static now() { return Base.now() + DESFASE; } };
if (DESFASE) globalThis.Date = relojDesfasado(globalThis.Date);

// La colección y la competición viven ahora en «Jugar», no en la portada: desde la
// portada, se entra primero ahí. Devuelve la misma ventana para poder encadenarlo.
// La tarjeta de la portada gira antes de navegar; `homeTransition = "done"` es la
// marca con la que la propia portada se salta ese giro, y aquí se usa para no esperarlo.
function pulsaPuerta(d, accion) { const b = d.querySelector(`[data-action="${accion}"]`); if (!b) return; b.dataset.homeTransition = "done"; b.click(); }
function irAJugar(w) { const d = w.document; if (!d.querySelector('[data-block]')) { w.CONTINUUM.ModeHubs.open('hub-solo'); if (!d.querySelector('[data-block]')) d.querySelector('[data-inline-route]')?.click(); } w.sessionStorage.removeItem('continuum-entry-route'); return w; }
function irAInicio(w) { w.sessionStorage.removeItem('continuum-entry-route'); w.CONTINUUM.localNavigate('home'); w.CONTINUUM.ModeHubs.refreshHome(); return w; }



function boot(almacen = {}) {
  return arrancarJuego({ todas: true, almacen, antes: w => { if (DESFASE) w.Date = relojDesfasado(w.Date); } });
}
const click = (w, sel) => {
  const el = w.document.querySelector(sel);
  if (!el) throw new Error(`no existe ${sel}`);
  el.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
};
const existe = (w, sel) => !!w.document.querySelector(sel);
const texto = w => w.document.body.textContent;
const colocaHistoriaBien = w => {
  const estado = JSON.parse(w.localStorage.getItem("hilo-solo-history-v1"));
  const cards = new Map([...w.HISTORY_CARDS].map(card => [card.id, card]));
  const at = w.CONTINUUM.correctIndex("history", estado.timeline.map(id => cards.get(id)), cards.get(estado.current));
  click(w, `[data-action="solo-place"][data-index="${at}"]`);
};

// El solitario, como cualquier otro formato, se elige ahora desde el menú de un mazo
// concreto (`playMenu`), al que se llega desplegando su bloque en la portada.
const abreMazo = (w, block, mode) => { click(irAJugar(w), `[data-block="${block}"]`); click(w, `[data-mode="${mode}"]`); };

console.log("\nPráctica sin efectos sobre la partida pendiente");
{
  const w = boot();
  abreMazo(w, "historia", "history");
  click(w, '[data-action="start-free"]');
  const key = "hilo-solo-history-v1", anterior = w.localStorage.getItem(key);
  const perfil = w.localStorage.getItem("hilo-perfil-v1");
  w.CONTINUUM.firstPractice();
  ok("la práctica entra directamente y no consume vidas", !existe(w, ".solo-lives") && /Práctica/.test(texto(w)));
  for (let i=0; i<3; i++) {
    click(w, '[data-action="solo-place"]');
    click(w, '[data-action="confirm-place"]');
    click(w, '[data-action="solo-next"]');
  }
  ok("se completa en tres jugadas y ofrece empezar una ronda", /Práctica terminada/.test(texto(w)) && existe(w, '[data-action="solo"]'));
  click(w, '[data-action="solo"]');
  click(w, '[data-action="start-marathon"]');
  ok("la maratón no sustituye la ronda sin avisar", existe(w, '[data-ask-stay]'));
  click(w, '[data-ask-stay]');
  ok("no se ha sustituido la ronda ni se ha tocado el perfil", !!anterior && anterior === w.localStorage.getItem(key) && perfil === w.localStorage.getItem("hilo-perfil-v1"));
  w.close();
}
console.log("\nConfirmar antes de colocar");
{
  const w = boot();
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  const huecos = w.document.querySelectorAll('[data-action="solo-place"]');
  ok("la carta en juego se muestra con el valor oculto", /oculta/i.test(texto(w)));
  huecos[0].dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  ok("tocar un hueco todavía no coloca la carta", !existe(w, ".modal"));
  ok("aparece la confirmación", existe(w, '[data-action="confirm-place"]'));
  click(w, '[data-action="cancel-place"]');
  ok("cancelar deja la partida como estaba", !existe(w, '[data-action="confirm-place"]') && !existe(w, ".modal"));
  click(w, '[data-action="solo-place"]');
  click(w, '[data-action="confirm-place"]');
  ok("al confirmar se revela la carta", existe(w, ".modal") && !!w.document.querySelector(".modal .year"));
}

console.log("\nRonda de 10 cartas");
{
  const w = boot();
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  ok("la pantalla ofrece la ronda y la maratón", existe(w, '[data-action="start-free"]') && existe(w, '[data-action="start-marathon"]'));
  click(w, '[data-action="start-free"]');
  const cards = new Map([...w.HISTORY_CARDS].map(c => [c.id, c]));
  {
    const estado = JSON.parse(w.localStorage.getItem("hilo-solo-history-v1"));
    ok("la ronda son 10 cartas por colocar", estado.total === 10 && estado.deck.length + 1 === 10);
    ok("el marcador dice 10 por colocar", /10\s*por colocar/.test(w.document.querySelector(".deck-count").textContent.replace(/\s+/g, " ")));
    ok("el resto del mazo queda en reserva para las cartas automáticas", Array.isArray(estado.reserve) && estado.reserve.length > 0 && !estado.reserve.includes(estado.current) && !estado.deck.some(id => estado.reserve.includes(id)));
    // De la más holgada a la más apretada: la distancia (en posiciones del mazo ordenado) de
    // cada carta a lo que ya había en la línea no crece a lo largo de la ronda.
    const orden = [...w.HISTORY_CARDS].sort((a, b) => a.year - b.year).map(c => c.id);
    const rango = id => orden.indexOf(id);
    const linea = [rango(estado.timeline[0])];
    const distancias = [estado.current, ...estado.deck].map(id => { const d = Math.min(...linea.map(l => Math.abs(l - rango(id)))); linea.push(rango(id)); return d; });
    ok("las cartas van de la más lejana a la más apretada", distancias.every((d, i) => i === 0 || d <= distancias[i - 1]));
  }
  let vueltas = 0;
  while (!/Se acabaron las vidas|Ronda superada/.test(texto(w)) && vueltas++ < 400) {
    const estado = JSON.parse(w.localStorage.getItem("hilo-solo-history-v1"));
    const años = estado.timeline.map(id => cards.get(id).year);
    let index = años.findIndex(y => y > cards.get(estado.current).year);
    if (index < 0) index = años.length;
    if (vueltas % 3 === 0) index = index === 0 ? años.length : 0; // fallo a propósito
    w.document.querySelectorAll('[data-action="solo-place"]')[index].dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
    click(w, '[data-action="confirm-place"]');
    const vidas = JSON.parse(w.localStorage.getItem("hilo-solo-history-v1")).lives;
    if (vidas === 0) ok("la partida se acaba al perder las tres vidas", true);
    click(w, '[data-action="solo-next"]');
  }
  ok("con un fallo de cada tres, la ronda acaba por vidas", /Se acabaron las vidas/.test(texto(w)) && !/Ronda superada/.test(texto(w)));
  const marcas = JSON.parse(w.localStorage.getItem("hilo-retos-v1"));
  ok("se guardan los aciertos de la ronda, sin estrellas", marcas?.history?.rondas?.easy?.hits > 0 && marcas.history.rondas.easy.stars === 0);
  ok("la maratón no hereda esa marca", !marcas.history.best);
  ok("el final distingue intentadas y pendientes", /6 de 9 intentos. Cartas pendientes: 1/.test(texto(w)));
  ok("se ofrece cambiar de mazo desde los resultados", existe(w, '[data-action="change-solo-deck"]'));
  click(w, '[data-action="again-solo"]');
  const otra = JSON.parse(w.localStorage.getItem("hilo-solo-history-v1"));
  ok("otra partida repite formato y dificultad", otra.kind === "free" && otra.difficulty === "easy" && !otra.played);
  w.close();
}

console.log("\nRonda superada: las vidas que quedan son estrellas");
{
  const w = boot();
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  const cards = new Map([...w.HISTORY_CARDS].map(c => [c.id, c]));
  let vueltas = 0;
  while (!/Se acabaron las vidas|Ronda superada/.test(texto(w)) && vueltas++ < 40) {
    const estado = JSON.parse(w.localStorage.getItem("hilo-solo-history-v1"));
    const años = estado.timeline.map(id => cards.get(id).year);
    let index = años.findIndex(y => y > cards.get(estado.current).year);
    if (index < 0) index = años.length;
    if (vueltas === 5) index = index === 0 ? años.length : 0; // un solo fallo
    w.document.querySelectorAll('[data-action="solo-place"]')[index].dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
    click(w, '[data-action="confirm-place"]');
    click(w, '[data-action="solo-next"]');
  }
  ok("con un solo fallo la ronda se supera", /Ronda superada/.test(texto(w)) && vueltas === 10);
  ok("y vale dos estrellas", /★★☆/.test(texto(w)));
  const marcas = JSON.parse(w.localStorage.getItem("hilo-retos-v1"));
  ok("la mejor ronda guarda dos estrellas y 9 aciertos", marcas.history.rondas.easy.stars === 2 && marcas.history.rondas.easy.hits === 9);
  click(w, '[data-action="solo"]');
  ok("la pantalla del mazo enseña la mejor ronda", /Mejor ronda en Fácil: ★★☆/.test(texto(w)));
  ok("y cuántas cartas del mazo se dominan ya", /Dominadas 9 de \d+ hechos/.test(texto(w)));
  // La ronda siguiente prefiere las cartas que aún no están en el álbum.
  click(w, '[data-action="start-free"]');
  const vistas = w.CONTINUUM.Progreso.seenCards();
  const estado = JSON.parse(w.localStorage.getItem("hilo-solo-history-v1"));
  ok("la ronda siguiente no repite cartas ya dominadas", [...estado.timeline, estado.current, ...estado.deck].every(id => !vistas.has(id)));
  // Y la fila del mazo, en la galería, enseña el progreso y la mejor ronda.
  irAInicio(w); irAJugar(w);
  if (!existe(w, '[data-mode="history"]')) click(w, '[data-block="historia"]');
  const fila = w.document.querySelector('[data-mode="history"] .game-progress')?.textContent || "";
  ok("la fila del mazo enseña su progreso y su mejor ronda", /Dominadas 9 de/.test(fila) && /★★☆/.test(fila));
}

console.log("\nAtajos del hub de Jugar solo");
{
  const w = boot();
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  colocaHistoriaBien(w); click(w, '[data-action="confirm-place"]'); click(w, '[data-action="solo-next"]');
  irAInicio(w); w.CONTINUUM.ModeHubs.open('hub-solo');
  const atajo = w.document.querySelector('[data-action="solo-open-deck"][data-resume="true"]');
  ok("una ronda a medias se ofrece desde el hub, antes de la lista", !!atajo && /Continuar Historia de España/.test(atajo.textContent) && /carta 2 de 10/.test(atajo.textContent));
  ok("el atajo no se confunde con un mazo de la galería", !w.document.querySelector('.solo-shortcuts [data-mode]'));
  atajo.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  ok("y continúa la ronda donde estaba", w.document.getElementById("app").dataset.screen === "solo" && JSON.parse(w.localStorage.getItem("hilo-solo-history-v1")).played === 1);
}

console.log("\nMaratón: el mazo entero");
{
  const w = boot();
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-marathon"]');
  const estado = JSON.parse(w.localStorage.getItem("hilo-solo-history-v1"));
  ok("la maratón reparte el mazo entero", estado.kind === "marathon" && estado.total === null && estado.deck.length > 100 && !estado.reserve);
  ok("y se llama así en la mesa", /Maratón · Fácil/.test(texto(w)));
}

// El reto diario es uno para todo el mundo y se entra desde la portada: cada día sale
// un mazo, sorteado con la fecha, y de él las mismas cartas en todos los móviles.
const DIARIO = "continuum-reto-diario-partida-v2";
const estadoDiario = w => JSON.parse(w.localStorage.getItem(DIARIO));
const retoDiario = w => JSON.parse(w.localStorage.getItem("hilo-retos-v1") || "{}").retoDiario;
const colocaDiarioBien = w => {
  const estado = estadoDiario(w);
  const cards = new Map(w.CONTINUUM.cards(estado.mode).map(card => [card.id, card]));
  const at = w.CONTINUUM.correctIndex(estado.mode, estado.timeline.map(id => cards.get(id)), cards.get(estado.current));
  click(w, `[data-action="solo-place"][data-index="${at}"]`);
};
// Tocar el reto abre su presentación (el mazo del día se desvela ahí) y «Jugar» lo
// empieza. Un reto ya empezado se retoma directamente, sin presentación.
const empiezaDiario = w => {
  click(w, '[data-action="daily-start"]');
  if (existe(w, '[data-action="daily-play"]')) click(w, '[data-action="daily-play"]');
};
const juegaDiarioEntero = w => {
  let vueltas = 0;
  while (!/Reto completado|Se acabaron las vidas/.test(texto(w)) && vueltas++ < 60) {
    colocaDiarioBien(w);
    click(w, '[data-action="confirm-place"]');
    click(w, '[data-action="solo-next"]');
  }
};

console.log("\nReto diario sin vidas");
{
  const w = boot();
  empiezaDiario(w);
  ok("el reto diario no enseña vidas", !existe(w, ".solo-lives") && !/vidas?\b/.test(w.document.querySelector("h1.solo-lectores").textContent));
  let vueltas = 0, fallos = 0;
  while (!/Reto completado|Se acabaron las vidas/.test(texto(w)) && vueltas++ < 60) {
    const estado = estadoDiario(w);
    const cards = new Map(w.CONTINUUM.cards(estado.mode).map(card => [card.id, card]));
    const bien = w.CONTINUUM.correctIndex(estado.mode, estado.timeline.map(id => cards.get(id)), cards.get(estado.current));
    // Se falla a propósito cinco de las diez cartas, más de las tres vidas de una partida libre.
    const fallar = fallos < 5 && vueltas % 2 === 0;
    if (fallar) fallos++;
    click(w, `[data-action="solo-place"][data-index="${fallar ? (bien === 0 ? 1 : 0) : bien}"]`);
    click(w, '[data-action="confirm-place"]');
    click(w, '[data-action="solo-next"]');
  }
  ok("con cinco fallos el reto se completa entero", /Reto completado/.test(texto(w)) && !/Se acabaron las vidas/.test(texto(w)));
  ok("el resultado es 5 de 10", /5<\/strong> de 10|5 de 10/.test(w.document.getElementById("app").innerHTML));
  ok("se guardan los 5 aciertos", Object.values(retoDiario(w).days)[0].hits === 5);
}

console.log("\nLa carta fallada acaba en la línea");
{
  const w = boot();
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  const libre = () => JSON.parse(w.localStorage.getItem("hilo-solo-history-v1"));
  const antes = libre();
  const cards = new Map(w.CONTINUUM.cards("history").map(card => [card.id, card]));
  const bien = w.CONTINUUM.correctIndex("history", antes.timeline.map(id => cards.get(id)), cards.get(antes.current));
  click(w, `[data-action="solo-place"][data-index="${bien === 0 ? 1 : 0}"]`);
  click(w, '[data-action="confirm-place"]');
  ok("al fallar, la carta aún no está en la línea", libre().timeline.length === antes.timeline.length && !libre().timeline.includes(antes.current));
  ok("el aviso dice que pasará a su lugar", /pasa a su lugar correcto/.test(texto(w)));
  click(w, '[data-action="solo-next"]');
  const despues = libre();
  ok("al continuar, la carta fallada entra en la línea", despues.timeline.includes(antes.current) && despues.timeline.length === antes.timeline.length + 1);
  ok("y queda en su sitio correcto", despues.timeline.indexOf(antes.current) === bien);
  ok("sigue costando una vida y no suma acierto", despues.lives === antes.lives - 1 && despues.hits === 0);
  ok("la carta en juego es otra", despues.current !== antes.current && !despues.timeline.includes(despues.current));
  const ids = despues.timeline.map(id => cards.get(id).year);
  ok("la línea sigue ordenada", ids.every((year, i) => i === 0 || year >= ids[i - 1]));
}

console.log("\nSalir sin guardar no deja rastro; guardar y salir sí cuenta");
{
  const w = boot();
  const perfil = () => JSON.parse(w.localStorage.getItem("hilo-perfil-v1") || "{}").totals?.cards || 0;
  const juegaUna = () => {
    const estado = JSON.parse(w.localStorage.getItem("hilo-solo-history-v1"));
    const cards = new Map(w.CONTINUUM.cards("history").map(card => [card.id, card]));
    const bien = w.CONTINUUM.correctIndex("history", estado.timeline.map(id => cards.get(id)), cards.get(estado.current));
    click(w, `[data-action="solo-place"][data-index="${bien}"]`);
    click(w, '[data-action="confirm-place"]');
    click(w, '[data-action="solo-next"]');
  };
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  const antes = perfil();
  click(w, '[data-action="start-free"]');
  juegaUna(); juegaUna();
  ok("durante la partida, las cartas se apuntan en ella y no en el perfil", perfil() === antes && JSON.parse(w.localStorage.getItem("hilo-solo-history-v1")).pendientes.length === 2);
  click(w, '[data-action="ui-back"]');
  click(w, '[data-exit-discard]');
  ok("descartar no suma aciertos y conserva las dos láminas", perfil() === antes && w.CONTINUUM.Progreso.seenCards().size === 2);
  click(w, '[data-action="start-free"]');
  juegaUna();
  click(w, '[data-action="ui-back"]');
  click(w, '[data-exit-confirm]');
  ok("guardar y salir sí lo suma", perfil() === antes + 1);
  click(w, '[data-action="resume-solo"]');
  juegaUna();
  click(w, '[data-action="ui-back"]');
  click(w, '[data-exit-discard]');
  ok("descartar después solo pierde lo jugado desde el último guardado", perfil() === antes + 1);
}

console.log("\nReto diario");
{
  const uno = boot();
  abreMazo(uno, "historia", "history");
  (uno.CONTINUUM||uno.defaultView.CONTINUUM).openDeckAs('collections');
  click(uno, '[data-action="start-free"]');
  const libreAntes = uno.localStorage.getItem("hilo-solo-history-v1");
  click(uno, '[data-action="ui-back"]');
  click(uno, '[data-exit-confirm]');
  click(uno, '[data-action="home-top"]');
  ok("la portada ofrece el reto del día", existe(uno, '[data-action="daily-start"]'));
  empiezaDiario(uno);
  ok("empezar el reto no pisa la partida libre a medias", uno.localStorage.getItem("hilo-solo-history-v1") === libreAntes);
  const otro = boot();
  empiezaDiario(otro);
  const a = estadoDiario(uno), b = estadoDiario(otro);
  ok("dos móviles juegan hoy el mismo mazo", a.mode === b.mode);
  ok("y reciben las mismas cartas", JSON.stringify([a.current, ...a.deck, ...a.timeline]) === JSON.stringify([b.current, ...b.deck, ...b.timeline]));
  ok("el mazo sale del bote de gratuitos", uno.CONTINUUM.Cartera.diarios().includes(a.mode));
  ok("la portada no desvela el mazo de hoy", (() => { const w = boot(); const puerta = w.document.querySelector(".home-door-daily"); return puerta.querySelector("b").textContent === "Reto diario" && !puerta.textContent.includes(w.CONTINUUM.mode(a.mode).name); })());
  ok("el reto reparte 10 cartas por colocar", a.total === 10 && a.deck.length + 1 === 10);

  // Terminar el reto de hoy y comprobar que no se puede repetir.
  const w = otro;
  juegaDiarioEntero(w);
  ok("jugando bien se completa el reto entero", /Reto completado/.test(texto(w)));
  const marcas = retoDiario(w);
  ok("cuenta un día de racha", marcas.streak === 1);
  ok("guarda el resultado del día", Object.values(marcas.days)[0].hits === 10);
  click(w, '[data-action="home"]');
  ok("el reto no se puede repetir el mismo día", /10 de 10/.test(w.document.querySelector(".home-door-daily").textContent) && !existe(w, '[data-action="daily-start"]'));
  ok("una vez jugado, la portada dice qué mazo era", w.document.querySelector(".home-door-daily").textContent.includes(w.CONTINUUM.mode(a.mode).name));
  ok("y la portada ofrece compartir el resultado", existe(w, '[data-action="share-daily-home"]'));
}

console.log("\nPresentación del reto");
{
  const w = boot();
  click(w, '[data-action="daily-start"]');
  ok("tocar el reto abre su presentación, no la partida", w.document.getElementById("app").dataset.screen === "daily-intro" && !estadoDiario(w));
  ok("la presentación ofrece el botón para jugar", existe(w, '[data-action="daily-play"]'));
  click(w, '[data-action="daily-play"]');
  ok("«Jugar» empieza el reto", w.document.getElementById("app").dataset.screen === "solo" && estadoDiario(w)?.kind === "daily");
  click(w, '[data-action="ui-back"]');
  click(w, '[data-exit-confirm]');
  click(w, '[data-action="daily-start"]');
  ok("un reto empezado se retoma sin volver a presentarlo", w.document.getElementById("app").dataset.screen === "solo");
}

console.log("\nRacha de días");
{
  const ayer = new Date();
  ayer.setDate(ayer.getDate() - 1);
  const marcas = { retoDiario: { best: 3, streak: 4, lastDay: ayer.toLocaleDateString("sv-SE"), days: {} } };
  const w = boot({ "hilo-retos-v1": JSON.stringify(marcas) });
  ok("la portada muestra la racha", /4 días seguidos/.test(w.document.querySelector(".home-door-daily").textContent));
  empiezaDiario(w);
  juegaDiarioEntero(w);
  ok("jugar ayer y hoy encadena la racha", retoDiario(w).streak === 5);
}

console.log("\nLas rachas del antiguo reto por mazo empiezan de cero");
{
  const ayer = new Date();
  ayer.setDate(ayer.getDate() - 1);
  const dia = ayer.toLocaleDateString("sv-SE");
  const marcas = { history: { best: 7, streak: 9, lastDay: dia, days: { [dia]: { hits: 10, total: 15 } } } };
  const w = boot({ "hilo-retos-v1": JSON.stringify(marcas) });
  const tras = JSON.parse(w.localStorage.getItem("hilo-retos-v1"));
  ok("la racha y los días del mazo se borran", tras.history.streak === undefined && tras.history.days === undefined);
  ok("la mejor marca de la partida libre se conserva", tras.history.best === 7);
  ok("el reto nuevo empieza sin racha", tras.retoDiario.streak === 0 && !w.document.querySelector(".home-door-daily .home-daily-streak"));
}

console.log("\nReto diario que cruza la medianoche");
{
  const w = boot();
  empiezaDiario(w);
  const diaInicio = estadoDiario(w).day;
  // El reloj avanza un día a mitad de partida, como si se terminara pasada la
  // medianoche: la partida ya había empezado con la fecha de antes.
  const RealDate = w.Date;
  class DateManana extends RealDate {
    constructor(...args) {
      if (args.length) super(...args);
      else super(RealDate.now() + 24 * 60 * 60 * 1000);
    }
    static now() { return RealDate.now() + 24 * 60 * 60 * 1000; }
  }
  w.Date = DateManana;
  juegaDiarioEntero(w);
  ok("el reto se completa aunque el reloj haya cambiado de día", /Reto completado/.test(texto(w)));
  const marcas = retoDiario(w);
  ok("convalida en el día en que se empezó, no en el que se terminó", Object.keys(marcas.days).includes(diaInicio));
  ok("cuenta como un día de racha", marcas.streak === 1);
}

console.log("\nEl reto diario no se puede descartar");
{
  const w = boot();
  empiezaDiario(w);
  colocaDiarioBien(w);
  click(w, '[data-action="confirm-place"]');
  click(w, '[data-action="solo-next"]');
  ok("hay progreso a medio reto", estadoDiario(w).hits > 0);
  click(w, '[data-action="solo-options"]');
  ok("el menú no ofrece salir sin guardar", !existe(w, '[data-action="abandon-solo"]'));
  ok("el reto diario no anuncia vidas que no se gastan", !/Cada fallo cuesta una vida/.test(texto(w)));
  ok("pero sí guardar y salir", existe(w, '[data-action="solo-menu"]'));
  click(w, '[data-action="close-menu"]');
}

console.log("\nSalir guardando y continuar el reto");
{
  const w = boot();
  empiezaDiario(w);
  colocaDiarioBien(w);
  click(w, '[data-action="confirm-place"]');
  click(w, '[data-action="solo-next"]');
  click(w, '[data-action="ui-back"]');
  ok("el diálogo de salir no ofrece salir sin guardar", !existe(w, '[data-exit-discard]'));
  click(w, '[data-exit-confirm]');
  ok("guardar y salir vuelve a la portada", w.document.getElementById("app").dataset.screen === "home");
  ok("la portada ofrece continuar el reto", /Continuar el reto/.test(w.document.querySelector(".home-door-daily").textContent));
  const antes = estadoDiario(w).hits;
  empiezaDiario(w);
  ok("continuar recupera los aciertos", estadoDiario(w).hits === antes && antes > 0);
  ok("y no se ha vuelto a empezar de cero", !!w.localStorage.getItem(DIARIO));
}

console.log("\nBloque de geografía");
{
  const w = boot();
  click(irAJugar(w), '[data-block="geografia"]');
  // La carátula grande se instala tras precargar y decodificar la imagen, para
  // evitar un destello al desplegar el bloque.
  await new Promise(resolve => setTimeout(resolve, 0));
  ok("elegir el bloque selecciona su primer juego", /71 países/.test(texto(w)));
  ok("el bloque lista sus cuatro juegos", w.document.querySelectorAll(".game-row").length === 4);
  ok("los cuatro juegos del bloque aparecen por su nombre",
     /Superficie de países/.test(texto(w)) && /Población de países/.test(texto(w))
     && /Idiomas por hablantes nativos/.test(texto(w)) && /Distancias entre ciudades/.test(texto(w)));
  ok("la galería ofrece los seis bloques", w.document.querySelectorAll(".gallery-panel[data-block]").length === 6);
  const portada = w.document.querySelector(".gallery-panel.active").outerHTML;
  // Las tres carátulas están siempre, pero solo la desplegada pide el tamaño grande.
  ok("la carátula desplegada es la de geografía, no otra",
    /hero-geography-700\.webp/.test(portada) && !/hero-(entertainment|science|nature|history)-700/.test(portada));
  ok("el rótulo es el del bloque de geografía", /Geografía/.test(portada) && !/Entretenimiento|Naturaleza|Ciencia|Historia/.test(portada));
  ok("el juego aparece listado bajo la carátula", /Superficie de países/.test(w.document.querySelector(".games").textContent));
  click(w, '[data-mode="population"]');
  ok("cambiar de juego dentro del bloque cambia el mazo", /Población de países/.test(w.document.querySelector(".solo-intro .solo-title")?.textContent || ""));
  click(w, '[data-action="back-menu"]');
  if (!existe(w, '[data-mode="countries"]')) { click(irAJugar(w), '[data-block="geografia"]'); }
  click(w, '[data-mode="countries"]');
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  ok("la carta oculta la superficie, no la fecha", /superficie oculta/i.test(texto(w)));
  const estado = JSON.parse(w.localStorage.getItem("hilo-solo-countries-v1"));
  const cards = new Map(w.COUNTRY_CARDS.map(c => [c.id, c]));
  // La línea va de menor a mayor: un país más grande que el de la línea va DESPUÉS.
  const enLinea = cards.get(estado.timeline[0]);
  const enMano = cards.get(estado.current);
  const correcto = enMano.value > enLinea.value ? 1 : 0;
  w.document.querySelectorAll('[data-action="solo-place"]')[correcto].dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  click(w, '[data-action="confirm-place"]');
  ok("ordena de menor a mayor superficie", /Bien colocado/.test(w.document.querySelector(".modal").textContent));
  ok("la superficie se muestra en km²", /km²/.test(w.document.querySelector(".modal").textContent));
}

console.log("\nSan Marino y Suiza, de menor a mayor");
{
  const dia = new Date().toLocaleDateString("sv-SE");
  const estado = { kind: "free", mode: "countries", day: dia, deck: [2001], timeline: [2040], current: 2056, lives: 3, hits: 0, played: 0, total: null, finished: false };
  const resultado = hueco => {
    const w = boot({ "hilo-selected-mode-v1": "countries", "hilo-solo-countries-v1": JSON.stringify(estado) });
    abreMazo(w, "geografia", "countries");
    (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
    click(w, '[data-action="resume-solo"]');
    w.document.querySelectorAll('[data-action="solo-place"]')[hueco].dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
    click(w, '[data-action="confirm-place"]');
    return /Bien colocado/.test(w.document.querySelector(".modal").textContent);
  };
  ok("San Marino (61 km²) va ANTES que Suiza (41.291 km²)", resultado(0));
  ok("y colocarlo después es un fallo", !resultado(1));
}

// El mapa de la línea: una tira de paradas para recorrer una línea que en un móvil no
// cabe ni de lejos. No coloca nada, solo lleva la vista.
console.log("\nEl mapa de la línea");
{
  const dia = new Date().toLocaleDateString("sv-SE");
  const conLinea = ids => {
    const estado = { kind: "free", mode: "history", day: dia, deck: [], timeline: ids, current: 100, lives: 3, hits: 0, played: 0, total: null, finished: false };
    const w = boot({ "hilo-solo-history-v1": JSON.stringify(estado) });
    abreMazo(w, "historia", "history");
    (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
    click(w, '[data-action="resume-solo"]');
    return w;
  };

  const corta = conLinea([1, 2, 3, 4]);
  ok("el zoom está disponible también en líneas cortas", existe(corta, ".timeline-zoom"));

  const w = conLinea([1, 2, 3, 4, 5, 6, 7, 8]);
  ok("el minimapa se sustituye por zoom sobre las cartas reales", !existe(w, '.map-stop') && existe(w, '.timeline-zoom'));
  click(w, '[data-timeline-zoom="out"]');
  click(w, '[data-timeline-zoom="out"]');
  click(w, '[data-timeline-zoom="out"]');
  ok("se puede alejar hasta el 80%", w.document.querySelector('.timeline-zoom output').textContent === '80%');
  ok("alejar conserva las ocho cartas", w.document.querySelectorAll('.timeline .timeline-card').length === 8);
  click(w, '[data-action="solo-place"][data-index="8"]');
  ok("confirmar en el extremo vuelve a tamaño legible", w.document.querySelector('.timeline-zoom output').textContent === '100%' && w.document.querySelector('.slot-confirm').dataset.index === '8');
  click(w, '[data-action="cancel-place"]');
  click(w, '[data-timeline-zoom="out"]');
  const zoom = w.document.querySelector('[data-timeline-range]'); zoom.value = '1';
  zoom.dispatchEvent(new w.Event('input', {bubbles:true}));
  ok("tamaño normal restaura el 100%", w.document.querySelector('.timeline-zoom output').textContent === '100%');
}

// De Normal en adelante el tablero coloca cartas por su cuenta. Antes aparecían ya
// puestas y solo lo contaba un aviso de texto; ahora se ven llegar desde el centro hasta
// su sitio, que es lo que permite entender qué ha cambiado en la línea.
console.log("\nLas cartas que coloca el tablero se ven llegar");
{
  const w = boot({ "continuum-difficulty-v1": "normal" });
  const animaciones = [];
  // jsdom no maquetiza: sin una caja con medidas, no hay recorrido que calcular.
  w.Element.prototype.getBoundingClientRect = function () {
    return { left: 40, top: 60, width: 150, height: 220, right: 190, bottom: 280, x: 40, y: 60 };
  };
  w.Element.prototype.animate = function (frames, timing) {
    animaciones.push({ elemento: this, frames, timing });
    return { finished: new Promise(() => {}), cancel() {} };
  };
  const llegadas = () => animaciones.filter(a => a.elemento.classList?.contains("timeline-card") && /translate3d\([^,]+,\s*-/.test(a.frames[0].transform));
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  colocaHistoriaBien(w);
  click(w, '[data-action="confirm-place"]');
  ok("en Normal el tablero coloca una carta por turno", /el tablero se complica/.test(texto(w)) === false);
  click(w, '[data-action="solo-next"]');
  await new Promise(resolve => w.setTimeout(resolve, 1050));
  const vistas = llegadas();
  ok(`la carta automática se anima al llegar (${vistas.length})`, vistas.length === 1);
  ok("entra desde el centro de la pantalla y acaba en su sitio",
    /translate3d/.test(vistas[0].frames[0].transform) && vistas[0].frames.at(-1).transform === "none");
  ok("empieza invisible, para no verse dos veces", vistas[0].frames[0].opacity === 0 && vistas[0].timing.fill === "backwards");
  ok("la línea la ha incorporado de verdad, no solo en la animación", /el tablero se complica/.test(texto(w)));
  click(w, '[data-action="solo-place"]');
  ok("repintar al elegir hueco no la vuelve a repartir", llegadas().length === 1);
  w.close();
}
{
  // En Difícil son dos, y cada una cae en un punto distinto de la línea: llegan de una en
  // una y la vista va con cada una, o la segunda se colocaría fuera de la pantalla.
  const w = boot({ "continuum-difficulty-v1": "hard" });
  const animaciones = [];
  const seguidas = [];
  w.Element.prototype.getBoundingClientRect = function () {
    return { left: 40, top: 60, width: 150, height: 220, right: 190, bottom: 280, x: 40, y: 60 };
  };
  w.Element.prototype.animate = function (frames, timing) {
    if (this.classList?.contains("timeline-card") && /translate3d\([^,]+,\s*-/.test(frames[0].transform)) animaciones.push({ elemento: this, frames, timing });
    return { finished: new Promise(() => {}), cancel() {} };
  };
  // La vista se mueve escribiendo en el desplazamiento de la tira. Se anota en el
  // prototipo y no en el elemento: cada repintado trae una tira nueva.
  Object.defineProperty(w.HTMLElement.prototype, "scrollLeft", {
    configurable: true,
    get() { return 0; },
    set(valor) { if (this.classList?.contains("timeline-wrap")) seguidas.push(valor); }
  });
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  colocaHistoriaBien(w);
  click(w, '[data-action="confirm-place"]');
  click(w, '[data-action="solo-next"]');
  await new Promise(resolve => w.setTimeout(resolve, 1050));
  ok("la primera llega sola, no las dos a la vez", animaciones.length === 1);
  const segunda = w.document.querySelectorAll(".timeline-card")[1];
  ok("la que espera su turno no está puesta todavía", [...w.document.querySelectorAll(".timeline-card")].some(c => c.style.visibility === "hidden"));
  ok("y la vista ya se ha movido hasta la primera", seguidas.length >= 1);
  // Tras el segundo extra solicitado antes de que actúe la IA, la segunda carta
  // empieza su llegada algo después de los dos segundos desde «Siguiente carta».
  await new Promise(resolve => w.setTimeout(resolve, 1100));
  ok("la segunda llega después, con la vista detrás", animaciones.length === 2 && seguidas.length >= 2);
  ok("y ninguna se queda escondida al terminar", ![...w.document.querySelectorAll(".timeline-card")].some(c => c.style.visibility === "hidden"));
  w.close();
}
{
  // Con movimiento reducido la carta sigue apareciendo: lo que no hay es recorrido.
  const w = boot({ "continuum-difficulty-v1": "normal" });
  const animaciones = [];
  w.matchMedia = () => ({ matches: true });
  w.Element.prototype.getBoundingClientRect = function () {
    return { left: 40, top: 60, width: 150, height: 220, right: 190, bottom: 280, x: 40, y: 60 };
  };
  w.Element.prototype.animate = function (frames) { if (/translate3d\([^,]+,\s*-/.test(frames[0].transform)) animaciones.push(this); return { finished: new Promise(() => {}), cancel() {} }; };
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  colocaHistoriaBien(w);
  click(w, '[data-action="confirm-place"]');
  click(w, '[data-action="solo-next"]');
  await new Promise(resolve => w.setTimeout(resolve, 1050));
  ok("con movimiento reducido no se anima nada", !animaciones.some(el => el.classList?.contains("timeline-card")));
  ok("y la carta automática está igualmente en la línea", /el tablero se complica/.test(texto(w)));
  w.close();
}
{
  // En Fácil no hay cartas automáticas, así que tampoco hay nada que ver llegar.
  const w = boot({ "continuum-difficulty-v1": "easy" });
  const animaciones = [];
  w.Element.prototype.animate = function (frames) { if (/translate3d\([^,]+,\s*-/.test(frames[0].transform)) animaciones.push(this); return { finished: new Promise(() => {}), cancel() {} }; };
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  colocaHistoriaBien(w);
  click(w, '[data-action="confirm-place"]');
  click(w, '[data-action="solo-next"]');
  await new Promise(resolve => w.setTimeout(resolve, 1050));
  ok("en Fácil no llega ninguna carta automática", !animaciones.some(el => el.classList?.contains("timeline-card")) && !/el tablero se complica/.test(texto(w)));
  w.close();
}

// Como el resto de formatos, una ronda no reparte dos cartas con el mismo valor, ni en sus
// diez cartas ni en la reserva de las que coloca el tablero. Videojuegos y Longevidad tienen
// muchos valores repetidos: sin el filtro, dos de cada tres rondas llevaban alguno.
console.log("\nUna ronda no lleva dos cartas con el mismo valor");
{
  const w = boot({ "continuum-difficulty-v1": "normal" });
  const CTw = w.CONTINUUM;
  for (const modo of ["videogames", "lifespan"]) {
    const porId = new Map(CTw.cards(modo).map(c => [c.id, c]));
    const valor = id => CTw.sortValue(modo, porId.get(id));
    let repetidas = 0;
    for (let i = 0; i < 200; i++) {
      const ronda = CTw.repartoRonda(modo, CTw.cards(modo).map(c => c.id)).map(valor);
      if (new Set(ronda).size !== ronda.length) repetidas++;
    }
    ok(`${modo}: ninguna de 200 rondas repite valor`, repetidas === 0);
  }
  abreMazo(w, "cine", "videogames");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  const estado = JSON.parse(w.localStorage.getItem("hilo-solo-videogames-v1"));
  const porId = new Map(CTw.cards("videogames").map(c => [c.id, c]));
  const valores = [...estado.timeline, estado.current, ...estado.deck, ...estado.reserve].map(id => CTw.sortValue("videogames", porId.get(id)));
  ok("la reserva tampoco repite ningún valor de la ronda ni entre sí", new Set(valores).size === valores.length);
  w.close();
}

// Salir por el menú es una pausa pedida: la carta abierta estrena plazo al volver. Solo
// cerrar la aplicación sin más la da por fallada (eso lo cubre tests/duelo.mjs).
console.log("\n«Guardar y salir» con reloj no cuesta una vida");
{
  const w = boot({ "continuum-difficulty-v1": "normal" });
  const ahora = w.Date.now.bind(w.Date);
  let desfase = 0;
  w.Date.now = () => ahora() + desfase;
  const partida = () => JSON.parse(w.localStorage.getItem("hilo-solo-history-v1"));
  abreMazo(w, "historia", "history");
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('collections');
  click(w, '[data-action="start-free"]');
  ok("en Normal la carta lleva reloj", partida().ms > 0 && Number.isFinite(partida().cartaEmpezadaEn));
  click(w, '[data-action="solo-options"]');
  click(w, '[data-action="solo-menu"]');
  ok("el aviso promete guardar la partida", /quedará guardada/.test(w.document.querySelector("[data-exit-dialog]").textContent));
  click(w, '[data-exit-confirm]');
  desfase = 5 * 60000;
  click(w, '[data-action="resume-solo"]');
  ok("al volver cinco minutos después no se pierde ninguna vida", partida().lives === 3 && partida().played === 0 && !existe(w, ".overlay"));
  ok("y la carta estrena plazo", partida().cartaEmpezadaEn >= ahora() + desfase - 1000 && existe(w, ".reloj-bar"));
  w.close();
}
{
  const clave = "continuum-competition-v1";
  const w = boot({ "continuum-competition-difficulty-v1": "normal" });
  const ahora = w.Date.now.bind(w.Date);
  let desfase = 0;
  w.Date.now = () => ahora() + desfase;
  const competicion = () => JSON.parse(w.localStorage.getItem(clave));
  irAInicio(w); w.CONTINUUM.ModeHubs.open('hub-solo');
  click(w, '[data-action="competition-menu"]');
  click(w, '[data-action="start-competition"]');
  click(w, '[data-action="comp-next-round"]');
  ok("la ronda de competición en Normal lleva reloj", existe(w, ".reloj-bar"));
  click(w, '[data-action="solo-options"]');
  click(w, '[data-action="solo-menu"]');
  click(w, '[data-exit-confirm]');
  ok("se guarda sin hora de inicio", competicion().solo && competicion().solo.cartaEmpezadaEn === null);
  desfase = 5 * 60000;
  irAInicio(w); w.CONTINUUM.ModeHubs.open('hub-solo');
  click(w, '[data-action="competition-menu"]');
  click(w, '[data-action="resume-competition"]');
  click(w, '[data-action="comp-confirm-resume"]');
  ok("al volver a la competición, la carta sigue abierta con plazo nuevo",
    competicion().solo.played === 0 && competicion().solo.cartaEmpezadaEn >= ahora() + desfase - 1000 && existe(w, ".reloj-bar"));
  w.close();
}

console.log(`\n${fail} fallos`);
process.exit(fail ? 1 : 0);
