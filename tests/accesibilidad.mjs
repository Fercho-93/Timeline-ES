import { ok, fail, read } from "./lib/comun.mjs";
import { arrancarJuego } from "./lib/dom.mjs";
// Que la partida se pueda seguir con teclado y con lector de pantalla. Son dos cosas
// distintas y las dos se rompen solas en cuanto alguien añade una pantalla nueva:
//
// - El foco. La aplicación repinta entera en cada acción, así que el foco hay que
//   devolverlo a mano. Si esto falla, tras cada jugada hay que tabular desde el principio.
// - Lo que se anuncia. Colocar una carta no cambia ningún titular, así que si no pasa por
//   la región viva, quien no ve la pantalla no se entera de nada.
//
// Y al final, el contraste de las bandas de época, que es puro dato y no cuesta nada
// comprobar: texto blanco sobre color, mínimo 4,5 a 1.
// Antes de repartir se juega el minijuego de quién empieza: todos dicen la misma cifra.
function jugarQuienEmpieza(w) { const d = w.document; const tap = el => el?.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); for (let i = 0; i < 12 && d.getElementById('starter-guess-input'); i++) { d.getElementById('starter-guess-input').value = '1900'; tap(d.querySelector('[data-action="starter-guess-submit"]')); } tap(d.querySelector('[data-action="starter-start"]')); return w; }

// La colección y la competición viven ahora en «Jugar», no en la portada: desde la
// portada, se entra primero ahí. Devuelve la misma ventana para poder encadenarlo.
// La tarjeta de la portada gira antes de navegar; `homeTransition = "done"` es la
// marca con la que la propia portada se salta ese giro, y aquí se usa para no esperarlo.
function pulsaPuerta(d, accion) { const b = d.querySelector(`[data-action="${accion}"]`); if (!b) return; b.dataset.homeTransition = "done"; b.click(); }
function irAJugar(w) { const d = w.document; if (!d.querySelector('[data-block]')) { w.CONTINUUM.ModeHubs.open('hub-solo'); if (!d.querySelector('[data-block]')) d.querySelector('[data-inline-route]')?.click(); } w.sessionStorage.removeItem('continuum-entry-route'); return w; }
function irAInicio(w) { w.sessionStorage.removeItem('continuum-entry-route'); w.CONTINUUM.localNavigate('home'); w.CONTINUUM.ModeHubs.refreshHome(); return w; }



function boot(mode = null) {
  // jsdom no maquetiza, así que no tiene scrollIntoView; y al pulsar tampoco enfoca, que
  // es lo que hace un navegador de verdad con un botón. Las dos cosas se suplen aquí.
  return arrancarJuego({ url: "https://continuum.test/", almacen: mode ? { "hilo-selected-mode-v1": mode } : {}, antes: w => { w.Element.prototype.scrollIntoView = function () {}; } });
}
const el = (w, sel) => { const nodo = w.document.querySelector(sel); if (!nodo) throw new Error(`no existe ${sel}`); return nodo; };
const click = (w, sel) => {
  const nodo = el(w, sel);
  nodo.focus();
  nodo.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
};
const tecla = (w, key) => w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
const activo = w => w.document.activeElement;
// `announce` espera un poco antes de escribir, para que repetir el mismo texto vuelva a
// anunciarse; hay que darle ese margen.
const respira = () => new Promise(r => setTimeout(r, 80));

function partida(w) {
  click(irAJugar(w), '[data-block="historia"]');
  click(w, '[data-mode="history"]');
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('local');
  click(w, '[data-action="start"]'); jugarQuienEmpieza(w);
  click(w, '[data-action="ready"]');
}

console.log("\nEl foco no se pierde al repintar");
{
  const w = boot();
  partida(w);
  ok("al entrar en la partida el foco va a su titular", activo(w) === el(w, "h1[data-focus]"));

  const carta = w.document.querySelector(".hand-card");
  const id = carta.dataset.id;
  click(w, ".hand-card");
  ok("elegir una carta deja el foco en esa misma carta", activo(w) === el(w, `.hand-card[data-id="${id}"]`));

  click(w, '.slot[data-index="1"]');
  ok("elegir un hueco lleva el foco a la confirmación", activo(w) === el(w, '[data-action="confirm-place"]'));

  click(w, '[data-action="cancel-place"]');
  ok("cancelar no deja el foco en el aire", w.document.querySelector(".shell").contains(activo(w)));
}

console.log("\nLas capas son diálogos de verdad");
{
  const w = boot();
  click(w, '[data-action="rules"]');
  const modal = el(w, ".overlay .modal");
  ok("se anuncia como diálogo", modal.getAttribute("role") === "dialog" && modal.getAttribute("aria-modal") === "true");
  ok("y con nombre, tomado de su titular", modal.getAttribute("aria-labelledby") === el(w, ".overlay .modal h1, .overlay .modal h2").id);
  ok("el foco entra dentro", modal.contains(activo(w)));

  const abrio = el(w, '[data-action="rules"]');
  tecla(w, "Escape");
  ok("Escape cierra las reglas", !w.document.querySelector(".overlay"));
  // Devolver el foco espera a que el navegador confirme que la capa se ha ido.
  await respira();
  ok("y el foco vuelve al botón que las abrió", activo(w) === abrio);
  click(w, '[data-action="rules"]');
  ok("la guía ofrece un aspa con nombre accesible", el(w, '.guide-close')?.getAttribute('aria-label') === 'Cerrar guía');
  click(w, '.guide-close');
  await respira();
  ok("el aspa cierra la guía y recupera el foco", !w.document.querySelector('.overlay') && activo(w) === abrio);
}

console.log("\nLas reglas se adaptan al mazo");
{
  const w = boot("animals");
  click(w, '[data-action="rules"]');
  await respira();
  const texto = el(w, ".overlay .modal").textContent;
  ok("peso muestra su dato oculto", /peso oculto/i.test(texto));
  // El aviso debe reflejar las referencias pendientes, sin ocultarlas ni inventarlas.
  ["animals", "lifespan", "speed"].forEach(mazo => ok(`${mazo} explica sus cartas pendientes de revisión`, /en revisión/.test(w.CONTINUUM.guideMarkup(mazo, "local")) === w.CONTINUUM.cards(mazo).some(card => card.reviewStatus === 'pending')));
  ok("los empates exactos se admiten", /mismo valor/.test(texto));
  // Los dos poderes se explican fuera del solitario, y la ficha dice además si están en
  // juego o hay que encenderlos antes de empezar.
  const conPulso = w.CONTINUUM.guideMarkup("history", "local", { pulse: true });
  ok("el Pulso se explica fuera de solitario", /Pulso/.test(conPulso) && /Los dos colocáis/.test(conPulso));
  ok("y la guía dice si está en juego o no", /en juego/.test(conPulso) && /opcional/.test(w.CONTINUUM.guideMarkup("history", "local", { pulse: false })));
  // Abierta fuera de una partida (desde Inicio), la guía no da por hecha ninguna forma de jugar.
  const general = w.CONTINUUM.guideMarkup("history", "general", { pulse: true, ghost: true });
  ok("abierta desde Inicio, no dice «Un solo móvil» ni pone poderes en juego", !/Un solo móvil ·/.test(general) && !/en juego/.test(general) && /En grupo · opcional/.test(general));
  ok("la guía empieza por el vídeo, con cuatro capítulos y Reto diario aparte", /data-tutorial=/.test(conPulso) && (conPulso.match(/class="tv-chapter"/g) || []).length === 4 && ["Lo básico", "Jugar solo", "En grupo", "Reto diario"].every(nombre => conPulso.includes(nombre)));
  // La Guía y el vídeo nombran los botones con su texto de verdad.
  const guia = w.CONTINUUM.guideMarkup("history", "solo");
  const fichas = w.document.createElement("div");
  fichas.innerHTML = guia;
  const instrucciones = titulo => Array.from(fichas.querySelectorAll(".guide-card .gc-body"))
    .find(ficha => ficha.querySelector("b").textContent === titulo)?.querySelector("small").textContent || "";
  const fallo = instrucciones("Si fallas jugando solo");
  ok("tras un fallo la Guía indica «Siguiente carta»", fallo.includes("«Siguiente carta»") && !fallo.includes("«Continuar»"));
  ok("la Guía indica «Continuar» para retomar una partida guardada", /«Jugar solo».*«Continuar»/.test(instrucciones("Maratón")));
  ok("la Guía cita «Zoom de las cartas»", guia.includes("«Zoom de las cartas»") && !guia.includes("«Vista»"));
  const tutorialFuente = read("js/interfaz/tutorial.js");
  ok("el vídeo enseña a confirmar con «Colocar carta», no con «Sí, aquí»", /«Colocar carta»/.test(tutorialFuente) && !/Sí, aquí/.test(tutorialFuente));
  ok("el reto diario tiene su propio capítulo en la Guía", /data-guide-chapter="03"[^]*?<b>Reto diario<\/b>/.test(w.CONTINUUM.guideMarkup("history", "solo")));
  ok("la competición explica sus rondas", /diez cartas por tema/i.test(w.CONTINUUM.guideMarkup("history", "competition")));
  ok("la guía online explica quién prepara la sala", /quien crea la partida/i.test(w.CONTINUUM.guideMarkup("history", "online")));
  ok("fuera del iPhone la guía no ofrece entrar con Apple", !/Apple/.test(w.CONTINUUM.guideMarkup("history", "solo")));
  w.Capacitor = { isNativePlatform: () => true, getPlatform: () => "ios" };
  ok("en el iPhone sí lo explica", /inicia sesión con Apple/.test(w.CONTINUUM.guideMarkup("history", "solo")));
  delete w.Capacitor;
  // El vídeo arranca solo, enseña cartas reales y nunca se detiene a pedir una jugada: solo se mira.
  await respira();
  const video = el(w, '[data-tutorial]');
  const saved = JSON.stringify({...w.localStorage});
  ok("el vídeo arranca solo al abrir la guía", video?.dataset.tutorialReady === "1" && video.tutorial.state().playing && el(w, '.tv-caption').textContent.length > 0);
  ok("muestra cartas de verdad con su ilustración", w.document.querySelectorAll('.tv-stage .tv-card img').length >= 1);
  ok("no hay botón de reproducir ni de pausa: solo anterior y siguiente", !w.document.querySelector('.tv-play, .tv-big-play, [data-tv="toggle"], .tv-transport') && el(w, '.tv-nav-prev').textContent.includes('Anterior') && el(w, '.tv-nav-next').textContent.includes('Siguiente'));
  // El orden es el de quien no conoce el juego: lo que vale siempre, después cada forma de jugar.
  const titulos = [...w.document.querySelectorAll('.tv-seg')].map(seg => seg.getAttribute('aria-label'));
  ok("primero lo básico: la carta, la línea, colocar, fallar y los dos tipos de mazo", titulos.slice(0, 5).join(" | ") === "La carta | La línea | Colocar una carta | Si fallas | Dos tipos de mazo");
  ok("ninguna escena es una entradilla sin contenido", !titulos.some(titulo => /Entradilla/.test(titulo)));
  click(w, '[data-tv-chapter="1"]');
  ok("Jugar solo empieza por la ronda, con su ruta", el(w, '.tv-scene-name').textContent === 'Una ronda' && el(w, '[data-tv-chapter="1"]').classList.contains('is-current') && el(w, '.tv-stage .tv-path').textContent.includes('Grandes colecciones'));
  click(w, '[data-tv="prev"]');
  ok("y se rebobina escena a escena", el(w, '.tv-scene-name').textContent === 'Dos tipos de mazo');
  click(w, '[data-tv="next"]');
  click(w, '[data-tv="next"]');
  ok("después de la ronda, maratón y competición", el(w, '.tv-scene-name').textContent === 'Maratón y competición');
  ok("Competición se abre desde Jugar solo", /Jugar solo.*Competición/.test(el(w, '.tv-stage [data-mode="competition"] .tv-path').textContent));
  click(w, '.tv-seg[aria-label="Mesas públicas"]');
  ok("la ruta sale de Inicio y buscar mesa es la primera opción", /Inicio.*Mesas públicas/.test(el(w, '.tv-stage .tv-path').textContent) && el(w, '.tv-options span').textContent === 'Partida rápida');
  for (const [anterior, siguiente, capitulo] of [
    ['Retos rápidos', 'Reto diario', 2],
    ['Reto diario', 'Con amigos', 3],
    ['Mesas públicas', 'A jugar', 3]
  ]) {
    click(w, `.tv-seg[aria-label="${anterior}"]`);
    click(w, '[data-tv="next"]');
    ok(`${anterior} da paso a ${siguiente}`, el(w, '.tv-scene-name').textContent === siguiente && el(w, `[data-tv-chapter="${capitulo}"]`).classList.contains('is-current'));
  }
  click(w, '[data-tv-chapter="2"]');
  ok("el reto diario es un capítulo propio, con su marcador", el(w, '.tv-scene-name').textContent === 'Reto diario' && el(w, '.tv-score').textContent === '7 de 10');
  // Los días se alternan (CT.RetoDiario.familia): ni «pares» ni «impares», y hoy es lo que dice el juego.
  const dias = el(w, '.tv-days').textContent;
  const hoy = w.CONTINUUM.RetoDiario.familia() === "quick" ? "Retos rápidos" : "Grandes colecciones";
  ok("el reto diario alterna cada día y dice qué toca hoy", !/pares|impares/i.test(el(w, '.tv-stage').textContent) && dias.indexOf(hoy) > -1 && dias.indexOf(hoy) < dias.indexOf("Mañana"));
  click(w, '[data-tv-chapter="3"]');
  ok("En grupo empieza por cómo os juntáis", el(w, '.tv-scene-name').textContent === 'Con amigos' && /de 2 a 10/.test(el(w, '.tv-stage').textContent) && /Retos rápidos: de 2 a 4/.test(el(w, '.tv-stage').textContent));
  // Las dos familias se juegan distinto en grupo, y las dos se explican.
  click(w, '.tv-seg[aria-label="Con Retos rápidos"]');
  ok("Retos rápidos en grupo enseña las dos reglas de «Si alguien falla»", /Arriesgar o plantarse/.test(el(w, '.tv-switch').textContent) && /Seguir hasta el final/.test(el(w, '.tv-switch').textContent));
  // Cada escena dice a qué bloque pertenece y, al acabar, espera a que se pase a la siguiente.
  click(w, '.tv-seg[aria-label="Una ronda"]');
  ok("la escena dice su bloque: «Jugar solo · Una ronda»", el(w, '.tv-scene-chapter').textContent === 'Jugar solo' && el(w, '.tv-scene-name').textContent === 'Una ronda');
  {
    const antes = video.tutorial.state().index;
    for (let i = 0; i < 400 && !video.tutorial.state().waiting; i++) await new Promise(resolve => setTimeout(resolve, 70));
    const estado = video.tutorial.state();
    ok("al acabar la escena no salta sola: espera con «Siguiente»", estado.waiting && estado.index === antes && el(w, '.tv-nav-next').classList.contains('is-ready'));
    click(w, '.tv-nav-next');
    ok("y «Siguiente» pasa a la escena siguiente", video.tutorial.state().index === antes + 1 && video.tutorial.state().playing && !el(w, '.tv-nav-next').classList.contains('is-ready'));
  }
  video.tutorial.go(2);
  ok("la carta por colocar dice qué dato esconde", /Peso oculto/i.test(el(w, '.tv-hand').textContent));
  // Breve, pero que se pueda leer mientras se mira la mesa. Una frase que da paso a otra se ve a
  // 15 caracteres por segundo como mucho, descontando los 0,45 s en que entra; la última de cada
  // escena se queda mientras la escena espera a «Siguiente», así que basta con 17. Las portadas de
  // capítulo (título y texto; «Capítulo N» es un rótulo) también a 15. Y el vídeo entero no pasa
  // de tres minutos y medio.
  {
    const ENTRADA = 450;
    const lista = w.CONTINUUM.Tutorial.scenes("history");
    // El vídeo entrega el texto en español y la interfaz lo traduce al mostrarlo.
    const ingles = arrancarJuego({ almacen: { "continuum-language-v1": "en" } });
    const sinTraduccion = [];
    const rapidas = [];
    function mide(nombre, textos, segundos, limite) {
      const traducidos = textos.map(texto => {
        const traduccion = ingles.ContinuumLanguage.t(texto);
        if (!traduccion.trim() || traduccion === texto) sinTraduccion.push(texto);
        return traduccion;
      });
      for (const [idioma, partes] of [["es", textos], ["en", traducidos]]) {
        const velocidad = partes.join("").length / segundos;
        if (velocidad > limite) rapidas.push(`${idioma} · ${nombre}: «${partes.join(" · ")}» (${velocidad.toFixed(1)} c/s)`);
      }
    }
    let total = 0;
    for (const escena of lista) {
      const dichas = [];
      const registra = new Proxy({}, { get: (_, nombre) => nombre === "say" ? texto => dichas.push(texto) : () => {} });
      const pasos = escena.steps.map(([ms, accion]) => { const antes = dichas.length; accion(registra); return dichas.slice(antes).map(texto => [ms, texto]); }).flat();
      pasos.forEach(([ms, texto], i) => {
        const siguiente = pasos[i + 1]?.[0];
        const fin = siguiente === undefined ? escena.duration : siguiente - ENTRADA;
        mide(escena.title, [texto], (fin - ms) / 1000, siguiente === undefined ? 17 : 15);
      });
      total += escena.duration;
    }
    const { list: portadas, chapters, preroll } = w.CONTINUUM.Tutorial.openers;
    portadas.forEach((portada, capitulo) => {
      if (!portada) return;
      mide("portada", [chapters[capitulo], portada.text], (preroll - ENTRADA) / 1000, 15);
    });
    ingles.close();
    ok(`todos los subtítulos y portadas tienen traducción al inglés${sinTraduccion.length ? ` (falta ${sinTraduccion.join("; ")})` : ""}`, !sinTraduccion.length);
    ok(`cada subtítulo y cada portada se leen con calma en español e inglés${rapidas.length ? ` (falla ${rapidas.join("; ")})` : ""}`, !rapidas.length);
    ok(`el vídeo dura ${Math.round(total / 1000)} s, no más de 210`, total <= 210000);
  }
  // Ninguna escena espera a quien mira: en la mesa no hay huecos ni botones que pulsar.
  const pideJugada = [];
  for (let i = 0; i < video.tutorial.state().scenes; i++) {
    video.tutorial.go(i);
    const escena = video.tutorial.state();
    if (w.document.querySelector('.tv-stage .tv-gap:not(span), .tv-stage .tv-confirm:not(span), .tv-stage [tabindex]:not([tabindex="-1"])')) pideJugada.push(escena.title);
    if (escena.title !== 'A jugar' && w.document.querySelector('.tv-stage button')) pideJugada.push(escena.title);
  }
  ok("ninguna escena pide una jugada", pideJugada.length === 0);
  ok("ver el vídeo no modifica partidas ni progreso", JSON.stringify({...w.localStorage}) === saved);
  video.tutorial.stop();
  const chapters = [...w.document.querySelectorAll('[data-guide-chapter]')];
  ok("ocho capítulos cubren todas las reglas sin desplegarlas de golpe", chapters.length === 8 && chapters.every(chapter => !chapter.open));
  const formatos = el(w, '[data-guide-chapter="02"]'), diario = el(w, '[data-guide-chapter="03"]');
  ok("el reto diario queda fuera de las opciones de Jugar solo", !/Reto del día|reto diario/i.test(formatos.textContent) && diario.querySelector('summary b').textContent === 'Reto diario');
  ok("su bloque explica dónde abrirlo y sus reglas", /Inicio/.test(diario.textContent) && /10 cartas/.test(diario.textContent) && /sin límite de tiempo|ni límite de tiempo/.test(diario.textContent));
  chapters[0].open = true;
  await respira();
  chapters[1].open = true;
  await respira();
  ok("abrir otro capítulo recoge el anterior", !chapters[0].open && chapters[1].open);
  ok("las salas explican el reloj configurable, con las opciones reales", /sin tiempo, 15, 20 o 30 segundos/.test(chapters[1].textContent) && !/45/.test(chapters[1].textContent));
  ok("la Guía ya no habla de «Mismas cartas» ni de escribir la cifra como modalidad", !/Mismas cartas/.test(chapters[1].textContent) && !/Escribir la cifra/.test(chapters[1].textContent));
  ok("la Guía cuenta que por turnos cada uno juega a su ritmo", /Por turnos/.test(chapters[1].textContent) && /a su ritmo/.test(chapters[1].textContent));
  ok("Pulso explica sus cuatro resultados", el(w, '[data-guide-chapter="04"]').querySelectorAll('tbody tr').length === 4);
  for (const [key, info] of Object.entries(w.CONTINUUM.MODES)) {
    const markup = w.CONTINUUM.guideMarkup(key, 'solo');
    ok(key + ": guía completa y eje correcto", markup.includes('data-guide-chapter="08"') && markup.includes(info.axis === 'time' ? 'de antes a después' : 'de menor a mayor'));
  }
}
{
  const w = boot();
  partida(w);
  click(w, ".hand-card");
  click(w, '.slot[data-index="0"]');
  click(w, '[data-action="confirm-place"]');
  const modal = el(w, ".overlay .modal");
  ok("el resultado integrado no bloquea el tablero", modal.getAttribute("role") === "dialog" && modal.getAttribute("aria-modal") === "false");
  ok("con el foco en su único botón", activo(w) === el(w, '[data-action="finish-turn"]'));
  ok("el resultado se lee junto al nombre de la carta", /Bien colocado:|No encaja ahí:/.test(el(w, ".overlay .modal h2").textContent));
  tecla(w, "Escape");
  ok("Escape no descarta el revelado, que es un paso obligado", !!w.document.querySelector(".overlay"));
}

console.log("\nLo que no se ve, se anuncia");
{
  const w = boot();
  partida(w);
  const titulo = w.document.querySelector(".hand-card strong").textContent;
  click(w, ".hand-card");
  await respira();
  const region = el(w, "#anuncio");
  ok("la región viva existe y es educada", region.getAttribute("aria-live") === "polite");
  ok("elegir carta se anuncia con su nombre", region.textContent.includes(titulo));

  click(w, '.slot[data-index="1"]');
  await respira();
  ok("elegir hueco dice cuál de cuántos", /Hueco 2 de \d+/.test(region.textContent));
}

console.log("\nEstado de los controles");
{
  const w = boot();
  partida(w);
  ok("las cartas de la mano dicen si están elegidas", [...w.document.querySelectorAll(".hand-card")].every(c => c.hasAttribute("aria-pressed")));
  click(w, ".hand-card");
  ok("y la elegida lo refleja", el(w, ".hand-card").getAttribute("aria-pressed") === "true");
  ok("el marcador señala a quién le toca", w.document.querySelectorAll('.score[aria-current="true"]').length === 1);
  // Igual en todas las mesas: entre qué cartas cae cada hueco, no un número sin contexto.
  ok("los huecos dicen entre qué cartas caen", [...w.document.querySelectorAll(".slot")].every(s => /^Colocar (antes de|después de|entre) «.+»/.test(s.getAttribute("aria-label") || "")));
}

console.log("\nEl perfil");
{
  const w = boot();
  const nav = [...w.document.querySelectorAll(".home-nav button")];
  ok("los cuatro destinos de la barra tienen nombre", nav.length === 4 && nav.every(b => b.getAttribute("aria-label")));

  click(w, '[data-action="perfil"]');
  ok("el foco va al titular de la pantalla", activo(w) === el(w, "h1[data-focus]"));
  ok("las agrupaciones de logros se nombran", [...w.document.querySelectorAll(".logro-grid")].every(g => g.getAttribute("role") === "group" && g.getAttribute("aria-label")));
  // La barra de progreso es puro color y anchura: sin esto, quien no la ve no sabe
  // cuánto lleva de un logro. El número también está escrito al lado, en texto.
  const barras = [...w.document.querySelectorAll(".logro-bar")];
  ok(`las barras de progreso dicen su valor (${barras.length})`, barras.length > 0 && barras.every(b => /^\d+ de \d+$/.test(b.getAttribute("aria-label") || "")));
  ok("la estrella de cada logro no es la única señal: hay texto", [...w.document.querySelectorAll(".logro")].every(l => l.querySelector("b")?.textContent.trim()));
  ok("los símbolos decorativos se ocultan al lector", [...w.document.querySelectorAll(".logro-mark")].every(m => m.getAttribute("aria-hidden") === "true"));
}
// El tema oscuro solo puede cambiar variables. Una superficie con el color escrito a pelo
// dentro de su regla se queda clara también de noche, y como la tinta sí cambia, el texto
// encima se vuelve ilegible. Pasó con los paneles, los campos, las filas y la carta de la
// línea: se leía blanco sobre papel. Esto vigila que cada superficie del pergamino siga
// teniendo su versión oscura.
console.log("\nCada superficie del tema claro tiene su versión oscura");
{
  const css = read("css/styles.css");
  // El último de cada uno, no el primero: los bloques de la paleta anterior siguen
  // arriba en el archivo y son los que ganarían un `indexOf`.
  const bloque = (inicio, fin) => {
    const desde = css.lastIndexOf(inicio);
    return desde === -1 ? "" : css.slice(desde, css.indexOf(fin, desde));
  };
  // El `:root` del pergamino no es el primero del archivo —antes está la paleta que
  // sustituyó—, así que se busca hacia atrás desde la primera de sus variables.
  const pergamino = css.slice(css.lastIndexOf(":root {", css.indexOf("--vitela:")));
  const superficies = [...pergamino.slice(0, pergamino.indexOf("}")).matchAll(/(--[a-z-]+):/g)].map(m => m[1])
    .filter(v => !["--font-display", "--ease-out", "--ease-spring"].includes(v));
  const interruptor = bloque(':root[data-theme="dark"] {', "}");

  ok(`se encuentran las superficies del pergamino (${superficies.length})`, superficies.length > 20);
  ok("se encuentra el bloque oscuro", interruptor.length > 200);

  // Las que son deliberadamente iguales en los dos temas, por ser objetos de la mesa y no
  // superficies de la interfaz: la carta de la línea es papel de día y de noche.
  const iguales = ["--carta-tinta", "--carta-dato", "--accent-solid", "--green-solid", "--teal", "--green", "--shadow", "--shadow-soft", "--motion-fast", "--motion-base", "--motion-slow"];
  const pendientes = superficies.filter(v => !iguales.includes(v))
    .filter(v => !interruptor.includes(`${v}:`));
  ok(`ninguna superficie se queda sin versión oscura${pendientes.length ? ` (falta ${pendientes.join(", ")})` : ""}`, !pendientes.length);

  // Y ninguna regla nueva del pergamino vuelve a escribir un fondo claro a mano. Quedan
  // seis, todas a propósito: o son objetos de la mesa —la carta de la línea, el marco de
  // la portada—, o llevan su propia tinta oscura encima y no dependen del tema. Si
  // aparece una séptima hay que decidir a cuál de los dos grupos pertenece: si no es
  // ninguno, necesita variable y versión oscura como las demás.
  const APROPOSITO = [
    "#d9b56f",              // el marco de la portada: adorno, sin texto encima
    "rgba(255,237,192,.53)", // el círculo del icono de formato, con su tinta #75451f
    "#f0d292",              // el mismo círculo en el formato destacado, con su #8d3c1b
    "rgba(232,204,149,.94)", // la barra de la portada, ya sustituida en los bloques oscuros
    "#c9a66b",              // la lámina de la carta de animal
    "#f4ddb0"               // el sello de temática, sobre esa misma carta de papel
  ];
  const desde = css.indexOf("--vitela:");
  const hasta = css.indexOf(':root[data-theme="dark"]', desde);
  const aPelo = [...css.slice(desde, hasta).matchAll(/^\.[^\n{]*\{[^}]*background: (rgba?\([^)]*\)|#[0-9a-f]{3,6})[;\s]/gm)]
    .map(m => m[1])
    .filter(color => {
      const canales = color.startsWith("#")
        ? [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16))
        : color.match(/[\d.]+/g).slice(0, 3).map(Number);
      return canales.reduce((a, b) => a + b, 0) / 3 > 150;
    })
    .filter(color => !APROPOSITO.includes(color));
  ok(`ningún fondo claro nuevo escrito a mano${aPelo.length ? ` (${aPelo.join(", ")})` : ""}`, !aPelo.length);
}

// En móvil la cabecera pasa a columna: el nombre arriba y los botones debajo, centrados.
// En una columna, la alineación horizontal la decide `align-items`, no `justify-content`,
// y un `margin-left: auto` en las acciones sobrevive al cambio y las empuja a un lado.
// Las dos cosas pasaron y dejaron los botones descolocados sin que fallara nada.
console.log("\nLa cabecera se centra en móvil");
{
  const css = read("css/styles.css");
  const regla = css.match(/^\.topbar \{[^}]*\}/m)?.[0] || "";
  const acciones = css.match(/^\.topbar-actions \{[^}]*\}/m)?.[0] || "";
  ok("se encuentran las dos reglas base", !!regla && !!acciones);
  ok(`la barra alinea al centro${/align-items: center/.test(regla) ? "" : ` (dice «${regla.match(/align-items: [^;]*/)?.[0]}»)`}`, /align-items: center/.test(regla));
  ok("las acciones no llevan margen automático, que sobrevive a la columna", !/margin-left: auto/.test(acciones));

  // Y el bloque que pone la columna sigue existiendo: si desapareciera, lo de arriba
  // dejaría de tener sentido y habría que revisar esta prueba entera.
  const columna = css.slice(css.indexOf("@media (max-width: 620px)"));
  ok("el bloque de móvil sigue poniendo la cabecera en columna", /\.topbar \{[^}]*flex-direction: column/.test(columna));
  ok("y centrando las acciones", /\.topbar-actions \{[^}]*justify-content: center/.test(columna));
}

// Cada aspecto nuevo es una paleta entera, y una paleta se estropea sin que falle nada:
// basta con un papel un punto más claro para que el rótulo pequeño de encima deje de
// leerse. Esto es puro dato —los seis colores de la edición, el mismo cálculo de la WCAG
// que las bandas— y cubre los dos temas.
console.log("\nContraste de los temas de la interfaz");
{
  const css = read("css/edition.css");
  const lineal = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const completo = hex => hex.length === 4 ? "#" + [...hex.slice(1)].map(c => c + c).join("") : hex;
  const canales = hex => [1, 3, 5].map(i => parseInt(completo(hex).slice(i, i + 2), 16));
  const luz = hex => { const [r, g, b] = canales(hex).map(lineal); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const razon = (a, b) => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05);

  // El primer `:root` es el aspecto claro; los demás llevan su `data-theme` en el selector.
  const paleta = selector => {
    const desde = css.indexOf(selector);
    if (desde === -1) return null;
    const bloque = css.slice(desde, css.indexOf("}", desde));
    // El tema claro apunta a su paleta única (`--edition-paper: var(--claro-paper)`).
    const color = nombre => {
      const valor = bloque.match(new RegExp(`--edition-${nombre}: *(#[0-9a-f]{3,6}|var\\(--claro-${nombre}\\))`))?.[1];
      return valor?.startsWith("var(") ? bloque.match(new RegExp(`--claro-${nombre}: *(#[0-9a-f]{3,6})`))?.[1] : valor;
    };
    const valores = { paper: color("paper"), surface: color("surface"), ink: color("ink"), muted: color("muted"), brass: color("brass") };
    return Object.values(valores).every(Boolean) ? valores : null;
  };
  const aspectos = {
    "claro": ":root {",
    "oscuro": ':root[data-theme="dark"] {'
  };

  for (const [nombre, selector] of Object.entries(aspectos)) {
    const tema = paleta(selector);
    ok(`${nombre}: se encuentran sus seis colores`, !!tema);
    if (!tema) continue;
    // Tinta y texto apagado son texto corriente; el latón son los rótulos pequeños (el
    // lema, los capítulos, la numeración), que es donde más se nota quedarse corto.
    const pares = [
      ["tinta sobre papel", tema.ink, tema.paper],
      ["tinta sobre superficie", tema.ink, tema.surface],
      ["texto apagado sobre papel", tema.muted, tema.paper],
      ["texto apagado sobre superficie", tema.muted, tema.surface],
      ["latón sobre papel", tema.brass, tema.paper],
      ["latón sobre superficie", tema.brass, tema.surface]
    ];
    const flojos = pares.filter(([, a, b]) => razon(a, b) < 4.5);
    ok(`${nombre}: sus seis pares llegan a 4,5:1${flojos.length ? ` (falla ${flojos.map(([e, a, b]) => `${e} ${razon(a, b).toFixed(2)}`).join(", ")})` : ""}`, !flojos.length);
  }
}

console.log("\nContraste de las bandas de época");
{
  const css = read("css/styles.css");
  const bandas = [...css.matchAll(/^\.era-([a-z]+) \{ background: (#[0-9a-f]{6}); \}/gm)];
  const lineal = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const canales = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const luz = hex => { const [r, g, b] = canales(hex).map(lineal); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  // El texto de la banda es blanco al 92% sobre el color, así que se compone antes.
  const sobre = hex => "#" + canales(hex).map(c => Math.round(255 * 0.92 + c * 0.08).toString(16).padStart(2, "0")).join("");
  const razon = (a, b) => (Math.max(luz(a), luz(b)) + 0.05) / (Math.min(luz(a), luz(b)) + 0.05);

  ok(`se encuentran las bandas en la hoja de estilo (${bandas.length})`, bandas.length > 20);
  const flojas = bandas.filter(([, , color]) => razon(sobre(color), color) < 4.5);
  ok(`todas llegan a 4,5:1${flojas.length ? ` (falla ${flojas.map(m => `${m[1]} ${razon(sobre(m[2]), m[2]).toFixed(2)}`).join(", ")})` : ""}`, !flojas.length);
}

// El aviso breve (#toast) es hermano de #app, y #app solo aísla sus capas en la portada:
// en el resto de pantallas, una capa del juego con más z-index que el aviso lo tapa
// justo cuando avisa de algo sobre ella. Por encima solo quedan los avisos del sistema.
console.log("\nEl aviso breve queda por encima de las capas del juego");
{
  const hojas = ["styles", "edition", "accounts", "quick-challenges", "home-modes-v1", "atlas-voyage", "guide-journal", "tutorial", "navigation-nautical", "mesa-escala", "tablet"].map(h => read(`css/${h}.css`)).join("\n");
  const aviso = Number(/\.toast \{[^}]*z-index: *(\d+)/.exec(hojas)?.[1]);
  const capas = [...hojas.matchAll(/z-index: *(\d+)/g)].map(m => Number(m[1])).filter(z => z < 1000 && z !== aviso);
  const vuela = Number(/zIndex: '(\d+)'/.exec(read("js/interfaz/immersion.js"))?.[1]);
  ok(`el aviso (${aviso}) supera la capa más alta de las hojas (${Math.max(...capas)}) y la carta que vuela (${vuela})`, aviso > Math.max(...capas) && aviso > vuela);
}

console.log(`\n${fail} fallos`);
process.exit(fail ? 1 : 0);
