// El corazón del juego en un solo móvil: dibuja cada pantalla (Inicio, partidas, Atlas, Ajustes…) y
// responde a cada toque. Las partidas por internet las lleva online.js.
//
// Todo vive en un mismo cierre que comparte el estado (`screen`, `game`, `solo`, `cifras`,
// `comp`, el mazo elegido…), así que el archivo se lee por secciones. Cada una empieza con
// una cabecera «// ── Nombre ──», que se puede buscar tal cual. En orden:
//
//   Navegación: pintar y el rastro de «Volver» — paint, rememberView, overlay
//   Estado compartido y mazo elegido — setMode, saveGame, loadGame, header
//   Colecciones: galería y lista de mazos — gallery, gameList
//   Competición: ajustes y rondas en grupo — competitionMenu, competitionFriends, startTournamentRound
//   Portada, «Volver» y Retos rápidos — backMenu, quickChallenges
//   Bienvenida — bienvenida, guardaNombre
//   Inicio — home, dailyDoor, duelsView, jugarView, openMode
//   Diagnóstico y avisos de fallo — buildDiagnostics, showCrash
//   Partida en un solo móvil — setup, quién empieza, startGame, gameView, placeCard
//   El Pulso: un duelo a ciegas — startPulse, placePulse, placePulseDefense
//   Resultado, final y ganador — renderResult, finishTurn, renderFinalPass, renderWinner
//   Repaso — timelineReviewScreen, reviewScreen
//   Enciclopedia — enciclopediaView, openEnciclopedia
//   El perfil (Atlas) — perfilView, logros, nombre y avatar
//   Solitario: reglas y estado de la partida — sinVidas, readRecords
//   El reto diario — dailyModeKey, dailyRecords, startDaily
//   Récords y guardado del solitario — modeRecords, saveSolo, loadSolo
//   Menús de Jugar solo y de duelos — soloHome, duelHome, duelPanel, mazo cerrado
//   Unirse a una partida — friendsJoin, friendsJoinWith
//   Partida en solitario y duelo de orden — repartoRonda, startSolo, soloView, soloFinish
//   El duelo de cifras — startCifras, cifrasView, salirDeCifras
//   Duelo por enlace: antes de empezar, aceptar y compartir — duelReady, duelIntro, acceptDuel
//   Competición en solitario — startCompetition, compRoundIntro, compFinish
//   Guía, salidas de la partida y logros — rules, requestPlayExit, gameMenu, showToast
//   Partidas en varios móviles — launchLocalMultiplayer, launchPublicMatch, launchOnline
//   Eventos: el repartidor de acciones — los `data-action` de cada pantalla
//   Lo que se comparte con otros módulos — `CT.*`, botón Atrás de Android, gesto de volver
//   Arranque — openInvitation y la primera pantalla
(function () {
  "use strict";

  const app = document.getElementById("app");
  app.dataset.platform = /Android/i.test(navigator.userAgent) ? "android" : "other";
  app.dataset.device = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? "ios" : app.dataset.platform;
  const MODE_STORAGE_KEY = "hilo-selected-mode-v1";
  // Las modalidades, sus ejes y los ayudantes que comparte con el modo de varios
  // móviles están en modes.js, para declararlos una sola vez.
  const CT = window.CONTINUUM;
  const confirmMessage = text => window.confirm(window.ContinuumLanguage?.t(text) ?? text);
  const turnDuelReady = import('../online/duelo-turnos.js').catch(() => null);
  const pushReady = import('../nube/push.js').catch(() => null);
  const appConfigReady = import('../nube/app-config.js').catch(() => null);
  const { escapeHtml, shuffle, announce, seedFrom, seededRandom, shuffleWith } = CT;
  const namesAttr = names => ` data-i18n-names="${escapeHtml(JSON.stringify(names))}"`;
  pushReady.then(module => module?.start?.());
  appConfigReady.then(module => module?.start?.());
  window.addEventListener('continuum:duels-list', () => duelsView());
  window.addEventListener('continuum:turn-duel-open', event => turnDuelReady.then(() => CT.TurnDuel?.open({ gameId: event.detail?.duelId, back: home })));
  // Tocar el aviso «te toca» de un duelo de Retos rápidos (js/nube/push.js) abre su sala, como la lista de duelos.
  window.addEventListener('continuum:quick-duel-open', event => {
    const code = event.detail?.code;
    if (!code || !CT.Quick?.openRoom) return;
    CT.Quick.openRoom((html, playing) => { screen = playing === 'lobby' ? 'quick-lobby' : playing ? 'quick-game' : 'quick-challenges'; paint(html); }, code, duelsView).catch(() => showToast('No se pudo abrir el duelo. Comprueba tu conexión.'));
  });
  // ── Navegación: pintar y el rastro de «Volver» ─────────────────────────────────────
  // Pintar pasa por aquí para que el foco del teclado no se pierda en cada jugada.
  let playReturn = '';
  let lastPaintedScreen = 'home';
  let previousView = null, navigatingBack = false;
  const navigationTrail = [];
  // Pantallas de paso: una espera, un aviso de error o la portada del reto diario no son un
  // sitio al que volver (desde la partida del reto se vuelve al inicio, no a su ruleta).
  const TRANSIENT_SCREENS = ['online-loading', 'online-error', 'public-match-error', 'daily-intro'];
  // Y los resultados solo se recuerdan para volver desde su propio repaso.
  const RESULT_SCREENS = ['solo-end', 'cifras-end', 'comp-end', 'winner'];
  // Retos rápidos lleva su propia navegación interna: para el rastro es una sola pantalla.
  const screenGroup = name => name?.startsWith('quick-') ? 'quick' : name;
  function remembersView(from, to) {
    if (!from || CT.UI.isPlaying(from.screen) || TRANSIENT_SCREENS.includes(from.screen)) return false;
    if (from.screen === 'enciclopedia' || to === 'enciclopedia') return false;
    if (RESULT_SCREENS.includes(from.screen)) return ['review', 'timeline-review'].includes(to);
    return true;
  }
  const paint = html => {
    if (CT.Accounts && !CT.Accounts.ready) return;
    if (CT.UI.isPlaying(screen) && !CT.UI.isPlaying(lastPaintedScreen)) {
      playReturn = ['setup', 'solo-home', 'duel-home', 'competition-menu', 'duelo-intro'].includes(lastPaintedScreen) ? lastPaintedScreen : '';
    }
    if (screenGroup(screen) !== screenGroup(lastPaintedScreen) && !navigatingBack) {
      if (screen === 'home') navigationTrail.length = 0;
      else if (remembersView(previousView, screen)) navigationTrail.push(previousView);
    }
    navigatingBack = false;
    previousView = {screen, mode: selectedModeKey, block: selectedBlockKey, html, tournament: pendingTournament, collectionOpen, collectionDetails, collectionIndexExpanded, jugarSection, homeDestination, profileReturn};
    lastPaintedScreen = screen;
    const sceneMode = screen === "enciclopedia" && CT.has(encMode) ? encMode : selectedModeKey;
    CT.Scene.apply(sceneMode, screen);
    CT.paint(app, html, screen);
  };
  // Desplegar o plegar una colección no repinta la pantalla, así que se apunta en la vista
  // actual: si luego se sale de ella, «Volver» la recupera tal como quedó.
  function rememberView() {
    if ((screen === "jugar" || screen.startsWith("hub-")) && previousView?.screen === screen) {
      Object.assign(previousView, {mode: selectedModeKey, block: selectedBlockKey, collectionOpen, collectionDetails, collectionIndexExpanded, jugarSection});
    }
  }
  function resumeSolo(kind = "mode") {
    solo = kind === "daily" ? loadDaily() : loadSolo();
    if (kind === "daily" && solo) soloSlot = "daily";
    if (solo) cardsById = new Map(solo.savedDeck.map(card => [card.id, card]));
    pendingIndex = null;
    if (!solo) kind === "daily" ? home() : soloHome();
    else if (solo.pendingResult) {
      result = {
        correct: solo.pendingResult.correct, card: cardsById.get(solo.pendingResult.cardId), solo: true,
        attemptedIndex: solo.pendingResult.attemptedIndex, correctIndex: solo.pendingResult.correctIndex
      };
      soloResult();
    } else {
      result = null;
      // Igual que en el duelo de cifras: si la carta seguía abierta y se ha estado fuera
      // más que el margen de gracia, se cierra en vez de estrenar plazo. Cerrar la
      // aplicación no es una manera de pedir tiempo muerto.
      if (enDueloConReloj() && solo.cartaEmpezadaEn && Date.now() - solo.cartaEmpezadaEn > CT.Duelo.GRACIA_MS) cierraCartaDuelo("salida");
      else { estrenaPlazoTrasPausa(saveSolo); soloView(); }
    }
  }
  // «Guardar y salir» deja la carta sin hora de inicio (ver returnFromPlay): al volver, el
  // plazo empieza entero en vez de dar la carta por fallada.
  function estrenaPlazoTrasPausa(guardar) {
    if (!enDueloConReloj() || solo.cartaEmpezadaEn) return;
    solo.cartaEmpezadaEn = Date.now();
    guardar();
  }
  // Y las capas se abren como diálogos: foco dentro, tabulador atrapado, Escape cierra.
  // `cerrable` distingue las capas que se pueden descartar —las reglas, el menú— de las
  // que son un paso obligado de la jugada, donde Escape no debe hacer nada.
  function overlay(html, cerrable) {
    app.insertAdjacentHTML("beforeend", html);
    CT.openDialog(app.lastElementChild, cerrable);
  }
  // ── Estado compartido y mazo elegido ───────────────────────────────────────────────
  let selectedModeKey = CT.Storage.getItem(MODE_STORAGE_KEY) || CT.DEFAULT_MODE;
  if (!CT.has(selectedModeKey)) selectedModeKey = CT.DEFAULT_MODE;
  // Y si el que quedó elegido la última vez ya no es suyo, se vuelve al de siempre. Lo
  // que hay guardado aquí es un recuerdo de la última partida, no un derecho: sin esta
  // línea, cerrar un mazo dejaría al juego entero apuntando a él sin pasar por `setMode`,
  // que es donde se pregunta a la cartera.
  if (!CT.Cartera.tiene(selectedModeKey)) selectedModeKey = CT.DEFAULT_MODE;
  // El bloque en pantalla se deduce siempre del juego elegido, así que no se guarda aparte.
  let selectedBlockKey = CT.blockOf(selectedModeKey).key;
  let cardsById = new Map(CT.cards(selectedModeKey).map(card => [card.id, card]));
  // Cada mazo numera sus cartas en su propio rango (historia 1+, cine 1001+, música
  // 6001+...), así que un identificador nunca choca entre modalidades. Esto es lo que
  // permite que la pantalla de repaso de la competición, que mezcla fallos de varios
  // temas distintos, pueda encontrar cualquier carta sin saber de qué mazo venía.
  const GLOBAL_CARDS_BY_ID = new Map(Object.values(CT.MODES).flatMap(m => m.cards).map(card => [card.id, card]));
  let screen = "home";
  let game = loadGame();
  let selectedCardId = null;
  let result = null;
  let pendingIndex = null;
  let pendingTournament = null;
  // El minijuego de la carta para decidir quién empieza: null hasta que se saca, y se
  // invalida en cuanto cambia el número de jugadores porque ya no habría una carta por
  // persona.
  let starterDraw = null;
  let competitionConfig = {rounds: 5, cards:5};
  const MULTI_COMP_KEY = 'continuum-multi-competition-v1';
  // Estado de la enciclopedia: qué mazo se consulta, la búsqueda y el filtro de banda en
  // curso, y qué carta destacar al llegar desde el repaso de una carta fallada.
  let encMode = null;
  let encQuery = "";
  let encBand = "all";
  // Y el filtro de láminas: todas, solo las desbloqueadas o solo las que faltan. Empieza
  // en «todas» siempre —la enciclopedia se abre para consultar, no para coleccionar— y
  // vuelve ahí al cambiar de mazo, como la banda.
  let encLock = "all";
  let encHighlight = null;
  // A dónde vuelve el botón «Volver» de la enciclopedia: al mazo desde el que se abrió,
  // o al perfil si se llegó desde un punto débil. Sin esto, «Volver» siempre mandaba al
  // inicio, deshaciendo de un toque la navegación que trajo hasta aquí.
  let encReturn = "home";
  let encBackground = '';
  let encBackgroundScreen = '';
  let reviewReturnView = null;
  // La portada empieza mostrando la colección, no un mazo abierto. Un toque descubre
  // una categoría y enseña directamente los mazos que contiene.
  let collectionOpen = false;
  let collectionIndexExpanded = false;
  let lastApproachedCard = null;
  let jugarSection = null;
  let homeDestination = "home";
  let profileReturn = "home";
  let collectionDetails = false;

  function currentAxis() { return CT.axis(selectedModeKey); }

  function playerProgress(handLength, players) {
    const largestHand = Math.max(1, ...players.map(player => player.hand.length));
    return Math.round(Math.max(12, Math.min(100, ((largestHand - handLength + 1) / (largestHand + 1)) * 100)));
  }

  function formatValue(card) { return CT.formatValue(selectedModeKey, card); }

  function sortValue(card) { return CT.sortValue(selectedModeKey, card); }

  function currentMode() { return CT.mode(selectedModeKey); }

  function storageKey() { return `hilo-game-${selectedModeKey}-v1`; }

  // Todo lo que lleva a jugar un mazo pasa por aquí, así que aquí se le pregunta a la
  // cartera. Hoy nunca dice que no —no hay nada a la venta—, pero el día que lo diga,
  // este es el sitio que impide entrar por la puerta de atrás.
  function setMode(modeKey) {
    if (!CT.has(modeKey)) return false;
    if (!CT.Cartera.tiene(modeKey)) { mazoCerrado(modeKey); return false; }
    selectedModeKey = modeKey;
    selectedBlockKey = CT.blockOf(modeKey).key;
    CT.Storage.setItem(MODE_STORAGE_KEY, modeKey);
    cardsById = new Map(CT.cards(selectedModeKey).map(card => [card.id, card]));
    game = loadGame();
    selectedCardId = null;
    pendingIndex = null;
    result = null;
    return true;
  }

  function eraForCard(card) { return CT.eraForCard(selectedModeKey, card); }

  // Cada carta tiene su lámina, enlazada por ID para que un retoque del título o del valor
  // no pueda cambiar por accidente la ilustración. La tabla de láminas vive en modes.js,
  // compartida con online.js.
  function animalArt(card) { return CT.animalArt(selectedModeKey, card); }
  // En la mano nunca va la lámina, sino el reverso del mazo: por qué, en `modes.js`.
  function cardBack() { return CT.cardBack(selectedModeKey); }
  // El sello de tema de una carta, solo hay uno en «Gran mezcla»: en cualquier otra
  // modalidad `CT.categoryBadge` devuelve una cadena vacía.
  function categoryBadge(card) { return CT.categoryBadge(selectedModeKey, card); }

  function saveGame() {
    if (game?.tournament) { CT.Storage.setItem(MULTI_COMP_KEY, JSON.stringify(CT.Saves.prepare(game, selectedModeKey))); return; }
    if (game) CT.Storage.setItem(storageKey(), JSON.stringify(CT.Saves.prepare(game, selectedModeKey)));
    else CT.Storage.removeItem(storageKey());
  }

  function loadGame() {
    try {
      const stored = CT.Saves.read(storageKey(), selectedModeKey);
      if (!stored || !stored.players || !stored.timeline) return null;
      stored.mode = stored.mode || selectedModeKey;
      if (!stored.winners && stored.winner != null) stored.winners = [stored.winner];
      return stored;
    } catch { return null; }
  }

  // Flecha para retroceder; la casa del menú inferior vuelve al inicio. Dentro de una
  // partida la cabecera lleva además el menú de opciones (Guía, Ajustes, salir). `volver`
  // es la acción de la flecha fuera de la partida: `back-menu` en las pantallas que
  // vuelven siempre al menú que las contiene; por defecto, `ui-back`, que sigue el rastro.
  function header(volver = "ui-back") {
    if (CT.UI.isPlaying(screen)) {
      const menu = screen === 'solo' || screen === 'comp-intro' ? 'solo-options' : 'game-menu';
      return CT.UI.header('data-action="ui-back"', `data-action="${menu}"`, true);
    }
    return CT.UI.header(screen === 'home' ? '' : `data-action="${volver}"`);
  }

  // ── Colecciones: galería y lista de mazos ──────────────────────────────────────────
  // Las carátulas van a la caché de la aplicación y se bajan en la primera visita, así
  // que hay dos tamaños de cada una y cada panel pide el que de verdad usa: el lomo mide
  // unos pocos píxeles de ancho y además va en gris y oscurecido: basta con 400;
  // la carátula abierta usa 700 para conservar detalle.
  //
  // Se decide aquí y no con `sizes`, que no sabe nada del panel que está abierto: al
  // desplegar otro bloque se actualiza su imagen sin destruir la galería.
  const BLOCK_ART = {
    history: { archivo: "hero-history", alto: { 400: 267, 700: 467 } },
    entertainment: { archivo: "hero-entertainment", alto: { 400: 600, 700: 1050 } },
    science: { archivo: "hero-science", alto: { 400: 600, 700: 1050 } },
    nature: { archivo: "hero-nature", alto: { 400: 600, 700: 1050 } },
    globe: { archivo: "hero-geography", alto: { 400: 491, 700: 859 } },
    mixed: { archivo: "hero-mixed", alto: { 400: 567, 700: 992 } }
  };

  function blockArt(art, active) {
    const ancho = active ? 700 : 400;
    const arte = BLOCK_ART[art];
    return `<img src="assets/${arte.archivo}-${ancho}.webp" alt="" width="${ancho}" height="${arte.alto[ancho]}" decoding="async" fetchpriority="${active ? "high" : "low"}">`;
  }

  // La galería en acordeón es el selector de bloque: la carátula elegida se despliega
  // en color y las otras quedan como lomos que se pueden tocar.
  // La competición es una forma de jugar con las colecciones: se muestra al final de la lista con la misma
  // carátula y la misma sangría, pero abre su propia pantalla de ajustes en lugar de desplegar mazos.
  const competitionArt = '<img src="assets/competition-engraving.webp" alt="" width="1000" height="667" decoding="async" loading="lazy">';
  const competitionPanel = audience => `<div class="collection-extra"><button class="gallery-panel panel-competition" data-action="competition-menu" data-competition-audience="${audience}" aria-label="Competición: varios temas al azar de las colecciones">
        <span class="panel-backdrop" aria-hidden="true">${competitionArt}</span>
        <span class="panel-depth-light" aria-hidden="true"></span>
        <span class="panel-art" aria-hidden="true">${competitionArt}</span>
        <span class="panel-depth-ground" aria-hidden="true"></span>
        <span class="collection-foil" aria-hidden="true"></span>
        <span class="collection-index" aria-hidden="true">Varios temas</span>
        <span class="collection-open" aria-hidden="true">→</span>
        <span class="panel-label" aria-hidden="true"><i></i><strong>Competición</strong><small>${audience === "solo" ? "Temas al azar; cuentan todos tus aciertos." : "Temas al azar; gana quien más puntos sume."}</small></span>
      </button></div>`;
  function gallery(competitionAudience = "") {
    return `<div class="gallery" role="group" aria-label="Elige una colección">${Object.values(CT.BLOCKS).map((item, index) => {
      const active = collectionOpen && item.key === selectedBlockKey;
      const total = item.games.length;
      const instruction = active ? "Mazos visibles debajo." : "Toca para ampliar y ver sus mazos.";
      const mazos = active && collectionDetails
        ? `<div class="collection-decks"><h2 data-focus tabindex="-1">${item.name}</h2><p class="lead">Elige un mazo para continuar.</p>${gameList()}</div>`
        : "";
      return `<div class="collection-entry${active ? " active" : ""}"><button class="gallery-panel panel-${item.art}${active ? " active" : ""}" data-action="set-block" data-block="${item.key}" aria-pressed="${active}" aria-expanded="${active}" aria-controls="collection-drawer-${item.key}" aria-label="${item.name}, ${total} ${total === 1 ? "juego" : "juegos"}. ${instruction}">
        <span class="panel-backdrop" aria-hidden="true">${blockArt(item.art, active)}</span>
        <span class="panel-depth-light" aria-hidden="true"></span>
        <span class="panel-art" aria-hidden="true">${blockArt(item.art, active)}</span>
        <span class="panel-depth-ground" aria-hidden="true"></span>
        <span class="collection-foil" aria-hidden="true"></span>
        <span class="collection-index" aria-hidden="true">${total} ${total === 1 ? "mazo" : "mazos"}${CT.Cartera.cerrados(item.key).length ? ` · ${CT.Cartera.cerrados(item.key).length} 🔒` : ""}</span>
        <span class="collection-open" aria-hidden="true">${active ? "−" : "↗"}</span>
        <span class="panel-spine" aria-hidden="true"><i>${item.icon}</i><b>${item.name}</b></span>
        <span class="panel-label" aria-hidden="true"><i></i><strong>${item.name}</strong><small>${item.tagline}</small></span>
      </button><div id="collection-drawer-${item.key}" class="collection-drawer"${active ? "" : " inert"}><div class="collection-drawer-inner">${mazos}</div></div></div>`;
    }).join("")}${competitionAudience ? competitionPanel(competitionAudience) : ""}</div>`;
  }

  // Cuánto del mazo está ya en el álbum y la mejor ronda, en la propia fila del mazo: así se
  // elige con algo más que el nombre. Solo cuando hay algo que contar.
  function progresoMazo(modeKey) {
    const { hechas, total } = dominadas(modeKey);
    const rondas = readRecords()[modeKey]?.rondas || {};
    const mejor = Math.max(0, ...Object.values(rondas).map(r => r.stars || 0));
    if (!hechas && !mejor) return "";
    return `<span class="game-progress"><span class="game-progress-bar" aria-hidden="true"><i style="width:${Math.round(100 * hechas / total)}%"></i></span><small>Dominadas ${hechas} de ${total}${mejor ? ` · mejor ronda ${estrellas(mejor)}` : ""}</small></span>`;
  }
  // Los juegos del bloque en pantalla.
  function gameList() {
    const games = CT.blockGames(selectedBlockKey);
    return `<div class="games" role="group" aria-label="Elige el juego">${games.map((item, index) => {
      const active = item.key === selectedModeKey;
      // Un mazo cerrado se sigue viendo, con su candado: esconderlo haría que nadie
      // supiera que existe, y lo que se vende tiene que poder verse antes de comprarlo.
      const abierto = CT.Cartera.tiene(item.key);
      // El candado va estampado en medio del mazo, sobre su propia lámina, no de adorno
      // al lado del nombre: así se ve de un vistazo cuál está cerrado sin leer una línea.
      // Cuando un mazo no tiene lámina, el sello se queda igual en su hueco.
      const lamina = CT.cardArt(item.key, item.cards[0]) ? CT.animalArt(item.key, item.cards[0]) : "";
      const preview = lamina || !abierto
        ? `<span class="deck-preview${abierto ? "" : " deck-preview-cerrado"}" aria-hidden="true">${lamina}${abierto ? "" : '<span class="deck-candado">🔒</span>'}</span>`
        : "";
      return `<button class="game-row${active ? " active" : ""}${abierto ? "" : " game-row-cerrado"}" data-action="set-mode" data-mode="${item.key}" aria-pressed="${active}"${abierto ? "" : ` aria-describedby="mazo-cerrado-${item.key}"`}>
        ${preview}<span class="deck-chapter" aria-hidden="true">Capítulo ${["I", "II", "III", "IV", "V", "VI", "VII", "VIII"][index] || index + 1}<i>↗</i></span>
        <span class="game-name">${item.name}<span class="solo-lectores">${abierto ? "" : ", cerrado"}</span></span>
        <span class="game-meta"${abierto ? "" : ` id="mazo-cerrado-${item.key}"`}>${abierto ? `${item.cards.length} ${item.cardLabel} · ${item.blurb}` : escapeHtml(CT.Cartera.motivo(item.key).texto)}</span>
        ${abierto ? progresoMazo(item.key) : ""}
      </button>`;
    }).join("")}</div>`;
  }

  // ── Competición: ajustes y rondas en grupo ─────────────────────────────────────────
  // La competición es siempre de las Grandes colecciones: temas al azar, uno por ronda. Se elige con
  // quién antes de llegar aquí, así que cada audiencia tiene su pantalla de ajustes: en solitario esta,
  // en un solo móvil la de preparar la partida y, cada uno en su móvil, la de «Competición con amigos».
  // Las tres comparten maqueta (eyebrow, título, panel de ajustes y un botón para empezar).
  // En solitario hay más medidas entre la corta y «Todos los temas»; con amigos, las de siempre.
  const COMP_SOLO_THEMES = [2, 3, 4, 5, 6, 8, 10, 12];
  function lengthField(rounds, { all = true, more = false } = {}) {
    const todos = CT.Tournament.modes().length;
    const medidas = (more ? COMP_SOLO_THEMES : [3, 5]).filter(n => n < todos).map(n => [n, `${n} temas`]);
    return `<div class="field"><label for="competition-length">Temas a jugar</label><select id="competition-length">${[...medidas, [todos, "Todos los temas"]].map(([n, label]) => `<option value="${n}"${n === todos ? " data-comp-all" : ""}${n === todos && !all ? " hidden disabled" : ""}${n === rounds ? " selected" : ""}>${label}</option>`).join("")}</select></div>`;
  }
  const compLimit = n => `Hasta ${Math.min(Number(n), CT.Tournament.modes().length) * COMP_SOLO_CARDS} jugadas`;
  function competitionMenu() {
    const audience = sessionStorage.getItem('continuum-competition-audience') || 'solo';
    if (audience === 'local') { prepareMultiCompetition(); return; }
    if (audience === 'online' || audience === 'friends') { competitionFriends(); return; }
    screen = 'competition-menu';
    paint(`<div class="shell">${header("back-menu")}
      <section class="setup-section solo-home solo-tournament"><div class="solo-intro"><div class="eyebrow"><span class="eyebrow-line"></span> Competición</div><h2 class="solo-title" data-focus tabindex="-1">Competición en solitario</h2>
        <p class="lead">Temas al azar de las Grandes colecciones, uno detrás de otro, sin repetir. ${COMP_SOLO_CARDS} cartas en cada tema.</p>${vidasAviso("por tema")}<p class="solo-intro-rule">Al final cuentan todos tus aciertos.</p></div>
        ${loadCompetition() ? '<button class="btn btn-secondary btn-block" data-action="resume-competition">Continuar competición en solitario <span>→</span></button>' : ''}
        <div class="panel solo-panel">
          <div class="solo-panel-head"><h3>Qué juegas</h3></div>
          ${lengthField(competitionConfig.rounds, { more: true })}
          <p class="hint" data-comp-limit aria-live="polite">${compLimit(competitionConfig.rounds)}</p>
          ${CT.Ghost.difficultyCards("competition-difficulty", competitionDifficulty).replace('class="field difficulty-field', 'class="field difficulty-field competition-difficulty')}
          <button class="btn btn-primary btn-block" style="margin-top:10px" data-action="start-competition">Empezar competición <span aria-hidden="true">→</span></button>
        </div>
      </section></div>`);
  }

  // Competición con amigos, cada uno en su móvil: temas al azar de las colecciones, cuántos temas,
  // el ritmo (en directo o por turnos) y, en directo, la conexión (internet o la misma Wi-Fi).
  const COMP_PACE_KEY = "hilo-competicion-ritmo-v1";
  // Por turnos, una partida admite hasta 30 cartas (`MAX_CARDS` de js/online/duelo-turnos.js, el
  // tope de las reglas): como mucho cinco temas, y en cada uno las cartas por persona que quepan.
  const COMP_TURN_THEMES = 5, COMP_TURN_CARDS = 30;
  // Dos ritmos, como con un mazo: en directo (una sala) y por turnos (entre dos, en el servidor).
  function compPace() { return CT.Storage.getItem(COMP_PACE_KEY) === "turnos" ? "turnos" : "directo"; }
  // Cuántas cartas por persona y tema se pueden elegir: de 1 a 6 en directo; por turnos, las que
  // quepan en el tope (con 5 temas, 3; con 3, 5). El desplegable no ofrece más de las que se jugarán.
  function compCardsCap(ritmo, temas) {
    if (ritmo !== "turnos") return 6;
    const n = Math.min(Number(temas) || COMP_TURN_THEMES, COMP_TURN_THEMES);
    return Math.max(1, Math.min(6, Math.floor(COMP_TURN_CARDS / (2 * n))));
  }
  const compCardsHelp = temas => {
    const n = Math.min(Number(temas) || COMP_TURN_THEMES, COMP_TURN_THEMES);
    return `Por turnos, con ${n} temas caben como mucho ${compCardsCap("turnos", n)} cartas por persona en cada tema.`;
  };
  // Al cambiar el ritmo o los temas, el desplegable de cartas se ajusta sin repintar la pantalla.
  function compSyncCards() {
    const select = document.getElementById("competition-cards");
    if (!select) return;
    const ritmo = compPace(), temas = Number(document.getElementById("competition-length")?.value) || competitionConfig.rounds;
    const tope = compCardsCap(ritmo, temas);
    [...select.options].forEach(opcion => { opcion.hidden = opcion.disabled = Number(opcion.value) > tope; });
    if (Number(select.value) > tope) select.value = String(tope);
    const ayuda = app.querySelector("[data-comp-cards-help]");
    if (ayuda) ayuda.textContent = compCardsHelp(temas);
  }
  function competitionFriends() {
    screen = "competition-friends";
    const ritmo = compPace();
    const sinRed = navigator.onLine === false;
    const red = sinRed ? "wifi" : liveNet();
    const todosVisible = ritmo === "directo";
    const temas = !todosVisible && competitionConfig.rounds > COMP_TURN_THEMES ? COMP_TURN_THEMES : competitionConfig.rounds;
    const topeCartas = compCardsCap(ritmo, temas), cartas = Math.min(competitionConfig.cards, topeCartas);
    // Lo que solo vale para un ritmo se marca para enseñarlo o esconderlo al cambiarlo. La nota de
    // las cartas va en su propio contenedor: el `display: block` de `.field-help` anularía `hidden`.
    const soloDirecto = ritmo === "directo" ? "" : " hidden", soloTurnos = ritmo === "turnos" ? "" : " hidden";
    // Una competición por enlace dejada a medias se ofrece seguir, sea cual sea el ritmo marcado.
    const enCurso = loadCompetition(COMP_DUEL_KEY), contra = enCurso?.duelo?.rival?.nombre;
    const opcion = (name, clave, titulo, pie, icono, actual) => `<label class="segmented-option${clave === actual ? " is-on" : ""}">
      <input type="radio" name="${name}" value="${clave}"${clave === actual ? " checked" : ""}>
      <i class="duel-option-mark" aria-hidden="true">${glyph(GLYPHS[icono])}</i>
      <span><b>${titulo}</b><small>${pie}</small></span>
    </label>`;
    const grupo = (name, id, etiqueta, opciones, actual, extra = "") => `<div class="field duel-kind-field"${extra}>
      <span class="field-label" id="${id}">${etiqueta}</span>
      <div class="segmented" role="radiogroup" aria-labelledby="${id}">${opciones.map(o => opcion(name, ...o, actual)).join("")}</div>
    </div>`;
    paint(`<div class="shell">${header("back-menu")}
      <section class="setup-section solo-home"><div class="solo-intro"><div class="eyebrow"><span class="eyebrow-line"></span> Competición</div><h2 class="solo-title" data-focus tabindex="-1">Competición con amigos</h2>
        <p class="lead" data-comp-lead>${compLead(ritmo)}</p></div>
        ${enCurso ? `<button class="btn btn-secondary btn-block" data-action="resume-comp-duel">${contra ? `Continuar la competición contra ${escapeHtml(contra)}` : "Continuar tu competición con las mismas cartas"} <span>→</span></button>` : ""}
        <div class="panel solo-panel">
          <div class="solo-panel-head"><h3>Qué jugáis</h3></div>
          ${lengthField(temas, { all: todosVisible })}
          <div class="field"><label for="competition-cards">Cartas por persona en cada tema</label><select id="competition-cards">${[1, 2, 3, 4, 5, 6].map(n => `<option${n === cartas ? " selected" : ""}${n > topeCartas ? " hidden disabled" : ""}>${n}</option>`).join("")}</select>
            <div style="margin-bottom:14px" data-comp-turn-field${soloTurnos}><small class="field-help" data-comp-cards-help>${compCardsHelp(temas)}</small></div></div>
          <div class="solo-panel-head"><h3>Cómo jugáis</h3></div>
          ${grupo("comp-pace", "comp-pace-label", "Ritmo", [["directo", "En directo", "Por turnos en una sala", "directo"], ["turnos", "Por turnos", "Cada uno cuando pueda", "turnos"]], ritmo)}
          ${grupo("live-net", "comp-net-label", "Conexión", [["internet", "Por internet", "Cada uno donde esté", "internet"], ["wifi", "Sin internet", "Cerca, en la misma Wi-Fi", "wifi"]], red, ` data-comp-net-field${soloDirecto}`)}
          ${sinRed ? `<p class="hint" data-offline-note data-comp-net-field${soloDirecto}>No hay internet: jugaréis por la Wi-Fi.</p>
          <p class="hint" data-offline-turnos data-comp-turn-field${soloTurnos}>${SIN_RED_COMP_TURNOS}</p>` : ""}
          <div data-comp-net-field${soloDirecto}>${CT.ManoInicial.maximoField()}</div>
          ${CT.Tiempo.field("amigos", { porDefecto: 15 })}
          <div class="field duel-identity-field">
            <label for="duel-name">Tu nombre de perfil</label>
            <div class="duel-identity"><span class="duel-avatar" aria-hidden="true">${CT.Avatares.markup(duelName(), { size: 38, seed: CT.Avatares.ownSeed() })}</span><input id="duel-name" type="text" readonly aria-readonly="true" value="${escapeHtml(duelName())}"></div>
            <small class="field-help">Se usará en la partida. Puedes cambiarlo en Atlas.</small>
          </div>
          <button class="btn btn-primary btn-block" style="margin-top:10px" data-action="comp-friends-start"><span data-comp-start>${compStartLabel(ritmo)}</span> <span>→</span></button>
        </div>
      </section>
    </div>`);
  }
  // La entradilla también depende del ritmo: por turnos no se juega a la vez ni se suman
  // puntos por tema, sino que gana quien más acierte en total (como dice la Guía).
  function compLead(ritmo) {
    return ritmo === "turnos"
      ? "Cada uno en su móvil. Varios temas al azar de las Grandes colecciones, por turnos entre dos; gana quien más acierte en total."
      : "Cada uno en su móvil. Varios temas al azar de las Grandes colecciones, por turnos en una sala. Ganas un punto por tema ganado y pierdes uno por cada carta que te quede después de la primera.";
  }
  const compStartLabel = () => "Empezar competición";
  // Un duelo o una competición por turnos se guarda en el servidor entre jugada y jugada: sin
  // internet no se puede crear. Se dice antes de pulsar y, si se pulsa igual, al pulsar.
  const SIN_RED_TURNOS = "Sin internet no se puede crear un duelo por turnos. Podéis jugar en directo, también por la Wi-Fi.";
  const SIN_RED_COMP_TURNOS = "Sin internet no se puede crear una competición por turnos. Podéis jugarla en directo, también por la Wi-Fi.";
  function avisoSinRed(texto) { CT.toast(texto, 3500); announce(texto); }
  function startCompFriends() {
    const opciones = competitionOptions(), ritmo = compPace();
    const red = app.querySelector('input[name="live-net"]:checked')?.value || liveNet();
    if (ritmo === "turnos") {
      if (navigator.onLine === false) { avisoSinRed(SIN_RED_COMP_TURNOS); return; }
      const competicion = { rounds: Math.min(opciones.rounds, COMP_TURN_THEMES), cards: opciones.cards };
      turnDuelReady.then(() => CT.TurnDuel?.open({ competition: competicion, back: backMenu }));
      return;
    }
    if (red === "wifi") { CT.LocalMultiplayer.open({ modeKey: selectedModeKey, competition: opciones, onBack: competitionFriends }); return; }
    launchOnline("", opciones, { createOnly: true });
  }

  function competitionOptions() {
    competitionConfig = {rounds:Number(document.getElementById('competition-length')?.value)||competitionConfig.rounds, cards:Number(document.getElementById('competition-cards')?.value)||competitionConfig.cards};
    return {...competitionConfig};
  }
  function prepareMultiCompetition() {
    pendingTournament = competitionOptions();
    setup();
    document.getElementById('hand-size').value = String(pendingTournament.cards);
    document.getElementById('hand-size').closest('.field').insertAdjacentHTML('beforebegin', lengthField(pendingTournament.rounds));
    if (multiCompetitionPending() && !app.querySelector('[data-action="competition-resume"]')) app.querySelector('.setup-section .panel').insertAdjacentHTML('beforebegin', '<button class="btn btn-secondary btn-block" data-action="competition-resume">Continuar la competición guardada <span>→</span></button>');
    // Los temas salen al azar: el mazo que estuviera elegido no pinta nada en esta pantalla.
    app.querySelector('.setup-section > .eyebrow')?.remove();
    app.querySelector('.setup-section h2').outerHTML = '<div class="eyebrow"><span class="eyebrow-line"></span> Competición</div><h2 data-focus tabindex="-1">Competición en un solo móvil</h2>';
    app.querySelector('.setup-section .lead').textContent = `Temas al azar de las Grandes colecciones, uno detrás de otro. ${CT.Tournament.PUNTOS}`;
    const cap = document.getElementById("competition-cap");
    const lead = app.querySelector(".setup-section .lead");
    const original = lead.textContent;
    cap.addEventListener("change", () => { lead.textContent = cap.checked ? CT.Tournament.LIMITADOS : original; });
    const etiquetaCartas = app.querySelector('label[for="hand-size"]');
    if (etiquetaCartas) etiquetaCartas.innerHTML = 'Cartas por persona en cada tema<small>En la mano de cada jugador</small>';
  }
  // Una competición guardada que ya terminó no se ofrece seguir: solo enseñaría el marcador final.
  function multiCompetitionPending() {
    try {
      const saved = JSON.parse(CT.Storage.getItem(MULTI_COMP_KEY) || "null");
      return !!saved?.tournament && !(saved.winners && saved.tournament.index + 1 >= saved.tournament.queue.length);
    } catch { return false; }
  }
  // La competición se juega sin poderes, como dice la Guía: ni Fantasma ni Pulso en ningún tema.
  function startTournamentRound(t, players, starter, excludedCardId = null) {
    selectedModeKey = t.queue[t.index];
    selectedBlockKey = CT.blockOf(selectedModeKey).key;
    cardsById = new Map(CT.cards(selectedModeKey).map(c=>[c.id,c]));
    const deck = shuffle(CT.uniqueValueIds(selectedModeKey, CT.cards(selectedModeKey).map(c=>c.id).filter(id => id !== excludedCardId)));
    const handSize = Math.min(t.handSize, Math.floor((deck.length-2)/players.length));
    const powers = CT.Powers.create(deck,players.length,handSize,false,false);
    const roster = players.map(p=>({id:p.id,name:p.name,hand:deck.splice(0,handSize),pulseUsed:false,shieldRound:0}));
    const timeline=[deck.shift()];
    roster.forEach(p=>p.hand.forEach(id=>CT.Powers.claim(powers,id,p.id,deck)));
    game={mode:selectedModeKey,tournament:t,pulse:false,...powers,players:roster,deck,discard:[],timeline,starterCardIds:excludedCardId==null?[]:[excludedCardId],current:starter,starter,turnsInRound:0,round:1,winner:null,winners:null,tournamentIntro:true,pulseTurn:null,pulseGift:null,turnSeconds:CT.Tiempo.get("local")};
    selectedCardId=null;pendingIndex=null;result=null;saveGame();renderTournamentIntro();
  }
  function nextTournamentRound() {
    if (!game?.tournament || !game.winners || game.tournament.index+1>=game.tournament.queue.length) return;
    startTournamentRound(CT.Tournament.next(game.tournament,game.players,game.winners),game.players,(game.starter+1)%game.players.length);
  }
  function resumeMultiCompetition() {
    try {
      const saved=JSON.parse(CT.Storage.getItem(MULTI_COMP_KEY));
      CT.Saves.validate(saved,saved.mode);
      if (!saved.tournament?.queue?.every(CT.has) || saved.tournament.queue[saved.tournament.index]!==saved.mode) throw Error('Competición inválida');
      game=saved;selectedModeKey=game.mode;selectedBlockKey=CT.blockOf(game.mode).key;
      cardsById=new Map(game.savedDeck.map(c=>[c.id,c]));selectedCardId=null;pendingIndex=null;result=null;
      if(game.winners) renderWinner(game.players.filter(p=>game.winners.includes(p.id))); else if(game.tournamentIntro !== false) renderTournamentIntro(); else renderPass();
    } catch { showToast('No se pudo recuperar la competición guardada'); }
  }
  function renderTournamentIntro() {
    screen = "tournament-intro";
    const mode = currentMode();
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel pass-card comp-splash">
      <div class="chapter-art" aria-hidden="true">${blockArt(CT.blockOf(game.mode).art, true)}</div>
      ${CT.Tournament.journey(game.tournament)}
      <div class="chapter-number">Tema ${game.tournament.index + 1} de ${game.tournament.queue.length}</div>
      <h2 data-focus tabindex="-1"><span class="comp-splash-lead">Competición · tema ${game.tournament.index + 1}</span>${escapeHtml(mode.name)}</h2>
      <button class="btn btn-block comp-splash-start" data-action="competition-round-start">Empezar</button>
    </div></section></div>`);
  }

  // ── Portada, «Volver» y Retos rápidos ──────────────────────────────────────────────
  function homeMasthead() {
    return `<section class="home-masthead" aria-label="Continuum, un juego para ordenar y comparar">
      <div class="home-crest" aria-hidden="true"><img src="assets/continuum-emblem-800.webp" alt="" width="800" height="533" decoding="async" fetchpriority="high"></div>
      <div class="home-wordmark">Continuum</div>
      <div class="home-tagline">Ordena. Compara. Acierta.</div>
      <div class="home-ornament" aria-hidden="true"><span></span><i></i><span></span></div>
    </section>`;
  }

  // El perfil entra por aquí y no por la cabecera: es un destino de la portada, como la
  // colección, y la barra de arriba ya tiene su trabajo con las acciones de cada pantalla.
  function homeNav() {
    return CT.UI.nav(screen);
  }


  function backMenu() {
    // La bienvenida no tiene nada detrás: hasta tener nombre no se entra en el juego.
    if (screen === "bienvenida" || screen === "entrada") return;
    CT.prepareReturn?.();
    // Tras una partida, la pantalla desde la que se empezó queda arriba del rastro y es
    // también la que se ve: volver a ella no sería volver a ningún sitio.
    while (navigationTrail.length && screenGroup(navigationTrail.at(-1).screen) === screenGroup(screen)) navigationTrail.pop();
    if (screen !== 'enciclopedia' && navigationTrail.length) {
      const previous = navigationTrail.pop();
      navigatingBack = true;
      if (previous.mode !== selectedModeKey) setMode(previous.mode);
      selectedBlockKey = previous.block;
      pendingTournament = previous.tournament; collectionOpen = previous.collectionOpen;
      collectionDetails = previous.collectionDetails; collectionIndexExpanded = previous.collectionIndexExpanded; jugarSection = previous.jugarSection || null;
      homeDestination = previous.homeDestination; profileReturn = previous.profileReturn;
      const render = {'home':home, 'jugar':jugarView, 'duelos':duelsView, 'competition-menu':competitionMenu, 'setup':setup, 'solo-home':soloHome, 'duel-home':duelHome, 'friends-join':friendsJoin, 'competition-friends':competitionFriends, 'perfil':perfilView, 'duelo-intro':duelIntro, 'quick-challenges':quickChallenges}[previous.screen];
      if (render) render();
      else if (previous.screen.startsWith('hub-') && CT.ModeHubs) CT.ModeHubs.open(previous.screen);
      else { screen = previous.screen; paint(previous.html); }
      return;
    }
    // Sin rastro (por ejemplo, tras recargar) se vuelve al menú que contiene esta pantalla.
    if (screen !== 'enciclopedia') navigatingBack = true;
    if (screen === 'setup' && pendingTournament) { pendingTournament=null;if (sessionStorage.getItem('continuum-competition-audience') === 'local') CT.ModeHubs.open('hub-friends-local'); else competitionMenu();return; }
    if (["setup", "solo-home", "duel-home", "online-loading", "online-error"].includes(screen)) jugarView();
    else if (screen === "duelo-intro") duelHome();
    else if (screen === "friends-join" || screen === "competition-friends") CT.ModeHubs?.open('hub-friends-online');
    else if (screen === "competition-menu") CT.ModeHubs.open({ local: 'hub-friends-local', online: 'hub-friends-online', friends: 'hub-friends' }[sessionStorage.getItem('continuum-competition-audience')] || 'hub-solo');
    else if (screen === "quick-challenges") jugarView();
    else if (screen === "enciclopedia") app.querySelector('[data-action="enc-back"]')?.click();
    else if (screen === "perfil" && profileReturn === "solo-home") soloHome();
    else home();
  }

  function quickActions() {
    const resume = game && !game.winners;
    // Una partida online a medias (saliste de la mesa o cerraste el juego) va primero: los demás te esperan.
    const buttons = (CT.PartidaEnCurso?.boton() || '') + (resume ? '<button class="btn btn-secondary" data-action="continue">Continuar partida</button>' : '');
    return buttons ? `<section class="quick-actions" aria-label="Jugar ahora">${buttons}</section>` : '';
  }
  // «Volver a la partida»: la mesa online que se dejó a medias (js/online/partida-en-curso.js). Se entra como
  // por su enlace; si ya no se puede (terminó o te sacaron), cada modo lo dice y deja de ofrecerse.
  async function resumeOnline() {
    const pending = CT.PartidaEnCurso?.lee();
    if (!pending) { home(); return; }
    if (pending.tipo === 'quick') { quickChallenges({ quickRoom: pending.code }); return; }
    const online = await import("../online/online.js");
    await online.openOnlineMode({ roomCode: pending.code, modeKey: pending.mode, onBack: () => CT.ModeHubs ? CT.ModeHubs.open("hub-online") : home() });
  }
  function quickChallenges(target) {
    screen = "quick-challenges";
    const render=(html, playing) => {screen = playing === "lobby" ? "quick-lobby" : playing ? "quick-game" : "quick-challenges"; paint(html);};
    if (target?.resume) CT.Quick.resume(render);
    else if (target?.quickLocal) CT.Quick.joinLocal(render, target.quickLocal);
    else if (target?.quickRoom || target?.quickDuel) CT.Quick.open(render, target);
    else if(sessionStorage.getItem('continuum-entry-route')==='quick') CT.Quick.openSolo(render);
    else if(sessionStorage.getItem('continuum-entry-route')==='local-quick') CT.Quick.openLocal(render);
    else if(sessionStorage.getItem('continuum-entry-route')==='wifi-join-quick') CT.Quick.openNetwork(render, 'local', 4, 'join');
    else if(sessionStorage.getItem('continuum-entry-route')==='online-quick') CT.Quick.openDuel(render);
    else CT.Quick.open(render);
  }

  // ── Bienvenida ─────────────────────────────────────────────────────────────────────
  //
  // La primera vez que se entra, el juego pregunta el nombre. El avatar ya está asignado al invitado y no cambia al escribir. Quien ya tenía nombre de antes se reconoce y no pasa por aquí
  // (`CT.Identidad.reconoce`).
  let bienvenidaNombre = "";
  function bienvenida(error = "") {
    screen = "bienvenida";
    const nombre = bienvenidaNombre || CT.Identidad.nombre();
    paint(`<div class="shell bienvenida-shell"><section class="bienvenida">
      <button class="bienvenida-avatar avatar-picker-trigger" type="button" data-action="identidad-avatar" data-avatar-vivo aria-label="Elegir avatar">${CT.Avatares.markup(nombre, { size: 112, seed: CT.Avatares.ownSeed() })}<span class="avatar-picker-cue">Elegir avatar <span aria-hidden="true">✦</span></span></button>
      <h1 data-focus tabindex="-1">Bienvenido a Continuum</h1>
      <p class="lead">¿Cómo quieres que te llamemos?</p>
      <form class="bienvenida-form" data-bienvenida="nombre" novalidate>
        <label class="solo-lectores" for="bienvenida-nombre">Tu apodo</label>
        <input id="bienvenida-nombre" type="text" autocomplete="nickname" maxlength="${CT.Identidad.MAX}" placeholder="Tu apodo" value="${escapeHtml(nombre)}" aria-describedby="bienvenida-error bienvenida-pista bienvenida-datos">
        <p id="bienvenida-error" class="bienvenida-error" role="alert">${escapeHtml(error)}</p>
        ${CT.textSizePicker?.() || ""}
        <button class="btn btn-primary btn-block" type="submit">Empezar a jugar <span aria-hidden="true">→</span></button>
      </form>
      <p class="hint" id="bienvenida-pista">Toca el avatar para elegirlo. Podrás cambiarlo después.</p>
      <p class="hint bienvenida-datos" id="bienvenida-datos">Tu progreso se guarda en un servidor junto a tu apodo, sin pedirte correo ni nombre real. El ranking es opcional: te lo preguntamos ahora y podrás cambiarlo después en Ajustes. <a href="privacidad.html" target="_blank" rel="noopener">Privacidad</a> · <a href="terminos.html" target="_blank" rel="noopener">Condiciones</a></p>
    </section></div>`);
  }

  // ── Entrada (iPhone) ───────────────────────────────────────────────────────────────
  //
  // Antes de la bienvenida, en la app de iPhone se elige cómo entrar: con la cuenta de Apple (el progreso
  // sigue al cambiar de móvil) o como invitado. Solo la primera vez y solo donde Apple está disponible; en la
  // web, en Android y sin conexión se pasa directo a la bienvenida. Elegir invitado no cierra la puerta:
  // Apple sigue en el Atlas («Tu cuenta y tus datos»).
  const ENTRADA_ELEGIDA = "continuum-entrada-elegida-v1";
  function pideEntrada() {
    if (!CT.Accounts?.ready || !CT.Accounts.appleDisponible) return false;
    try { return !CT.Storage.getItem(ENTRADA_ELEGIDA); } catch { return false; }
  }
  function entrada(error = "") {
    screen = "entrada";
    paint(`<div class="shell bienvenida-shell entrada-shell"><section class="bienvenida entrada">
      <img class="entrada-emblema" src="assets/continuum-emblem-800.webp" alt="" width="800" height="533" decoding="async">
      <h1 data-focus tabindex="-1">Bienvenido a Continuum</h1>
      <p class="lead">¿Cómo quieres entrar?</p>
      <div class="entrada-opciones">
        ${CT.Accounts.appleButton('data-action="entrada-apple"')}
        <button class="btn btn-secondary btn-block" data-action="entrada-invitado">Jugar como invitado</button>
      </div>
      <p id="entrada-error" class="bienvenida-error" role="alert">${escapeHtml(error)}</p>
      <p class="hint">Con Apple conservas tu progreso si cambias de móvil o reinstalas el juego. El juego no pide a Apple tu nombre ni tu correo. Como invitado juegas igual, y puedes entrar con Apple más adelante desde el Atlas.</p>
      <p class="hint bienvenida-datos"><a href="privacidad.html" target="_blank" rel="noopener">Privacidad</a></p>
    </section></div>`);
  }
  async function entradaConApple() {
    app.querySelectorAll(".entrada-opciones button").forEach(b => { b.disabled = true; });
    try {
      try { CT.Storage.setItem(ENTRADA_ELEGIDA, "apple"); } catch { /* sin almacenamiento */ }
      // Si sale bien, la app se recarga ya con la cuenta de Apple: con nombre propio va a Inicio y, si es
      // nueva, a la bienvenida para elegirlo.
      await CT.Accounts.entraConApple();
    } catch (error) {
      try { CT.Storage.removeItem(ENTRADA_ELEGIDA); } catch { /* sin almacenamiento */ }
      if (screen !== "entrada") return;
      const cancelado = error?.code === "apple/cancelled" || /cancel/i.test(error?.message || "");
      entrada(cancelado ? "" : (error?.message || "No se pudo entrar con Apple. Vuelve a intentarlo o juega como invitado."));
      if (!cancelado) app.querySelector('[data-action="entrada-apple"]')?.focus();
    }
  }
  function entradaInvitado() {
    try { CT.Storage.setItem(ENTRADA_ELEGIDA, "invitado"); } catch { /* sin almacenamiento */ }
    if (CT.Identidad.reconoce()) home(); else bienvenida();
  }

  // El nombre se guarda también en la cuenta, si la hay: es el del ranking y los duelos.
  // El nombre es público en el ranking y no puede repetirse: si otra cuenta ya lo usa, el
  // error llega hasta la bienvenida o el Atlas, que vuelven a pedir otro.
  async function guardaNombre(nombre) {
    const problema = CT.Identidad.problema(nombre);
    if (problema) throw Error(problema);
    if (!CT.Accounts?.ready || !CT.Accounts.renombra) return;
    await CT.Accounts.renombra(CT.Identidad.limpia(nombre));
  }

  // Quien puso su nombre sin conexión (o antes de que hubiera cuenta) lo tiene en el móvil pero no en el
  // ranking, donde seguiría apareciendo como «Jugador ####». Al abrir con cuenta se publica; si el nombre
  // lo tiene ya otra persona, se avisa en vez de dejarlo así sin decir nada.
  async function sincronizaNombrePendiente() {
    const nombre = CT.Identidad.nombre();
    if (!nombre || !CT.Accounts?.ready || !CT.Accounts.profile || CT.Accounts.profile.alias === nombre) return;
    try { await CT.Accounts.renombra(nombre); }
    catch (error) {
      if (/ya está en uso/.test(error?.message || "")) showToast(`«${nombre}» ya lo usa otra persona: en el ranking apareces como ${CT.Accounts.profile.alias}. Cámbialo en el Atlas.`);
    }
  }


  async function bienvenidaNombreEnviado(boton) {
    const nombre = CT.Identidad.limpia(document.getElementById("bienvenida-nombre")?.value);
    bienvenidaNombre = nombre;
    if (boton) boton.disabled = true;
    try {
      await guardaNombre(nombre);
      CT.Identidad.guarda({ nombre });
    } catch (error) {
      bienvenida(error.message || "No se pudo guardar el nombre.");
      document.getElementById("bienvenida-nombre")?.focus();
      return;
    }
    bienvenidaNombre = "";
    // Con el nombre puesto se entra en Inicio. La guía no se abre sola: está en la barra de
    // abajo (y en «Ver el manual», bajo «Jugar» en la portada) para quien quiera verla.
    home();
    // En seguida, como siguiente paso del registro (con retraso saltaría encima de lo que ya se esté tocando), la
    // pregunta del ranking público; avisa de que se cambia en Ajustes. No sale con menos de 14 años sin permiso,
    // sin cuenta o si ya contestó (accounts.js, askRanking).
    CT.Accounts?.preguntaRanking?.();
  }

  // ── Inicio ─────────────────────────────────────────────────────────────────────────
  // La portada tiene dos puertas y nada más: jugar y el reto del día (el atlas vive en la barra). Encima,
  // solo cuando hay algo pendiente, el aviso de los duelos en los que te toca.
  function home() {
    sessionStorage.removeItem('continuum-entry-route');
    sessionStorage.removeItem('continuum-competition-audience');
    CT.Quick.leave();
    pendingTournament = null;
    screen = "home";
    paint(`<div class="shell home-shell home-doors-shell">${header()}
      ${homeMasthead()}${quickActions()}
      <div id="home-duels" class="home-duels"></div>
      <section class="home-doors" aria-label="Qué quieres hacer">
        ${homeDoor("jugar", "Jugar", "Colecciones, retos rápidos y competición.", "home-door-jugar", 344, 378)}
        ${dailyDoor()}
      </section>
      ${homeNav()}
    </div>`);
    refreshDuelBanner();
    // La pregunta de los avisos (js/nube/push.js), una vez, para quien ya terminó el registro antes de que existiera.
    CT.PushNotifications?.pregunta?.().catch(() => {});
  }

  // `ancho` solo lo lleva una ilustración propia de la portada; las demás son las
  // portadas de 700 px de las familias.
  function homeDoor(action, title, text, art, alto, ancho = 0) {
    const src = ancho ? `assets/${art}.webp` : `assets/${art}-700.webp`;
    return `<button class="home-door" data-action="${action}">
      <span class="home-door-art" aria-hidden="true"><img src="${src}" alt="" width="${ancho || 700}" height="${alto}" decoding="async"></span>
      <span class="home-door-copy"><b>${title}</b><small>${text}</small><span class="home-door-cta" aria-hidden="true">Entrar →</span></span>
    </button>`;
  }

  // El mazo del día es sorpresa: la portada no lo nombra ni enseña su ilustración, y se
  // descubre al empezar. Una vez jugado ya no hay nada que esconder y se dice cuál fue.
  function dailyDoor() {
    const dia = today();
    const records = dailyRecords(), hecho = records.days?.[dia], racha = dailyStreak(records);
    const pendiente = !hecho && (dailyFamily(dia) === 'quick' ? CT.Quick.dailyPending(dia) : loadDaily());
    // Sin racha no se dice nada: la línea solo aparece cuando hay días que contar.
    const rachaTexto = racha ? `<span class="home-daily-streak">${glyph(GLYPHS.racha)}<span>${racha} ${racha === 1 ? "día seguido" : "días seguidos"}</span></span>` : "";
    const detalle = hecho
      ? `${hecho.family === 'quick' ? 'Reto rápido' : escapeHtml(CT.mode(dailyModeKey(dia)).name)}: <strong>${hecho.hits} de ${hecho.total}</strong>`
      : `${dailyFamily(dia) === "quick" ? CT.Quick.dailyChallenge(dia).cards - 1 : DAILY_CARDS} cartas · un intento`;
    const copy = `<b>Reto diario</b>
      <small>${detalle}</small>
      ${rachaTexto}`;
    const arte = `<span class="home-door-art home-daily-art" aria-hidden="true"><img src="assets/menu-daily.webp" alt="" width="1536" height="1024" decoding="async"></span>`;
    if (hecho) return `<article class="home-door home-door-daily is-done">${arte}<span class="home-door-copy">${copy}
      <button class="btn btn-secondary home-daily-share" data-action="share-daily-home">Compartir resultado</button></span></article>`;
    return `<button class="home-door home-door-daily" data-action="daily-start">${arte}<span class="home-door-copy">${copy}
      <span class="home-door-cta" aria-hidden="true">${pendiente ? "Continuar el reto" : "Jugar el reto de hoy"} →</span></span></button>`;
  }

  // La hoja de calendario del día: el reto es de hoy y cambia mañana, y eso es lo que
  // dice el dibujo, sin desvelar de qué mazo va. Trazos con los colores de la edición.
  // Una alegoría neutral de Continuum: cartas sin tema, órbitas y una línea temporal.
  // Prepara la sorpresa sin adelantar el mazo que saldrá en la ruleta.
  function dailyMysteryArt() {
    return `<svg class="daily-mystery-art" viewBox="0 0 260 180" role="presentation">
      <g class="daily-mystery-orbits">
        <ellipse cx="130" cy="88" rx="105" ry="68"/>
        <ellipse cx="130" cy="88" rx="82" ry="51"/>
        <path d="M130 13v11M130 152v11M24 88h13M223 88h13"/>
      </g>
      <g class="daily-mystery-cards">
        <g transform="rotate(-11 91 91)">
          <rect class="daily-mystery-card" x="48" y="37" width="86" height="112" rx="7"/>
          <path class="daily-mystery-card-line" d="M60 52h62M60 134h62"/>
          <circle class="daily-mystery-card-seal" cx="91" cy="91" r="17"/>
        </g>
        <g transform="rotate(11 169 91)">
          <rect class="daily-mystery-card" x="126" y="37" width="86" height="112" rx="7"/>
          <path class="daily-mystery-card-line" d="M138 52h62M138 134h62"/>
          <circle class="daily-mystery-card-seal" cx="169" cy="91" r="17"/>
        </g>
        <rect class="daily-mystery-card daily-mystery-card-main" x="87" y="27" width="86" height="122" rx="8"/>
        <path class="daily-mystery-card-line" d="M100 43h60M100 133h60"/>
        <path class="daily-mystery-diamond" d="m130 47 7 7-7 7-7-7Z"/>
      </g>
      <path class="daily-mystery-thread-shadow" d="M65 94c19-29 42-29 65 0s46 29 65 0c-19-29-42-29-65 0s-46 29-65 0Z"/>
      <path class="daily-mystery-thread" d="M65 94c19-29 42-29 65 0s46 29 65 0c-19-29-42-29-65 0s-46 29-65 0Z"/>
      <g class="daily-mystery-timeline">
        <path d="M42 159h176"/>
        <circle cx="62" cy="159" r="4"/><circle cx="96" cy="159" r="3"/>
        <circle cx="130" cy="159" r="5"/><circle cx="164" cy="159" r="3"/>
        <circle cx="198" cy="159" r="4"/>
      </g>
    </svg>`;
  }

  function shareDailyFromHome() {
    const dia = today(), records = dailyRecords(), hecho = records.days?.[dia];
    if (!hecho) return;
    compartir(shareText(hecho.family === 'quick' ? 'Reto rápido' : CT.mode(dailyModeKey(dia)).name, dia, hecho.hits, hecho.total, hecho.sequence || [], records.streak), "Resultado copiado");
  }

  // El aviso solo existe cuando hay algo que hacer, y lleva siempre a la lista de duelos:
  // ahí cada uno dice contra quién es, a quién le toca y cómo va, y se entra tocándolo.
  let pendingDuels = [];
  // Desde la primera vez que se ven los duelos (en la portada o en su lista), lo que haga el rival los pone al día solo.
  let duelsWatched = false;
  function watchDuels() {
    if (duelsWatched) return;
    duelsWatched = true;
    turnDuelReady.then(() => CT.TurnDuel?.watch?.(duelsChanged));
  }
  function refreshDuelBanner() {
    const box = document.getElementById("home-duels");
    if (!box) return;
    watchDuels();
    const quickDuels = Promise.resolve(CT.Quick?.duels?.() || []).catch(() => []);
    Promise.all([turnDuelReady.then(() => CT.TurnDuel?.list?.() || []), quickDuels]).then(([partidas, quick]) => {
      if (!box.isConnected || screen !== "home") return;
      pendingDuels = CT.TurnDuel.pending?.(partidas) || [];
      const quickPending = CT.TurnDuel.pendingQuick?.(quick) || [], quickTurn = quickPending.filter(d => d.grupo !== "retado").length;
      const n = pendingDuels.length + quickPending.length;
      if (!n) { box.innerHTML = ""; return; }
      const turnos = pendingDuels.filter(g => g.status === "playing").length + quickTurn, retos = n - turnos;
      const detalle = [turnos ? `${turnos} ${turnos === 1 ? "te espera" : "te esperan"}` : "", retos ? `${retos} ${retos === 1 ? "reto nuevo" : "retos nuevos"}` : ""].filter(Boolean).join(" · ");
      box.innerHTML = `<button class="home-duels-banner" data-action="duels-open"><span class="home-duels-mark" aria-hidden="true">⚔</span><span><b>${n === 1 ? "Tienes un duelo pendiente" : `Tienes ${n} duelos pendientes`}</b><small>${detalle}</small></span><i aria-hidden="true">→</i></button>`;
    }).catch(() => { /* sin conexión no hay aviso: la portada sigue igual */ });
  }

  function openPendingDuels() { duelsView(); }

  // Todos tus duelos por turnos, agrupados por lo que esperan: tu turno, el del rival,
  // retos recibidos, invitaciones enviadas e historial.
  function duelsView() {
    CT.TurnDuel?.leave?.();
    CT.Quick?.leave?.();
    screen = "duelos";
    paint(`<div class="shell">${header("back-menu")}
      <section class="setup-section perfil-section">
        <header class="atlas-page-heading illustrated-heading"><img class="illustrated-heading-art" src="assets/voyage-duels-v1.webp" alt="" aria-hidden="true" decoding="async"><div class="eyebrow">Cara a cara</div><h1 data-focus tabindex="-1">Tus duelos</h1></header>
        <section class="panel turn-duel-profile" id="turn-duels-list"><p role="status">Cargando tus duelos…</p></section>
      </section>
      ${homeNav()}
    </div>`);
    loadDuelsList();
  }
  let duelsShown = {};
  function loadDuelsList() {
    const box = document.getElementById("turn-duels-list");
    watchDuels();
    // Un solo listado: los duelos de Grandes colecciones y los de Retos rápidos, en los mismos grupos.
    const quickDuels = Promise.resolve(CT.Quick?.duels?.() || []).catch(() => []);
    Promise.all([turnDuelReady.then(() => CT.TurnDuel?.list?.() || []).catch(error => quickDuels.then(q => { if (q.length) return []; throw error; })), quickDuels]).then(([partidas, quick]) => {
      if (!box?.isConnected || screen !== "duelos") return;
      // Se repinta también con la lista a la vista: lo desplegado sigue desplegado y, sin cambios, no se toca nada.
      const html = CT.TurnDuel.profileMarkup(partidas, quick).replace(/^<h2>Tus duelos<\/h2>/, "");
      if (html === duelsShown.html && box === duelsShown.box) return;
      duelsShown = { box, html };
      const title = d => {
        const summary = d.querySelector("summary");
        return (window.ContinuumLanguage?.originalText(summary) ?? summary?.textContent)?.replace(/\d+/g, "").trim();
      };
      const open = new Set([...box.querySelectorAll("details[open]")].map(title));
      box.innerHTML = html;
      box.querySelectorAll("details").forEach(d => { if (open.has(title(d))) d.open = true; });
    }).catch(() => { if (box?.isConnected && screen === "duelos" && box.querySelector('[role="status"]')) box.innerHTML = '<p>No se pudieron cargar los duelos. Comprueba tu conexión y vuelve a intentarlo.</p>'; });
  }

  // Un reto o un turno que llega con el juego abierto o en segundo plano: la portada y «Tus duelos» se ponen al día al
  // volver a la app o al recibir el aviso, sin tener que cambiar de pantalla.
  function duelsChanged() {
    if (document.visibilityState === "hidden") return;
    if (screen === "home") refreshDuelBanner();
    else if (screen === "duelos") loadDuelsList();
  }
  document.addEventListener("visibilitychange", duelsChanged);
  window.addEventListener("continuum:duels-changed", duelsChanged);

  // Después de tocar un duelo (rendirse, archivar, bloquear…) se repinta la pantalla
  // desde la que se tocó.
  function duelsRefresh() { screen === "duelos" ? duelsView() : perfilView(); }

  // «Jugar» lleva a la pantalla de la modalidad de la que se viene (Jugar solo, Un solo
  // móvil…). Las rutas de Retos rápidos (`local-quick`, `wifi-join-quick`…) cuentan como
  // la suya sin el sufijo.
  const HUB_FOR_ROUTE = { local: 'hub-friends-local', wifi: 'hub-friends-online', online: 'hub-friends-online', 'wifi-join': 'hub-friends-online' };
  function jugarView() {
    CT.Quick.leave();
    pendingTournament = null;
    const entry = sessionStorage.getItem('continuum-entry-route') || '';
    const hub = HUB_FOR_ROUTE[entry.replace(/-quick$/, '')] || 'hub-solo';
    if (CT.ModeHubs) CT.ModeHubs.open(hub); else home();
  }

  // Entrada editorial: la cabecera ya está en su lugar. No viaja ninguna portada,
  // no se mide su geometría ni se bloquea la navegación esperando una animación.
  function openMode(modeKey) {
    // Si el mazo no es suyo, `setMode` ya ha pintado la explicación: pintar el menú
    // encima la borraría y dejaría un botón que no hace nada.
    if (!setMode(modeKey)) return;
    collectionOpen = true;
    collectionDetails = true;
    // Inicio ya determinó el formato. Tras elegir mazo se pasa a los ajustes
    // o a la sala sin volver a preguntar cómo jugar.
    const entry = sessionStorage.getItem('continuum-entry-route');
    if (entry === 'collections') { soloHome(); return; }
    if (entry === 'local') { setup(); return; }
    // Cada uno en su móvil (por internet o, si se llegó desde «Unirme» por Wi-Fi, `wifi`):
    // con el mazo elegido se decide el ritmo.
    if (entry === 'online' || entry === 'wifi') { duelHome(); return; }
    // Sin ruta, o con una que no elige mazo (Retos rápidos y similares), el mazo se juega en
    // solitario: el formato se decide siempre antes de elegir mazo, nunca después.
    soloHome();
  }

  // ── Diagnóstico y avisos de fallo ──────────────────────────────────────────────────
  // Lo que hace falta para depurar un fallo a distancia: qué versión hay instalada,
  // en qué pantalla estaba la persona y a qué hora. Se usa tanto en la pantalla de
  // «algo ha fallado» de más abajo como en el botón de comentarios de Ajustes, para no
  // mantener dos formatos distintos del mismo informe.
  function buildDiagnostics(extra = "") {
    const english = window.ContinuumLanguage?.current === "en";
    const version = CT.APP_VERSION || (english ? "not installed" : "sin instalar");
    const lineas = english ? [
      `Continuum ${version}`,
      `Screen: ${screen}`,
      `Deck: ${selectedModeKey}`,
      `Browser: ${navigator.userAgent}`,
      `Time: ${new Date().toISOString()}`
    ] : [
      `Continuum ${version}`,
      `Pantalla: ${screen}`,
      `Mazo: ${selectedModeKey}`,
      `Navegador: ${navigator.userAgent}`,
      `Hora: ${new Date().toISOString()}`
    ];
    if (extra) lineas.push("", extra);
    return lineas.join("\n");
  }

  // Cuando algo se rompe de verdad, la pantalla se queda en blanco y quien está probando
  // la aplicación no tiene forma de contarlo salvo describirlo de memoria. Este manejador
  // sustituye ese silencio por un aviso con lo necesario para depurarlo a distancia.
  //
  // No pasa por `paint()`: si algo ya se rompió, lo más seguro es no depender de la misma
  // maquinaria que acaba de fallar. Sí reutiliza `CT.openDialog`, que no toca nada del
  // estado del juego, solo el elemento que se le pasa.
  let crashShown = false;
  function showCrash(mensaje) {
    if (crashShown) return;
    crashShown = true;
    // Nada espera a esto (ni podría: lo dispara un evento de error). Un manejador de
    // errores que a su vez lanza un error sin capturar no ayuda a nadie, así que todo su
    // cuerpo va protegido: si para cuando se ejecuta ya no hay documento donde pintar
    // —la página se está yendo, o en una prueba, la ventana ya se cerró—, se abandona en
    // silencio en vez de sumar un segundo fallo al primero.
    try {
      const detalle = buildDiagnostics(mensaje);
      const capa = document.createElement("div");
      capa.className = "overlay";
      capa.innerHTML = `<div class="modal">
        <h2>Algo no ha ido bien</h2>
        <p>Vuelve al inicio y sigue jugando; tu progreso guardado no se pierde. Si quieres ayudarnos a arreglarlo, envía el informe por correo.</p>
        <button type="button" class="btn btn-primary btn-block" data-crash-action="inicio">Ir al inicio</button>
        <button type="button" class="btn btn-secondary btn-block" style="margin-top:10px" data-crash-action="enviar">Enviar informe por correo</button>
        <details style="margin-top:10px"><summary>Ver el informe</summary>
          <div class="field"><textarea id="crash-detalle" rows="6" readonly>${escapeHtml(detalle)}</textarea></div>
          <button type="button" class="btn btn-ghost btn-block" data-crash-action="copiar">Copiar</button>
        </details>
      </div>`;
      document.body.appendChild(capa);
      CT.openDialog(capa, false);
      const textarea = capa.querySelector("#crash-detalle");
      capa.querySelector('[data-crash-action="copiar"]').addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(detalle); }
        catch { capa.querySelector("details").open = true; textarea.select(); document.execCommand("copy"); }
      });
      capa.querySelector('[data-crash-action="enviar"]').addEventListener("click", () => {
        const correo = CT.Deployment?.feedbackEmail;
        if (!correo) { capa.querySelector("details").open = true; textarea.select(); return; }
        const subject = window.ContinuumLanguage?.current === "en" ? "Continuum crash report" : "Continuum: informe de fallo";
        location.href = `mailto:${correo}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(detalle)}`;
      });
      capa.querySelector('[data-crash-action="inicio"]').addEventListener("click", () => location.reload());
    } catch { /* sin documento donde pintar, no hay aviso posible */ }
  }

  window.addEventListener("error", event => {
    // Un ruido conocido de algunos navegadores, inofensivo y ajeno a la aplicación.
    if (/ResizeObserver loop/.test(event.message || "")) return;
    // Safari (y otros navegadores) informan así, a propósito y sin más detalle, de
    // cualquier error que ocurra fuera del origen de la propia página —por ejemplo, al
    // tocar su icono nativo de compartir—: es una medida de seguridad del navegador, no
    // un aviso de que algo se haya roto aquí. `event.error` viene vacío también por eso:
    // un fallo real de la aplicación siempre trae su propio objeto de error.
    if (event.message === "Script error." && !event.error) return;
    showCrash(`${event.message || "Error sin mensaje"}\n${event.error?.stack || ""}`.trim());
  });
  // Sin conexión, una petición que falla no es un fallo del juego: cada pantalla ya avisa a su manera.
  const esFalloDeRed = reason => /(^|\s)(Load failed|Failed to fetch|NetworkError)|network-request-failed|\bunavailable\b|offline/i.test(`${reason?.code || ""} ${reason?.message || reason || ""}`);
  window.addEventListener("unhandledrejection", event => {
    const reason = event.reason;
    if (esFalloDeRed(reason)) return;
    showCrash(reason instanceof Error ? `${reason.message}\n${reason.stack || ""}`.trim() : String(reason));
  });
  // El botón de comentarios de Ajustes usa el mismo informe, exista o no un fallo de por
  // medio: «esto no me cuadra» también merece poder mandarse con contexto.
  CT.appDiagnostics = () => buildDiagnostics();

  // ── Partida en un solo móvil ───────────────────────────────────────────────────────
  // Elegir bloque selecciona su primer juego, que es lo que se espera cuando solo hay uno.
  function setBlock(blockKey) {
    if (!CT.hasBlock(blockKey)) return;
    selectedBlockKey = blockKey;
    const games = CT.block(blockKey).games;
    // Desplegar una colección no abre la pantalla de compra: se preselecciona su primer
    // mazo propio y, si todos están cerrados, solo se muestran (con su candado y precio).
    const propio = games.find(key => CT.Cartera.tiene(key));
    if (!games.includes(selectedModeKey) && propio) setMode(propio);
  }

  // Lo último que se preparó en «Un solo móvil»: quién jugaba, cuántas cartas y qué
  // poderes. «Otra partida» y la revancha lo recuperan, para no volver a escribir los
  // nombres de toda la mesa después de cada partida.
  let lastLocalSetup = null;
  function setup() {
    screen = "setup";
    starterDraw = null;
    paint(`<div class="shell">${header("back-menu")}
      <section class="setup-section local-setup"><div class="eyebrow"><span class="eyebrow-line"></span> ${currentMode().name}</div><h2 data-focus tabindex="-1">Un solo móvil</h2><p class="lead">Añadid hasta 10 jugadores. Al empezar, un minijuego decide quién abre la partida.</p>
        ${game && !game.winners && !pendingTournament && sessionStorage.getItem('continuum-entry-route') === 'local' ? '<button class="btn btn-secondary btn-block" data-action="continue">Continuar partida guardada <span>→</span></button>' : ''}
        <div class="panel">
          <div class="setup-block">
            <div class="setup-block-head"><span class="eyebrow"><span class="eyebrow-line"></span> Jugadores</span></div>
            <div id="players">${(lastLocalSetup?.names || [CT.Identidad.nombre() || "Jugador 1", "Jugador 2"]).map((name, i) => `<div class="player-row"><input aria-label="Nombre del jugador ${i + 1}" value="${escapeHtml(name)}" maxlength="18"><button class="remove" data-action="remove-player" aria-label="Quitar jugador">×</button></div>`).join("")}</div>
            <button class="btn btn-ghost" data-action="add-player"><span aria-hidden="true">+</span> Añadir participante</button>
            <section id="recent-players" class="recent-players" aria-label="Participantes recientes" hidden></section>
          </div>
          ${pendingTournament ? '<label class="opt-row"><span>Limitar pérdidas <small>Como máximo, pierdes un punto por tema.</small></span><input type="checkbox" id="competition-cap"></label>' : `
            <button type="button" class="btn btn-secondary btn-block" data-action="simple-local">Jugar con 4 cartas, sin reloj ni poderes</button>
            <p class="hint">Gana quien se quede sin cartas. Para conseguir láminas, usa tu nombre de perfil sin repetirlo en la mesa.</p>`}
          <div class="setup-block">
            <div class="setup-block-head"><span class="eyebrow"><span class="eyebrow-line"></span> Cómo empezar</span></div>
            <div class="setup-grid">
              <div class="field local-hand-size"><span class="local-hand-art" aria-hidden="true">${CT.StarterPresentation.cardsIcon()}</span><label for="hand-size">Cartas iniciales por persona<small>En la mano de cada jugador</small></label><select id="hand-size">${[1, 2, 3, 4, 5, 6].map(n => `<option${n === (lastLocalSetup?.handSize || 4) ? " selected" : ""}>${n}</option>`).join("")}</select></div>
            </div>
          </div>
          ${pendingTournament ? "" : `          <div class="setup-block">
            <div class="setup-block-head"><span class="eyebrow"><span class="eyebrow-line"></span> Poderes</span></div>
            <p class="hint">Para una primera partida, mejor sin poderes.</p>
            <label class="opt-row local-power local-power-ghost"><i class="local-power-mark" aria-hidden="true">${localPowerIcon("ghost")}</i><span>Cartas Fantasma <small>${CT.ManoInicial.PODERES.ghost}</small></span><input type="checkbox" id="ghost-toggle"${lastLocalSetup?.ghost ? " checked" : ""}></label>
            <label class="opt-row local-power local-power-pulse"><i class="local-power-mark" aria-hidden="true">${localPowerIcon("pulse")}</i><span>Cartas Pulso <small>${CT.ManoInicial.PODERES.pulse}</small></span><input type="checkbox" id="pulse-toggle"${lastLocalSetup?.pulse ? " checked" : ""}></label>
          </div>`}
          <div class="setup-block">
            ${CT.Tiempo.field("local")}
          </div>
          <button class="btn btn-primary btn-block" style="margin-top:20px" data-action="start">Empezar <span>→</span></button>
        </div>
      </section>
    </div>`);
    renderRecentPlayers();
  }

  // El campo que decide quién empieza: mientras no se ha jugado el minijuego, un botón
  // que lo lanza; en cuanto hay un resultado, quién ganó y la opción de repetirlo.
  function starterFieldMarkup() {
    const names = playerNames();
    if (!starterDraw || starterDraw.winner === null || starterDraw.names.length !== names.length) {
      return `<span class="field-label">Quién empieza</span>${CT.StarterPresentation.drawButton('data-action="draw-starter"', CT.starterNoun(selectedModeKey))}`;
    }
    const ganador = escapeHtml(names[starterDraw.winner] ?? `Jugador ${starterDraw.winner + 1}`);
    const orden = (starterDraw.order || [starterDraw.winner]).map(i => escapeHtml(names[i] ?? `Jugador ${i + 1}`)).join(" → ");
    return `<span class="field-label">Quién empieza</span><p class="starter-result"><span class="starter-result-crown" aria-hidden="true">${crownIcon()}</span><strong>${ganador}</strong> se ha acercado más y empieza.</p><p class="hint">Orden de juego: ${orden}</p>${CT.StarterPresentation.repeatButton('data-action="draw-starter"')}`;
  }
  const crownIcon = () => '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8l4 3 5-6 5 6 4-3-2 10H5L3 8Z"/><path d="M5 21h14"/></svg>';

  const playerValue = input => window.ContinuumLanguage?.playerValue(input) ?? input.value;
  function playerNames() {
    return [...document.querySelectorAll("#players input")].map((input, i) => playerValue(input).trim() || `Jugador ${i + 1}`);
  }

  // El minijuego para decidir quién empieza: se saca una única carta del mazo elegido y,
  // pasando el móvil, cada persona escribe a qué cifra cree que corresponde. Gana quien
  // más se acerque al valor real, y esa carta se aparta del mazo antes de repartir: ya se
  // ha visto de sobra como para que vuelva a salir en la partida.
  function beginStarterDraw() {
    const names = playerNames();
    if (names.length < 2) return showToast("Se necesitan al menos 2 jugadores");
    const cardId = shuffle(currentMode().cards.map(card => card.id))[0];
    starterDraw = { names, cardId, step: 0, guesses: [], winner: null, drawnIds: [cardId] };
    renderStarterGuess();
  }

  function starterCard() { return cardsById.get(starterDraw.cardId) || currentMode().cards.find(c => c.id === starterDraw.cardId); }

  // Un único diálogo para todo el minijuego: la primera llamada lo abre con su
  // contenido ya dentro (para que el foco y el título del lector de pantalla se
  // calculen bien desde el principio) y las siguientes solo reemplazan lo de dentro, así
  // el paso de una persona a otra no va dejando diálogos apilados ni un Escape que
  // retrocede a la pregunta de quien ya contestó.
  function renderStarterDialog(modalHtml) {
    const existing = app.querySelector('[data-starter-dialog] .modal');
    if (existing) { existing.innerHTML = modalHtml; existing.querySelector("[data-dialog-focus]")?.focus({ preventScroll: true }); return; }
    overlay(`<div class="overlay" data-starter-dialog><div class="modal">${modalHtml}</div></div>`, true);
  }

  function localPowerIcon(kind) {
    const path = kind === "ghost"
      ? '<path d="M10 29V15a10 10 0 0 1 20 0v19l-5-4-5 4-5-4-5 4v-5Z"/><circle cx="16" cy="16" r="1"/><circle cx="24" cy="16" r="1"/>'
      : '<path d="m23 4-15 20h11l-2 12 15-20H21l2-12Z"/>';
    return `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round">${path}</svg>`;
  }

  function renderStarterGuess() {
    const card = starterCard();
    renderStarterDialog(`${CT.StarterPresentation.heading(starterDraw.names[starterDraw.step], starterDraw.step, starterDraw.names.length)}
      ${CT.StarterPresentation.plate(selectedModeKey, card)}
      ${CT.StarterPresentation.answer(selectedModeKey, "starter-guess-input")}
      <div class="actions"><button class="btn btn-primary btn-block" data-action="starter-guess-submit">Adivinar <span aria-hidden="true">→</span></button></div>
      <p class="starter-footnote">Quien más se acerque abre la partida</p>`);
    const campo = app.querySelector("#starter-guess-input");
    // El teclado no se abre solo: taparía la carta y el botón. Se abre al tocar el campo; mientras tanto el
    // foco se queda en el título del diálogo, que es lo que lee el lector de pantalla.
    // En iOS el teclado tarda un pelín en abrirse y el viewport en recalcularse: sin este
    // empujón el campo puede quedar tapado hasta que el usuario desplace a mano.
    campo?.addEventListener("keydown", evento => { if (evento.key === "Enter") { evento.preventDefault(); starterGuessSubmit(); } });
  }

  function starterGuessSubmit() {
    const campo = app.querySelector("#starter-guess-input");
    const valor = leeCifra(campo ? campo.value : "", selectedModeKey);
    if (valor === null) return showToast("Escribe una cifra válida");
    starterDraw.guesses.push(valor);
    starterDraw.step += 1;
    if (starterDraw.step < starterDraw.names.length) { renderStarterGuess(); return; }
    const card = starterCard();
    // El mismo criterio que en todas las modalidades con turnos (`CT.Starter`): empieza
    // quien más se acerca y el resto juega por orden de cercanía.
    const order = CT.Starter.order(selectedModeKey, starterDraw.cardId, starterDraw.guesses.map((value, id) => ({ id, value })));
    const winner = order[0];
    starterDraw.winner = winner;
    starterDraw.order = order;
    const campoQuienEmpieza = document.querySelector(".starter-field");
    if (campoQuienEmpieza) campoQuienEmpieza.innerHTML = starterFieldMarkup();
    CT.Effects.starterResult?.();
    announce(`${starterDraw.names[winner]} se ha acercado más y empieza la partida. Orden de juego: ${order.map(i => starterDraw.names[i]).join(", ")}.`);
    renderStarterDialog(`${CT.StarterPresentation.winner(starterDraw.names[winner])}
      ${CT.StarterPresentation.plate(selectedModeKey, card, true)}
      ${starterOrderList(order.map(i => ({ name: starterDraw.names[i], value: Cifras.formato(selectedModeKey, starterDraw.guesses[i]) })))}
      <div class="actions actions-columna"><button class="btn btn-primary btn-block" data-action="starter-start">Empezar la partida <span aria-hidden="true">→</span></button><button class="btn btn-ghost btn-block" data-action="close-menu">Volver a la preparación</button></div>`);
  }

  // El resultado del minijuego, ya en orden de juego: la primera fila empieza.
  function starterOrderList(rows) { return CT.StarterPresentation.order(rows); }

  function syncStarterOptions() {
    const inputs = [...document.querySelectorAll("#players input")];
    inputs.forEach((input, i) => input.setAttribute("aria-label", `Nombre del jugador ${i + 1}`));
    const field = document.querySelector(".starter-field");
    if (field) field.innerHTML = starterFieldMarkup();
  }

  function renderRecentPlayers() {
    const host = document.getElementById("recent-players");
    if (!host || !CT.RecentPlayers) return;
    const active = [...document.querySelectorAll("#players input")].map(playerValue);
    const names = CT.RecentPlayers.available(active);
    host.hidden = !names.length;
    host.innerHTML = names.length ? `<div class="recent-players-head"><div><span class="recent-players-kicker">Vuelve a reunir a tu grupo</span><strong>Jugadores recientes</strong></div><button type="button" data-action="clear-recent-players">Borrar lista</button></div><div class="recent-player-list">${names.map(name => {
      const encoded = encodeURIComponent(name);
      return `<span class="recent-player"><button type="button" data-action="add-recent-player" data-recent-name="${encoded}" aria-label="Añadir a ${escapeHtml(name)}"><span class="recent-player-seal" aria-hidden="true">${escapeHtml(Array.from(name.trim())[0] || "✦")}</span><span class="recent-player-name">${escapeHtml(name)}</span><span class="recent-player-add" aria-hidden="true">+</span></button><button type="button" data-action="remove-recent-player" data-recent-name="${encoded}" aria-label="Olvidar a ${escapeHtml(name)}">×</button></span>`;
    }).join("")}</div>` : "";
  }

  function appendPlayer(name = "") {
    const rows = document.querySelectorAll("#players .player-row");
    if (rows.length >= 10) return showToast("El máximo es de 10 jugadores");
    const value = name || `Jugador ${rows.length + 1}`;
    document.getElementById("players").insertAdjacentHTML("beforeend", `<div class="player-row"><input aria-label="Nombre del jugador ${rows.length + 1}" value="${escapeHtml(value)}" maxlength="18"><button class="remove" data-action="remove-player" aria-label="Quitar jugador">×</button></div>`);
    syncStarterOptions();
    renderRecentPlayers();
  }

  // El avatar propio sigue al invitado; los jugadores de este móvil se reconocen por su nombre.
  function jugadorAvatar(jugador, size) {
    return CT.Avatares.markup(jugador.name, { size });
  }

  function startGame() {
    if (game?.pendientes?.length) vuelcaCartas(game);
    cardsById = new Map(CT.cards(selectedModeKey).map(card => [card.id, card]));
    const inputs = [...document.querySelectorAll("#players input")];
    if (inputs.length < 2) return showToast("Se necesitan al menos 2 jugadores");
    let names = playerNames();
    CT.RecentPlayers?.remember(names);
    // Como en la sala online y en la de Wi-Fi, no se empieza sin el minijuego de quién
    // empieza: si todavía no se ha jugado (o la mesa ha cambiado desde entonces), se abre
    // ahora, y su resultado ya ofrece barajar.
    if (!starterDraw || starterDraw.winner === null || starterDraw.names.length !== names.length) { beginStarterDraw(); return; }
    const requestedHand = Number(document.getElementById("hand-size").value);
    // La mesa se sienta por orden de cercanía en el minijuego y empieza la primera.
    let starter = starterDraw.winner;
    if (starterDraw.order?.length === names.length) { names = starterDraw.order.map(i => names[i]); starter = 0; }
    const drawnIds = starterDraw.drawnIds;
    const ghost = !!document.getElementById("ghost-toggle")?.checked;
    const pulse = !!document.getElementById("pulse-toggle")?.checked;
    lastLocalSetup = { names, handSize: requestedHand, ghost, pulse };
    if (pendingTournament) {
      const t=CT.Tournament.create(Number(document.getElementById('competition-length')?.value)||pendingTournament.rounds,requestedHand);pendingTournament=null;
      if (document.getElementById("competition-cap")?.checked) t.capped = true;
      startTournamentRound(t,names.map((name,i)=>({id:i+1,name})),starter,starterDraw.cardId);return;
    }
    // Las cartas que se sacaron para decidir quién empieza ya se han visto: se apartan
    // del mazo para que nadie vuelva a encontrárselas en la partida.
    const shuffled = shuffle(CT.uniqueValueIds(selectedModeKey, currentMode().cards.map(card => card.id).filter(id => !drawnIds.includes(id))));
    // El tope sale de este mazo, ya sin valores repetidos ni cartas del minijuego, como en
    // las salas: contar el mazo entero dejaba la línea sin carta inicial en los mazos pequeños.
    // Se reservan dos cartas, la de la línea y al menos una para robar: con un mazo justo,
    // repartirlo todo dejaba la partida sin cartas que robar desde el primer fallo.
    const handSize = Math.min(requestedHand, Math.floor((shuffled.length - 2) / names.length));
    if (handSize < requestedHand) showToast(`Mazo pequeño: ${handSize} cartas por persona para reservar el tablero`);
    // `pulseUsed` y `shieldRound` solo los mira el Pulso; una partida guardada de antes
    // no los lleva, y sin ellos `undefined` se comporta como «no usado» y «sin escudo»,
    // que es justo lo que hace falta para que siga abriéndose sin migrarla.
    const powers = CT.Powers.create(shuffled, names.length, handSize, ghost, pulse);
    const players = names.map((name, i) => ({ id: i + 1, name, hand: shuffled.splice(0, handSize), pulseUsed: false, shieldRound: 0 }));
    const timeline = [shuffled.shift()];
    players.forEach(p => p.hand.forEach(id => CT.Powers.claim(powers, id, p.id, shuffled)));
    game = { mode: selectedModeKey, pulse, ...powers, players, deck: shuffled, discard: [], timeline, starterCardIds: [...drawnIds], current: starter, starter, turnsInRound: 0, round: 1, winner: null, winners: null, pulseTurn: null, pulseGift: null, turnSeconds: CT.Tiempo.chosen("local") };
    selectedCardId = null;
    result = null;
    saveGame();
    renderPass();
    // La portada del mazo, como en el resto de partidas: la pantalla de pasar el móvil espera debajo.
    CT.UI.deckSplash(selectedModeKey, { key: `local:${Date.now()}` });
  }

  function ownsLocalAtlas(player) {
    const normalize = name => String(name || "").trim().toLocaleLowerCase("es");
    const owner = normalize(CT.Accounts?.profile?.alias || CT.Identidad?.nombre?.());
    return !!owner && normalize(player?.name) === owner
      && game.players.filter(p => normalize(p.name) === owner).length === 1;
  }

  function currentPlayer() { return game.players[game.current]; }

  function renderPass() {
    if (game.final) return renderFinalPass();
    screen = "pass";
    const player = currentPlayer();
    // Quien recibió una carta en el Pulso de otro se entera aquí, al recoger el móvil, y
    // no antes: es su carta y nadie más tiene por qué verla en la pantalla de paso.
    const regalo = game.pulseGift && game.pulseGift.to === player.id
      ? `<p class="pulse-gift"><span aria-hidden="true">ϟ</span> <b>${escapeHtml(game.pulseGift.from)}</b> te ha pasado <b>${escapeHtml(cardsById.get(game.pulseGift.cardId).title)}</b> con su Pulso.</p>`
      : "";
    paint(`<div class="shell">${header()}
      <section class="pass-screen"><div class="panel pass-card"><div class="player-medallion player-medallion-avatar">${jugadorAvatar(player, 76)}</div><div class="eyebrow">${game.tournament ? `Competición · tema ${game.tournament.index + 1} de ${game.tournament.queue.length}` : `Vuelta ${game.round} · Turno ${game.turnsInRound + 1} de ${game.players.length}`}</div><h2 data-focus tabindex="-1">El turno es de<br>${escapeHtml(player.name)}</h2><p>Pásale el móvil. Las cifras siguen ocultas hasta colocar cada carta.</p>${regalo}<button class="btn btn-primary btn-block" data-action="ready">Empezar mi turno <span>→</span></button></div></section>
    </div>`);
  }

  function gameView() {
    screen = "game";
    // Durante la defensa de un Pulso el móvil lo tiene quien ha sido retado, no quien
    // tiene el turno: es su jugada la que se está haciendo.
    const player = actingPlayer();
    // Como en el resto de mesas, la carta del centro de la mano ya viene elegida: basta tocar un hueco.
    // Esa elección automática no acerca la línea: solo la acerca elegir otra carta.
    if (!game.pulseTurn && player.hand.length && !player.hand.includes(selectedCardId)) { selectedCardId = player.hand[0]; lastApproachedCard = selectedCardId; }
    const defending = pulseStage() === PULSE_DEFENSA;
    const timelineCards = game.timeline.map(id => cardsById.get(id));
    const handCards = player.hand.map(id => cardsById.get(id)).filter(card => !(pendingIndex !== null && selectedCardId === card.id));
    const selectedCard = selectedCardId ? cardsById.get(selectedCardId) : null;
    // Durante un Pulso la mano no se toca: la única carta jugable es la que sacó el mazo,
    // así que hace de carta elegida para los huecos, el arrastre y la confirmación.
    const pulseCard = game.pulseTurn ? cardsById.get(game.pulseTurn.cardId) : null;
    const pulseTarget = game.pulseTurn ? game.players.find(item => item.id === game.pulseTurn.targetId) : null;
    const activeCard = pulseCard || selectedCard;
    // Se acerca la línea solo al elegir otra carta: cambiar de hueco o cancelar la vista
    // previa (la carta vuelve a la mano) no es una selección nueva.
    const nuevaSeleccion = activeCard && lastApproachedCard !== activeCard.id;
    lastApproachedCard = activeCard ? activeCard.id : null;
    // Tras un fallo, `result` sigue apuntando a la carta que se acaba de fallar (todavía
    // no se ha pulsado «Siguiente turno»): se aprovecha para señalar en la propia línea el
    // hueco donde iba de verdad, justo debajo del aviso que ya lo cuenta con palabras.
    const failIndex = result?.card && !result.correct ? CT.correctIndex(selectedModeKey, timelineCards, result.card) : null;
    const slots = [];
    for (let i = 0; i <= timelineCards.length; i++) {
      slots.push(pendingIndex === i && activeCard
        ? confirmSlot(activeCard)
        : slotMarkup(i, timelineCards, pulseCard ? "pulse-place" : "place", pulseCard ? true : !!selectedCardId, i === failIndex));
      if (i < timelineCards.length) {
        slots.push(timelineCardMarkup(timelineCards[i], !!game.ghost?.pending.length));
      }
    }
    // Las dos mitades del duelo enseñan la misma carta; lo que cambia es a quién se le
    // habla y qué se juega en esa mitad. Se calcula al vuelo y no antes: sin Pulso en
    // marcha no hay a quién nombrar.
    const pistaPulso = () => pendingIndex !== null
      ? "Confirma el hueco elegido o toca otro"
      : defending
        ? `Colócala tú también. Si aciertas, no te llevas ninguna carta de ${escapeHtml(currentPlayer().name)}`
        : `Colócala. Si aciertas y ${escapeHtml(pulseTarget.name)} falla, le pasas una carta tuya`;
    const manoHtml = pulseCard
      ? `<section><div class="hand-title"><h3>Carta del Pulso</h3><small>${defending ? `te reta ${escapeHtml(currentPlayer().name)}` : `contra ${escapeHtml(pulseTarget.name)}`}</small></div>${pendingIndex === null ? `<div class="hand hand-solo"><div class="hand-card selected" data-id="${pulseCard.id}">${categoryBadge(pulseCard)}<span class="hidden-date">${currentAxis().hiddenLabel}</span>${cardBack()}<strong>${escapeHtml(pulseCard.title)}</strong></div></div>` : `<p class="hint provisional-hand-note">La carta está en la línea como vista previa.</p>`}<p class="hint">${pistaPulso()}</p></section>`
      : `<section><div class="hand-title"><h3>Tus cartas</h3><small>${handCards.length} en mano</small></div><div class="hand">${handCards.map(card => `<button class="hand-card ${pendingIndex === null && selectedCardId === card.id ? "selected" : ""}" data-action="select-card" data-id="${card.id}" aria-pressed="${pendingIndex === null && selectedCardId === card.id}">${categoryBadge(card)}<span class="hidden-date">${currentAxis().hiddenLabel}</span>${cardBack()}<strong>${escapeHtml(card.title)}</strong><span class="card-arrow">→</span></button>`).join("")}</div><p class="hint">${pendingIndex !== null ? "Confirma el hueco elegido o toca otro" : selectedCardId ? "Ahora toca uno de los huecos + de la línea" : "Toca una carta para seleccionarla y después un hueco +, o mantenla pulsada y arrástrala hasta el hueco"}</p>${!game.pulsePower && pulseAvailable(player) ? `<button class="btn btn-secondary btn-block pulse-btn" data-action="pulse-open"><span aria-hidden="true">ϟ</span> Usar mi Pulso <small>una vez por partida</small></button>` : ""}</section>`;
    paint(`<div class="shell">${header()}
      <h1 class="solo-lectores" data-focus tabindex="-1">${defending ? `Defiendes el Pulso de ${escapeHtml(currentPlayer().name)}, ${escapeHtml(player.name)}` : `Turno de ${escapeHtml(player.name)}, vuelta ${game.round}`}</h1>
      <div class="game-head"><div><div class="turn-label" aria-hidden="true">${defending ? "ϟ Defensa del Pulso" : `${game.tournament ? `Competición · tema ${game.tournament.index + 1} de ${game.tournament.queue.length}` : `Vuelta ${game.round} · Turno ${game.turnsInRound + 1} de ${game.players.length}`}`}</div><div class="turn-name" data-i18n-player aria-hidden="true">${escapeHtml(player.name)}</div></div><div class="deck-count"><strong>${game.deck.length}</strong><span>mazo</span></div></div>
      <section class="scoreboard-panel" aria-label="Jugadores"><div class="scoreboard-title">Jugadores${game.players.length > 2 ? " · desliza →" : ""}</div><div class="scoreboard"${game.players.length > 2 ? ' aria-label="Jugadores; desliza para ver los demás"' : ""}>${game.players.map((p, i) => `<span class="score ${i === game.current ? "active" : ""}"${i === game.current ? ' aria-current="true"' : ""}><i class="score-avatar">${jugadorAvatar(p, 40)}</i><span class="score-copy"><b>${escapeHtml(p.name)}</b><span class="score-progress" aria-hidden="true"><i style="--player-progress:${playerProgress(p.hand.length, game.players)}%"></i></span></span><em><strong>${p.hand.length}</strong><small>cartas</small></em></span>`).join("")}</div></section>
      ${pulseCard ? `<div class="pulse-banner"><span aria-hidden="true">ϟ</span> Pulso · <b>${escapeHtml(currentPlayer().name)}</b> reta a <b>${escapeHtml(pulseTarget.name)}</b>${defending ? " · te toca defender" : ""}</div>` : ""}
      ${localTimed() ? CT.Tiempo.bar(game.turnSeconds * 1000 - (Date.now() - localTurnStart()), game.turnSeconds * 1000) : ""}
      ${CT.Ghost.banner(game.ghost, game.players)}
      ${manoHtml}
      <section class="board-timeline-section"><div class="hand-title"><h3>${currentAxis().timelineTitle}</h3></div>${CT.timelineEnds(selectedModeKey)}${CT.timelineMap(selectedModeKey, timelineCards, { hidden: !!game.ghost?.pending.length })}<div class="timeline-wrap"><div class="timeline">${slots.join("")}</div></div></section>
      ${!game.pulseTurn && !result ? CT.Ghost.power(game.ghost, player.id, game.timeline.length, player.hand.length, 'data-action="ghost-use"') : ""}
      ${!game.pulseTurn && !result ? CT.Powers.pulsePower(game.pulsePower, player.id, player.hand.length, 'data-action="pulse-open"', !game.ghost?.fresh && game.deck.length + game.discard.length > 0 && pulseTargets().length > 0) : ""}
    </div>`);
    if (nuevaSeleccion) {
      const linea = app.querySelector(".timeline-wrap");
      setTimeout(() => {
        // Un cambio de hueco o pantalla puede haber sustituido la mesa antes del frame.
        if (!linea?.isConnected) return;
        const rect = linea.getBoundingClientRect();
        if (rect.top >= 0 && rect.bottom <= window.innerHeight) return;
        const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        linea.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
      }, 0);
    }
    if (failIndex !== null) setTimeout(() => CT.scrollToElement(document.querySelector(".timeline-wrap"), document.querySelector(".slot-correct")), 0);
    // Arrastrar una carta hasta un hueco lleva al mismo sitio que tocarla y luego tocar
    // el hueco: a la confirmación. El paso de confirmar se mantiene porque en un móvil
    // el dedo falla y la jugada no debería depender de eso.
    CT.enableDrag({
      cardSelector: ".hand-card", slotSelector: ".slot",
      onDrop: (id, index) => {
        // En un Pulso la carta ya está decidida: arrastrar solo elige el hueco.
        if (!pulseCard) selectedCardId = id;
        pendingIndex = index;
        if (index === null) announce(`Elegida la carta ${cardsById.get(id).title}. Ahora elige un hueco.`);
        else anunciaHueco(index, game.timeline.length);
        gameView();
      }
    });
    startLocalClock();
  }

  // Plazo por turno en un solo móvil (game.turnSeconds). Los Pulsos van sin reloj: son un
  // duelo de dos con sus propias reglas. La hora de inicio se guarda con la partida, por turno.
  let localClock = null;
  const localTurnKey = () => `${game.round}:${game.current}:${game.turnsInRound}:${game.timeline.length}`;
  function localTimed() { return screen === "game" && Number(game?.turnSeconds) > 0 && !game.pulseTurn && !game.winners && !game.pendingResult; }
  function localTurnStart() {
    const key = localTurnKey();
    if (game.turnClock?.key !== key) { game.turnClock = { key, at: Date.now() }; saveGame(); }
    return game.turnClock.at;
  }
  function startLocalClock() {
    localClock?.stop(); localClock = null;
    if (!localTimed()) return;
    const key = localTurnKey();
    localClock = CT.Tiempo.clock({ empezadoEn: localTurnStart(), ms: game.turnSeconds * 1000, root: app, onTimeout: () => {
      if (!localTimed() || localTurnKey() !== key || screen !== "game") return;
      // Igual que en las salas: agotar el tiempo hace perder el turno, sin colocar
      // ninguna carta ni cambiar la mano.
      CT.closeDialog?.();
      selectedCardId = null; pendingIndex = null;
      result = { skipped: true, playerName: currentPlayer().name };
      renderResult();
    } });
  }

  // `hidden` es el Fantasma. En multijugador la carta oculta pierde hasta la lámina; en solitario (`keepArt`)
  // la lámina se queda siempre a la vista y solo se tapa el valor, que es lo que el Fantasma esconde.
  function timelineCardMarkup(card, hidden = false, keepArt = false) {
    if (hidden && !keepArt) return CT.Ghost.hiddenCard(card);
    const oculta = hidden && keepArt;
    const era = eraForCard(card);
    const textoOculto = "Valor y explicación ocultos durante esta jugada.";
    const valor = oculta ? `<div class="year ghost-value" aria-label="Valor oculto">— —</div>` : `<div class="year">${formatValue(card)}</div>`;
    // La lámina se ve entera; la temática, el título y el valor van en su placa inferior.
    const body = `<div class="card-visual era-${era.key}">${animalArt(card)}</div><div class="card-content">${categoryBadge(card)}<h3>${escapeHtml(card.title)}</h3><p>${escapeHtml(oculta ? textoOculto : card.detail)}</p>${valor}</div>`;
    // Con el valor oculto la carta no se abre: la explicación desvelaría justo lo que se esconde.
    // El identificador no se ve ni se lee: es el ancla que usa `a11y.js` para no perder
    // el sitio en la línea cuando se repinta la pantalla.
    if (oculta) return `<article class="timeline-card ghost-card ghost-art animal-timeline-card" data-id="${card.id}" aria-label="${escapeHtml(card.title)}. Valor oculto.">${body}</article>`;
    return `<article class="timeline-card card-flippable animal-timeline-card" data-id="${card.id}" role="button" tabindex="0" aria-label="${escapeHtml(card.title)}. Toca para ver la lámina y los datos.">${body}</article>`;
  }

  // El hueco «+» normal, o el mismo hueco resaltado como el sitio donde iba de verdad la
  // carta que se acaba de fallar. Lo usan tanto la partida como el solitario.
  function slotMarkup(index, cards, actionName, enabled, isCorrectSlot) {
    if (isCorrectSlot) {
      return `<button class="slot slot-correct" data-action="${actionName}" data-index="${index}" ${enabled ? "" : "disabled"} aria-label="Aquí iba la carta que acabas de fallar"><span>✦</span><small>Aquí</small></button>`;
    }
    return `<button class="slot" data-action="${actionName}" data-index="${index}" ${enabled ? "" : "disabled"} aria-label="${escapeHtml(CT.slotLabel(cards, index))}"><span>${index === 0 ? "−" : "+"}</span></button>`;
  }

  function confirmSlot(card) {
    return `<div class="slot-confirm provisional-placement" data-index="${pendingIndex}"><div class="slot-confirm-card"><small>Vista previa · sin confirmar</small><strong>${escapeHtml(card.title)}</strong><span aria-hidden="true">${escapeHtml(currentAxis().hiddenLabel)}</span></div>
      <button class="btn btn-primary btn-block" data-action="confirm-place" data-autofocus>Colocar carta →</button>
      <button class="btn btn-ghost btn-block" data-action="cancel-place">Cambiar</button></div>`;
  }

  function placeCard(index) {
    if (!selectedCardId) return;
    pendingIndex = null;
    const player = currentPlayer();
    const card = cardsById.get(selectedCardId);
    const played = CT.Engine.play({...game, hand:player.hand}, selectedCardId, index, id => sortValue(cardsById.get(id)));
    const {correct, returned} = played;
    player.hand = played.hand;
    game.timeline = played.timeline; game.deck = played.deck; game.discard = played.discard;
    { const tenia = CT.Powers.holds(game, player.id);
      if (played.drawnCardId != null) CT.Powers.claim(game, played.drawnCardId, player.id, game.deck);
      if (!tenia && CT.Powers.holds(game, player.id)) CT.Effects.power?.(); }
    if (!correct) (game.failed = game.failed || []).push(selectedCardId);
    result = {
      correct, returned, card, playerName: player.name, attemptedIndex: index,
      correctIndex: correct ? null : CT.correctIndex(selectedModeKey, game.timeline.map(id => cardsById.get(id)), card)
    };
    CT.Effects.feedback(correct);
    selectedCardId = null;
    // El perfil se registra aquí y no al pintar: pintar se repite y contaría de más.
    const nuevaLamina=correct&&ownsLocalAtlas(player)&&!CT.Progreso.seenCards().has(card.id)&&!!CT.cardArt(game.mode,card);
    anotaCarta(game, { mode: game.mode, cardId: card.id, correct, kind: "local", mine: ownsLocalAtlas(player), hidden: !!game.ghost?.pending.length });
    if(nuevaLamina){game.newDiscoveries=(game.newDiscoveries||0)+1;CT.Effects.discovery?.();}
    saveGame();
    renderResult();
  }


  // ── El Pulso: un duelo a ciegas ────────────────────────────────────────────────────
  //
  // Una sola vez por partida, en lugar de jugar tu turno, retas a otra persona. El mazo
  // saca una carta que no elige ninguno de los dos y la colocáis los dos: primero quien
  // reta y después, sin ver la respuesta del otro, quien ha sido retado. Se descubre todo
  // a la vez:
  //
  //   los dos aciertan     → nada, defensa perfecta
  //   solo quien reta      → le pasa la carta de su mano que eligió al lanzarlo
  //   solo quien defiende  → quien reta roba una
  //   ninguno de los dos   → quien reta roba una
  //
  // La carta se queda en la línea si alguno supo colocarla; si fallan los dos, al descarte.
  //
  // Decisiones que no son obvias:
  //
  // - Quien defiende nunca pierde una carta por fallar: solo la recibe si el otro acertó.
  //   Así fallar no castiga a los dos lados y quien ya no puede ganar no puede fallar
  //   aposta para acercar a nadie a la victoria. Es la misma razón por la que se puede
  //   retar a quien está a cero cartas esperando el final de la ronda, que sigue siendo
  //   la jugada más tensa del mecanismo.
  // - La carta que se entregaría la elige quien reta al lanzar el Pulso, antes de que salga
  //   la carta del duelo y antes de que nadie coloque nada, y ya no puede cambiarla. Soltar
  //   la que peor sabe colocar es parte de la apuesta: la paga gastando su turno y el poder,
  //   y si falla roba en vez de soltar. (Antes iba al azar; la Guía y las tres mesas
  //   —un solo móvil, online y Wi-Fi— dejan elegirla.)
  // - Hacen falta dos cartas para lanzarlo. Con una sola, ganar el duelo te dejaría a cero
  //   regalándola, sin haberla colocado nunca en la línea: se saltaría la condición de
  //   victoria del juego.
  //
  // No hay cronómetro a propósito. La dificultad la pone lo llena que esté la línea: al
  // principio los huecos son anchos y acertáis los dos casi seguro —y entonces no pasa
  // nada—, pero al final son estrechos y es cuando el Pulso decide la partida.
  const PULSE_MIN_HAND = 2;

  // Las tres etapas de un duelo. Una partida guardada antes del duelo no las lleva: su
  // Pulso se queda en la primera, que es justo donde estaba.
  const PULSE_RETO = "reto", PULSE_PASE = "pase", PULSE_DEFENSA = "defensa";

  function pulseStage() { return game.pulseTurn ? game.pulseTurn.stage || PULSE_RETO : null; }

  // Quien tiene el móvil en la mano ahora mismo. Durante la defensa no es quien tiene el
  // turno, y es lo único del juego que separa esas dos cosas.
  function actingPlayer() {
    if (pulseStage() === PULSE_DEFENSA) return game.players.find(item => item.id === game.pulseTurn.targetId);
    return currentPlayer();
  }

  // Dónde ha colocado alguien la carta, dicho con palabras: es lo que cuenta el duelo al
  // revelarse, y lo único que le llega a quien usa un lector de pantalla.
  function posicionEnLinea(index, cartas) {
    const antes = cartas[index - 1];
    const despues = cartas[index];
    if (!antes && !despues) return "en la línea vacía";
    if (!antes) return `antes de «${escapeHtml(despues.title)}»`;
    if (!despues) return `después de «${escapeHtml(antes.title)}»`;
    return `entre «${escapeHtml(antes.title)}» y «${escapeHtml(despues.title)}»`;
  }

  // Quién puede recibir el Pulso: cualquiera menos quien lo lanza y quien ya recibió una
  // carta esta ronda. Sin límite por cartas en mano —incluido quien está a cero.
  function pulseTargets() {
    const me = currentPlayer();
    return game.players.filter(player => player.id !== me.id && player.shieldRound !== game.round);
  }

  function pulseAvailable(player) {
    const hasPower = game.pulsePower ? CT.Powers.ownsPulse(game.pulsePower, player.id) : !!game.pulse;
    return !game.ghost?.fresh && hasPower && !player.pulseUsed && player.hand.length >= PULSE_MIN_HAND
      && game.deck.length + game.discard.length > 0 && pulseTargets().length > 0;
  }

  // Segundo paso del Pulso: quien reta elige de su mano la carta que pasaría al rival.
  function pulseChooseGift(targetId) {
    const player = currentPlayer(), target = game.players.find(item => item.id === targetId);
    if (!pulseAvailable(player) || !target) return;
    CT.UI.pulseGiftDialog({
      cards: player.hand.map(id => ({ id, title: cardsById.get(id).title })), targetName: target.name,
      onPick: giftId => startPulse(targetId, giftId)
    });
  }

  function startPulse(targetId, giftId) {
    const player = currentPlayer();
    if (!pulseAvailable(player) || !pulseTargets().some(target => target.id === targetId) || !player.hand.includes(giftId)) return;
    if (!game.deck.length) {
      game.deck = shuffle(game.discard);
      game.discard = [];
    }
    const cardId = game.deck.shift();
    if (cardId == null) return showToast("No quedan cartas para el Pulso");
    CT.Powers.consumePulse(game.pulsePower, player.id);
    CT.Powers.claim(game, cardId, player.id, game.deck);
    player.pulseUsed = true;
    // La carta que se pasaría si ganas el duelo la eligió quien reta, con la mano todavía
    // intacta y antes de que nadie coloque nada: queda fijada y no puede cambiarse después.
    game.pulseTurn = { targetId, cardId, stage: PULSE_RETO, giftId };
    selectedCardId = null;
    pendingIndex = null;
    saveGame();
    gameView();
  }

  function aciertaEn(card, index) {
    return CT.Engine.fits(game.timeline, card.id, index, id => sortValue(cardsById.get(id)));
  }

  // Primera mitad del duelo: quien reta coloca y la jugada se guarda sin resolverse. No se
  // revela nada todavía, porque el móvil va a pasar a la otra persona.
  function placePulse(index) {
    const card = cardsById.get(game.pulseTurn.cardId);
    game.pulseTurn.byIndex = index;
    game.pulseTurn.byOk = aciertaEn(card, index);
    game.pulseTurn.stage = PULSE_PASE;
    pendingIndex = null;
    anotaCarta(game, { mode: game.mode, cardId: card.id, correct: game.pulseTurn.byOk, kind: "local", mine: ownsLocalAtlas(currentPlayer()), hidden: !!game.ghost?.pending.length, pulse: true });
    saveGame();
    renderPulsePass();
  }

  // Segunda mitad: defiende quien ha sido retado y se descubre todo a la vez.
  function placePulseDefense(index) {
    const player = currentPlayer();
    const { targetId, cardId, byIndex, byOk } = game.pulseTurn;
    const target = game.players.find(item => item.id === targetId);
    const card = cardsById.get(cardId);
    const targetOk = aciertaEn(card, index);
    // Los textos de posición se calculan antes de tocar la línea: después, los índices ya
    // señalarían a otras cartas.
    const cartas = game.timeline.map(id => cardsById.get(id));
    const posiciones = { by: posicionEnLinea(byIndex, cartas), target: posicionEnLinea(index, cartas) };
    const giftId = player.hand.includes(game.pulseTurn.giftId) ? game.pulseTurn.giftId
      : player.hand[Math.floor(Math.random() * player.hand.length)];
    const resolved = CT.Engine.pulse({...game, byHand:player.hand, targetHand:target.hand},
      {...game.pulseTurn, giftId}, index, id => sortValue(cardsById.get(id)));
    game.timeline = resolved.timeline; game.deck = resolved.deck; game.discard = resolved.discard;
    player.hand = resolved.byHand; target.hand = resolved.targetHand;
    const penaltySkipped = resolved.penaltySkipped;
    const gift = resolved.giftId == null ? null : cardsById.get(resolved.giftId);
    if (!byOk && !targetOk) (game.failed = game.failed || []).push(cardId);
    if (gift) {
      target.shieldRound = game.round;
      game.pulseGift = {to:target.id, cardId:gift.id, from:player.name};
    }
    { const tenia = CT.Powers.holds(game, player.id);
      if (resolved.drawnCardId != null) CT.Powers.claim(game, resolved.drawnCardId, player.id, game.deck);
      if (!tenia && CT.Powers.holds(game, player.id)) CT.Effects.power?.(); }
    game.pulseTurn = null;
    CT.Effects.feedback(targetOk);
    pendingIndex = null;
    result = {
      correct: byOk, card, pulse: true, duel: true, targetOk,
      byName: player.name, targetName: target.name, gift, posiciones, penaltySkipped
    };
    anotaCarta(game, { mode: game.mode, cardId: card.id, correct: targetOk, kind: "local", mine: ownsLocalAtlas(target), hidden: !!game.ghost?.pending.length, pulse: true });
    saveGame();
    renderResult();
  }

  // El móvil cambia de manos en mitad de la jugada, así que hace falta una pantalla de
  // paso propia: la de un turno normal anuncia una ronda y un turno que aquí no cambian.
  function renderPulsePass() {
    screen = "pulse-pass";
    const target = game.players.find(item => item.id === game.pulseTurn.targetId);
    paint(`<div class="shell">${header()}
      <section class="pass-screen"><div class="panel pass-card">
        <div class="player-medallion player-medallion-avatar">${jugadorAvatar(target, 76)}</div>
        <div class="eyebrow"><span aria-hidden="true">ϟ</span> Pulso · Te retan</div>
        <h2 data-focus tabindex="-1">Pásale el móvil a<br>${escapeHtml(target.name)}</h2>
        <p>Coloca la misma carta donde creas que va. No verás dónde la ha puesto ${escapeHtml(currentPlayer().name)} hasta que los dos hayáis jugado.</p>
        <button class="btn btn-primary btn-block" data-action="pulse-defend">Defender <span>→</span></button>
      </div></section>
    </div>`);
  }

  function pulseTargetMenu() {
    const opciones = pulseTargets().map(target =>
      `<button class="btn btn-secondary btn-block pulse-target" data-action="pulse-target" data-target="${target.id}"><b>${escapeHtml(target.name)}</b><small>${target.hand.length} ${target.hand.length === 1 ? "carta" : "cartas"}</small></button>`).join("");
    const protegidos = game.players.filter(player => player.id !== currentPlayer().id && player.shieldRound === game.round);
    overlay(`<div class="overlay"><div class="modal">
      <div class="eyebrow">Pulso</div>
      <h2>¿A quién retas?</h2>
      <p class="lead centrado">${CT.pulseRules}</p>
      <div class="actions actions-columna" style="margin-top:6px">${opciones}</div>
      ${protegidos.length ? `<p class="hint" style="margin-top:12px">Ya recibieron una carta en esta vuelta: ${protegidos.map(player => escapeHtml(player.name)).join(", ")}.</p>` : ""}
      <button class="btn btn-ghost btn-block" style="margin-top:10px" data-action="close-menu">Mejor no</button>
    </div></div>`, true);
  }

  // ── Resultado, final y ganador ─────────────────────────────────────────────────────
  function renderResult() {
    game.pendingResult = result;
    saveGame();
    gameView();
    if (result.skipped) {
      overlay(`<div class="overlay"><div class="modal failure"><div class="result-mark" aria-hidden="true">◷</div><div class="eyebrow" aria-hidden="true">Se acabó el tiempo</div><h2><span class="solo-lectores">Se acabó el tiempo: </span>${escapeHtml(result.playerName)} pierde el turno</h2><p>No se ha colocado ninguna carta y la mano sigue igual.</p><button class="btn btn-primary btn-block" data-dialog-focus data-action="finish-turn">Siguiente turno <span>→</span></button></div></div>`);
      return;
    }
    const { correct, returned, card } = result;
    const era = eraForCard(card);
    // El hueco resaltado detrás del aviso ya lo enseña; esta frase lo dice también con
    // palabras, que es lo único que le llega a quien usa un lector de pantalla.
    const hint = correct ? "" : `<p>${CT.placementHint(selectedModeKey, game.timeline.map(id => cardsById.get(id)), card)}</p>`;
    // Un duelo no lo gana ni lo pierde una sola persona, así que no lleva la marca grande
    // de acierto: cada jugada trae la suya y debajo se cuenta el desenlace.
    if (result.duel) {
      const marcador = jugada => `<div class="pulse-duel-row ${jugada.ok ? "pulse-duel-hit" : "pulse-duel-miss"}"><span class="pulse-duel-mark" aria-hidden="true">${jugada.ok ? "✓" : "×"}</span><span><b>${escapeHtml(jugada.name)}</b><small>${jugada.ok ? "Acierta" : "Falla"}: la puso ${jugada.donde}</small></span></div>`;
      overlay(`<div class="overlay" data-result-card="${correct || result.targetOk ? card.id : ''}"><div class="modal pulse-duel-modal">
        <div class="eyebrow" aria-hidden="true">ϟ Pulso · ${escapeHtml(result.byName)} contra ${escapeHtml(result.targetName)}</div>
        <h2>${escapeHtml(card.title)}</h2>
        <div class="reveal"><div class="reveal-era era-${era.key}"><span>${era.symbol}</span>${era.name}</div>${CT.Art.button(selectedModeKey, card)}<div class="year">${formatValue(card)}</div><p>${escapeHtml(card.detail)}</p></div>
        <div class="pulse-duel-rows">
          ${marcador({ name: result.byName, ok: result.correct, donde: result.posiciones.by })}
          ${marcador({ name: result.targetName, ok: result.targetOk, donde: result.posiciones.target })}
        </div>
        ${duelOutcome(result)}
        <button class="btn btn-primary btn-block" data-dialog-focus data-action="finish-turn">Siguiente turno <span>→</span></button>
      </div></div>`);
      return;
    }
    const desenlace = `<p>${correct ? "La carta se queda en la línea." : returned ? "No quedan cartas que robar, así que esta vuelve a tu mano." : "La carta va al descarte y has robado una nueva."}</p>`;
    overlay(`<div class="overlay" data-result-card="${correct ? card.id : ''}"${correct ? '' : ` data-correction-card="${card.id}" data-attempted-slot="${result.attemptedIndex}" data-correct-slot="${result.correctIndex}"`}><div class="modal ${correct ? "success" : "failure"}"><div class="result-mark" aria-hidden="true">${correct ? "✓" : "×"}</div><div class="eyebrow" aria-hidden="true">${correct ? "¡Bien colocado!" : "No encaja ahí"}</div><h2><span class="solo-lectores">${correct ? "Bien colocado:" : "No encaja ahí:"} </span>${escapeHtml(card.title)}</h2><div class="reveal">${categoryBadge(card)}<div class="reveal-era era-${era.key}"><span>${era.symbol}</span>${era.name}</div>${CT.Art.button(selectedModeKey, card)}<div class="year">${formatValue(card)}</div><p>${escapeHtml(card.detail)}</p></div>${hint}${desenlace}<button class="btn btn-primary btn-block" data-dialog-focus data-action="finish-turn">Siguiente turno <span>→</span></button></div></div>`);
  }

  // Las cuatro salidas del duelo, contadas desde la mesa y no desde nadie en concreto.
  function duelOutcome(result) {
    if (result.correct && result.targetOk) {
      return `<p class="pulse-outcome">Empate: los dos la habéis colocado bien, así que no cambia ninguna mano. La carta se queda en la línea.</p>`;
    }
    if (result.correct) {
      return `<p class="pulse-outcome">Solo acierta <b>${escapeHtml(result.byName)}</b>: <b>${escapeHtml(result.targetName)}</b> se lleva su <b>${escapeHtml(result.gift.title)}</b>. La carta se queda en la línea.</p>`;
    }
    if (result.targetOk) {
      return `<p class="pulse-outcome"><b>${escapeHtml(result.targetName)}</b> se defiende y coloca la carta en la línea. <b>${escapeHtml(result.byName)}</b> ${result.penaltySkipped ? "no roba: el mazo y el descarte están agotados" : "roba una por fallar el reto"}.</p>`;
    }
    return `<p class="pulse-outcome">No la acierta ninguno de los dos: la carta va al descarte y <b>${escapeHtml(result.byName)}</b> roba una por haber lanzado el reto.</p>`;
  }

  function useGhost() {
    const player = currentPlayer();
    if (result || game.pendingResult || game.pulseTurn || !CT.Ghost.available(game.ghost, player.id, game.timeline.length, player.hand.length)) return;
    CT.Ghost.activate(game.ghost, player.id, game.players.map(p => p.id));
    selectedCardId = null; pendingIndex = null;
    saveGame(); gameView(); announce(`${player.name} ha activado Fantasma durante una vuelta.`);
  }

  function finishTurn() {
    if (!result && !game.pendingResult) return;
    CT.Ghost.advance(game.ghost, currentPlayer().id, game.players.map(p => p.id));
    game.pendingResult = null;
    game.turnsInRound += 1;
    if (game.turnsInRound >= game.players.length && resolveRound()) return;
    game.current = (game.current + 1) % game.players.length;
    result = null;
    saveGame();
    renderPass();
  }

  // Devuelve true si se abandona la ronda normal para ganar o pasar a la final.
  function resolveRound() {
    const players = Object.fromEntries(game.players.map(player => [player.id, player]));
    const outcome = CT.Engine.roundOutcome(game.players.map(player => player.id), players);
    const empty = outcome.empty.map(id => players[id]);
    if (outcome.final) {
      game.final = CT.Final.create(selectedModeKey, empty.map(player => player.id), null, cartasVistas());
      game.finalAnswers = {};
      result = null;
      saveGame(); renderFinalPass();
      return true;
    }
    if (outcome.ended) return endGame(empty);
    game.round += 1;
    game.turnsInRound = 0;
    return false;
  }

  // Las cartas cuyo valor ya se ha visto: la final de desempate no las repite (`CT.Final.create`).
  function cartasVistas() { return [...game.timeline, ...game.discard, ...(game.starterCardIds || [])]; }

  function endGame(winners) {
    vuelcaCartas(game);
    game.winners = winners.map(player => player.id);
    game.winner = game.winners[0];
    const logros = CT.Progreso.finishGame({ mode: game.mode, kind: "local", players: game.players.length });
    // El último tema de una competición en grupo cierra la competición entera, como en solitario.
    if (game.tournament && game.tournament.index + 1 >= game.tournament.queue.length) logros.push(...CT.Progreso.finishCompetition());
    anotaLogros(logros);
    saveGame();
    renderWinner(winners);
    return true;
  }

  function renderFinalPass(revealInput = false) {
    screen = "final-local";
    const final = game.final;
    const name = uid => game.players.find(player => player.id === uid).name;
    const next = final.players.find(uid => !(uid in game.finalAnswers));
    if (next == null) {
      const ranking = CT.Final.rank(final, game.finalAnswers);
      paint(`<div class="shell">${header()}<h1 data-focus tabindex="-1">Resultado de la final</h1>${CT.Final.question(selectedModeKey, final)}${CT.Final.results(selectedModeKey, final, game.finalAnswers, name)}<button class="btn btn-primary btn-block" data-action="final-next">${ranking.winners.length === 1 ? 'Ver ganador' : 'Otra carta de desempate'}</button></div>`);
      return;
    }
    const finalists = final.players.map(name);
    const who = escapeHtml(name(next)), nextAttr = namesAttr([name(next)]);
    paint(`<div class="shell">${header()}<h1 data-focus tabindex="-1">Final de desempate</h1><p${namesAttr(finalists)}>Solo juegan ${finalists.map(escapeHtml).join(', ')}.</p>${revealInput ? `${CT.Final.question(selectedModeKey, final)}<h3${nextAttr}>Responde ${who}</h3>${CT.Final.form(selectedModeKey, 'data-final-local')}` : `<section class="panel pass-card"><h2>Pásale el móvil a ${who}</h2><p>Los demás no deben mirar. Las cifras se mostrarán cuando todos hayan respondido.</p><button class="btn btn-primary btn-block" data-action="final-ready"${nextAttr}>Soy ${who}</button></section>`}</div>`);
  }

  app.addEventListener('submit', event => {
    if (!event.target.matches('[data-final-local]')) return;
    event.preventDefault();
    const final = game.final;
    const next = final.players.find(uid => !(uid in game.finalAnswers));
    if (next == null) return;
    try {
      const data = new FormData(event.target);
      game.finalAnswers[next] = CT.Final.parse(selectedModeKey, data.get('guess'), data.get('era') === 'bc');
      saveGame(); renderFinalPass();
    } catch (error) { showToast(error.message); }
  });

  function nextLocalFinal() {
    const ranking = CT.Final.rank(game.final, game.finalAnswers);
    if (ranking.winners.length === 1) return endGame(game.players.filter(player => ranking.winners.includes(player.id)));
    game.final = CT.Final.create(selectedModeKey, ranking.winners, game.final, cartasVistas());
    game.finalAnswers = {};
    saveGame(); renderFinalPass();
  }

  function renderWinner(winners) {
    screen = "winner";
    const list = [].concat(winners);
    const names = list.map(player => escapeHtml(player.name));
    // En una competición esta pantalla cierra un tema: quién gana la competición lo dice el marcador de encima.
    const delTema = game.tournament ? " el tema" : "";
    const title = names.length === 1 ? `${names[0]} gana${delTema}` : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]} ganan${delTema}`;
    const lead = CT.Final.verdict({ ganadores: names.length, final: !!game.final, quedan: game.players.length });
    const fallosUnicos = new Set(game.failed || []).size;
    const earned=game.earnedAchievements||[];
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel final-composition"><div class="eyebrow">${game.tournament ? `Fin del tema ${game.tournament.index + 1}` : "Fin de la partida"}</div><h1 class="final-title" data-focus tabindex="-1">${title}</h1><p class="final-lead">${lead}</p>${finalMetrics(game.timeline.length,game.timeline.length===1?'carta en la línea':'cartas en la línea',game.round||1,'vueltas',game.newDiscoveries||0,earned.length)}${logrosMarkup(earned)}<div class="actions final-actions"><button class="btn btn-ghost" data-action="review-timeline">Ver las ${game.timeline.length} ${game.timeline.length === 1 ? "carta" : "cartas"} jugadas</button>${fallosUnicos ? `<button class="btn btn-ghost" data-action="review-game">Ver lo que se falló (${fallosUnicos})</button>` : ""}${game.tournament ? "" : '<button class="btn btn-primary" data-action="rematch-local">Revancha · mismos jugadores</button>'}<button class="btn ${game.tournament ? "btn-primary" : "btn-secondary"}" data-action="setup">${game.tournament ? "Otra partida" : "Cambiar jugadores o ajustes"}</button><button class="btn btn-secondary" data-action="home-new">Ir al inicio</button></div></div></section></div>`);
    if (game.tournament) {
      app.querySelector('.pass-screen').insertAdjacentHTML('afterbegin',CT.Tournament.board(game.tournament,game.players,game.winners));
      const button=app.querySelector('[data-action="setup"]');
      if (game.tournament.index+1<game.tournament.queue.length) { button.dataset.action='competition-next';button.textContent='Siguiente tema'; }
      else { button.dataset.action='competition-menu';button.dataset.competitionAudience='local';button.textContent='Otra competición'; }
    }
  }

  // ── Repaso ─────────────────────────────────────────────────────────────────────────
  // La pantalla de fin solo enseñaba lo fallado: quien gana su partida también quiere
  // repasar la línea entera tal y como quedó, no solo lo que se le atragantó por el camino.
  function timelineReviewScreen(ids, mode, actionsHtml) {
    reviewReturnView = () => timelineReviewScreen(ids, mode, actionsHtml);
    screen = "timeline-review";
    paint(`<div class="shell">${header()}<section>
      <div class="eyebrow">La línea completa</div>
      <h1 data-focus tabindex="-1">${ids.length} ${ids.length === 1 ? "carta jugada" : "cartas jugadas"}</h1>
      <div class="review-grid">${ids.map(id => {
        const card = GLOBAL_CARDS_BY_ID.get(id);
        if (!card) return "";
        const era = CT.eraForCard(mode, card);
        return `<article class="timeline-card"><div class="card-visual era-${era.key}"><span>${era.symbol}</span><small>${era.name}</small></div><div class="card-content"><div class="year">${CT.formatValue(mode, card)}</div><h3>${escapeHtml(card.title)}</h3><p>${escapeHtml(card.detail)}</p><button type="button" class="enc-link" data-action="enc-view" data-mode="${mode}" data-id="${id}">Ver en la enciclopedia <span aria-hidden="true">→</span></button></div></article>`;
      }).join("")}</div>
      <div class="actions actions-centro">${actionsHtml}</div>
    </section></div>`);
  }

  // Repasa lo que se falló al terminar: cada fallo se descarta en el momento y nunca se
  // vuelve a ver dónde iba en realidad, así que el juego se queda sin su mejor ocasión
  // para enseñar algo. `items` son pares { id, mode }, no solo identificadores: la
  // competición mezcla fallos de varios temas y cada uno se formatea con las reglas de
  // su propio eje (fecha, superficie o población).
  // Las cartas de Retos rápidos no están en `GLOBAL_CARDS_BY_ID`: llegan ya dibujadas en `markup`.
  function reviewScreen(items, actionsHtml) {
    reviewReturnView = () => reviewScreen(items, actionsHtml);
    screen = "review";
    const counts = new Map();
    items.forEach(({ id, mode, markup }) => counts.set(id, { mode, markup, veces: (counts.get(id)?.veces || 0) + 1 }));
    const unicos = [...counts.entries()];
    paint(`<div class="shell">${header()}<section>
      <div class="eyebrow">Repaso</div>
      <h1 data-focus tabindex="-1">${unicos.length ? `${unicos.length} ${unicos.length === 1 ? "carta" : "cartas"} para recordar` : "Ninguna carta fallada"}</h1>
      ${unicos.length ? `<div class="review-grid">${unicos.map(([id, { mode, markup, veces }]) => {
        if (markup) return markup;
        const card = GLOBAL_CARDS_BY_ID.get(id);
        if (!card) return "";
        const era = CT.eraForCard(mode, card);
        return `<article class="timeline-card"><div class="card-visual era-${era.key}"><span>${era.symbol}</span><small>${era.name}</small></div><div class="card-content"><div class="year">${CT.formatValue(mode, card)}</div><h3>${escapeHtml(card.title)}</h3><p>${escapeHtml(card.detail)}</p>${veces > 1 ? `<p class="review-count">Fallada ${veces} veces</p>` : ""}<button type="button" class="enc-link" data-action="enc-view" data-mode="${mode}" data-id="${id}">Ver en la enciclopedia <span aria-hidden="true">→</span></button></div></article>`;
      }).join("")}</div>` : `<p class="lead">Partida perfecta.</p>`}
      <div class="actions actions-centro">${actionsHtml}</div>
    </section></div>`);
  }

  // ── Enciclopedia ───────────────────────────────────────────────────────────────────
  const encFamilies = { all: "Todas las cartas", collections: "Grandes colecciones", quick: "Retos rápidos" };
  const encIsCatalog = key => Object.hasOwn(encFamilies, key);
  function encModeOptions(modeKey) {
    const option = (key, name) => `<option value="${key}"${modeKey === key ? " selected" : ""}>${escapeHtml(name)}</option>`;
    return Object.entries(encFamilies).map(([key, name]) => option(key, name)).join("") +
      CT.Enciclopedia.albumBlocks().map(block => `<optgroup label="${escapeHtml(block.name)}">${block.games.map(key =>
        option(key, `${CT.Enciclopedia.deckName(key)} (${CT.Enciclopedia.deckCards(key).length})`)).join("")}</optgroup>`).join("");
  }

  function encCountText(modeKey, count) {
    if (encIsCatalog(modeKey)) {
      const p = CT.Enciclopedia.albumProgress(modeKey);
      const topics = p.topics > 1 ? ` · ${p.topics} temáticas` : "";
      return `${count} de ${p.cards} cartas · ${p.decks} mazos${topics} · ${p.seen} de ${p.total} láminas descubiertas`;
    }
    const quick = CT.Enciclopedia.quickDeck(modeKey);
    if (quick) {
      const p = CT.Enciclopedia.seenProgress(modeKey);
      return `${count} de ${quick.cards.length} cartas · ${quick.rule} · ${p.seen} de ${p.total} láminas descubiertas`;
    }
    const mode = CT.mode(modeKey);
    // Las láminas descubiertas van aquí y no en cada carta: es un recuento del mazo, y
    // además explica de una vez por qué algunas ilustraciones se ven veladas.
    const laminas = CT.Enciclopedia.seenProgress(modeKey);
    const descubiertas = laminas.total ? ` · ${laminas.seen} de ${laminas.total} láminas descubiertas` : "";
    return `${count} de ${mode.cards.length} ${escapeHtml(mode.cardLabel)} · ${escapeHtml(CT.axis(modeKey).timelineTitle)}${descubiertas}`;
  }

  // Una misma búsqueda para la vista inicial y para cada cambio de texto.
  function encMatches() {
    const E = CT.Enciclopedia;
    if (encIsCatalog(encMode)) {
      const groups = E.catalogGroups(encQuery, { lock: encLock, family: encMode });
      const count = groups.flatMap(group => group.decks).reduce((sum, deck) => sum + deck.cards.length, 0);
      return { count, html: E.catalogMarkup(encQuery, { lock: encLock, family: encMode, groups }) };
    }
    const cards = E.filterCards(encMode, { query: encQuery, band: encBand, lock: encLock });
    return { count: cards.length, html: E.resultsMarkup(encMode, cards, { highlight: encHighlight }) };
  }

  function playAtlasDeck(modeKey) {
    const quick = CT.Enciclopedia.quickDeck(modeKey);
    if (quick && !CT.Quick.todayDecks().some(deck => deck.id === quick.id)) {
      enciclopediaView(); // Si cambió el día mientras estaba abierto, actualiza la rotación.
      return;
    }
    if (!quick && (!CT.has(modeKey) || !CT.Cartera.tiene(modeKey))) return;
    CT.closeDialog(true);
    try { sessionStorage.setItem("continuum-entry-route", quick ? "quick" : "collections"); } catch { /* sin almacenamiento */ }
    if (!quick) { openMode(modeKey); return; }
    CT.Quick.openSolo((html, playing) => { screen = playing ? "quick-game" : "quick-challenges"; paint(html); }, quick.id);
  }

  // Solo se entra aquí desde la portada o desde un repaso: nunca desde dentro de una
  // partida, donde ver el mazo entero volvería trivial cualquier jugada pendiente.
  function enciclopediaView() {
    if (screen !== 'enciclopedia') {
      encBackground = window.ContinuumLanguage?.current === 'en' ? window.ContinuumLanguage.originalClone(app).innerHTML : app.innerHTML;
      encBackgroundScreen = screen;
    }
    screen = "enciclopedia";
    const all = encIsCatalog(encMode);
    const name = all ? encFamilies[encMode] : CT.Enciclopedia.deckName(encMode);
    const bands = []; // No se filtra el álbum por la respuesta oculta.
    const matches = encMatches();
    // El filtro de láminas está en el catálogo completo y en cualquier mazo que tenga
    // ilustraciones. Donde no aparece es en un mazo sin ninguna: no habría nada que
    // bloquear y las dos opciones saldrían vacías.
    const conLaminas = all || CT.Enciclopedia.seenProgress(encMode).total > 0;
    const chipLock = (key, etiqueta) => `<button type="button" class="enc-lock-chip${encLock === key ? " active" : ""}" data-action="enc-lock" data-lock="${key}" aria-pressed="${encLock === key}">${etiqueta}</button>`;
    paint(`<div class="enc-background" data-background-screen="${encBackgroundScreen}" inert aria-hidden="true">${encBackground}</div><div class="overlay" data-overlay="encyclopedia"><div class="modal settings-modal enc-modal">
      <button class="icon-btn" data-action="enc-back" data-dialog-focus aria-label="Volver a la pantalla anterior">Volver</button>
      <section class="setup-section enc-section">
        <header class="atlas-page-heading illustrated-heading"><img class="illustrated-heading-art" src="assets/voyage-collection-v1.webp" alt="" aria-hidden="true" decoding="async"><div class="eyebrow">Tu Atlas</div><h1 data-focus tabindex="-1">Enciclopedia</h1><p>Explora las cartas. Completa tu colección, una partida a la vez.</p></header><div class="enc-selection-heading"><h2>${escapeHtml(name)}</h2><p id="enc-count" role="status">${encCountText(encMode, matches.count)}</p>${all ? "" : CT.Enciclopedia.playMarkup(encMode)}</div>
        <div class="panel enc-toolbar enc-toolbar-compact">
          <div class="field enc-topic-select">
            <label for="enc-mode-select">Explorar temática</label>
            <select id="enc-mode-select">${encModeOptions(encMode)}</select>
          </div>
          ${conLaminas ? `<div class="field enc-lock-field">
            <span class="enc-lock-label" id="enc-lock-label">Estado de las láminas</span>
            <div class="enc-bands enc-locks" role="group" aria-labelledby="enc-lock-label">
              ${chipLock("all", "Todas")}${chipLock("seen", "Descubiertas")}${chipLock("locked", "Por descubrir")}
            </div>
          </div>` : ''}
          <details class="enc-advanced-filters"${encQuery ? " open" : ""}>
            <summary>Buscar cartas</summary>
            <div class="enc-advanced-body">
              <div class="field">
                <label for="enc-search-input">Buscar</label>
                <input id="enc-search-input" type="search" autocomplete="off" placeholder="Título, explicación o fuente…" value="${escapeHtml(encQuery)}">
              </div>
              ${all || !bands.length ? '' : `<div class="enc-bands" role="group" aria-label="Filtrar por época o magnitud">
                <button type="button" id="enc-band-all" class="band-chip${encBand === "all" ? " active" : ""}" data-action="enc-band" data-band="all" aria-pressed="${encBand === "all"}">Todas</button>
                ${bands.map(band => `<button type="button" id="enc-band-${band.key}" class="band-chip${encBand === band.key ? " active" : ""}" data-action="enc-band" data-band="${band.key}" aria-pressed="${encBand === band.key}"><span aria-hidden="true">${band.symbol}</span> ${escapeHtml(band.name)}</button>`).join("")}
              </div>`}
            </div>
          </details>
        </div>
        ${all && encLock === "all" ? `<div data-enc-browse-hint${encQuery.trim() ? " hidden" : ""}>
          ${CT.Enciclopedia.recentMarkup(6, encMode)}
          <p class="hint">Explora una temática y despliega un mazo, o busca entre todas las cartas.</p></div>` : ""}
        <div id="enc-results">${matches.html}</div>
        <button type="button" class="btn btn-primary btn-block" data-action="enc-back">Volver</button>
      </section>
    </div></div>`);
    app.querySelectorAll('.home-nav [aria-current]').forEach(button => button.removeAttribute('aria-current'));
    CT.openDialog(app.querySelector('[data-overlay="encyclopedia"]'), true, closeEnciclopedia);
  }

  function closeEnciclopedia() {
    if (encReturn === "review" && reviewReturnView) reviewReturnView();
    else if (encReturn === "perfil") perfilView();
    else home();
    app.querySelector('[data-action="home-encyclopedia"]')?.focus({preventScroll:true});
  }

  function openEnciclopediaCard(modeKey, id) {
    if (!CT.Enciclopedia.quickDeck(modeKey) && (!CT.has(modeKey) || !CT.Cartera.tiene(modeKey))) return;
    const card = CT.Enciclopedia.deckCards(modeKey).find(item => String(item.id) === String(id));
    if (!card) return;
    overlay(`<div class="overlay enc-card-overlay" data-overlay="encyclopedia-card"><div class="modal enc-card-modal" role="dialog" aria-modal="true" aria-labelledby="enc-card-title">
      <button type="button" class="enc-card-close" data-action="enc-card-close" data-dialog-focus aria-label="Cerrar carta">×</button>
      <div class="eyebrow">${escapeHtml(CT.Enciclopedia.deckName(modeKey))}</div>
      <h2 id="enc-card-title">${escapeHtml(card.title)}</h2>
      <div class="enc-card-large">${CT.Enciclopedia.cardMarkup(modeKey, card, { interactive: false })}</div>
      <button type="button" class="btn btn-secondary btn-block" data-action="enc-card-close">Volver a la enciclopedia</button>
    </div></div>`, true);
  }

  function openEnciclopedia(modeKey, { highlight = null, band = "all", returnTo = "home" } = {}) {
    // Abrir la enciclopedia de un mazo cerrado la abre entera, no ese mazo.
    encMode = encIsCatalog(modeKey) || CT.Enciclopedia.quickDeck(modeKey) || (CT.has(modeKey) && CT.Cartera.tiene(modeKey)) ? modeKey : "all";
    encQuery = "";
    encBand = "all";
    // Cada mazo entra por «todas»: llegar a uno nuevo con el filtro de otro puesto —y con
    // media colección escondida sin saber por qué— es la manera más rápida de perderse.
    // Vale también al llegar desde un punto débil del perfil, donde lo que se busca es
    // una carta concreta y no puede quedarse fuera por estar bloqueada.
    encLock = "all";
    encHighlight = highlight;
    encReturn = returnTo;
    enciclopediaView();
    if (highlight == null) return;
    // Se aplaza al siguiente turno de repintado: el elemento acaba de entrar en el DOM
    // y aún puede sustituirse (o desaparecer) antes de que haya nada que desplazar.
    setTimeout(() => {
      const carta = app.querySelector(`[data-enc-card="${highlight}"]`);
      if (!carta?.isConnected) return;
      const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      carta.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    }, 0);
  }

  // ── El perfil (Atlas) ──────────────────────────────────────────────────────────────
  //
  // Lo que hasta ahora era invisible: cuánto has jugado, en qué mazo aciertas y en cuál
  // no, y qué te falta para el siguiente logro. Los números los lleva `progreso.js`; aquí
  // solo se pintan. Es la única pantalla que mira todos los mazos a la vez, así que cada
  // punto débil enlaza con la enciclopedia del suyo en vez de dejarte buscándolo.

  const LOGRO_GRUPOS = ["Constancia", "Puntería", "Recorrido", "Oficio"];

  function statBox(valor, etiqueta) {
    return `<span><b>${valor}</b><small>${etiqueta}</small></span>`;
  }

  function perfilResumen(resumen) {
    return `<div class="panel">
      <div class="solo-stats perfil-stats">
        ${statBox(resumen.games, resumen.games === 1 ? "partida" : "partidas")}
        ${statBox(resumen.cards, resumen.cards === 1 ? "carta colocada" : "cartas colocadas")}
        ${statBox(`${resumen.accuracy}%`, "de aciertos")}
        ${statBox(resumen.bestRun, "racha máxima de aciertos")}
        ${statBox(resumen.bestStreak, "días seguidos de reto")}
        ${statBox(`${resumen.unlocked}/${resumen.total}`, "logros")}
      </div>
    </div>`;
  }

  function perfilPorJuego(filas) {
    if (!filas.length) return "";
    return `<div class="section-label">Por juego <small>${filas.length} ${filas.length === 1 ? "mazo" : "mazos"}</small></div>
      <div class="games">${filas.map(fila => `<div class="game-row">
        <span class="game-name">${escapeHtml(fila.name)}</span>
        <span class="game-meta">${fila.cards} ${fila.cards === 1 ? "carta" : "cartas"} · ${fila.accuracy} % de aciertos · ${fila.games} ${fila.games === 1 ? "partida" : "partidas"}</span>
      </div>`).join("")}</div>`;
  }


  // El Atlas junta lo que antes eran el perfil y la enciclopedia: arriba la colección,
  // con la puerta a todas las cartas, y debajo el recorrido de quien juega.
  function atlasColeccion(progress) {
    return `<section class="panel atlas-collection"><div>${perfilColeccion(progress)}</div>
      <button class="btn btn-primary" data-action="home-encyclopedia">Explorar las cartas <span aria-hidden="true">→</span></button></section>`;
  }

  // Quién eres en el juego: el nombre se puede cambiar sin perder tu avatar.
  function atlasIdentidad() {
    const nombre = CT.Identidad.nombre();
    return `<section class="panel atlas-identidad">
      <button class="atlas-identidad-avatar avatar-picker-trigger" type="button" data-action="identidad-avatar" aria-label="Cambiar avatar">${CT.Avatares.markup(nombre, { size: 72, etiqueta: "Tu avatar", seed: CT.Avatares.ownSeed() })}</button>
      <div><h2${nombre ? ' data-i18n-player' : ''}>${escapeHtml(nombre || "Sin nombre")}</h2>
        <div class="atlas-identidad-acciones"><button class="btn btn-secondary" data-action="identidad-nombre">Cambiar nombre</button><button class="btn btn-secondary" data-action="identidad-avatar">Cambiar avatar</button></div>
        <p class="hint">Tu avatar permanece contigo aunque cambies de nombre.</p></div>
    </section>`;
  }

  function editaNombre(error = "", valor = CT.Identidad.nombre()) {
    CT.closeDialog?.();
    overlay(`<div class="overlay"><div class="modal identidad-modal"><h2>Tu nombre</h2>
      <div class="identidad-avatar-vivo" data-avatar-vivo>${CT.Avatares.markup(valor, { size: 88, seed: CT.Avatares.ownSeed() })}</div>
      <form data-identidad="nombre" novalidate>
        <label for="identidad-nombre">Nombre de tu perfil</label>
        <input id="identidad-nombre" type="text" autocomplete="nickname" maxlength="${CT.Identidad.MAX}" value="${escapeHtml(valor)}" aria-describedby="identidad-error">
        <p id="identidad-error" class="bienvenida-error" role="alert">${escapeHtml(error)}</p>
        <div class="actions actions-columna"><button class="btn btn-primary" type="submit">Guardar</button><button class="btn btn-secondary" type="button" data-action="close-menu">Cancelar</button></div>
      </form></div></div>`, true);
  }

  function eligeAvatar() {
    const selected = CT.Avatares.ownId();
    // Los 36 avatares están ordenados en tres bloques de contenido:
    // 0–5 personajes históricos, 6–11 animales, 12–23 personajes de historia/cine/música
    // y arquetipos, 24–29 animales adicionales, 30–35 personajes de aventura/videojuego.
    // No usar rangos cruzados: mezclar índices hacía que animales apareciesen como videojuegos
    // y personajes como animales.
    const groups = [
      ["Personajes", CT.Avatares.ids.slice(0, 6).concat(CT.Avatares.ids.slice(12, 24))],
      ["Animales", CT.Avatares.ids.slice(6, 12).concat(CT.Avatares.ids.slice(24, 30))],
      ["Aventura y videojuegos", CT.Avatares.ids.slice(30)]
    ];
    overlay(`<div class="overlay"><section class="modal avatar-picker" aria-labelledby="avatar-picker-title">
      <header class="avatar-picker-header"><div><span class="eyebrow">TU PERSONAJE</span><h2 id="avatar-picker-title">Elige tu avatar</h2></div><button class="avatar-picker-close" type="button" data-action="close-menu" aria-label="Cerrar">×</button></header>
      <p class="avatar-picker-intro">Te acompañará en tu viaje por Continuum.</p>
      <div class="avatar-picker-list">${groups.map(([label, ids]) => `<section class="avatar-picker-group"><h3>${label}</h3><div class="avatar-picker-grid">${ids.map(id => `<button type="button" class="avatar-picker-option${id === selected ? ' is-selected' : ''}" data-action="avatar-select" data-avatar-id="${id}" aria-label="${escapeHtml(CT.Avatares.title(id))}${id === selected ? ', seleccionado' : ''}" aria-pressed="${id === selected}">${CT.Avatares.markup('', { size: 68, id })}<span>${escapeHtml(CT.Avatares.title(id))}</span></button>`).join('')}</div></section>`).join('')}</div>
    </section></div>`, true);
  }

  function seleccionaAvatar(id) {
    if (!CT.Avatares.choose(id)) return;
    CT.Accounts?.sincronizaAvatar?.();
    CT.closeDialog(true);
    if (screen === "perfil") perfilView();
    else {
      const trigger = app.querySelector(".bienvenida-avatar");
      if (trigger) trigger.innerHTML = `${CT.Avatares.markup(CT.Identidad.nombre(), { size: 112, seed: CT.Avatares.ownSeed() })}<span class="avatar-picker-cue">Elegir avatar <span aria-hidden="true">✦</span></span>`;
    }
  }

  async function nombreEditado(boton) {
    const nombre = CT.Identidad.limpia(document.getElementById("identidad-nombre")?.value);
    if (boton) boton.disabled = true;
    try {
      await guardaNombre(nombre);
      CT.Identidad.guarda({ nombre });
      CT.closeDialog();
      perfilView();
      showToast("Nombre guardado");
    } catch (error) {
      editaNombre(error.message || "No se pudo guardar el nombre.", nombre);
    }
  }

  function atlasRetoDiario() {
    const records = dailyRecords(), racha = dailyStreak(records);
    return `<section class="panel atlas-daily">
      <div class="solo-stats daily-stats">
        <span>${glyph(GLYPHS.racha)}<b>${racha}</b><small>${racha === 1 ? "día seguido" : "días seguidos"}</small></span>
        <span>${glyph(GLYPHS.marca)}<b>${records.best || 0}</b><small>mejor resultado</small></span>
      </div>
      ${calendarHtml(records)}
      ${CT.Accounts?.ready ? `<div class="atlas-ranking"><h3>Ranking</h3><p class="hint">Quién ganó cada día y cada semana. Usa ‹ › para ver los anteriores.</p><div class="actions"><button class="btn btn-secondary" data-account-action="ranking-day">Por días</button><button class="btn btn-secondary" data-account-action="ranking-week">Por semanas</button></div></div>` : ""}</section>`;
  }

  function perfilColeccion({ collections, quick }) {
    const row = (key, p) => `<button type="button" class="atlas-album-family" data-action="enc-family" data-family="${key}">
      <span>${encFamilies[key]}</span><strong>${p.seen}/${p.total}</strong><i aria-hidden="true">→</i>
      <progress value="${p.seen}" max="${p.total || 1}" aria-hidden="true"></progress></button>`;
    return `<div class="perfil-collection"><div><b>${collections.seen + quick.seen}/${collections.total + quick.total}</b><span>láminas descubiertas</span></div>
      ${row("collections", collections)}${row("quick", quick)}</div>`;
  }

  function perfilLogros(logros) {
    const grupos = LOGRO_GRUPOS.filter(grupo => logros.some(logro => logro.group === grupo));
    const siguiente = logros.find(logro => !logro.unlocked);
    return `<p class="atlas-count">${logros.filter(l => l.unlocked).length} de ${logros.length} conseguidos</p>
      ${siguiente ? `<p class="profile-next-goal"><b>Siguiente objetivo:</b> ${escapeHtml(siguiente.name)} · ${escapeHtml(siguiente.desc)}</p>` : '<p class="profile-next-goal">Has conseguido todos los logros disponibles.</p>'}
      ${grupos.map(grupo => `<details class="perfil-achievement-group"><summary><span><b>${escapeHtml(grupo)}</b><small>${logros.filter(l => l.group === grupo && l.unlocked).length} de ${logros.filter(l => l.group === grupo).length} conseguidos</small></span><i aria-hidden="true">+</i></summary>
        <div class="logro-grid" role="group" aria-label="Logros de ${escapeHtml(grupo)}">
          ${logros.filter(logro => logro.group === grupo).map(logroCard).join("")}
        </div></details>`).join("")}`;
  }

  function logroCard(logro) {
    // La barra solo tiene sentido cuando hay camino que recorrer: en un logro de «hazlo
    // una vez» no informa de nada, o estás a cero o ya lo tienes.
    const barra = !logro.unlocked && logro.goal > 1
      ? `<div class="logro-bar" role="img" aria-label="${logro.have} de ${logro.goal}"><i style="width:${Math.round((logro.have / logro.goal) * 100)}%"></i></div><small class="logro-progress">${logro.have} de ${logro.goal}</small>`
      : "";
    return `<div class="logro${logro.unlocked ? " unlocked" : ""}">
      <span class="logro-mark" aria-hidden="true">${logro.unlocked ? "★" : "☆"}</span>
      <div><b>${escapeHtml(logro.name)}</b><small>${escapeHtml(logro.desc)}</small>${barra}</div>
    </div>`;
  }

  // Todo esto vive en un solo móvil: borrar los datos del navegador, cambiar de teléfono
  // o jugar en una ventana privada se lo lleva sin aviso. La copia no es un extra, es lo
  // que hace razonable pedirle a alguien treinta días seguidos por un logro.
  function perfilCopia() {
    return `<div class="section-label">Copia de seguridad</div>
      <div class="panel">
        <p class="hint">El perfil se guarda solo en este móvil. Cópialo antes de cambiar de móvil o de borrar los datos del navegador.</p>
        <div class="actions actions-centro" style="margin-top:12px">
          <button class="btn btn-secondary" data-action="perfil-export">Copiar mi perfil</button>
          <button class="btn btn-ghost" data-action="perfil-reset">Empezar de cero</button>
        </div>
        <div class="field" style="margin-top:16px">
          <label for="perfil-import">Pegar un perfil copiado</label>
          <textarea id="perfil-import" rows="3" placeholder="Pega aquí el texto que copiaste"></textarea>
        </div>
        <button class="btn btn-secondary btn-block" style="margin-top:10px" data-action="perfil-import">Recuperar ese perfil</button>
      </div>`;
  }

  function perfilView() {
    if (screen !== "perfil" && screen !== "enciclopedia") profileReturn = screen;
    screen = "perfil";
    const profile = CT.Progreso.read();
    const resumen = CT.Progreso.summary(profile);
    const filas = CT.Progreso.modeRows(profile);
    const logros = CT.Progreso.achievements(profile);
    const seen = CT.Enciclopedia.seen(profile);
    const album = { collections: CT.Enciclopedia.albumProgress("collections", seen), quick: CT.Enciclopedia.albumProgress("quick", seen) };
    const descubiertas = album.collections.seen + album.quick.seen;
    // El historial rápido conserva hasta 50 resultados e incluye los retos diarios.
    // Sumarlo a las partidas del perfil duplicaría los diarios y perdería las antiguas.
    const quickCount = CT.Quick?.historyCount?.() || 0;
    const estrenado = resumen.cards > 0 || resumen.games > 0 || quickCount > 0 || descubiertas > 0;
    paint(`<div class="shell">${header("back-menu")}
      <section class="setup-section perfil-section">
        <header class="atlas-page-heading"><h1 data-focus tabindex="-1">Tu Atlas</h1></header>
        ${atlasIdentidad()}
        <nav class="atlas-chart" id="atlas-chart" tabindex="-1" aria-label="Mapa de tu Atlas">
          <div class="atlas-chart-heading"><span>MAPA DE TU VIAJE</span><small>Pon rumbo a nuevos descubrimientos</small></div>
          <svg class="atlas-chart-route" viewBox="0 0 640 440" preserveAspectRatio="none" aria-hidden="true"><path d="M96 120 C192 92 200 210 306 168 S435 66 528 135 S452 252 356 292 S183 266 116 357 S365 413 518 366" /></svg>
          <span class="atlas-chart-compass" aria-hidden="true">✦<small>N</small></span>
          <a class="atlas-chart-stop atlas-stop-collection" href="#atlas-collection"><i aria-hidden="true">01</i><b>Las láminas</b><small>${descubiertas} descubiertas</small></a>
          <a class="atlas-chart-stop atlas-stop-daily" href="#atlas-daily"><i aria-hidden="true">02</i><b>El reto diario</b><small>Racha y ranking</small></a>
          <a class="atlas-chart-stop atlas-stop-duels" href="#atlas-duels"><i aria-hidden="true">03</i><b>Duelos</b><small>Tu marcador</small></a>
          <a class="atlas-chart-stop atlas-stop-journey" href="#atlas-journey"><i aria-hidden="true">04</i><b>Tu recorrido</b><small>Ver actividad</small></a>
          <a class="atlas-chart-stop atlas-stop-achievements" href="#atlas-achievements"><i aria-hidden="true">05</i><b>Los logros</b><small>${resumen.unlocked} de ${resumen.total}</small></a>
          <span class="atlas-chart-landfall" aria-hidden="true">Rumbo al Nuevo Mundo</span>
          <span class="atlas-chart-seal" aria-hidden="true">C<br><small>CONTINUUM</small></span>
        </nav>
        <div class="atlas-territories">
          <div class="atlas-territory" id="atlas-collection"><div class="atlas-territory-caption"><span>01 / HALLAZGOS DE LA TRAVESÍA</span><h2>Las láminas</h2></div>${atlasColeccion(album)}</div>
          <div class="atlas-territory" id="atlas-daily"><div class="atlas-territory-caption"><span>02 / EL RUMBO DE CADA DÍA</span><h2>El reto diario</h2></div>${atlasRetoDiario()}</div>
          <div class="atlas-territory" id="atlas-duels"><div class="atlas-territory-caption"><span>03 / TRAVESÍAS COMPARTIDAS</span><h2>Tu marcador de duelos</h2></div><section class="panel atlas-duels"><div><h3>Cara a cara</h3><p>Cuántas veces has ganado tú y cuántas cada amigo en los duelos por turnos.</p></div><div id="atlas-standings" aria-live="polite">${CT.Accounts?.ready ? '<p class="hint">Cargando tus duelos…</p>' : '<p class="hint">Necesitas conexión para ver tus duelos.</p>'}</div><button class="btn btn-secondary" data-action="duels-list">Ver Tus duelos <span aria-hidden="true">→</span></button></section></div>
          <div class="atlas-territory" id="atlas-journey"><div class="atlas-territory-caption"><span>04 / CUADERNO DE BITÁCORA</span><h2>Tu recorrido</h2></div>
            ${!estrenado ? '<p class="lead">Todavía no hay nada que contar. Tu primera partida será el comienzo de tu recorrido.</p>' : ''}
            ${CT.Quick?.stats ? `<button class="btn btn-secondary" data-action="quick-history">Historial de Retos rápidos${quickCount ? ` <span>(${quickCount})</span>` : ""} <span aria-hidden="true">→</span></button>` : ""}
            <h3>Grandes colecciones y reto diario</h3>
            ${resumen.cards ? `<p class="lead">${resumen.hits} ${resumen.hits === 1 ? "acierto" : "aciertos"} de ${resumen.cards} ${resumen.cards === 1 ? "carta colocada" : "cartas colocadas"}.</p>` : ""}
            ${perfilResumen(resumen)}
            <p class="hint">Las partidas incluyen el reto diario. Los aciertos y la precisión corresponden a Grandes colecciones.</p>
            <div class="perfil-main">${perfilPorJuego(filas)}</div>
          </div>
          <div class="atlas-territory" id="atlas-achievements"><div class="atlas-territory-caption"><span>05 / NUEVOS HORIZONTES</span><h2>Logros</h2></div><div class="perfil-main">${perfilLogros(logros)}</div></div>
          <div class="atlas-territory atlas-territory-account" id="atlas-account"><div class="atlas-territory-caption"><span>06 / DOCUMENTOS DE A BORDO</span><h2>Tu cuenta y tus datos</h2></div><div class="perfil-account" aria-label="Cuenta y datos">${CT.Accounts?.card() || perfilCopia()}</div></div>
        </div>
      </section>
      ${homeNav()}
    </div>`);
    atlasVoyageNavigation();
    atlasCaraACara();
  }

  // Cada escala mantiene sus datos y ofrece una salida clara al mapa o a la siguiente.
  // Son anclas nativas: funcionan con teclado, sin listeners ni estado que limpiar al salir.
  function atlasVoyageNavigation() {
    const stops = [...app.querySelectorAll('.atlas-territory')];
    const art = ['voyage-collection-v1.webp', 'voyage-daily-v1.webp', 'voyage-duels-v1.webp', 'voyage-journey-v1.webp', 'ranking-trophy-v1.webp', 'voyage-account-v1.webp'];
    app.querySelector('.atlas-identidad h2')?.insertAdjacentHTML('beforebegin', '<span class="atlas-identidad-kicker">A bordo de tu aventura</span>');
    stops.forEach((stop, index) => {
      const heading = stop.querySelector('.atlas-territory-caption h2');
      heading.id = `${stop.id}-title`;
      stop.tabIndex = -1;
      stop.setAttribute('role', 'region');
      stop.setAttribute('aria-labelledby', heading.id);
      stop.dataset.atlasStep = String(index + 1).padStart(2, '0');
      heading.parentElement.insertAdjacentHTML('beforeend', `<img class="atlas-scale-art" src="assets/${art[index]}" alt="" aria-hidden="true" width="144" height="144" loading="lazy" decoding="async">`);
      const next = stops[index + 1];
      const nextTitle = next?.querySelector('.atlas-territory-caption h2').textContent || '';
      stop.insertAdjacentHTML('beforeend', `<nav class="atlas-scale-nav" aria-label="Navegación de ${escapeHtml(heading.textContent)}"><a href="#atlas-chart"><span aria-hidden="true">↑</span> Volver al mapa</a>${next ? `<a class="atlas-next-scale" href="#${next.id}" aria-label="Siguiente escala: ${escapeHtml(nextTitle)}"><small>Siguiente escala</small><span>${escapeHtml(nextTitle)} <i aria-hidden="true">→</i></span></a>` : '<span class="atlas-voyage-close">El viaje continúa.</span>'}</nav>`);
    });
    const rankingIcon = app.querySelector('.atlas-territory-account .account-action-icon');
    if (rankingIcon) rankingIcon.innerHTML = '<img src="assets/ranking-trophy-v1.webp" alt="" width="40" height="40" decoding="async">';
  }

  // El cara a cara necesita leer los duelos de la nube: se pinta el Atlas y se rellena al llegar.
  function atlasCaraACara() {
    const hueco = app.querySelector("#atlas-standings");
    if (!hueco || !CT.Accounts?.ready) return;
    turnDuelReady.then(() => CT.TurnDuel.standings()).then(html => { if (hueco.isConnected) hueco.innerHTML = html; })
      .catch(() => { if (hueco.isConnected) hueco.innerHTML = '<p class="hint">No se pudieron cargar tus duelos.</p>'; });
  }

  async function perfilExport() {
    const texto = CT.Progreso.exportJson();
    if (navigator.share) {
      try { await navigator.share({ text: texto }); return; } catch { /* cancelado, se intenta copiar */ }
    }
    try {
      await navigator.clipboard.writeText(texto);
      showToast("Perfil copiado");
    } catch {
      showToast("No se pudo copiar el perfil");
    }
  }

  function perfilImport() {
    const campo = document.getElementById("perfil-import");
    const texto = (campo?.value || "").trim();
    if (!texto) return showToast("Pega antes el texto del perfil");
    const resultado = CT.Progreso.importJson(texto);
    if (!resultado.ok) return showToast(resultado.error);
    showToast("Perfil recuperado");
    perfilView();
  }

  // Borrar el perfil no se deshace, así que se pregunta. Es la misma cautela que el resto
  // del juego tiene con abandonar una partida.
  function perfilResetMenu() {
    overlay(`<div class="overlay"><div class="modal">
      <div class="eyebrow">Empezar de cero</div>
      <h2>¿Borrar todo el progreso?</h2>
      <p class="lead centrado">Se pierden las estadísticas y los logros de este móvil, y no hay manera de recuperarlos. El reto diario y sus rachas no se tocan.</p>
      <div class="actions actions-columna">
        <button class="btn btn-primary" data-action="close-menu">Mejor no</button>
        <button class="btn btn-ghost exit-discard" data-action="perfil-reset-confirm">Sí, borrar el perfil</button>
      </div>
    </div></div>`, true);
  }

  // ── Solitario: reglas y estado de la partida ───────────────────────────────────────
  const DAILY_CARDS = 10;
  const SOLO_LIVES = 3;
  // Jugar solo se juega por rondas de un puñado de cartas, no con el mazo entero: así hay
  // un final claro, una calificación (las vidas que quedan) y cada ronda avanza el mazo
  // porque las cartas salen de las que aún no se dominan. El mazo entero sigue en Maratón.
  const SOLO_ROUND_CARDS = 10;
  const RECORDS_KEY = "hilo-retos-v1";
  let solo = null;
  // Los fallos de la última partida en solitario, para poder repasarlos aunque `solo`
  // ya se haya vaciado al terminar.
  let soloFailedForReview = [];
  // Capturar los datos antes de vaciar la partida. El texto se genera al pulsar
  // Compartir, por si se ha cambiado de idioma en la pantalla de resultados.
  const shareLater = (format, ...args) => () => format(...args);
  let lastShareText = null;
  // Lo mismo para el duelo: la invitación al crearlo, o el marcador al terminarlo.
  let lastDuelShare = null;
  // El duelo que ha llegado por enlace y todavía no se ha aceptado.
  let pendingDuel = null;

  // Sin vidas: el duelo y el reto diario se juegan siempre hasta el final de sus cartas (un fallo no corta
  // el reto: el resultado es «7 de 10»). El resto de partidas en solitario sí tienen tres vidas.
  function sinVidas() { return solo?.kind === "practice" || solo?.kind === "duel" || solo?.kind === "daily" || enCompDuelo(); }
  // La competición con las mismas cartas (por enlace) es la competición en solitario con las
  // reglas del duelo: en Fácil, sin vidas, con el reparto de la semilla y sin que la carta
  // fallada entre en la línea. Lo que la distingue vive en `comp.duelo`.
  function enCompDuelo() { return solo?.kind === "comp" && !!comp?.duelo; }

  // Cuándo se acaba una partida en solitario. El duelo es el único formato sin vidas: las
  // dos partes juegan las mismas cartas de principio a fin, porque si a una se le acabaran
  // a la séptima el marcador estaría comparando siete cartas contra diez.
  function soloAcabada() {
    if (!solo) return true;
    if (solo.total && solo.played >= solo.total) return true;
    if (!solo.deck.length) return true;
    return !sinVidas() && solo.lives === 0;
  }

  // El reto diario tiene su propio hueco de guardado: comparte mazo con la partida libre
  // y el duelo de ese día, y empezarlo no puede pisar una partida libre a medias.
  let soloSlot = "mode";
  function soloKey() { return soloSlot === "daily" ? DAILY_SAVE_KEY : `hilo-solo-${selectedModeKey}-v1`; }

  function today() { return CT.RetoDiario.clave(); }

  function yesterday() { return CT.RetoDiario.anterior(today()); }
  // El día anterior a una fecha: la racha del reto diario se calcula contra el día en que se empezó
  // a jugar (ver js/jugador/reto-diario.js).
  const previousDay = dateKey => CT.RetoDiario.anterior(dateKey);

  function readRecords() {
    try { return JSON.parse(CT.Storage.getItem(RECORDS_KEY)) || {}; } catch { return {}; }
  }

  // ── El reto diario ────────────────────────────────────────────────────────────────
  //
  // Uno para todo el mundo: cada día sale un mazo, el mismo en todos los móviles, y de
  // él las mismas cartas. El mazo se sortea con la fecha como semilla entre los mazos
  // gratuitos (`CT.Cartera.diarios`), nunca entre los que ha comprado cada cuenta, que
  // harían que dos personas no jugaran el mismo reto. La racha es una sola, la del reto,
  // y no una por mazo.
  // Sus marcas viven dentro de `hilo-retos-v1`, junto a las de cada mazo, porque esa es
  // la clave que la cuenta sincroniza con la nube: así la racha sigue al jugador de un
  // móvil a otro. `retoDiario` no es el nombre de ningún mazo.
  const DAILY_RECORDS_FIELD = "retoDiario";
  const DAILY_SAVE_KEY = "continuum-reto-diario-partida-v2";

  function dailyPick(day) {
    const pool = CT.Cartera.diarios().filter(CT.has);
    return pool[Math.floor(seededRandom(seedFrom(`reto-diario:${day}`))() * pool.length)];
  }
  // Un sorteo al azar repetiría mazo dos días seguidos de vez en cuando; se evita
  // saltando al siguiente del bote. Solo mira el día anterior sin corregir, así que no
  // hay cadena de cálculos hacia atrás.
  function dailyModeKey(day = today()) {
    const pool = CT.Cartera.diarios().filter(CT.has);
    const pick = dailyPick(day);
    if (pool.length < 2 || pick !== dailyPick(previousDay(day))) return pick;
    return pool[(pool.indexOf(pick) + 1) % pool.length];
  }

  function dailyRecords() {
    const stored = readRecords()[DAILY_RECORDS_FIELD];
    if (stored) return stored;
    olvidaRetosPorMazo();
    return { best: 0, streak: 0, lastDay: "", days: {} };
  }

  function saveDailyRecords(entry) {
    const records = readRecords();
    records[DAILY_RECORDS_FIELD] = entry;
    try { CT.Storage.setItem(RECORDS_KEY, JSON.stringify(records)); } catch { /* almacenamiento lleno */ }
  }

  // Las rachas del antiguo reto diario por mazo se borran la primera vez que se consulta
  // el nuevo: el reto es ahora uno para todos y su racha empieza de cero. Las mejores
  // marcas de la partida libre se quedan donde estaban. Se hace al consultar y no al
  // cargar para que ya esté puesto el almacenamiento de la cuenta que juega.
  function olvidaRetosPorMazo() {
    try {
      const records = readRecords();
      for (const entry of Object.values(records)) { if (entry && typeof entry === "object") { delete entry.days; delete entry.streak; delete entry.lastDay; } }
      records[DAILY_RECORDS_FIELD] = { best: 0, streak: 0, lastDay: "", days: {} };
      CT.Storage.setItem(RECORDS_KEY, JSON.stringify(records));
      CT.Storage.removeItem("continuum-quick-daily-v1");
    } catch { /* sin almacenamiento no hay nada que borrar */ }
  }

  // La racha de hoy solo sigue viva si ayer también se jugó (o si hoy ya está jugado).
  function dailyStreak(records = dailyRecords()) {
    return CT.RetoDiario.racha(records, today());
  }

  function loadDaily() {
    try {
      const stored = JSON.parse(CT.Storage.getItem(DAILY_SAVE_KEY));
      if (!stored || stored.kind !== "daily" || stored.day !== today() || stored.finished || !CT.has(stored.mode)) return null;
      return CT.Saves.read(DAILY_SAVE_KEY, stored.mode);
    } catch { return null; }
  }

  function dailyFamily(day = today()) {
    return CT.RetoDiario.familia(day);
  }

  // Qué reto toca hoy y con qué reglas, para la guía. Solo lee: no empieza ni guarda nada.
  CT.dailyInfo = () => {
    const day = today(), done = !!dailyRecords().days?.[day];
    if (dailyFamily(day) === 'quick') {
      const c = CT.Quick.dailyChallenge(day);
      return { family: 'Retos rápidos', title: c.title, done, rules: `${c.rule}${c.asOf ? ` (datos a ${c.asOf})` : ''}. Ordena ${c.cards - 1} cartas, una tras otra: cada carta bien colocada suma un acierto y un fallo no corta el reto. Al final cuentan tus aciertos. Un solo intento.` };
    }
    const mode = CT.mode(dailyModeKey(day));
    return { family: 'Grandes colecciones', title: mode.name, done, rules: `${DAILY_CARDS} cartas, ordenadas ${mode.axis === 'time' ? 'de antes a después' : 'de menor a mayor'}, en dificultad Fácil. Juegas todas, sin vidas: un fallo no corta el reto y al final cuentan tus aciertos. Un solo intento.` };
  };

  function startDaily() {
    if (dailyRecords().days?.[today()]) { home(); return; }
    if (dailyFamily() === 'quick') {
      if (CT.Quick.dailyPending(today())) playQuickDaily(); else dailyIntro();
      return;
    }
    const pendiente = loadDaily();
    if (pendiente) { setMode(pendiente.mode); resumeSolo("daily"); return; }
    if (dailyRecords().days?.[today()]) { home(); return; }
    dailyIntro();
  }

  function playQuickDaily() {
    screen = 'quick-challenges';
    CT.Quick.startDaily(today(), (html, playing) => { screen = playing === 'lobby' ? 'quick-lobby' : playing ? 'quick-game' : 'quick-challenges'; paint(html); }, dailyEnd);
  }

  // La presentación del reto, la misma los días de colecciones y los de Retos rápidos: el
  // mazo del día es sorpresa hasta aquí. Los nombres de los mazos pasan cada vez más
  // despacio hasta pararse en el de hoy (unos tres segundos), y entonces aparecen su
  // colección y el botón para jugar. Con movimiento reducido se desvela sin ruleta.
  let dailyReelTimer = null;
  function dailyIntro() {
    clearTimeout(dailyReelTimer);
    screen = "daily-intro";
    const dia = today(), rapido = dailyFamily(dia) === 'quick';
    const modeKey = rapido ? null : dailyModeKey(dia), reto = rapido ? CT.Quick.dailyChallenge(dia) : null;
    const nombre = rapido ? reto.title : CT.mode(modeKey).name;
    const coleccion = rapido ? "Retos rápidos" : CT.blockOf(modeKey).name;
    const cartas = rapido ? reto.cards - 1 : DAILY_CARDS;
    const fecha = new Date(`${dia}T12:00:00`).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" });
    paint(`<div class="shell">${header("back-menu")}<section class="pass-screen"><div class="panel pass-card comp-splash daily-splash">
      <div class="chapter-art daily-splash-art" aria-hidden="true">${dailyMysteryArt()}</div>
      <div class="chapter-number">Reto diario · ${escapeHtml(fecha)}</div>
      <h2 data-focus tabindex="-1"><span class="comp-splash-lead">Hoy toca</span><span class="daily-reel-stage" aria-hidden="true"><span class="daily-reel-kicker">Seleccionando mazo</span><span class="daily-reel-window"><span class="daily-reel">·&nbsp;·&nbsp;·</span></span></span><span class="solo-lectores" id="daily-reveal" aria-live="polite"></span></h2>
      <p class="daily-splash-rule" hidden>${cartas} cartas, las mismas para todo el mundo. Un intento: si sales, al volver sigues donde lo dejaste.</p>
      <button class="btn btn-block comp-splash-start" data-action="daily-play" hidden>Jugar <span aria-hidden="true">→</span></button>
    </div></section></div>`);
    const reel = app.querySelector(".daily-reel");
    const revela = () => {
      if (screen !== "daily-intro" || !reel.isConnected) return;
      reel.classList.remove("is-ticking");
      reel.textContent = nombre;
      reel.classList.add("is-revealed");
      const splash = app.querySelector(".daily-splash");
      splash?.classList.add("is-revealed");
      // Encima del mazo, su colección: «Hoy toca» ya dice que es el de hoy.
      const kicker = app.querySelector(".daily-reel-kicker");
      if (kicker) kicker.textContent = coleccion;
      const arte = app.querySelector(".daily-splash-art");
      arte.innerHTML = rapido ? '<img src="assets/menu-quick.webp" alt="" width="600" height="900" decoding="async" fetchpriority="high">' : blockArt(CT.blockOf(modeKey).art, true);
      arte.classList.add("is-revealed");
      if (!rapido) CT.Scene.apply(modeKey, "daily-reveal");
      app.querySelector(".daily-splash-rule").hidden = false;
      const jugar = app.querySelector('[data-action="daily-play"]');
      jugar.hidden = false;
      app.querySelector("#daily-reveal").textContent = `Hoy toca ${nombre}, de ${coleccion}.`;
      jugar.focus({ preventScroll: true });
    };
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { revela(); return; }
    // Los otros nombres, barajados, para que la ruleta no pase siempre en el mismo orden.
    const otros = shuffle(rapido
      ? CT.QuickCatalog.challenges.map(c => c.title).filter(t => t !== nombre)
      : CT.Cartera.diarios().filter(key => CT.has(key) && key !== modeKey).map(key => CT.mode(key).name));
    let paso = 0, transcurrido = 0;
    const gira = () => {
      if (screen !== "daily-intro" || !reel.isConnected) return;
      const espera = 60 + paso * paso * 2.2;
      transcurrido += espera;
      if (transcurrido > 2800 || !otros.length) { revela(); return; }
      reel.classList.remove("is-ticking");
      void reel.offsetWidth;
      reel.textContent = otros[paso % otros.length];
      reel.classList.add("is-ticking");
      paso += 1;
      dailyReelTimer = setTimeout(gira, espera);
    };
    gira();
  }

  function playDaily() {
    clearTimeout(dailyReelTimer);
    if (dailyRecords().days?.[today()]) { home(); return; }
    if (dailyFamily() === 'quick') { playQuickDaily(); return; }
    if (loadDaily()) { startDaily(); return; }
    // `setMode` pinta la puerta cerrada si el mazo no es suyo; el bote del reto son los
    // gratuitos, así que no debería pasar, pero si pasa se queda en esa explicación.
    if (!setMode(dailyModeKey())) return;
    soloSlot = "daily";
    startSolo("daily");
  }

  // ── Récords y guardado del solitario ───────────────────────────────────────────────
  function modeRecords() {
    const records = readRecords();
    return records[selectedModeKey] || { best: 0, streak: 0, lastDay: "", days: {} };
  }

  function saveRecords(entry) {
    const records = readRecords();
    records[selectedModeKey] = entry;
    try { CT.Storage.setItem(RECORDS_KEY, JSON.stringify(records)); } catch { /* almacenamiento lleno */ }
  }

  function saveSolo() {
    if (solo?.kind === "practice") return;
    // La competición usa su propio guardado y conserva las partidas por mazo.
    if (solo && solo.kind === "comp") { saveCompetition(); return; }
    if (solo) CT.Storage.setItem(soloKey(), JSON.stringify(CT.Saves.prepare(solo, selectedModeKey)));
    else CT.Storage.removeItem(soloKey());
  }

  function loadSolo() {
    soloSlot = "mode";
    try {
      const stored = CT.Saves.read(soloKey(), selectedModeKey);
      if (!stored || !stored.timeline || stored.finished) return null;
      // Los guardados del antiguo reto diario por mazo ya no se continúan.
      if (stored.kind === "daily") return null;
      // Una partida libre de antes de las rondas era el mazo entero: hoy eso es la maratón.
      if (stored.kind === "free" && !stored.total) stored.kind = "marathon";
      return stored;
    } catch { return null; }
  }

  // ── Menús de Jugar solo y de duelos ────────────────────────────────────────────────
  const CALENDARIO_DIAS = 28;

  // Iconos de trazo para los paneles de «Jugar en solitario», con el mismo grosor que las
  // marcas que pone immersion.js en la cabecera de cada desplegable.
  const GLYPHS = {
    racha: '<path d="M12 3c1 3.5 5 5.6 5 10a5 5 0 0 1-10 0c0-2.2 1.2-3.7 2.4-4.8.3 1.6 1.1 2.6 2.1 2.8C11 8.6 11.3 5.6 12 3Z"/>',
    marca: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9Z"/>',
    seguidos: '<path d="M7 3h10M7 21h10M8 3v2a4 4 0 0 0 1.6 3.2L12 10l2.4-1.8A4 4 0 0 0 16 5V3M8 21v-2a4 4 0 0 1 1.6-3.2L12 14l2.4 1.8A4 4 0 0 1 16 19v2"/>',
    turnos: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
    orden: '<rect x="2.5" y="7" width="5.5" height="10" rx="1.2"/><rect x="9.25" y="7" width="5.5" height="10" rx="1.2"/><rect x="16" y="7" width="5.5" height="10" rx="1.2"/>',
    cifras: '<path d="M9.5 4 7.5 20M16.5 4l-2 16M4.5 9h15M3.5 15h15"/>',
    reloj: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    retos: '<path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/>',
    directo: '<circle cx="12" cy="12" r="2.5"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14"/>',
    internet: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5Z"/>',
    wifi: '<path d="M4 10a12 12 0 0 1 16 0"/><path d="M7.5 13.5a7 7 0 0 1 9 0"/><circle cx="12" cy="17.5" r="1"/>'
  };
  function glyph(paths) {
    return `<svg class="solo-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
  }

  // Las últimas cuatro semanas del reto diario, un cuadrito por día. La racha ya se ve
  // como número; esto enseña su forma: dónde hay huecos y qué tan bien fue cada intento.
  // Las columnas no empiezan en lunes: la última casilla es siempre hoy. Por eso la
  // cabecera de días se calcula desde la primera fecha y no es fija.
  function calendarHtml(records) {
    const days = records.days || {};
    const celdas = [];
    const iniciales = ["D", "L", "M", "X", "J", "V", "S"];
    let cabecera = "";
    let jugados = 0;
    for (let i = CALENDARIO_DIAS - 1; i >= 0; i--) {
      const fecha = new Date();
      fecha.setDate(fecha.getDate() - i);
      if (celdas.length < 7) cabecera += `<span>${iniciales[fecha.getDay()]}</span>`;
      const clave = CT.RetoDiario.clave(fecha);
      const entrada = days[clave];
      if (entrada) jugados += 1;
      const ratio = entrada ? entrada.hits / entrada.total : null;
      const nivel = ratio === null ? "vacio" : ratio >= 0.8 ? "alto" : ratio >= 0.5 ? "medio" : "bajo";
      const fechaLegible = fecha.toLocaleDateString("es-ES", { day: "numeric", month: "long" });
      const etiqueta = entrada ? `${fechaLegible}: ${entrada.hits} de ${entrada.total}` : `${fechaLegible}: sin jugar`;
      celdas.push(`<span class="cal-day cal-${nivel}${i === 0 ? " cal-hoy" : ""}" style="--i:${celdas.length}" title="${escapeHtml(etiqueta)}" aria-label="${escapeHtml(etiqueta)}"></span>`);
    }
    return `<div class="cal-card">
      <div class="cal-head"><span class="cal-title">Últimas 4 semanas</span><span class="cal-count">${jugados} de ${CALENDARIO_DIAS} días</span></div>
      <div class="cal-weekdays" aria-hidden="true">${cabecera}</div>
      <div class="cal-grid" role="img" aria-label="Calendario de los últimos ${CALENDARIO_DIAS} días del reto diario">${celdas.join("")}</div>
      <div class="cal-legend" aria-hidden="true"><span>Menos</span><i class="cal-swatch cal-vacio"></i><i class="cal-swatch cal-bajo"></i><i class="cal-swatch cal-medio"></i><i class="cal-swatch cal-alto"></i><span>Más aciertos</span></div>
    </div>`;
  }

  let selectedDifficulty = CT.Storage.getItem("continuum-difficulty-v1") || "easy";
  // La competición en solitario tiene su propia dificultad, que se elige en su menú. Antes usaba la última
  // de la partida libre sin decirlo, y quien una vez eligió Difícil se encontraba siempre la competición así.
  let competitionDifficulty = CT.Storage.getItem("continuum-competition-difficulty-v1") || "easy";
  if (!CT.Ghost.LEVELS[competitionDifficulty]) competitionDifficulty = "easy";
  // Las cartas que el tablero acaba de colocar y todavía no se han visto llegar, y cuánto se
  // espera antes de que la primera empiece a viajar.
  let recienColocadas = [];
  const ESPERA_LLEGADA = 1000;
  if (!CT.Ghost.LEVELS[selectedDifficulty]) selectedDifficulty = "easy";
  // Antes de empezar: las tres vidas, grandes, para que se vean de un vistazo.
  function vidasAviso(detalle = "") {
    return `<div class="vidas-aviso"><span class="vidas-aviso-corazones" aria-hidden="true">${Array.from({length: SOLO_LIVES}, () => "<i>♥</i>").join("")}</span><p><b>Tienes ${SOLO_LIVES} vidas${detalle ? ` ${detalle}` : ""}.</b> Cada fallo cuesta una.</p></div>`;
  }
  // El corazón recién perdido se pinta con su animación de rotura hasta pasar a la carta siguiente.
  let vidaRota = null;
  function vidasMarkup() {
    const rota = vidaRota;
    const corazones = Array.from({ length: SOLO_LIVES }, (_, i) => i < solo.lives
      ? '<span class="vida">♥</span>'
      : `<span class="vida vida-perdida${i === rota ? " vida-rota" : ""}">♡</span>`).join("");
    return `<div class="solo-lives" role="img" aria-label="Vidas restantes: ${solo.lives}">${corazones}</div>`;
  }
  function soloHidden() { return solo.difficulty === "expert" || !!solo.ghostTurns?.includes(solo.played - (solo.pendingResult ? 1 : 0)); }
  // Las estrellas de una ronda son las vidas con las que se termina: tres sin fallar, una
  // con dos fallos. Cero es no haberla acabado.
  function estrellas(n) { return "★".repeat(n) + "☆".repeat(SOLO_LIVES - n); }
  function rondaRecord(records, difficulty) { return records.rondas?.[difficulty] || { stars: 0, hits: 0 }; }
  function textoRondaRecord(records, difficulty) {
    const r = rondaRecord(records, difficulty);
    return `Mejor ronda en ${CT.Ghost.level(difficulty).name}: ${r.stars ? `${estrellas(r.stars)} · ${r.hits} de ${SOLO_ROUND_CARDS}` : r.hits ? `${r.hits} de ${SOLO_ROUND_CARDS}, sin superar` : "todavía ninguna"}`;
  }
  function textoMaratonRecord(records, difficulty) {
    return `Mejor marca en ${CT.Ghost.level(difficulty).name}: ${records.bestByDifficulty?.[difficulty] || (difficulty === "easy" ? records.best || 0 : 0)}`;
  }
  // Cuántas cartas del mazo se han colocado bien alguna vez (las del álbum del Atlas).
  function dominadas(modeKey) {
    const vistas = CT.Progreso.seenCards();
    const cartas = CT.cards(modeKey);
    return { hechas: cartas.filter(card => vistas.has(card.id)).length, total: cartas.length };
  }
  function marathonBest(records, level) {
    return records.bestByDifficulty?.[level] || (level === "easy" ? records.best || 0 : 0);
  }
  function soloHome() {
    screen = "solo-home";
    solo = loadSolo();
    pendingIndex = null;
    const records = modeRecords();
    const mode = currentMode();
    const pendiente = solo && (solo.kind === "free" || solo.kind === "marathon");
    const progreso = dominadas(selectedModeKey);
    paint(`<div class="shell">${header("back-menu")}
      <section class="setup-section solo-home solo-choice">
        <div class="solo-intro"><div class="eyebrow"><span class="eyebrow-line"></span> Jugar solo</div>
          <h2 class="solo-title" data-focus tabindex="-1">${mode.name}</h2>
          <p class="hint solo-dominadas" data-solo-dominadas>Dominadas ${progreso.hechas} de ${progreso.total} ${mode.cardLabel}.</p>
        </div>
        ${pendiente ? `<button class="btn btn-primary btn-block" data-action="resume-solo">Continuar ${solo.kind === "marathon" ? "la maratón" : "la ronda"} · ${CT.Ghost.level(solo.difficulty).name} <span>→</span></button>` : ""}
        <div class="panel solo-launch">
          ${vidasAviso("por partida")}
          <div class="solo-format">
            <div><h3>Ronda de ${SOLO_ROUND_CARDS} cartas</h3><p class="hint" data-level-record>${textoRondaRecord(records, selectedDifficulty)}</p></div>
            <button class="btn btn-primary" data-action="start-free">${pendiente ? "Empezar otra ronda" : "Empezar ronda"}</button>
          </div>
          <div class="solo-format">
            <div><h3>Maratón</h3><p class="hint">Hasta agotar el mazo o las vidas.</p><p class="hint" data-marathon-record>${textoMaratonRecord(records, selectedDifficulty)}</p></div>
            <button class="btn btn-secondary" data-action="start-marathon">Empezar maratón</button>
          </div>
        </div>
        ${CT.Ghost.difficultyCards("solo-difficulty", selectedDifficulty)}
        <button class="btn btn-ghost btn-block" data-action="practice-deck">Practicar con 3 cartas sin reloj</button>
      </section>
    </div>`);
  }

  // Lo que el hub de Jugar solo enseña antes de la lista de mazos: las partidas a medias de
  // cualquier mazo (el guardado es por mazo, y sin esto una ronda empezada en Historia no se
  // veía desde otro sitio) y el último mazo jugado, para volver a él de un toque.
  CT.soloResumen = () => {
    const pendientes = [];
    for (const key of Object.keys(CT.MODES)) {
      if (!CT.Cartera.tiene(key)) continue;
      try {
        const stored = CT.Saves.read(`hilo-solo-${key}-v1`, key);
        if (!stored || !stored.timeline || stored.finished || !["free", "marathon"].includes(stored.kind)) continue;
        pendientes.push({ mode: key, name: CT.mode(key).name, kind: stored.kind === "free" && !stored.total ? "marathon" : stored.kind, difficulty: CT.Ghost.level(stored.difficulty).name, played: stored.played || 0, total: stored.total || null });
      } catch { /* un guardado roto no bloquea el hub */ }
    }
    const jugado = CT.Cartera.tiene(selectedModeKey) && (dominadas(selectedModeKey).hechas > 0 || !!readRecords()[selectedModeKey]);
    return { pendientes, ultimo: jugado ? { mode: selectedModeKey, name: currentMode().name } : null };
  };

  // Partida con amigos, cada uno en su móvil: con el mazo ya elegido solo queda el ritmo.
  // En directo es la sala (por internet o por Wi-Fi), por turnos el duelo que se guarda
  // entre jugadas y «mismas cartas» el duelo por enlace. La pantalla conserva su nombre
  // interno, `duel-home`, porque el resto del juego vuelve a ella con ese nombre.
  function duelHome() {
    screen = "duel-home";
    solo = loadSolo();
    pendingIndex = null;
    paint(`<div class="shell">${header("back-menu")}
      <section class="setup-section solo-home"><div class="solo-intro"><div class="eyebrow"><span class="eyebrow-line"></span> ${currentMode().name}</div><h2 class="solo-title" data-focus tabindex="-1">Cada uno en su móvil</h2>
        <p class="lead">Elige cómo jugáis: todos a la vez o por turnos.</p></div>
        ${duelPanel()}
      </section>
    </div>`);
  }

  // El duelo es un formato propio y no un botón al final de otra partida. La razón es la
  // semilla: el reto diario tiene una —la fecha— pero la partida libre baraja al azar y
  // dura lo que duren las vidas, así que no hay nada que mandar que reparta lo mismo en
  // el otro móvil. Con formato propio, en cambio, vale cualquier mazo y cuantas veces se
  // quiera, y cada duelo estrena semilla.
  // Las maneras de entrar a un mazo cerrado, una debajo de otra. El mazo suelto va
  // primero porque es el más barato y el que responde a lo que se acaba de tocar; la
  // colección, si la hay, va detrás como la alternativa que sale más a cuenta. Cada una
  // dice qué abre y cuánto cuesta, sin letra pequeña.
  function opcionesDeCompra(vias, modeKey) {
    return vias.map((via, indice) => {
      const pendientes = via.mazos.filter(key => !CT.Cartera.tiene(key));
      const cartas = pendientes.reduce((total, key) => total + CT.mode(key).cards.length, 0);
      const abre = via.tipo === "mazo"
        ? `Solo este mazo · ${cartas} cartas`
        : `${pendientes.length} mazos · ${cartas} cartas`;
      return `<button class="btn ${indice ? "btn-secondary" : "btn-primary"} btn-block compra-via" style="margin-top:${indice ? 8 : 14}px" data-action="mazo-desbloquear" data-paquete="${via.clave}" data-mode="${modeKey}">
        <b>${escapeHtml(via.tipo === "mazo" ? "Este mazo" : via.nombre)} · ${escapeHtml(via.precio)}</b>
        <small>${escapeHtml(abre)}</small>
      </button>`;
    }).join("");
  }

  // Un mazo al que todavía no se tiene derecho: la puerta cerrada, con lo que hay dentro,
  // las maneras de conseguirlo y su salida. Lo que nunca debe tener es un botón que no
  // haga nada, así que si no hay ninguna manera de comprarlo solo queda la salida.
  function mazoCerrado(modeKey) {
    const razon = CT.Cartera.motivo(modeKey);
    if (!razon) return;
    screen = "mazo-cerrado";
    const juego = CT.mode(modeKey);
    const vias = razon.opciones || [];
    paint(`<div class="shell">${header("back-menu")}
      <section class="pass-screen"><div class="panel">
        <div class="big-icon">🔒</div>
        <div class="eyebrow">Todavía no es tuyo</div>
        <h1 data-focus tabindex="-1">${escapeHtml(juego.name)}</h1>
        <p class="lead centrado">${vias.length > 1 ? "Dos maneras de conseguirlo." : escapeHtml(juego.blurb)}</p>
        ${vias.length
          ? `${opcionesDeCompra(vias, modeKey)}
             <button class="btn btn-ghost btn-block" style="margin-top:8px" data-action="home">Ir al inicio</button>`
          : `<p class="lead centrado">${escapeHtml(razon.texto)}</p>
             <button class="btn btn-primary btn-block" style="margin-top:14px" data-action="home">Ir al inicio</button>`}
        <p class="hint" style="margin-top:14px">Lo que ya hayas descubierto de este mazo sigue siendo tuyo y te espera dentro.</p>
      </div></section>
    </div>`);
  }

  // La ventana de pago, fingida. No imita la de ninguna tienda: cuenta lo que pasaría,
  // que es lo que hace falta para decidir si la puerta cerrada está bien contada. El
  // botón concede el paquete de verdad —pero solo en esta sesión, la cartera no lo
  // guarda—, así que se puede entrar al mazo, mirarlo y recargar para volver a verlo
  // cerrado.
  function tiendaSimulada(clave, modeKey) {
    // La maqueta de pago solo existe con la simulación encendida (cartera.js: `SIMULACION`). En la versión
    // de tienda está vacía y no hay nada que enseñar ni cobrar.
    if (!CT.Cartera.SIMULACION.length) return;
    const suyo = CT.Cartera.paquetes().find(uno => uno.clave === clave);
    if (!suyo) return;
    const cuantos = suyo.mazos.length === 1 ? "1 mazo" : `${suyo.mazos.length} mazos`;
    overlay(`<div class="overlay"><div class="modal">
      <div class="eyebrow">Simulación · no se cobra nada</div>
      <h2>${escapeHtml(suyo.nombre)}</h2>
      <p class="lead centrado">Aquí se abriría la ventana de pago del propio móvil, con la cuenta que ya tengas configurada. Continuum no llega a ver la tarjeta: solo recibe un sí o un no.</p>
      <p class="hint">${cuantos} · ${escapeHtml(suyo.precio || "precio por decidir")} · pago único</p>
      <button class="btn btn-primary btn-block" style="margin-top:10px" data-dialog-focus data-action="compra-simular" data-paquete="${suyo.clave}" data-mode="${modeKey || ""}">Simular que sale bien</button>
      <button class="btn btn-ghost btn-block" style="margin-top:8px" data-action="close-menu">Cancelar</button>
      <p class="hint" style="margin-top:12px">Al recargar el juego vuelve a estar cerrado: no hay ninguna compra guardada detrás.</p>
    </div></div>`, true);
  }

  // El duelo es uno solo con dos maneras de jugarlo, no dos formatos distintos: lo que
  // comparten —las mismas cartas en los dos móviles, el enlace, el nombre, el reloj y lo
  // que pasa al salirse de la aplicación— pesa mucho más que en lo que se diferencian,
  // que es si la carta se coloca en la línea o se responde con una cifra. Por eso el menú
  // enseña una sola opción y la modalidad se elige dentro.
  const DUEL_PACE_KEY = "hilo-duelo-ritmo-v1";

  // Con amigos solo se ordenan cartas: escribir la cifra queda para el minijuego de quién empieza y el desempate.
  const duelKind = () => "orden";
  // Dos ritmos: en directo o por turnos. Sin nada guardado (o con el «Mismas cartas» de antes, que ya no existe), en directo.
  function duelPace() { return CT.Storage.getItem(DUEL_PACE_KEY) === "turnos" ? "turnos" : "directo"; }
  // En directo se juega por internet o, cerca y sin conexión, por la misma Wi-Fi.
  const LIVE_NET_KEY = "hilo-sala-red-v1";
  function liveNet() { return CT.Storage.getItem(LIVE_NET_KEY) === "wifi" ? "wifi" : "internet"; }
  const duelBlockKey = ritmo => ritmo;
  // «Por turnos» de Grandes colecciones tiene su propio motor (quick-challenges-engine.js, `colStep`): cada jugador tiene su
  // mano (las cartas iniciales que se elijan), juega una carta por turno y, si falla, esa carta no entra en la línea y repone
  // otra del mazo; gana quien se queda sin cartas. No hay «Si alguien falla» ni rondas: eso es de Retos rápidos.
  // Cuántos juegan por turnos: de 2 a 10, como en directo (ahí manda el máximo de la sala).
  const DUEL_GROUP_KEY = "continuum-amigos-grupo-v1";
  const duelGroup = () => { const n = Number(CT.Storage.getItem(DUEL_GROUP_KEY)); return n >= 2 && n <= 10 && Number.isInteger(n) ? n : 2; };
  const groupShown = ritmo => ritmo === "turnos";
  function duelGroupField(ritmo) {
    const n = duelGroup();
    return `<div class="field" data-duel-group${groupShown(ritmo) ? "" : " hidden"}><label for="duel-group">Jugadores</label><select id="duel-group">${[2, 3, 4, 5, 6, 7, 8, 9, 10].map(k => `<option value="${k}"${k === n ? " selected" : ""}>${k} jugadores</option>`).join("")}</select></div>`;
  }
  // Crea el duelo por turnos del mazo elegido: lo abre Retos rápidos, que lleva la sala, la partida y «Tus duelos».
  function startCollectionTurnDuel() {
    // Sin pantalla intermedia: el botón dice «Creando…» hasta que sale la portada de la partida.
    const boton = app.querySelector('[data-action="start-turn-duel"]');
    if (boton) { boton.disabled = true; boton.textContent = "Creando el duelo…"; }
    CT.Quick.openCollectionDuel((html, playing) => { screen = playing === 'lobby' ? 'quick-lobby' : playing ? 'quick-game' : 'quick-challenges'; paint(html); },
      { deck: selectedModeKey, name: duelName(), length: 1, players: duelGroup(), hand: CT.ManoInicial.get(), back: duelHome })
      // Si no se llega a crear, se vuelve a esta misma pantalla con el aviso (no a la de Retos rápidos).
      .catch(error => { if (screen === 'quick-challenges' || screen === 'duel-home') { CT.Quick.leave(); duelHome(); } showToast(error?.message || "No se pudo crear el duelo. Comprueba tu conexión."); });
  }

  function duelPanel() {
    const ritmo = duelPace();
    // Un duelo de un enlace que ya enviaron antes, aceptado y dejado a medias: se puede continuar (ya no se crean de nuevos).
    const enOrden = solo && solo.kind === "duel" && !solo.finished;
    const enCifras = cargaCifras();
    const contra = partida => partida?.duelo?.rival || partida?.rival ? (partida.duelo?.rival || partida.rival).nombre || "quien te retaba" : null;
    const continuar = (accion, rival) => `<button class="btn btn-primary btn-block" style="margin-bottom:14px" data-action="${accion}">Continuar ${rival ? `el duelo contra ${escapeHtml(rival)}` : "tu duelo"} <span>→</span></button>`;
    // Sin internet, en directo solo cabe la Wi-Fi: se marca sola, sin cambiar lo guardado.
    const sinRed = navigator.onLine === false;
    const red = sinRed ? "wifi" : liveNet();
    const bloque = (clave, cuerpo) => `<div data-duel-block="${clave}"${clave === duelBlockKey(ritmo) ? "" : " hidden"}>${cuerpo}</div>`;
    // Por turnos hace falta internet para crear el duelo: sin él se dice antes de pulsar.
    const sinRedTurnos = sinRed ? `<p class="hint" data-offline-turnos>${SIN_RED_TURNOS}</p>` : "";
    // Lo que solo se elige en directo (conexión, máximo, cartas y poderes) va antes del tiempo y del nombre, como en el resto de formularios.
    const preDirecto = cuerpo => `<div data-duel-pre="directo"${ritmo === "directo" ? "" : " hidden"}>${cuerpo}</div>`;
    return `<div class="panel solo-panel">
      ${enOrden ? continuar("resume-solo", contra(solo)) : ""}${enCifras ? continuar("resume-cifras", contra(enCifras)) : ""}
      <div class="solo-panel-head"><h3>Cómo jugáis</h3></div>
      <div class="field duel-kind-field">
        <span class="field-label" id="duel-pace-label">Ritmo</span>
        <div class="segmented" role="radiogroup" aria-labelledby="duel-pace-label">
          ${[["directo", "En directo", "Por turnos en una sala"], ["turnos", "Por turnos", "Cada uno cuando pueda"]]
            .map(([clave, titulo, pie]) => `<label class="segmented-option${clave === ritmo ? " is-on" : ""}">
              <input type="radio" name="duel-pace" value="${clave}"${clave === ritmo ? " checked" : ""}>
              <i class="duel-option-mark" aria-hidden="true">${glyph(GLYPHS[clave])}</i>
              <span><b>${titulo}</b><small>${pie}</small></span>
            </label>`).join("")}
        </div>
      </div>
      ${preDirecto(`
        <div class="field duel-kind-field">
          <span class="field-label" id="live-net-label">Conexión</span>
          <div class="segmented" role="radiogroup" aria-labelledby="live-net-label">
            ${[["internet", "Por internet", "Cada uno donde esté"], ["wifi", "Sin internet", "Cerca, en la misma Wi-Fi"]]
              .map(([clave, titulo, pie]) => `<label class="segmented-option${clave === red ? " is-on" : ""}">
                <input type="radio" name="live-net" value="${clave}"${clave === red ? " checked" : ""}>
                <i class="duel-option-mark" aria-hidden="true">${glyph(GLYPHS[clave])}</i>
                <span><b>${titulo}</b><small>${pie}</small></span>
              </label>`).join("")}
          </div>
        </div>
        ${sinRed ? '<p class="hint" data-offline-note style="margin-top:10px">No hay internet: jugaréis por la Wi-Fi.</p>' : ""}
        ${CT.ManoInicial.maximoField()}`)}
      ${duelGroupField(ritmo)}
      ${CT.ManoInicial.field()}
      ${preDirecto(CT.ManoInicial.poderesField())}
      ${CT.Tiempo.field("amigos", { porDefecto: 15 })}
      <div class="field duel-identity-field">
        <label for="duel-name">Tu nombre de perfil</label>
        <div class="duel-identity"><span class="duel-avatar" aria-hidden="true">${CT.Avatares.markup(duelName(), { size: 38, seed: CT.Avatares.ownSeed() })}</span><input id="duel-name" type="text" readonly aria-readonly="true" value="${escapeHtml(duelName())}"></div>
        <small class="field-help">Se usará en la partida. Puedes cambiarlo en Atlas.</small>
      </div>
      ${bloque("directo", `<button class="btn btn-primary btn-block" style="margin-top:10px" data-action="start-live-room">Crear sala <span>→</span></button>`)}
      ${bloque("turnos", `${sinRedTurnos}
        <button class="btn btn-primary btn-block" style="margin-top:10px" data-action="start-turn-duel">Crear duelo por turnos <span>→</span></button>`)}
    </div>`;
  }

  // ── Unirse a una partida ───────────────────────────────────────────────────────────
  // «Unirme» de Cada uno en su móvil: un solo campo y un solo botón de escanear para
  // cualquier invitación, por internet (sala, duelo por turnos, duelo por enlace o Retos
  // rápidos) o por Wi-Fi (sala de colecciones o de Retos rápidos). Se reconoce sola y se
  // abre igual que si se hubiera tocado el enlace. Buscar salas cercanas solo aparece
  // donde funciona.
  function friendsJoin() {
    screen = "friends-join";
    const camara = CT.QrScanner?.isSupported?.();
    const cercanas = CT.LocalPeer?.available?.();
    const sinRed = navigator.onLine === false;
    paint(`<div class="shell">${header("back-menu")}
      <section class="setup-section solo-home friends-join"><div class="solo-intro"><div class="eyebrow"><span class="eyebrow-line"></span> Cada uno en su móvil</div><h2 class="solo-title" data-focus tabindex="-1">Unirme a una partida</h2>
        <p class="lead">Escanea el código QR que te enseñan, o pega el enlace o el código que te han pasado. Vale para todo: salas, duelos y Retos rápidos, por internet o por Wi-Fi.</p></div>
        <form class="panel solo-panel" data-friends-join-form novalidate>
          ${sinRed ? '<p class="hint" data-offline-note>No hay internet: puedes unirte a una sala por Wi-Fi escaneando el código de quien la ha creado.</p>' : ""}
          <div class="field"><label for="friends-join-code">Código o enlace</label><input id="friends-join-code" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD2345 o el enlace"></div>
          ${camara ? '<button type="button" class="btn btn-secondary btn-block" data-action="friends-join-scan">Escanear código QR</button>' : ""}
          <button type="submit" class="btn btn-primary btn-block">Unirme <span>→</span></button>
          <p class="hint" id="friends-join-error" role="alert"></p>
          <div class="friends-camera" data-camera-box>
            <p class="hint" data-camera-status aria-live="polite">${camara ? "Para escanear, el juego necesita permiso para usar la cámara. Si al escanear no se abre, actívala aquí." : "Este navegador no permite usar la cámara aquí: pega el enlace o escribe el código."}</p>
            ${camara ? '<button type="button" class="btn btn-ghost btn-block" data-action="friends-join-camera">Activar la cámara</button>' : ""}
          </div>
        </form>
        ${cercanas ? `<div class="panel solo-panel"><div class="solo-panel-head"><h3>Salas cercanas</h3></div>
          <p>Entre iPhones, sin escanear nada: basta con tener Bluetooth y Wi-Fi activados.</p>
          <button type="button" class="btn btn-secondary btn-block" data-action="friends-join-nearby">Buscar salas cercanas</button>
        </div>` : ""}
      </section>
    </div>`);
    if (camara) watchCameraPermission();
  }

  // El permiso de la cámara, a la vista en «Unirme»: si no se concedió al principio, o se
  // denegó sin querer, se puede pedir otra vez desde aquí antes de escanear. Lo que se
  // enseña sigue al permiso real cuando el navegador deja consultarlo.
  function cameraStatus(estado) {
    const texto = document.querySelector("[data-camera-status]");
    const boton = document.querySelector('[data-action="friends-join-camera"]');
    if (!texto) return;
    const nativa = !!window.Capacitor?.isNativePlatform?.();
    const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent || "");
    const donde = nativa ? "en los ajustes del móvil, en Continuum → Cámara"
      : iphone ? "en Ajustes → Safari → Cámara, o en «aA» → Ajustes del sitio web"
      : "tocando el candado de la barra de direcciones → Permisos → Cámara";
    const mensajes = {
      granted: "Cámara activada: ya puedes escanear.",
      denied: `La cámara está bloqueada para el juego. Actívala ${donde} y vuelve a intentarlo.`,
      missing: "No se encuentra ninguna cámara en este dispositivo: pega el enlace o escribe el código."
    };
    if (mensajes[estado]) texto.textContent = mensajes[estado];
    if (boton) boton.hidden = estado === "granted" || estado === "missing";
  }
  function watchCameraPermission() {
    try {
      navigator.permissions?.query?.({ name: "camera" }).then(permiso => {
        cameraStatus(permiso.state);
        permiso.onchange = () => cameraStatus(permiso.state);
      }).catch(() => {});
    } catch { /* Sin consulta de permisos se queda el texto general. */ }
  }
  async function askCamera() {
    if (!CT.QrScanner?.isSupported?.()) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      stream.getTracks().forEach(track => track.stop());
      cameraStatus("granted");
    } catch (error) {
      cameraStatus(error?.name === "NotFoundError" || error?.name === "OverconstrainedError" ? "missing" : "denied");
    }
  }

  // Las invitaciones por Wi-Fi no son enlaces. Las de colecciones van envueltas con su sala
  // y su mazo (`CTM1:`); las de Retos rápidos son la oferta de conexión tal cual. La
  // respuesta que devuelve un invitado también es una señal, pero esa la lee el anfitrión.
  function wifiSignalRole(text) {
    try { return CT.LocalTransport.decodeSignal(text).role; } catch { return null; }
  }
  function friendsJoinWith(text) {
    const raw = String(text || "").trim();
    const target = CT.Links.fromText(raw)
      || (raw.startsWith("CTM1:") ? { wifiRoom: raw } : null)
      || (wifiSignalRole(raw) === "offer" ? { quickLocal: raw } : null);
    if (target) { openInvitation(target); return; }
    const aviso = !raw ? "Escribe o pega el código que te han pasado."
      : wifiSignalRole(raw) === "answer" ? "Ese código es la respuesta de otro móvil: lo escanea quien ha creado la sala."
      : "Ese código no es válido. Comprueba que esté completo.";
    const box = document.getElementById("friends-join-error");
    if (box) box.textContent = aviso;
  }
  CT.openFriendsJoin = friendsJoin;

  // ── Partida en solitario y duelo de orden ──────────────────────────────────────────
  // El nombre se guarda entre duelos: es lo único que hay que escribir, y pedirlo cada
  // vez para acabar poniendo lo mismo sobra.
  const DUEL_NAME_KEY = "hilo-nombre-v1";

  function duelName() {
    try { return CT.Duelo.limpiaNombre(CT.Identidad.propio() || CT.Storage.getItem(DUEL_NAME_KEY) || "Explorador"); } catch { return "Explorador"; }
  }

  function saveDuelName(nombre) {
    try { CT.Storage.setItem(DUEL_NAME_KEY, CT.Duelo.limpiaNombre(nombre)); } catch { /* almacenamiento lleno */ }
  }

  function guardaNombreSiLoHay() {
    const campo = document.getElementById("duel-name");
    if (campo) saveDuelName(playerValue(campo));
  }

  // Las cartas de una ronda: la primera abre la línea y las demás se juegan en orden. Se
  // eligen con preferencia por las que aún no están en el álbum, para que cada ronda haga
  // avanzar el mazo, y se ordenan de la más holgada a la más apretada: la primera cae lejos
  // de todo lo que hay en la línea y la última, entre dos vecinas. La distancia se mide en
  // posiciones del mazo ordenado, no en el valor: así un siglo en la Antigüedad y una
  // década en el siglo XX pesan lo que pesan en ese mazo.
  function repartoRonda(modeKey, ids, random = Math.random) {
    const vistas = CT.Progreso.seenCards();
    const mezcla = items => shuffleWith(items, random);
    const nuevas = mezcla(ids.filter(id => !vistas.has(id)));
    const sabidas = mezcla(ids.filter(id => vistas.has(id)));
    const byId = new Map(CT.cards(modeKey).map(card => [card.id, card]));
    // Como en el resto de formatos, una ronda no lleva dos cartas con el mismo valor. De cada
    // valor se queda la primera que aparece, y las nuevas van delante: se prefiere la no vista.
    const valores = new Set();
    const ronda = [...nuevas, ...sabidas].filter(id => {
      const valor = CT.sortValue(modeKey, byId.get(id));
      if (valores.has(valor)) return false;
      valores.add(valor);
      return true;
    }).slice(0, SOLO_ROUND_CARDS + 1);
    const orden = [...ids].sort((a, b) => CT.sortValue(modeKey, byId.get(a)) - CT.sortValue(modeKey, byId.get(b)));
    const rango = new Map(orden.map((id, i) => [id, i]));
    const inicial = mezcla(ronda)[0];
    const linea = [rango.get(inicial)];
    const pool = ronda.filter(id => id !== inicial);
    const salida = [inicial];
    while (pool.length) {
      let mejor = 0, lejania = -1;
      pool.forEach((id, i) => {
        const r = rango.get(id);
        const d = Math.min(...linea.map(l => Math.abs(l - r)));
        if (d > lejania) { lejania = d; mejor = i; }
      });
      const [id] = pool.splice(mejor, 1);
      salida.push(id); linea.push(rango.get(id));
    }
    return salida;
  }
  CT.repartoRonda = repartoRonda;

  // `duel` recibe el duelo ya descodificado cuando se acepta un reto ajeno; si no viene,
  // se estrena uno propio con semilla nueva. En los dos casos el reparto sale de la misma
  // función, que es justo lo que garantiza que los dos móviles jueguen lo mismo.
  function startSolo(kind, duel = null, repeat = false) {
    if (kind !== "daily") soloSlot = "mode";
    if (kind !== "practice" && solo?.pendientes?.length) vuelcaCartas(solo);
    cardsById = new Map(CT.cards(selectedModeKey).map(card => [card.id, card]));
    // El duelo se juega siempre en Fácil, como el reto diario: si cada parte lo jugara en
    // una dificultad, el marcador compararía dos cosas distintas.
    const difficulty = kind === "practice" || kind === "daily" || kind === "duel" ? "easy" : selectedDifficulty;
    const ids = currentMode().cards.map(card => card.id);
    let barajado;
    let duelo = null;
    if (kind === "duel") {
      // Un duelo que se estrena aquí se juega a reloj. Uno que llega por enlace se juega
      // como lo jugó quien retó: los enlaces anteriores al reloj no lo llevan, y ponérselo
      // a quien los acepta sería compararlo contra una marca hecha sin plazo.
      duelo = duel || { seed: CT.Duelo.crearSemilla(), total: CT.Duelo.CARTAS, rival: null, ms: CT.Tiempo.chosen("amigos", 15) * 1000, grupo: duelGroup(), previos: [] };
      barajado = CT.Duelo.reparto(selectedModeKey, duelo.seed, duelo.total);
    } else if (kind === "daily") {
      const azar = seededRandom(seedFrom(`${today()}:${selectedModeKey}`));
      barajado = shuffleWith(CT.uniqueValueIds(selectedModeKey, ids, azar), azar).slice(0, DAILY_CARDS + 1);
    } else if (kind === "practice") {
      // Una referencia y tres decisiones variadas. No toca guardados, perfil ni clasificación.
      const sorted = CT.uniqueValueIds(selectedModeKey, ids).map(id => cardsById.get(id)).sort((a,b) => sortValue(a) - sortValue(b));
      barajado = [0.46, 0.1, 0.92, 0.67].map(f => sorted[Math.floor(f * sorted.length)].id);
    } else if (kind === "free") {
      barajado = repartoRonda(selectedModeKey, ids);
    } else {
      barajado = shuffle(CT.uniqueValueIds(selectedModeKey, ids));
    }
    const timeline = [barajado.shift()];
    // Las cartas que el tablero coloca solo tras un acierto (Normal y más) no salen de la ronda,
    // que es fija, sino de una reserva con el resto del mazo. En la maratón salen del mazo.
    // Tampoco repite ningún valor de la ronda, ni dos entre sí.
    const valor = id => CT.sortValue(selectedModeKey, cardsById.get(id));
    const enRonda = new Set([...barajado, timeline[0]].map(valor));
    const reserve = kind === "free" ? shuffle(CT.uniqueValueIds(selectedModeKey, ids.filter(id => !enRonda.has(valor(id))))) : null;
    const turnos = kind === "free" ? SOLO_ROUND_CARDS : ids.length;
    // La ronda y la maratón llevan el plazo que se eligió en su pantalla; el reto diario, ninguno.
    const ms = kind === "free" || kind === "marathon" ? CT.Ghost.level(selectedDifficulty).seconds * 1000 : 0;
    solo = {
      kind, difficulty, ghostTurns: difficulty === "hard" ? CT.Ghost.soloSchedule(turnos) : [], ms,
      mode: selectedModeKey, day: today(), deck: barajado, timeline, reserve,
      current: barajado.shift(), lives: SOLO_LIVES, hits: 0, played: 0,
      total: kind === "practice" ? 3 : kind === "daily" ? DAILY_CARDS : kind === "duel" ? duelo.total : kind === "free" ? SOLO_ROUND_CARDS : null,
      duelo, finished: false, newDiscoveries: 0,
      ...(kind === "marathon" ? { personalBest: marathonBest(modeRecords(), difficulty) } : {}),
      cartaEmpezadaEn: (duelo?.ms || ms) > 0 ? Date.now() : null,
      // Cuánto se tarda en el reto diario desempata el ranking: se mide desde que empieza hasta que acaba.
      empezadoEn: kind === "daily" ? Date.now() : null
    };
    pendingIndex = null;
    selectedCardId = null;
    result = null;
    saveSolo();
    soloView();
    if (kind === "practice" || kind === "daily" || repeat) return;
    // La portada se enseña solo al estrenar partida. El reloj de la primera carta empieza al retirarla.
    const partida = solo;
    CT.UI.deckSplash(selectedModeKey, { lead: "Vas a jugar a", key: `solo:${Date.now()}`, onClose: () => {
      if (solo !== partida || !solo.cartaEmpezadaEn || solo.played) return;
      solo.cartaEmpezadaEn = Date.now(); if (solo.empezadoEn) solo.empezadoEn = Date.now(); saveSolo(); soloView();
    } });
  }

  // El plazo por carta de esta partida. En un duelo, el de hoy si se estrenó aquí o el que
  // traía el enlace si llegó de fuera (cero es un duelo de antes de que hubiera reloj); en la
  // partida libre y en la competición, el que se eligió al empezar. El reto diario no lleva.
  function plazoDuelo() {
    if (!solo || solo.finished) return 0;
    return solo.kind === "duel" ? Number(solo.duelo?.ms) || 0 : Number(solo.ms) || 0;
  }
  function enDueloConReloj() { return plazoDuelo() > 0; }

  // La mano de la partida en solitario: todas las cartas que aún te tocan, como en Retos
  // rápidos, y no solo la siguiente. La maratón, que no tiene un total, enseña una mano del
  // tamaño de una ronda. Detrás de la mano siguen en `solo.deck` las cartas que el tablero
  // coloca solo tras un acierto (en la competición salen del mismo mazo).
  function manoSolo() {
    const enJuego = solo.pendingResult ? null : solo.current;
    const quedan = (solo.total ? solo.total - solo.played : SOLO_ROUND_CARDS) - (enJuego === null ? 0 : 1);
    return [...(enJuego === null ? [] : [enJuego]), ...solo.deck.slice(0, Math.max(0, quedan))];
  }
  // La carta elegida de la mano; sin elegir, la primera, para que tocar un hueco baste.
  function cartaElegidaSolo() {
    const mano = manoSolo();
    return mano.includes(selectedCardId) ? selectedCardId : mano[0];
  }
  // Jugar otra carta de la mano la convierte en la carta en juego. La que estaba pasa al
  // principio del mazo: la mano conserva su orden y el resto de la partida (vidas, reloj,
  // fantasma, cuadrícula) sigue funcionando sobre `solo.current`.
  function juegaCartaSolo(id) {
    if (id === solo.current) return;
    const at = solo.deck.indexOf(id);
    if (at < 0 || !manoSolo().includes(id)) return;
    solo.deck.splice(at, 1);
    solo.deck.unshift(solo.current);
    solo.current = id;
  }

  function soloView() {
    screen = "solo";
    const mano = manoSolo();
    const elegida = solo.pendingResult ? null : cartaElegidaSolo();
    const card = cardsById.get(elegida ?? solo.current);
    const timelineCards = solo.timeline.map(id => cardsById.get(id));
    const failIndex = result && !result.correct ? CT.correctIndex(selectedModeKey, timelineCards, result.card) : null;
    const slots = [];
    for (let i = 0; i <= timelineCards.length; i++) {
      slots.push(pendingIndex === i
        ? confirmSlot(card)
        : slotMarkup(i, timelineCards, "solo-place", elegida !== null, i === failIndex));
      if (i < timelineCards.length) slots.push(timelineCardMarkup(timelineCards[i], soloHidden(), true));
    }
    // Sin un total fijo, lo que queda por colocar son las cartas del mazo (las juegues tú o las
    // ponga el tablero): cuántas pondrá el tablero depende de tus aciertos.
    const restantes = solo.total ? solo.total - solo.played : (solo.pendingResult ? 0 : 1) + solo.deck.length;
    const etiqueta = soloLabel();
    const practiceHint = solo.kind === "practice" && !solo.pendingResult
      ? pendingIndex !== null ? "Confirma tu elección o cambia de hueco."
        : ["Elige una carta y toca el hueco donde crees que va.", "Usa el dato revelado como pista para la siguiente carta.", "Última carta. También puedes arrastrarla al hueco."][solo.played] : "";
    paint(`<div class="shell">${header()}
      <h1 class="solo-lectores" data-focus tabindex="-1">${etiqueta}: ${solo.hits} ${solo.hits === 1 ? "acierto" : "aciertos"}${sinVidas() ? "" : `, ${solo.lives} ${solo.lives === 1 ? "vida" : "vidas"}`}</h1>
      ${solo.kind === "comp" ? `<div class="comp-topic">${escapeHtml(CT.mode(solo.mode).name)}</div>` : ""}
      <div class="game-head"><div><div class="turn-label" aria-hidden="true">${solo.kind === "comp" ? etiqueta : `${escapeHtml(CT.mode(solo.mode).name)} · ${etiqueta}`}</div><div class="turn-name" aria-hidden="true">${solo.hits} ${solo.hits === 1 ? "acierto" : "aciertos"}</div></div><div class="deck-count"><strong>${restantes}</strong><span>por colocar</span></div></div>
 ${sinVidas() ? "" : vidasMarkup()}
      ${practiceHint ? `<p class="practice-hint" role="status">${practiceHint}</p>` : ""}
      ${enDueloConReloj() && solo.cartaEmpezadaEn && !solo.pendingResult ? relojMarkup(Math.min(plazoDuelo(), Math.max(0, plazoDuelo() - (Date.now() - solo.cartaEmpezadaEn))), plazoDuelo()) : ""}
      ${soloHidden() ? `<div class="ghost-banner" role="status"><span aria-hidden="true">◌</span><div><b>Fantasma ${solo.difficulty === "expert" ? "permanente" : "· esta jugada"}</b><small>${CT.mode(selectedModeKey).axis === "time" ? "Fechas" : "Cifras"} ocultas ${solo.difficulty === "expert" ? "toda la partida. Guíate por las ilustraciones." : "solo esta jugada."}</small></div></div>` : ""}
      <section><div class="hand-title"><h3>Tus cartas</h3><small>${mano.length} en mano</small></div><div class="hand">${mano.filter(id => !(pendingIndex !== null && id === elegida)).map(id => cardsById.get(id)).map(c => `<button class="hand-card ${pendingIndex === null && elegida === c.id ? "selected" : ""}" data-action="select-card" data-id="${c.id}" aria-pressed="${pendingIndex === null && elegida === c.id}">${categoryBadge(c)}<span class="hidden-date">${currentAxis().hiddenLabel}</span>${cardBack()}<strong>${escapeHtml(c.title)}</strong><span class="card-arrow">→</span></button>`).join("")}</div><p class="hint">${pendingIndex !== null ? "Confirma el hueco elegido o toca otro" : mano.length > 1 ? "Toca una carta y después un hueco +, o mantenla pulsada y arrástrala hasta el hueco" : "Toca el hueco donde quieres colocar la carta, o mantén pulsada la carta y arrástrala hasta él"}</p></section>
      <section class="board-timeline-section"><div class="hand-title"><h3>${currentAxis().timelineTitle}</h3></div>${CT.timelineEnds(selectedModeKey)}${CT.timelineMap(selectedModeKey, timelineCards, { hidden: soloHidden() })}<div class="timeline-wrap"><div class="timeline">${slots.join("")}</div></div></section>
      ${solo.autoAdded?.length ? `<p class="auto-cards" role="status">Por tu acierto, el tablero se complica: ${solo.autoAdded.length === 1 ? "entra 1 carta" : `entran ${solo.autoAdded.length} cartas`} bien colocada${solo.autoAdded.length === 1 ? "" : "s"} (${solo.autoAdded.map(id => escapeHtml(cardsById.get(id).title)).join(" · ")}). ${solo.autoAdded.length === 1 ? "No suma" : "No suman"} aciertos.</p>` : ""}
    </div>`);
    if (failIndex !== null) setTimeout(() => CT.scrollToElement(document.querySelector(".timeline-wrap"), document.querySelector(".slot-correct")), 0);
    // Las cartas que acaba de colocar el tablero se ven llegar, una detrás de otra, y la
    // línea se desplaza hasta la primera para que el movimiento no ocurra fuera de la
    // pantalla. Solo la primera vez que se pintan: repintar al elegir un hueco no vuelve
    // a repartirlas, así que tampoco vuelve a animarlas.
    if (recienColocadas.length) {
      const llegan = recienColocadas.map(id => app.querySelector(`.timeline-card[data-id="${id}"]`)).filter(Boolean);
      recienColocadas = [];
      const wrap = app.querySelector(".timeline-wrap");
      if (llegan.length && wrap) {
        // La vista acompaña a cada carta hasta donde cae. El desplazamiento es seco y no
        // suave: la carta todavía no se ve —entra desde el centro— y así el sitio al que
        // llega ya está quieto cuando empieza a moverse.
        CT.dealIn(llegan, {
          delay: ESPERA_LLEGADA,
          seguir: carta => {
            const caja = carta.getBoundingClientRect(), marco = wrap.getBoundingClientRect();
            wrap.scrollLeft += caja.left - marco.left - (marco.width - caja.width) / 2;
          }
        });
      }
    }
    CT.enableDrag({
      cardSelector: ".hand-card", slotSelector: ".slot",
      onDrop: (id, index) => {
        if (solo.pendingResult || !manoSolo().includes(id)) return;
        selectedCardId = id;
        pendingIndex = index;
        if (index !== null) anunciaHueco(index, solo.timeline.length);
        soloView();
      }
    });
    if (cartaEnReloj()) arrancaReloj();
  }

  function soloPlace(index) {
    if (solo.pendingResult || !Number.isInteger(index) || index < 0 || index > solo.timeline.length) return;
    juegaCartaSolo(cartaElegidaSolo());
    selectedCardId = null;
    const card = cardsById.get(solo.current);
    const previous = index > 0 ? cardsById.get(solo.timeline[index - 1]) : null;
    const next = index < solo.timeline.length ? cardsById.get(solo.timeline[index]) : null;
    const correct = (!previous || sortValue(card) >= sortValue(previous)) && (!next || sortValue(card) <= sortValue(next));
    if (correct) {
      solo.timeline.splice(index, 0, solo.current);
      solo.hits += 1;
    }
    resuelveCartaSolo(card, correct, index, null);
  }

  // Quedarse sin tiempo, o salirse de la aplicación con una carta delante, la da por
  // fallada. En un duelo a reloj no decidir es una decisión: dejarla pendiente para
  // volver luego sería justamente el hueco por el que se cuela quien va a buscar la
  // respuesta a otra parte, que es lo que el plazo viene a cerrar.
  function cierraCartaDuelo(motivo) {
    if (!enDueloConReloj() || !solo.cartaEmpezadaEn || solo.pendingResult) return;
    juegaCartaSolo(cartaElegidaSolo());
    selectedCardId = null;
    resuelveCartaSolo(cardsById.get(solo.current), false, null, motivo);
  }

  // Lo que ocurre con una carta una vez resuelta, se haya colocado o se haya acabado el
  // tiempo: cuenta como jugada, entra en la cuadrícula y abre el resultado.
  function resuelveCartaSolo(card, correct, index, motivo) {
    paraReloj();
    if (!correct) {
      // El duelo no gasta vidas: ver `soloAcabada`.
      if (!sinVidas()) { solo.lives -= 1; vidaRota = solo.lives; }
      (solo.failed = solo.failed || []).push(solo.current);
    }
    solo.played += 1;
    // Un acierto o un fallo por carta, en el orden en que se jugaron: es lo único que
    // hace falta para dibujar la cuadrícula de aciertos al compartir el reto diario.
    (solo.sequence = solo.sequence || []).push(correct);
    solo.cartaEmpezadaEn = null;
    pendingIndex = null;
    result = {
      correct, card, solo: true, motivo, attemptedIndex: index,
      correctIndex: correct ? null : CT.correctIndex(selectedModeKey, solo.timeline.map(id => cardsById.get(id)), card)
    };
    CT.Effects.feedback(correct);
    solo.pendingResult = { correct, cardId: card.id, attemptedIndex: result.attemptedIndex, correctIndex: result.correctIndex };
    const practice = solo.kind === "practice";
    const nuevaLamina = !practice && correct && !!CT.cardArt(solo.mode,card) &&
      CT.Progreso.discover({mode: solo.mode, cardId: card.id, correct, mine:true});
    if (!practice) anotaCarta(solo, { mode: solo.mode, cardId: card.id, correct, kind: solo.kind, hidden: soloHidden() });
    if(nuevaLamina){solo.newDiscoveries=(solo.newDiscoveries||0)+1;CT.Effects.discovery?.();}
    saveSolo();
    soloResult();
  }

  function soloResult() {
    soloView();
    const { correct, card, motivo } = result;
    const era = eraForCard(card);
    const acabada = soloAcabada();
    const hint = correct ? "" : `<p>${CT.placementHint(selectedModeKey, solo.timeline.map(id => cardsById.get(id)), card)}</p>`;
    // Una carta que se acabó sin colocar no se ha colocado mal: se dice lo que pasó de
    // verdad, y la explicación de debajo tampoco la llama fallo de colocación.
    const titulo = correct ? "¡Bien colocado!" : motivo === "salida" ? "Carta cerrada" : motivo === "tiempo" ? "Se acabó el tiempo" : "No encaja ahí";
    const remate = correct ? "La carta se queda colocada."
      : motivo === "salida" ? `Has salido de la aplicación con la carta delante, así que esta no suma${sinVidas() ? "" : `: te quedan ${solo.lives} ${solo.lives === 1 ? "vida" : "vidas"}`}.`
      : motivo === "tiempo" ? `Se agotaron los segundos sin colocarla, así que esta no suma${sinVidas() ? "" : `: te quedan ${solo.lives} ${solo.lives === 1 ? "vida" : "vidas"}`}.`
      : sinVidas() ? "Fallo: esa carta no suma." : `Fallo: te quedan ${solo.lives} ${solo.lives === 1 ? "vida" : "vidas"}.`;
    const entra = !correct && cartaFalladaEntraEnLinea() ? " Al continuar, la carta pasa a su lugar correcto como referencia." : "";
    overlay(`<div class="overlay" data-result-card="${correct ? card.id : ''}"${correct ? '' : ` data-correction-card="${card.id}" data-attempted-slot="${result.attemptedIndex}" data-correct-slot="${result.correctIndex}"`}><div class="modal ${correct ? "success" : "failure"}"><div class="result-mark" aria-hidden="true">${correct ? "✓" : "×"}</div>${correct || sinVidas() ? "" : vidasMarkup()}<div class="eyebrow" aria-hidden="true">${titulo}</div><h2><span class="solo-lectores">${titulo}: </span>${escapeHtml(card.title)}</h2><div class="reveal">${categoryBadge(card)}<div class="reveal-era era-${era.key}"><span>${era.symbol}</span>${era.name}</div>${CT.Art.button(selectedModeKey, card)}<div class="year">${formatValue(card)}</div><p>${escapeHtml(card.detail)}</p></div>${hint}<p>${remate}${entra}</p><button class="btn btn-primary btn-block" data-dialog-focus data-action="solo-next">${acabada ? "Ver el resultado" : "Siguiente carta"} <span>→</span></button></div></div>`);
  }

  // La carta fallada no se pierde: al continuar pasa a su lugar correcto y queda en la línea como
  // referencia, igual que en Retos rápidos. El duelo por enlace queda fuera: sus reglas van
  // numeradas dentro del enlace (ver `duelo.js`) y las dos marcas tienen que ser comparables.
  const cartaFalladaEntraEnLinea = () => solo.kind !== "duel" && !enCompDuelo();
  function soloNext() {
    if (!solo?.pendingResult) return;
    vidaRota = null;
    const jugada = solo.pendingResult;
    solo.pendingResult = null;
    result = null;
    let falladaAlLinea = null;
    if (!jugada.correct && cartaFalladaEntraEnLinea() && Number.isInteger(jugada.correctIndex) && !solo.timeline.includes(jugada.cardId)) {
      solo.timeline.splice(jugada.correctIndex, 0, jugada.cardId);
      falladaAlLinea = jugada.cardId;
    }
    if (soloAcabada()) return soloFinish();
    // Primero se reserva la siguiente carta del jugador. Nunca se duplica ni se
    // consume por la inserción automática, que no modifica aciertos ni vidas.
    solo.current = solo.deck.shift();
    selectedCardId = null;
    solo.autoAdded = [];
    // Las cartas automáticas solo llegan tras un acierto: cuando vas bien, el tablero se
    // complica (la línea se estrecha). Tras un fallo ya pierdes una vida y la carta fallada
    // entra en la línea; sumarle más sería castigar dos veces.
    const extra = jugada.correct ? CT.Ghost.level(solo.difficulty).extra : 0;
    // Sin reserva salen del final del mazo, que está barajado: las del principio son tu mano. Cuando el mazo ya
    // cabe entero en la mano (al final de la maratón), no se toca: el tablero no se lleva cartas que estás viendo.
    const fuente = solo.reserve || solo.deck;
    const enMano = solo.reserve ? 0 : manoSolo().length - 1;
    for (let n = 0; n < extra && fuente.length > enMano; n++) {
      const id = solo.reserve ? fuente.shift() : fuente.pop();
      const at = CT.correctIndex(selectedModeKey, solo.timeline.map(id => cardsById.get(id)), cardsById.get(id));
      solo.timeline.splice(at, 0, id); solo.autoAdded.push(id);
    }
    // `autoAdded` se guarda con la partida y sigue ahí al reanudarla, así que no sirve
    // para saber si el movimiento está por enseñar: eso lo dice esta lista, que vive solo
    // en esta pantalla y se vacía en cuanto se ha visto llegar las cartas.
    recienColocadas = [...(falladaAlLinea ? [falladaAlLinea] : []), ...solo.autoAdded];
    // La carta nueva estrena plazo. Se apunta el instante, no lo que queda: así el tiempo
    // corre aunque el móvil apague la pantalla o la aplicación se vaya al fondo. Si el
    // tablero coloca cartas (la fallada o las de premio), el plazo empieza cuando han caído
    // todas: verlas llegar no puede comerse segundos de la jugada (en Experto eran 3 de 15).
    if (enDueloConReloj()) solo.cartaEmpezadaEn = Date.now() + (CT.dealDuration?.(recienColocadas.length, ESPERA_LLEGADA) || 0);
    saveSolo();
    soloView();
  }

  // El final del reto diario, el mismo los días de Grandes colecciones y los de Retos rápidos. `failed` son las cartas
  // falladas, como las pide `reviewScreen`.
  function dailyEnd({ name, day, hits, total, sequence, best, streak, newPlates, achievements, failed }) {
    screen = "solo-end";
    soloFailedForReview = failed;
    lastShareText = shareLater(shareText, name, day, hits, total, sequence, streak);
    const fallosUnicos = new Set(failed.map(item => item.id)).size;
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel final-composition"><div class="eyebrow">Reto completado</div><h1 class="final-title" data-focus tabindex="-1">Tu resultado</h1>${finalMetrics(hits, hits === 1 ? "acierto" : "aciertos", best, "mejor marca", newPlates, achievements.length)}<p class="final-lead">Has colocado bien <strong>${hits}</strong> de ${total} cartas.</p>${logrosMarkup(achievements)}<div class="actions final-actions"><button class="btn btn-secondary" data-action="share-daily">Compartir resultado</button>${CT.Accounts?.ready ? `<button class="btn btn-secondary" data-account-action="ranking">Ver ranking</button>` : ""}${fallosUnicos ? `<button class="btn btn-ghost" data-action="review-solo">Ver lo que se falló (${fallosUnicos})</button>` : ""}<button class="btn btn-primary" data-action="home">Ir al inicio</button></div></div></section></div>`);
  }

  function soloFinish() {
    if (solo.kind === "practice") {
      const hits = solo.hits;
      solo = null;
      screen = "solo-end";
      paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel final-composition">
        <div class="eyebrow">Práctica terminada</div><h1 data-focus tabindex="-1">${hits} de 3</h1>
        <p>En una ronda tienes tres vidas. Cada vida que conserves te dará una estrella.</p>
        <button class="btn btn-primary btn-block" data-action="solo">Preparar una ronda</button>
        <button class="btn btn-secondary btn-block" data-action="home">Ir al inicio</button>
      </div></section></div>`);
      return;
    }
    vuelcaCartas(solo);
    if (solo.kind === "comp") return compRoundFinish();
    screen = "solo-end";
    const total = solo.total || solo.played;
    const records = solo.kind === "daily" ? dailyRecords() : modeRecords();
    const difficulty=solo.difficulty||'easy';
    const previousBest=records.bestByDifficulty?.[difficulty]||((difficulty==='easy'?records.best:0)||0);
    // Se guarda con cada marca, no solo al crearlo, para que una instalación que ya
    // tenía partidas antes de este cambio acabe teniendo el suyo igual.
    // El identificador anónimo del móvil lo genera `progreso.js`, que es quien lo usa
    // para el perfil; aquí solo se copia dentro del récord del mazo para que un futuro
    // marcador entre amigos no tenga que cruzar dos claves de almacenamiento.
    records.playerId = records.playerId || CT.Progreso.playerId();
    // El reto diario convalida por el día en que se empezó a jugar, no por el día en que
    // se termina: uno empezado a las 23:58 y acabado pasada la medianoche sigue siendo el
    // reto de la fecha en que se empezó.
    const dia = solo.day || today();
    const esReto = solo.kind === "daily" && !(records.days && records.days[dia]);
    if (esReto) {
      // `sequence` (aciertos y fallos en orden) la usa «Compartir resultado» desde Inicio, y
      // `finishedAt` viaja con el progreso de la cuenta (accounts.js).
      CT.RetoDiario.registrar(records, dia, { hits: solo.hits, total, sequence: solo.sequence || [], ms: solo.empezadoEn ? Math.max(0, Date.now() - solo.empezadoEn) : null });
      saveDailyRecords(records);
    } else if (solo.kind === "free") {
      // La ronda se califica por las vidas que quedan al acabarla; sin acabarla, cero estrellas.
      records.rondas = records.rondas || {};
      const ronda = rondaRecord(records, difficulty);
      const stars = solo.played >= total && solo.lives > 0 ? solo.lives : 0;
      records.rondas[difficulty] = { stars: Math.max(ronda.stars, stars), hits: Math.max(ronda.hits, solo.hits) };
      saveRecords(records);
    } else if (solo.kind === "marathon") {
      records.bestByDifficulty = records.bestByDifficulty || { easy: records.best || 0 };
      records.bestByDifficulty[difficulty] = Math.max(records.bestByDifficulty[difficulty] || 0, solo.hits);
      if (difficulty === "easy") records.best = records.bestByDifficulty.easy;
      saveRecords(records);
    }
    const enDueloEsta = solo.kind === "duel";
    const superado = enDueloEsta ? solo.hits === total : solo.lives > 0;
    const logros = CT.Progreso.finishGame({
      mode: solo.mode, kind: solo.kind, hits: solo.hits, total, rankedDaily: esReto,
      difficulty: solo.difficulty || "easy", streak: records.streak || 0, lives: solo.lives,
      // Ganar un duelo solo se puede afirmar cuando hay alguien contra quien ganarlo: al
      // crearlo todavía no hay rival, solo una marca que mandar.
      won: enDueloEsta && !!solo.duelo?.rival && solo.hits > solo.duelo.rival.hits
    });
    if (logros.length) CT.Effects.achievement?.();
    const rondaSuperada = solo.kind === "free" && superado;
    const resumen = solo.kind === "free" && !rondaSuperada
      ? `Aciertos: ${solo.hits} de ${solo.played} intentos. Cartas pendientes: ${total - solo.played}.`
      : enDueloEsta
      ? `Has colocado bien <strong>${solo.hits}</strong> de ${total} cartas.`
      : solo.kind === "free"
        ? `Has colocado bien <strong>${solo.hits}</strong> de ${total} cartas en ${CT.Ghost.level(solo.difficulty).name}. ${rondaSuperada ? `Ronda superada con ${solo.lives} ${solo.lives === 1 ? "vida" : "vidas"}: ${estrellas(solo.lives)}.` : "Has agotado las tres vidas antes de acabarla."}`
        : `Has colocado <strong>${solo.hits}</strong> ${solo.hits === 1 ? "carta" : "cartas"} en ${CT.Ghost.level(solo.difficulty).name}. ${solo.lives > 0 ? "Has completado el mazo." : "Has agotado las tres vidas."}`;
    soloFailedForReview = (solo.failed || []).map(id => ({ id, mode: solo.mode }));
    const duelo = enDueloEsta ? cierreDuelo(solo, total) : null;
    const earned = [...(solo.earnedAchievements || []), ...logros];
    const sessionLogros = [...new Map(earned.map(item => [item.id || item.name, item])).values()];
    const finalHits=solo.hits;
    const finalLives=solo.lives;
    const soloKind=solo.kind;
    const newDiscoveries=solo.newDiscoveries||0;
    const bestNow=solo.kind==='free'?estrellas(rondaRecord(records,difficulty).stars):solo.kind==='marathon'?Math.max(previousBest,solo.hits):Math.max(previousBest,records.best||0);
    const bestLabel=solo.kind==='free'?'mejor ronda':solo.kind==='marathon'?(solo.hits>previousBest?'nueva mejor marca':'mejor marca'):'mejor marca';
    const secuencia=solo.sequence||[];
    solo.finished = true;
    saveSolo();
    solo = null;
    if (soloKind === "daily") {
      dailyEnd({ name: currentMode().name, day: dia, hits: finalHits, total, sequence: secuencia, best: bestNow, streak: records.streak, newPlates: newDiscoveries, achievements: sessionLogros, failed: soloFailedForReview });
      return;
    }
    const fallosUnicos = new Set(soloFailedForReview.map(item => item.id)).size;
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel final-composition"><div class="eyebrow">${duelo ? duelo.eyebrow : soloKind === "free" ? (superado ? `Ronda superada · ${estrellas(finalLives)}` : "Se acabaron las vidas") : superado ? "Reto completado" : "Se acabaron las vidas"}</div><h1 class="final-title" data-focus tabindex="-1">${duelo ? duelo.titular : 'Tu resultado'}</h1>${finalMetrics(finalHits,finalHits===1?'acierto':'aciertos',bestNow,bestLabel,newDiscoveries,sessionLogros.length)}${duelo ? duelo.cuerpo : `<p class="final-lead">${resumen}</p>`}${logrosMarkup(sessionLogros)}<div class="actions final-actions">${duelo ? duelo.acciones : `<button class="btn btn-primary" data-action="again-solo" data-kind="${soloKind}" data-level="${difficulty}">Otra partida</button>`}${fallosUnicos ? `<button class="btn btn-ghost" data-action="review-solo">Ver lo que se falló (${fallosUnicos})</button>` : ""}<button class="btn btn-secondary" data-action="${duelo ? "duel-home" : "solo"}">${duelo ? "Preparar otro duelo" : "Cambiar dificultad o formato"}</button>${duelo ? "" : '<button class="btn btn-secondary" data-action="change-solo-deck">Cambiar mazo</button>'}<button class="btn btn-ghost" data-action="home">Ir al inicio</button></div></div></section></div>`);
  }

  // El final de un duelo tiene dos caras. Si lo has creado tú, todavía no hay con quién
  // compararse: lo que toca es mandar el enlace. Si lo has aceptado, sí hay marcador, y
  // la gracia está en verlo carta a carta.
  // «Mismas cartas» en grupo (3 o 4): la clasificación de quienes ya han jugado y, mientras falte alguien, el
  // enlace para el siguiente, que llevará también tu resultado. El último ve la clasificación completa.
  function cierreGrupo({ grupo, previos, mia, total, modeName, payload }) {
    const filas = [...previos.map(([nombre, marca]) => ({ nombre, marca })), { nombre: "Tú", marca: mia, yo: true }].sort((a, b) => b.marca - a.marca);
    const faltan = Math.max(0, grupo - filas.length), arriba = filas[0].marca, cabeza = filas.filter(f => f.marca === arriba);
    const lista = `<ol class="duel-group-ranking">${filas.map(f => `<li${f.yo ? ' class="is-you"' : ""}><b>${escapeHtml(f.nombre)}</b> · ${f.marca} de ${total}</li>`).join("")}</ol>`;
    if (faltan) {
      const sender = duelName(), link = CT.Duelo.enlace(payload);
      lastDuelShare = () => window.ContinuumLanguage?.current === "en"
        ? `${window.ContinuumLanguage.playerName(sender)} has passed a Continuum challenge on to you · ${window.ContinuumLanguage.t(modeName)}\nThere are ${grupo} players. Play the same cards.${faltan > 1 ? " Then pass the challenge on to the next player." : ""}\n${link}`
        : `${sender} te pasa el reto en Continuum · ${modeName}\nSois ${grupo}: juega las mismas cartas y pásaselo al siguiente.\n${link}`;
      return {
        icono: "🎯", eyebrow: previos.length ? "Pasa el reto" : "Reto listo",
        titular: `<strong>${mia}</strong> de ${total}.`,
        cuerpo: `${lista}<p class="lead centrado">${faltan === 1 ? "Falta 1 persona" : `Faltan ${faltan} personas`} de ${grupo}: mándale el enlace a la siguiente.</p>`,
        acciones: `<button class="btn btn-primary" data-action="share-duel">${previos.length ? "Pasar el reto" : "Retar a tus amigos"} <span>→</span></button>`
      };
    }
    const gano = cabeza.length === 1 && cabeza[0].yo;
    const ownName = duelName();
    const ranking = display => filas.map((f, i) => `${i + 1}. ${display(f.yo ? ownName : f.nombre)} · ${f.marca}/${total}`).join("\n");
    lastDuelShare = () => window.ContinuumLanguage?.current === "en"
      ? `Continuum challenge · ${window.ContinuumLanguage.t(modeName)}\n${ranking(window.ContinuumLanguage.groupName)}`
      : `Reto en Continuum · ${modeName}\n${ranking(name => name)}`;
    return {
      icono: gano ? "🏆" : cabeza.length > 1 && cabeza.some(f => f.yo) ? "🤝" : "🎯",
      eyebrow: gano ? "Has ganado" : cabeza.length > 1 ? "Empate en cabeza" : `<span${cabeza[0].nombre === 'Jugador' ? '' : namesAttr([cabeza[0].nombre])}>Gana ${escapeHtml(cabeza[0].nombre)}</span>`,
      titular: `<strong>${mia}</strong> de ${total}.`,
      cuerpo: `${lista}<p class="lead centrado">Ya habéis jugado los ${grupo}.</p>`,
      acciones: `<button class="btn btn-secondary" data-action="share-duel">Compartir el resultado</button>`
    };
  }
  function cierreDuelo(partida, total) {
    const mode = CT.mode(partida.mode);
    const mio = { hits: partida.hits, sequence: partida.sequence || [] };
    const rival = partida.duelo?.rival || null;
    const grupo = partida.duelo?.grupo > 2 ? partida.duelo.grupo : 2;
    const previos = grupo > 2 ? [...(partida.duelo.previos || []), ...(rival ? [[rival.nombre || "Jugador", rival.hits]] : [])] : [];
    const payload = CT.Duelo.codificar({
      mode: partida.mode, seed: partida.duelo.seed, total, deck: partida.savedDeck,
      hits: mio.hits, sequence: mio.sequence, nombre: duelName(), ms: Number(partida.duelo.ms) || 0, grupo, previos
    });
    if (grupo > 2) return cierreGrupo({ grupo, previos, mia: mio.hits, total, modeName: mode.name, payload });

    if (!rival) {
      lastDuelShare = shareLater(CT.Duelo.invitacion, { modeName: mode.name, nombre: duelName(), hits: mio.hits, total, payload, ms: Number(partida.duelo.ms) || 0 });
      return {
        icono: "🎯", eyebrow: "Duelo listo",
        titular: `Has colocado bien <strong>${mio.hits}</strong> de ${total} cartas.`,
        cuerpo: `<p class="lead centrado">Manda el enlace a quien quieras: recibirá estas mismas ${total} cartas, en el mismo orden, y al terminar verá el cara a cara.</p>`,
        acciones: `<button class="btn btn-primary" data-action="share-duel">Mandar el reto <span>→</span></button>`
      };
    }

    const gano = mio.hits > rival.hits;
    const empate = mio.hits === rival.hits;
    const quien = rival.nombre || "quien te retaba";
    lastDuelShare = shareLater(CT.Duelo.marcador, { modeName: mode.name, rival, mio });
    return {
      icono: empate ? "🤝" : gano ? "🏆" : "🎯",
      eyebrow: empate ? "Empate" : gano ? "Has ganado el duelo" : "Duelo perdido",
      titular: `${mio.hits} <span style="opacity:.6">a</span> ${rival.hits}`,
      cuerpo: `<p class="lead centrado">${empate ? `Habéis acertado lo mismo que ${escapeHtml(quien)}.` : gano ? `Has superado a ${escapeHtml(quien)}.` : `${escapeHtml(quien)} te ha ganado esta vez.`}</p>
        ${duelGridMarkup(quien, rival.sequence, mio.sequence)}`,
      acciones: `<button class="btn btn-primary" data-action="share-duel">Compartir el resultado</button>`
    };
  }

  // Las dos cuadrículas, una encima de otra: se ve de un vistazo en qué cartas os habéis
  // separado, que es lo que de verdad se comenta después.
  function duelGridMarkup(quien, suya, mia) {
    const fila = sec => sec.map(acierto => `<i class="${acierto ? "ok" : "ko"}" aria-hidden="true"></i>`).join("");
    const cuenta = sec => `${sec.filter(Boolean).length} de ${sec.length}`;
    return `<div class="duel-grid">
      <div><b>${escapeHtml(quien)}</b><div class="duel-row" role="img" aria-label="${escapeHtml(quien)}: ${cuenta(suya)}">${fila(suya)}</div></div>
      <div><b>Tú</b><div class="duel-row" role="img" aria-label="Tú: ${cuenta(mia)}">${fila(mia)}</div></div>
    </div>`;
  }

  // ── El duelo de cifras ─────────────────────────────────────────────────────────────
  //
  // Diez cartas, el mismo plazo que el duelo de orden, y en vez de colocar se escribe el
  // número. Lo que puntúa y lo que viaja en el enlace está en duelo.js; aquí está lo que
  // se ve y, sobre todo, el reloj, que es la regla de la que depende todo lo demás.
  //
  // El reloj se mide siempre restando marcas de `Date.now()`, nunca descontando de un
  // contador. La diferencia no es de estilo: una pestaña escondida congela sus
  // temporizadores, así que un contador se pararía justo mientras alguien va a buscar la
  // respuesta a otra parte. Con la hora de verdad, irse cuesta el tiempo que se tarda.
  const Cifras = CT.Duelo.Cifras;
  let cifras = null;
  let cifrasReloj = null;
  // Desde cuándo está esto en segundo plano. Lo alimentan la visibilidad del documento y
  // el cambio de estado de la aplicación nativa, que en móvil no siempre coinciden.
  let ocultaDesde = 0;

  function reglaCifra(modeKey = selectedModeKey) { return CT.axis(modeKey).cifra; }

  function cifrasKey() { return `hilo-cifras-${selectedModeKey}-v1`; }

  // El plazo de esta partida de cifras: el de hoy si se estrenó aquí, o el que traía el
  // enlace si llegó de fuera. Los puntos por rapidez se miden contra él, así que una
  // partida jugada con otro plazo hay que seguir puntuándola con el suyo.
  function plazoCifras() { return cifras?.ms === 0 ? Cifras.SIN_RELOJ_MS : Number(cifras?.ms) || Cifras.MS; }
  function cifrasConReloj() { return !!cifras && cifras.ms !== 0; }

  // La carta que se tiene delante. Mientras se enseña el resultado de una, la de delante
  // sigue siendo esa y no la siguiente: revelar la siguiente por detrás de la capa sería
  // regalar un plazo entero de ventaja.
  function indiceCifra() { return cifras.jugadas.length - (cifras.pendiente ? 1 : 0); }
  function cartaCifra() { return cifras.cartas[indiceCifra()]; }

  function guardaCifras() {
    if (!cifras) { CT.Storage.removeItem(cifrasKey()); return; }
    const { mode, seed, total, ms, jugadas, empezadaEn, rival, finished } = cifras;
    try { CT.Storage.setItem(cifrasKey(), JSON.stringify({ mode, seed, total, ms, jugadas, empezadaEn, rival, finished })); }
    catch { /* almacenamiento lleno */ }
  }

  // Al recuperar una partida no se guardan las cartas: se vuelven a repartir con la
  // semilla. Si el mazo ha cambiado de versión entre medias, el reparto ya no cuadra y la
  // partida se descarta en vez de comparar cosas distintas.
  function cargaCifras() {
    try {
      const guardado = JSON.parse(CT.Storage.getItem(cifrasKey()) || "null");
      if (!guardado || guardado.finished || guardado.mode !== selectedModeKey || !CT.has(guardado.mode)) return null;
      if (!reglaCifra(guardado.mode)) return null;
      const total = Number(guardado.total);
      if (!Number.isInteger(total) || total < 1 || total > Cifras.CARTAS) return null;
      if (!Array.isArray(guardado.jugadas) || guardado.jugadas.length > total) return null;
      const cartas = Cifras.cartas(guardado.mode, guardado.seed, total);
      if (cartas.length !== total || cartas.some(card => !card)) return null;
      return { ...guardado, total, cartas, pendiente: null };
    } catch { return null; }
  }

  // Lo que escribe una persona en español: puntos de millar, coma decimal, espacios y a
  // veces un menos para los años antes de Cristo. «47.000.000» son cuarenta y siete
  // millones; «1,5» es uno y medio; y «1.5», que nadie escribiría como millar porque
  // detrás del punto no hay tres cifras, se entiende como decimal.
  // Lo que escribe una persona, que puede traer su unidad detrás: «40 g», «2,5 t»,
  // «3 días», «47 millones». El número se lee a la española —puntos de millar, coma
  // decimal— y la unidad se convierte a la del mazo, que es la que ordena las cartas.
  // Una unidad que no se reconoce no se ignora: la respuesta entera se descarta, porque
  // dar por buenos «40 lunas» como si fueran cuarenta kilos sería puntuar otra cosa.
  function leeCifra(texto, modeKey = cifras?.mode || selectedModeKey) { return Cifras.leer(modeKey, texto); }

  function paraReloj() {
    if (cifrasReloj) clearInterval(cifrasReloj);
    cifrasReloj = null;
  }

  function arrancaReloj() {
    paraReloj();
    cifrasReloj = setInterval(tictac, 250);
    tictac();
  }

  // Los dos duelos comparten el reloj. Lo único que cambia es qué cierra cada uno cuando
  // se agota: el de cifras cierra la respuesta escrita; el de orden da la carta por
  // fallada, porque ahí no hay nada a medio escribir que rescatar. Devuelve `null` en
  // cuanto no hay ninguna carta abierta, que es la señal de parar el latido.
  function cartaEnReloj() {
    if (screen === "cifras" && cifrasConReloj() && cifras.empezadaEn !== null && !cifras.pendiente) {
      return { empezadaEn: cifras.empezadaEn, ms: plazoCifras(), cierra: cierraCarta };
    }
    if (screen === "solo" && enDueloConReloj() && solo.cartaEmpezadaEn && !solo.pendingResult) {
      return { empezadaEn: solo.cartaEmpezadaEn, ms: plazoDuelo(), cierra: cierraCartaDuelo };
    }
    return null;
  }

  // El latido: no decide nada por su cuenta, solo mira la hora y pinta lo que queda. Si
  // el móvil ha tenido la pestaña congelada, al volver encuentra el tiempo ya gastado.
  function tictac() {
    const abierta = cartaEnReloj();
    const barra = app.querySelector(".reloj-bar");
    if (!abierta || !barra) return paraReloj();
    // Mientras llegan las cartas del tablero el plazo aún no ha empezado: la barra sigue llena.
    const restante = Math.min(abierta.ms, abierta.ms - (Date.now() - abierta.empezadaEn));
    CT.Tiempo.pintaBarra(barra.parentElement, restante, abierta.ms);
    // Los tres últimos segundos suenan y vibran, y el final también, como en el resto de relojes.
    const segundo = Math.max(0, Math.ceil(restante / 1000));
    if (segundo <= 3 && segundo !== tictac.ultimo) { tictac.ultimo = segundo; CT.Effects.clock?.(segundo); }
    else if (segundo > 3) tictac.ultimo = null;
    if (restante <= 0) abierta.cierra("tiempo");
  }

  // El reloj de una carta, igual en los dos duelos.
  function relojMarkup(restante, total) {
    return `<div class="reloj"><progress class="reloj-bar ${restante <= 3000 ? "reloj-apura" : ""}" max="${total}" value="${restante}" aria-label="Tiempo restante para esta carta"></progress><b class="reloj-left" role="timer" aria-live="off">${Math.ceil(restante / 1000)} s</b></div>`;
  }

  function abreCarta() {
    cifras.pendiente = null;
    cifras.empezadaEn = Date.now();
    guardaCifras();
    cifrasView();
  }

  // Cerrar una carta es lo único que resuelve una jugada, y las tres maneras de llegar
  // aquí acaban en el mismo sitio: responder, agotar el plazo o salirse de la
  // aplicación. Solo la tercera anula la respuesta; agotar el tiempo con algo escrito
  // sigue puntuando, pero sin la parte que premia la prisa.
  function cierraCarta(motivo) {
    if (!cifras || cifras.empezadaEn === null || cifras.pendiente) return;
    paraReloj();
    const salida = motivo === "salida";
    const campo = app.querySelector("#cifra-input");
    const respuesta = salida ? null : leeCifra(campo ? campo.value : "");
    const jugada = {
      respuesta,
      ms: Math.min(Math.max(Date.now() - cifras.empezadaEn, 0), plazoCifras()),
      salida
    };
    const card = cartaCifra();
    cifras.jugadas.push(jugada);
    cifras.empezadaEn = null;
    const acierto = Cifras.acierto(cifras.mode, card, jugada);
    cifras.pendiente = { jugada, motivo, acierto };
    const nuevaLamina = acierto && !CT.Progreso.seenCards().has(card.id) && !!CT.cardArt(cifras.mode, card);
    anotaLogros(CT.Progreso.record({ mode: cifras.mode, cardId: card.id, correct: acierto, kind: "cifras" }));
    CT.Effects.feedback(acierto);
    if (nuevaLamina) CT.Effects.discovery?.();
    guardaCifras();
    cifrasView();
    cifrasRevelado();
  }

  // Irse de la aplicación cierra la carta abierta, pero no a la primera: por debajo del
  // margen de gracia caben un aviso que se cuela, una llamada o un roce en el gesto de
  // multitarea, y ninguna de esas tres cosas puede costar una carta. Lo que no se hace es
  // llamar tramposo a nadie: la carta se cierra y se dice, que es lo que de verdad se ve
  // después en el marcador compartido.
  function salidaDeLaApp(fuera) {
    if (fuera <= CT.Duelo.GRACIA_MS) return;
    cartaEnReloj()?.cierra("salida");
  }

  function vuelveAPrimerPlano() {
    const fuera = ocultaDesde ? Date.now() - ocultaDesde : 0;
    ocultaDesde = 0;
    salidaDeLaApp(fuera);
  }

  function seVaAlFondo() {
    ocultaDesde = ocultaDesde || Date.now();
    CT.Sonidos?.suspende?.();
  }

  document.addEventListener("visibilitychange", () => (document.hidden ? seVaAlFondo() : vuelveAPrimerPlano()));
  window.addEventListener("pagehide", seVaAlFondo);
  window.addEventListener("pageshow", vuelveAPrimerPlano);
  try {
    const capacitor = window.Capacitor;
    if (capacitor?.isNativePlatform?.()) {
      const nativa = capacitor.registerPlugin?.("App") || capacitor.Plugins?.App;
      Promise.resolve(nativa?.addListener?.("appStateChange", estado => (estado.isActive ? vuelveAPrimerPlano() : seVaAlFondo()))).catch(() => {});
    }
  } catch { /* La visibilidad del documento ya cubre el caso general. */ }

  function startCifras(duel = null) {
    const duelo = duel || { seed: CT.Duelo.crearSemilla(), total: Cifras.CARTAS, rival: null, ms: CT.Tiempo.chosen("amigos", 15) * 1000, grupo: duelGroup(), previos: [] };
    cifras = {
      mode: selectedModeKey, seed: duelo.seed, total: duelo.total, ms: Number.isFinite(Number(duelo.ms)) ? Number(duelo.ms) : Cifras.MS,
      cartas: Cifras.cartas(selectedModeKey, duelo.seed, duelo.total),
      jugadas: [], empezadaEn: null, rival: duelo.rival, finished: false, pendiente: null,
      grupo: duelo.grupo > 2 ? duelo.grupo : 2, previos: Array.isArray(duelo.previos) ? duelo.previos : []
    };
    abreCarta();
    // La portada del mazo encima; el reloj de la primera carta vuelve a empezar al retirarla.
    const partida = cifras;
    CT.UI.deckSplash(selectedModeKey, { key: `cifras:${Date.now()}`, onClose: () => { if (cifras === partida && !cifras.jugadas.length && !cifras.pendiente) abreCarta(); } });
  }

  // Reanudar: si la carta seguía abierta, el tiempo que ha pasado por fuera cuenta igual,
  // así que salirse y volver más tarde —o cerrar la aplicación del todo— cierra esa
  // carta en vez de regalar un reloj nuevo.
  function resumeCifras() {
    cifras = cargaCifras();
    if (!cifras) return duelHome();
    // Un duelo guardado antes de contar aciertos trae la marca rival en puntos: se recuenta.
    if (cifras.rival && !Number.isInteger(cifras.rival.aciertos)) Object.assign(cifras.rival, { aciertos: Cifras.aciertos(cifras.mode, cifras.seed, cifras.total, cifras.rival.jugadas), tiempo: Cifras.tiempo(cifras.rival.jugadas, plazoCifras()) });
    if (cifras.jugadas.length >= cifras.total) return cifrasFinish();
    if (cifras.empezadaEn === null) return abreCarta();
    // La carta seguía abierta. Si se ha estado fuera más que el margen de gracia se
    // cierra como salida, sin pasar antes por la pantalla: pintarla arrancaría el reloj,
    // que al encontrar el tiempo gastado lo contaría como un simple agotarse el plazo y
    // la carta dejaría de aparecer como lo que fue.
    if (cifrasConReloj() && Date.now() - cifras.empezadaEn > Cifras.GRACIA_MS) return cierraCarta("salida");
    cifrasView();
  }

  function cifrasView() {
    screen = "cifras";
    const regla = reglaCifra(cifras.mode);
    const card = cartaCifra();
    const indice = indiceCifra();
    const cerrada = !!cifras.pendiente;
    const aciertos = Cifras.aciertos(cifras.mode, cifras.seed, cifras.total, cifras.jugadas);
    const restante = cerrada ? 0 : Math.max(0, plazoCifras() - (Date.now() - cifras.empezadaEn));
    const marcaRival = cifras.rival ? `<span><b>${cifras.rival.aciertos}</b><small>aciertos de ${escapeHtml(cifras.rival.nombre || "quien te reta")}</small></span>` : "";
    paint(`<div class="shell">${header()}
      <h1 class="solo-lectores" data-focus tabindex="-1">Carta ${indice + 1} de ${cifras.total}. ${escapeHtml(regla.pregunta)} ${escapeHtml(card.title)}.${cifrasConReloj() ? ` Tienes ${Math.round(plazoCifras() / 1000)} segundos.` : ""}</h1>
      <div class="game-head"><div><div class="turn-label" aria-hidden="true">Duelo de cifras</div><div class="turn-name" aria-hidden="true">${aciertos} ${aciertos === 1 ? "acierto" : "aciertos"}</div></div><div class="deck-count"><strong>${cifras.total - indice}</strong><span>por responder</span></div></div>
      ${marcaRival ? `<div class="solo-stats cifra-rival">${marcaRival}</div>` : ""}
      <section class="cifra-panel starter-presentation cifra-presentation">
        ${cifrasConReloj() ? relojMarkup(restante, plazoCifras()) : ""}
        ${CT.StarterPresentation.plate(cifras.mode, card, false, { kicker: "Duelo de cifras", id: "cifra-pregunta" })}
        ${CT.StarterPresentation.answer(cifras.mode, "cifra-input", { attrs: cerrada ? "disabled" : "data-autofocus", hintId: "cifra-unidades", describedBy: "cifra-pregunta cifra-unidades" })}
        <button class="btn btn-primary btn-block" data-action="cifra-answer" ${cerrada ? "disabled" : ""}>Responder <span>→</span></button>
        ${cifrasConReloj() ? '<p class="hint cifra-aviso">El reloj no se para. Si sales de la aplicación, la carta se cierra.</p>' : '<p class="hint cifra-aviso">Sin tiempo: la rapidez solo desempata.</p>'}
      </section>
    </div>`);
    const campo = app.querySelector("#cifra-input");
    if (campo && !cerrada) campo.addEventListener("keydown", evento => { if (evento.key === "Enter") { evento.preventDefault(); cierraCarta("respuesta"); } });
    if (!cerrada && cifrasConReloj()) arrancaReloj();
  }

  // Salir del duelo de cifras, por la flecha, por «Guardar y salir» o por «Salir sin
  // guardar» del menú de la partida. Tiene su propia salida porque lo que hay guardado es
  // `cifras`, no `game`: la salida general de la partida descartaría la partida local del
  // mismo mazo y dejaría el duelo a medias. Guardar deja la carta abierta como está, y al
  // volver se cierra si ha pasado el margen de gracia (`resumeCifras`).
  function salirDeCifras() {
    CT.UI.confirmExit(cifrasConReloj() ? "La carta que tengas abierta se cerrará: el reloj no se para." : "Tu duelo quedará guardado para seguirlo después.",
      () => { paraReloj(); if (cifras) { guardaCifras(); cifras = null; } duelHome(); }, undefined, undefined,
      { label: "Salir sin guardar", proceed: () => { paraReloj(); cifras = null; guardaCifras(); duelHome(); } });
  }

  // El resultado de una carta: lo que valía, lo que se respondió y lo que suma. Aquí ya
  // se puede enseñar el detalle de la carta, que antes de responder muchas veces lleva la
  // cifra dentro.
  function cifrasRevelado() {
    const { jugada, motivo } = cifras.pendiente;
    const card = cartaCifra();
    const acierto = Cifras.acierto(cifras.mode, card, jugada);
    const banda = Cifras.banda(cifras.mode, card, jugada.respuesta);
    const acabada = cifras.jugadas.length >= cifras.total;
    const suya = cifras.rival ? cifras.rival.jugadas[indiceCifra()] : null;
    const titulo = jugada.salida ? "Carta cerrada" : banda.nombre;
    const explicacion = jugada.salida
      ? "Has salido de la aplicación con la carta abierta, así que esta no cuenta."
      : jugada.respuesta === null
        ? motivo === "tiempo" ? `Se acabaron los ${Math.round(plazoCifras() / 1000)} segundos sin ninguna cifra escrita.` : "No has escrito ninguna cifra."
        : `Tu respuesta: <strong>${escapeHtml(Cifras.formato(cifras.mode, jugada.respuesta))}</strong>${motivo === "tiempo" ? ", con el tiempo agotado." : `, en ${(jugada.ms / 1000).toFixed(1).replace(".", ",")} s.`}`;
    overlay(`<div class="overlay" data-result-card="${acierto ? card.id : ""}"><div class="modal ${acierto ? "success" : "failure"}">
      <div class="result-mark" aria-hidden="true">${acierto ? "✓" : "×"}</div>
      <div class="eyebrow" aria-hidden="true">${escapeHtml(titulo)}</div>
      <h2><span class="solo-lectores">${escapeHtml(titulo)}: </span>${escapeHtml(card.title)}</h2>
      <div class="reveal">${categoryBadge(card)}${CT.Art.button(cifras.mode, card)}<div class="year">${escapeHtml(CT.formatValue(cifras.mode, card))}</div><p>${escapeHtml(card.detail)}</p></div>
      <p>${explicacion}</p>
      <p class="cifra-puntos"><b>${acierto ? "Acierto" : "Sin acierto"}</b></p>
      ${suya ? `<p class="hint">${escapeHtml(cifras.rival.nombre || "Quien te reta")} respondió ${escapeHtml(suya.salida ? "nada: salió de la aplicación" : Cifras.formato(cifras.mode, suya.respuesta))} : ${Cifras.acierto(cifras.mode, card, suya) ? "acierto" : "sin acierto"}.</p>` : ""}
      <button class="btn btn-primary btn-block" data-dialog-focus data-action="cifras-next">${acabada ? "Ver el resultado" : "Siguiente carta"} <span>→</span></button>
    </div></div>`);
  }

  function cifrasNext() {
    if (!cifras?.pendiente) return;
    CT.closeDialog?.();
    if (cifras.jugadas.length >= cifras.total) return cifrasFinish();
    abreCarta();
  }

  // Las dos caras del final, como en el otro duelo: quien lo crea manda el enlace y quien
  // lo acepta ve el cara a cara.
  function cifrasFinish() {
    paraReloj();
    screen = "cifras-end";
    const { mode, seed, total, jugadas, rival } = cifras;
    const modeName = CT.mode(mode).name;
    const plazo = plazoCifras();
    const aciertos = Cifras.aciertos(mode, seed, total, jugadas);
    const mios = { puntos: Cifras.puntosPartida(mode, seed, total, jugadas, plazo), aciertos, tiempo: Cifras.tiempo(jugadas, plazo), jugadas };
    const resultado = rival ? Cifras.compara(mios, rival) : 0;
    const salidas = jugadas.filter(jugada => jugada.salida).length;
    const grupo = cifras.grupo > 2 ? cifras.grupo : 2;
    const previos = grupo > 2 ? [...(cifras.previos || []), ...(rival ? [[rival.nombre || "Jugador", rival.aciertos]] : [])] : [];
    const payload = Cifras.codificar({ mode, seed, total, jugadas, nombre: duelName(), ms: cifras.ms, grupo, previos });
    const gano = !!rival && resultado > 0;
    const logros = CT.Progreso.finishGame({ mode, kind: "duel", hits: aciertos, total, won: gano });
    if (logros.length) CT.Effects.achievement?.();
    const sessionLogros = [...new Map(logros.map(item => [item.id || item.name, item])).values()];

    let icono = "🎯", eyebrow = "Duelo de cifras listo", titular = `<strong>${aciertos}</strong> de ${total} aciertos.`, cuerpo = "", acciones = "";
    if (grupo > 2) ({ icono, eyebrow, titular, cuerpo, acciones } = cierreGrupo({ grupo, previos, mia: aciertos, total, modeName, payload }));
    else if (!rival) {
      lastDuelShare = shareLater(Cifras.invitacion, { modeName, nombre: duelName(), aciertos, total, payload, ms: cifras.ms });
      cuerpo = `<p class="lead centrado">Manda el enlace a quien quieras: recibirá estas mismas ${total} cartas, ${cifras.ms ? `con los mismos ${Math.round(cifras.ms / 1000)} segundos para cada una` : "también sin tiempo"}.</p>`;
      acciones = `<button class="btn btn-primary" data-action="share-duel">Mandar el reto <span>→</span></button>`;
    } else {
      const empate = resultado === 0, porTiempo = !empate && aciertos === rival.aciertos;
      const quien = rival.nombre || "quien te retaba";
      lastDuelShare = shareLater(Cifras.marcador, { modeName, mode, seed, total, rival, mio: mios, ms: plazo });
      icono = empate ? "🤝" : gano ? "🏆" : "🎯";
      eyebrow = empate ? "Empate" : gano ? "Has ganado el duelo" : "Duelo perdido";
      titular = `${aciertos} <span style="opacity:.6">a</span> ${rival.aciertos}`;
      cuerpo = `<p class="lead centrado">${empate ? `Mismos aciertos y mismo tiempo que ${escapeHtml(quien)}.` : porTiempo ? (gano ? `Mismos aciertos, pero has respondido más rápido que ${escapeHtml(quien)}.` : `Mismos aciertos, pero ${escapeHtml(quien)} respondió más rápido.`) : gano ? `Has superado a ${escapeHtml(quien)}.` : `${escapeHtml(quien)} te ha ganado esta vez.`}</p>
        ${cifrasGridMarkup(quien, rival.jugadas, jugadas, mode, cifras.cartas, plazo)}`;
      acciones = `<button class="btn btn-primary" data-action="share-duel">Compartir el resultado</button>`;
    }

    cifras.finished = true;
    guardaCifras();
    cifras = null;
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel">
      <div class="big-icon">${icono}</div><div class="eyebrow">${eyebrow}</div>
      <h1 data-focus tabindex="-1" class="titular-marcador">${titular}</h1>
      ${cuerpo}
      ${salidas ? `<p class="hint">${salidas === 1 ? "Una carta se cerró" : `${salidas} cartas se cerraron`} por salir de la aplicación.</p>` : ""}
      ${logrosMarkup(sessionLogros)}
      <div class="actions actions-centro">${acciones}<button class="btn btn-secondary" data-action="duel-home">Preparar otro duelo</button><button class="btn btn-secondary" data-action="home">Ir al inicio</button></div>
    </div></section></div>`);
  }

  // Verde los aciertos, blanco lo que no llegó a acierto y negro
  // la carta que se cerró por salir de la aplicación.
  function cifrasGridMarkup(quien, suyas, mias, mode, cartas, plazo) {
    const puntosDe = (jugada, i) => Cifras.acierto(mode, cartas[i], jugada);
    const clase = (jugada, i) => jugada.salida ? "out" : puntosDe(jugada, i) ? "ok" : "ko";
    const fila = lista => lista.map((jugada, i) => `<i class="${clase(jugada, i)}" aria-hidden="true"></i>`).join("");
    const cuenta = lista => `${lista.filter(puntosDe).length} de ${lista.length}`;
    return `<div class="duel-grid">
      <div><b>${escapeHtml(quien)}</b><div class="duel-row" role="img" aria-label="${escapeHtml(quien)}: aciertos en ${cuenta(suyas)}">${fila(suyas)}</div></div>
      <div><b>Tú</b><div class="duel-row" role="img" aria-label="Tú: aciertos en ${cuenta(mias)}">${fila(mias)}</div></div>
    </div>`;
  }

  // ── Duelo por enlace: antes de empezar, aceptar y compartir ────────────────────────
  //
  // Un duelo va a reloj desde la primera carta, así que entrar directamente castigaba a
  // quien todavía estaba leyendo de qué iba. Entre elegir la modalidad y jugar hay ahora
  // una pantalla que enseña cómo funciona —con una demostración animada, que se entiende
  // antes que un párrafo— y que no arranca nada hasta que se pulsa.
  let duelPreparado = null;

  function duelReady(modalidad, duel = null, pace = "seguidos") {
    duelPreparado = { modalidad, duel, pace };
    screen = "duelo-listo";
    const cifrasEsta = modalidad === "cifras";
    const enTurnos = pace === "turnos";
    const regla = reglaCifra();
    const rival = duel?.rival || null;
    const plazo = Math.round((duel ? Number(duel.ms) || 0 : CT.Tiempo.chosen("amigos", 15) * 1000) / 1000);
    // El aviso al móvil solo se promete con las notificaciones nativas encendidas
    // (`nativePush` en js/nube/deployment.js); hasta entonces, la jugada del rival se ve en «Tus duelos».
    const avisoRival = CT.Deployment?.pushDisponible?.() === true ? "recibirás un aviso cuando el rival juegue" : "cuando el rival juegue, lo verás en «Tus duelos»";
    // Los enlaces antiguos pueden incluir otra cantidad de cartas.
    const total = duel?.total ?? (cifrasEsta ? Cifras.CARTAS : CT.Duelo.CARTAS);
    const cantidad = total === 1 ? `1 carta de ${escapeHtml(currentMode().name)}.` : `${total} cartas de ${escapeHtml(currentMode().name)}, una detrás de otra.`;
    const reglas = cifrasEsta
      ? [enTurnos ? `${Cifras.CARTAS} cartas de ${escapeHtml(currentMode().name)}: os turnáis, ${Cifras.CARTAS / 2} para cada uno.` : cantidad,
         `En cada una escribes el número. ${escapeHtml(regla.pregunta || "")}`,
         enTurnos ? `Cada uno responde desde su propio móvil: ${avisoRival}.` : `Es un acierto si te quedas cerca. Gana quien más acierte; si empatáis, quien haya respondido más rápido.`]
      : [enTurnos ? `${CT.Duelo.CARTAS} cartas de ${escapeHtml(currentMode().name)}: os turnáis, ${CT.Duelo.CARTAS / 2} para cada uno.` : cantidad,
         `Colocas cada una en el hueco que le toque de la línea.`,
         enTurnos ? `Cada uno juega desde su propio móvil: ${avisoRival}.` : `Gana quien más acierte. No se gastan vidas: se juegan todas.`];
    paint(`<div class="shell">${header("back-menu")}
      <section class="pass-screen"><div class="panel duelo-listo">
        <div class="eyebrow">${enTurnos ? "Por turnos" : "Mismas cartas"}</div>
        <h1 data-focus tabindex="-1" class="duelo-listo-titulo">${cifrasEsta ? "Escribir la cifra" : "Ordenar las cartas"}</h1>
        ${demoMarkup(cifrasEsta)}
        <ul class="duelo-reglas">${reglas.map(linea => `<li>${linea}</li>`).join("")}</ul>
        <p class="solo-intro-rule">${!plazo ? "Sin tiempo: respondes con calma." : enTurnos ? `${plazo} segundos por carta desde que abres tu turno.` : `${plazo} segundos por carta · El reloj no se para: si sales de la aplicación, la carta se ${cifrasEsta ? "cierra" : "da por fallada"}.`}</p>
        ${rival ? `<div class="solo-stats" style="grid-template-columns:1fr"><span><b>${cifrasEsta ? `${rival.aciertos} de ${duel.total}` : `${rival.hits} de ${duel.total}`}</b><small>la marca de ${escapeHtml(rival.nombre || "quien te reta")}</small></span></div>` : ""}
        <button class="btn btn-primary btn-block duelo-jugar" data-action="duel-play">Jugar <span>→</span></button>
      </div></section>
    </div>`);
  }

  // La demostración: no explica con palabras lo que se entiende mirando. Es decorativa
  // —las reglas van escritas justo debajo—, así que se esconde del lector de pantalla, y
  // con movimiento reducido se queda quieta en su último fotograma, que ya se entiende.
  function demoMarkup(cifrasEsta) {
    // La demostración es del mazo que se va a jugar, no de uno cualquiera: enseñar
    // «¿Cuántos habitantes?» antes de un duelo de pesos confundía más que ayudaba. Aun
    // así no usa ninguna carta de verdad —eso sería destripar una de las diez—, sino la
    // pregunta del eje y un ejemplo suyo.
    const regla = reglaCifra();
    const eje = currentAxis();
    if (cifrasEsta) {
      return `<div class="demo demo-cifras" aria-hidden="true">
        <div class="demo-carta"><b>Una carta de ${escapeHtml(currentMode().name)}</b><small>${escapeHtml(regla.pregunta || "")}</small></div>
        <div class="demo-reloj"><i></i></div>
        <div class="demo-campo"><span>${escapeHtml(regla.ejemplo || "")}</span></div>
        <div class="demo-premio">✓</div>
      </div>`;
    }
    return `<div class="demo demo-orden" aria-hidden="true">
      <small class="demo-eje">${escapeHtml(eje.timelineTitle)}</small>
      <div class="demo-linea">
        <span class="demo-hito">◂</span>
        <span class="demo-hueco"></span>
        <span class="demo-hito">▸</span>
      </div>
      <span class="demo-mano">${escapeHtml(eje.hiddenLabel)}</span>
      <div class="demo-premio">✓</div>
    </div>`;
  }

  function duelPlay() {
    if (!duelPreparado) return duelHome();
    const { modalidad, duel, pace, ajustes } = duelPreparado;
    duelPreparado = null;
    pendingDuel = null;
    if (modalidad === "comp") { startCompDuel(duel, ajustes); return; }
    if (pace === "turnos") {
      turnDuelReady.then(() => CT.TurnDuel?.open({ mode: selectedModeKey, kind: modalidad, back: backMenu }));
      return;
    }
    // La partida se crea al pulsar, así que el reloj de la primera carta empieza a
    // contar cuando de verdad se ve la carta y no antes.
    if (modalidad === "cifras") startCifras(duel); else startSolo("duel", duel);
  }

  // La pantalla a la que se llega desde un enlace de duelo. Dice quién reta, con qué
  // mazo y qué marca hay que batir —pero ninguna carta: la gracia es no saber qué sale—.
  // Antes de una competición con las mismas cartas, como antes de un duelo: qué se juega, el plazo
  // y, si llega de un enlace, la marca que hay que batir. No se nombra ningún tema: cada uno se
  // descubre en su cartel. `ajustes` ({ rounds, cards, ms }) solo hacen falta al crearla.
  function compDuelReady(duel = null, ajustes = null) {
    const temas = duel ? duel.temas.length : ajustes.rounds, porTema = duel ? duel.porTema : ajustes.cards;
    const plazo = Math.round((duel ? Number(duel.ms) || 0 : Number(ajustes.ms) || 0) / 1000);
    duelPreparado = { modalidad: "comp", duel, ajustes };
    screen = "comp-duelo-listo";
    const rival = duel?.rival || null, quien = escapeHtml(rival?.nombre || "quien te reta");
    const cartas = n => `${n} ${n === 1 ? "carta" : "cartas"}`;
    const reglas = [
      `${temas} ${temas === 1 ? "tema" : "temas"} al azar de las Grandes colecciones, ${cartas(porTema)} en cada uno${rival ? `: los mismos que ha jugado ${quien}, en el mismo orden` : ""}.`,
      "Cada tema empieza con su cartel. Colocas cada carta en el hueco que le toque de la línea.",
      "Gana quien más acierte en total. No se gastan vidas: se juegan todas."
    ];
    paint(`<div class="shell">${header("back-menu")}
      <section class="pass-screen"><div class="panel duelo-listo">
        <div class="eyebrow">Mismas cartas</div>
        <h1 data-focus tabindex="-1" class="duelo-listo-titulo">Competición</h1>
        <ul class="duelo-reglas">${reglas.map(linea => `<li>${linea}</li>`).join("")}</ul>
        <p class="solo-intro-rule">${!plazo ? "Sin tiempo: colocas con calma." : `${plazo} segundos por carta · El reloj no se para: si sales de la aplicación, la carta se da por fallada.`}</p>
        ${rival ? `<div class="solo-stats" style="grid-template-columns:1fr"><span><b>${rival.hits} de ${duel.total}</b><small>la marca de ${quien}</small></span></div>` : ""}
        <button class="btn btn-primary btn-block duelo-jugar" data-action="duel-play">Jugar <span>→</span></button>
      </div></section>
    </div>`);
  }

  // La invitación a una competición con las mismas cartas: quién reta, cuántos temas y cartas, el
  // plazo y la marca. Ningún tema por su nombre, igual que en el mensaje que la trae.
  function compDuelIntro() {
    const { temas, porTema, total, rival, ms } = pendingDuel;
    const quien = rival.nombre || "Alguien";
    const alias = rival.nombre ? namesAttr([rival.nombre]) : "";
    paint(`<div class="shell">${header("back-menu")}
      <section class="pass-screen"><div class="panel">
        <div class="big-icon">🏆</div>
        <div class="eyebrow">Competición</div>
        <h1 data-focus tabindex="-1" class="titular-marcador"${alias}>${escapeHtml(quien)} te reta</h1>
        <p class="lead centrado"${alias}>${temas.length} ${temas.length === 1 ? "tema" : "temas"} al azar de las Grandes colecciones, ${porTema} ${porTema === 1 ? "carta" : "cartas"} en cada uno: los mismos temas y las mismas cartas que ha jugado ${escapeHtml(quien)}, en el mismo orden.</p>
        ${ms > 0
          ? `<p class="solo-intro-rule">${Math.round(ms / 1000)} segundos por carta · El reloj no se para: si sales de la aplicación, la carta se da por fallada.</p>`
          : `<p class="solo-intro-rule"${alias}>Sin tiempo: se juega sin plazo, como lo jugó ${escapeHtml(quien)}.</p>`}
        <div class="solo-stats" style="grid-template-columns:1fr"><span><b>${rival.hits} de ${total}</b><small>la marca que hay que batir</small></span></div>
        <div class="field" style="margin-top:16px">
          <label for="duel-name">Tu nombre de perfil</label>
          <input id="duel-name" type="text" readonly aria-readonly="true" value="${escapeHtml(duelName())}">
        </div>
        <button class="btn btn-primary btn-block" style="margin-top:12px" data-action="accept-duel">Aceptar el reto <span>→</span></button>
        <button class="btn btn-ghost btn-block" style="margin-top:8px" data-action="home">Ahora no</button>
      </div></section>
    </div>`);
  }

  function duelIntro() {
    screen = "duelo-intro";
    // Sin reto que enseñar (se volvió aquí después de jugarlo), no hay invitación que pintar.
    if (!pendingDuel) { home(); return; }
    if (pendingDuel.competicion) { compDuelIntro(); return; }
    const { mode, total, rival, cifras: esCifras } = pendingDuel;
    // Un enlace anterior al reloj se juega sin él: la marca de enfrente se hizo sin plazo
    // y ponérselo solo a quien lo acepta no compararía las mismas dos partidas.
    const conReloj = pendingDuel.ms > 0;
    const juego = CT.mode(mode);
    const quien = rival.nombre || "Alguien";
    const alias = rival.nombre ? namesAttr([rival.nombre]) : "";
    const previos = (pendingDuel.previos || []).map(([n]) => n);
    paint(`<div class="shell">${header("back-menu")}
      <section class="pass-screen"><div class="panel">
        <div class="big-icon">${esCifras ? "⏱️" : "⚔️"}</div>
        <div class="eyebrow">${esCifras ? "Duelo de cifras" : "Duelo"}</div>
        <h1 data-focus tabindex="-1" class="titular-marcador"${alias}>${escapeHtml(quien)} te reta</h1>
        <p class="lead centrado"${alias}>${escapeHtml(juego.name)} · ${total} cartas, las mismas que ha jugado ${escapeHtml(quien)}${esCifras ? `. En cada una escribes la cifra` : " y en el mismo orden"}.</p>
        ${conReloj
          ? `<p class="solo-intro-rule">${Math.round(pendingDuel.ms / 1000)} segundos por carta · El reloj no se para: si sales de la aplicación, la carta se ${esCifras ? "cierra" : "da por fallada"}.</p>`
          : `<p class="solo-intro-rule"${alias}>Sin tiempo: se juega sin plazo, como lo jugó ${escapeHtml(quien)}.</p>`}
        <div class="solo-stats" style="grid-template-columns:1fr"><span><b>${esCifras ? `${rival.aciertos} de ${total}` : `${rival.hits} de ${total}`}</b><small>la marca que hay que batir</small></span></div>
        ${pendingDuel.grupo > 2 ? `<p class="hint"${namesAttr([...previos, rival.nombre])}>Reto de grupo: sois ${pendingDuel.grupo}. ${previos.length ? "Ya han jugado" : "Ya ha jugado"} ${escapeHtml([...previos, quien].join(", "))}.</p>` : ""}
        <div class="field" style="margin-top:16px">
          <label for="duel-name">Tu nombre de perfil</label>
          <input id="duel-name" type="text" readonly aria-readonly="true" value="${escapeHtml(duelName())}">
        </div>
        <button class="btn btn-primary btn-block" style="margin-top:12px" data-action="accept-duel">Aceptar el reto <span>→</span></button>
        <button class="btn btn-ghost btn-block" style="margin-top:8px" data-action="home">Ahora no</button>
      </div></section>
    </div>`);
  }

  // Un enlace puede llegar cortado al reenviarlo, de una versión con otro mazo, o
  // simplemente mal. Se explica qué ha pasado y se sigue: nunca una excepción ni una
  // pantalla en blanco.
  const DUELO_MOTIVOS = {
    "mazo-distinto": "Este duelo se creó con una versión distinta del mazo, así que las cartas no serían las mismas. Actualizad los dos la aplicación y volved a intentarlo.",
    version: "Este enlace es de una versión más nueva del juego. Actualiza la aplicación para poder jugarlo.",
    mazo: "El enlace menciona un mazo que este juego no tiene.",
    "mazo-cerrado": "Este reto es de un mazo que todavía no es tuyo. Consíguelo y podrás aceptarlo.",
    roto: "El enlace está incompleto o se ha estropeado por el camino. Pide que te lo manden otra vez, entero."
  };

  // Un mazo cerrado no es un enlace estropeado: el reto está perfectamente, lo que falta
  // es el mazo. Por eso lleva su propio título y, si hay precio, la misma salida que la
  // puerta cerrada, que es lo que quien recibe el reto quiere en ese momento.
  function duelInvalido(motivo, modeKey) {
    screen = "duelo-invalido";
    const cerrado = motivo === "mazo-cerrado" && CT.has(modeKey);
    const razon = cerrado ? CT.Cartera.motivo(modeKey) : null;
    paint(`<div class="shell">${header()}
      <section class="pass-screen"><div class="panel">
        <div class="big-icon">${cerrado ? "🔒" : "🔗"}</div>
        <div class="eyebrow">Duelo</div>
        <h1 data-focus tabindex="-1">${cerrado ? "Te falta el mazo" : "Este enlace no vale"}</h1>
        <p class="lead centrado">${cerrado ? `El reto es de ${escapeHtml(CT.mode(modeKey).name)}. ${escapeHtml(razon?.texto || "")}` : DUELO_MOTIVOS[motivo] || DUELO_MOTIVOS.roto}</p>
        ${razon?.precio
          ? `<button class="btn btn-primary btn-block" style="margin-top:14px" data-action="mazo-desbloquear" data-paquete="${razon.paquete}" data-mode="${modeKey}">Desbloquear · ${escapeHtml(razon.precio)}</button>
             <button class="btn btn-ghost btn-block" style="margin-top:8px" data-action="home">Ir al inicio</button>`
          : `<button class="btn btn-primary btn-block" style="margin-top:14px" data-action="home">Ir al inicio</button>`}
      </div></section>
    </div>`);
  }

  // Aceptar el reto: se cambia al mazo del duelo —puede no ser el que tuvieras abierto—
  // y se reparte con su semilla, que es lo que hace que salgan las mismas cartas.
  function acceptDuel() {
    if (!pendingDuel) return home();
    guardaNombreSiLoHay();
    // El reto se conserva hasta pulsar «Jugar»: volver desde la explicación enseña otra vez la
    // invitación, que sin él no tendría qué pintar.
    const duelo = pendingDuel;
    if (duelo.competicion) { compDuelReady(duelo); return; }
    if (duelo.mode !== selectedModeKey) setMode(duelo.mode);
    duelReady(duelo.cifras ? "cifras" : "orden", duelo);
  }

  // Un resumen al estilo Wordle: cuenta el resultado sin revelar ninguna carta, así que
  // se puede compartir sin destriparle el reto a quien todavía no lo ha jugado.
  function shareText(modeName, dia, hits, total, sequence, streak) {
    const grid = sequence.map(ok => (ok ? "🟩" : "⬜")).join("");
    const fecha = dia.split("-").reverse().join("/");
    if (window.ContinuumLanguage?.current === "en") {
      const name = modeName === "Reto rápido" ? "Quick Challenges" : window.ContinuumLanguage.t(modeName);
      const run = streak > 1 ? `\n🔥 ${streak}-day streak` : "";
      return `Continuum · ${name} · Daily Challenge ${fecha}\n📊 ${hits}/${total}${run}\n${grid}`;
    }
    const rachaLinea = streak > 1 ? `\n🔥 racha de ${streak} días` : "";
    return `Continuum · ${modeName} · reto diario ${fecha}\n📊 ${hits}/${total}${rachaLinea}\n${grid}`;
  }

  // Compartir de verdad si el móvil sabe —el menú del sistema, con WhatsApp y demás— y
  // copiar al portapapeles si no. Lo usan el reto diario y el duelo por igual.
  async function compartir(texto, aviso) {
    if (!texto) return;
    if (navigator.share) {
      try { await navigator.share({ text: texto }); return; } catch { /* cancelado, se intenta copiar */ }
    }
    try {
      await navigator.clipboard.writeText(texto);
      showToast(aviso);
    } catch {
      showToast("No se pudo compartir");
    }
  }

  // ── Competición en solitario ───────────────────────────────────────────────────────
  //
  // Una ronda de COMP_SOLO_CARDS cartas por cada modalidad ya establecida, en un orden al azar
  // y sin repetir ninguna, todas con el mismo motor de colocar-una-a-una que el solitario
  // (`solo`, con kind: "comp"). Lo único propio de la competición vive en `comp`: qué
  // temas quedan por jugar y el marcador acumulado de las rondas ya resueltas.
  //
  // La competición se guarda con una clave independiente de las partidas por mazo.
  // Cada tema se juega con las mismas cartas que una ronda en solitario (10). Antes se elegían de 1 a
  // 6; ROUND_CARDS es el valor de entonces, para las competiciones guardadas sin `cardsPerRound`.
  const COMP_SOLO_CARDS = SOLO_ROUND_CARDS;
  const ROUND_CARDS = 5;
  // «Gran mezcla temporal» no es un género propio: combina los demás mazos con eje temporal.
  // Un tema de competición que sea «un poco de todo lo anterior» no aporta nada nuevo a la
  // ronda, así que se excluye de la rotación.
  // La rotación sortea temas, así que solo puede sortear los que el jugador tiene. Se
  // calcula al empezar cada competición y no una vez al cargar: entre una y otra puede
  // haber cambiado lo que tiene abierto.
  const compModes = () => Object.keys(CT.MODES).filter(key => key !== "mixed" && CT.Cartera.tiene(key));
  const COMP_MODES = CT.Cartera.publicados().filter(key => key !== "mixed");
  const TOTAL_TEMAS = COMP_MODES.length;
  let comp = null;
  let previousModeKey = null;

  function soloLabel() {
    if (solo.kind === "practice") return "Práctica";
    if (solo.kind === "daily") return "Reto diario";
    if (solo.kind === "duel") return solo.duelo?.rival ? `Duelo · contra ${escapeHtml(solo.duelo.rival.nombre || "quien te reta")}` : "Duelo · tu tirada";
    // El tema no va aquí: lo lleva su propio rótulo encima del marcador, que es lo que
    // recuerda a qué se está jugando cuando el cartel del principio ya se ha ido.
    if (enCompDuelo()) return `Competición · tema ${comp.totalThemes - comp.queue.length} de ${comp.totalThemes} · ${comp.duelo.rival ? `contra ${escapeHtml(comp.duelo.rival.nombre || "quien te reta")}` : "tu tirada"}`;
    if (solo.kind === "comp") return `Competición · ${CT.Ghost.level(comp.difficulty).name} · tema ${(comp.totalThemes || TOTAL_TEMAS) - comp.queue.length} de ${comp.totalThemes || TOTAL_TEMAS}`;
    if (solo.kind === "marathon") {
      const best = solo.personalBest ?? marathonBest(modeRecords(), solo.difficulty);
      return `Maratón · ${CT.Ghost.level(solo.difficulty).name} · ${solo.hits > best ? "Nueva marca" : "Récord " + best}`;
    }
    return `Ronda · ${CT.Ghost.level(solo.difficulty).name}`;
  }

  const COMP_KEY = "continuum-competition-v1";
  // La competición con las mismas cartas se guarda aparte: empezarla, o aceptar un enlace, no
  // puede pisar una competición en solitario a medias.
  const COMP_DUEL_KEY = "continuum-competition-duel-v1";
  function saveCompetition() {
    if (!comp) return;
    comp.saveVersion = CT.Saves.VERSION;
    comp.previousModeKey = previousModeKey;
    comp.solo = solo?.kind === "comp" ? CT.Saves.prepare(solo, solo.mode) : null;
    CT.Storage.setItem(comp.duelo ? COMP_DUEL_KEY : COMP_KEY, JSON.stringify(comp));
  }
  // Lo que tiene que traer una competición por enlace guardada, además de lo de cualquier
  // competición: su semilla, sus temas en orden, un plazo de los que existen y, si se aceptó
  // un reto, la marca de enfrente.
  function compruebaCompDuelo(saved) {
    const d = saved.duelo;
    if (!d || typeof d.seed !== "string" || !/^[a-z0-9]{1,12}$/.test(d.seed) || !Array.isArray(d.temas) || d.temas.length !== saved.totalThemes || saved.difficulty !== "easy") throw Error("Competición por enlace inválida");
    if (!CT.Tiempo.valido(Number(saved.ms) / 1000)) throw Error("Plazo inválido");
    if (!Number.isInteger(saved.cardsPerRound) || saved.cardsPerRound > CT.Duelo.Competicion.CARTAS) throw Error("Cartas inválidas");
    if (d.rival && (!Number.isInteger(d.rival.hits) || !Array.isArray(d.rival.sequence) || d.rival.sequence.length !== d.temas.length * saved.cardsPerRound)) throw Error("Marca inválida");
    // Los temas jugados, el que está en juego y los que quedan, en el orden del enlace.
    const jugados = [...saved.roundsSummary.map(round => round.mode), ...(saved.solo ? [saved.solo.mode] : []), ...saved.queue];
    if (jugados.join(",") !== d.temas.join(",")) throw Error("Temas fuera de orden");
    if (saved.roundsSummary.some(round => !Array.isArray(round.sequence) || round.sequence.length !== round.total)) throw Error("Cuadrícula inválida");
  }
  function loadCompetition(clave = COMP_KEY) {
    const raw = CT.Storage.getItem(clave);
    if (!raw) return null;
    try {
      const saved = JSON.parse(raw);
      if (saved.saveVersion !== CT.Saves.VERSION || !Array.isArray(saved.queue) || !Array.isArray(saved.roundsSummary) || !CT.has(saved.previousModeKey) || !CT.Ghost.LEVELS[saved.difficulty] || !saved.decks || !saved.queue.every(key => CT.has(key) && Array.isArray(saved.decks[key]))) throw Error("Formato de competición desconocido");
      saved.cardsPerRound ??= ROUND_CARDS;
      if (!Number.isInteger(saved.cardsPerRound) || saved.cardsPerRound<1 || saved.cardsPerRound>COMP_SOLO_CARDS || !Array.isArray(saved.totalFailed) || !Number.isInteger(saved.totalHits) || saved.totalHits < 0 || saved.roundsSummary.some(round => !CT.has(round.mode) || !Number.isInteger(round.hits) || round.hits < 0 || round.hits > saved.cardsPerRound || round.total !== saved.cardsPerRound)) throw Error("Marcador inválido");
      if (saved.solo) CT.Saves.validate(saved.solo, saved.solo.mode);
      const themes = [...saved.queue, ...saved.roundsSummary.map(round => round.mode), ...(saved.solo ? [saved.solo.mode] : [])];
      if (!themes.length || new Set(themes).size !== themes.length || (!saved.finished && !saved.solo && !saved.queue.length)) throw Error("Rondas inválidas");
      if (saved.finished) return null;
      // Cada clave guarda su clase de competición, y no la otra.
      if (clave === COMP_DUEL_KEY) compruebaCompDuelo(saved);
      else if (saved.duelo) throw Error("Competición por enlace en la clave del solitario");
      return saved;
    } catch { CT.Storage.protect(clave); return null; }
  }
  function resumeCompetition(confirmed = false, clave = COMP_KEY) {
    comp = loadCompetition(clave);
    if (!comp) { home(); return; }
    previousModeKey = comp.previousModeKey;
    solo = comp.solo; pendingIndex = null; result = null;
    if (!solo) { compRoundIntro(); return; }
    selectedModeKey = solo.mode;
    if (!confirmed) { compRoundIntro(true); return; }
    cardsById = new Map(solo.savedDeck.map(card => [card.id, card]));
    if (solo.pendingResult) {
      result = { correct: solo.pendingResult.correct, card: cardsById.get(solo.pendingResult.cardId), solo: true };
      soloResult();
    }
    // Con las mismas cartas, el reloj no se para, como en el duelo: una carta que seguía abierta
    // al salir se cierra en vez de estrenar plazo.
    else if (comp.duelo && enDueloConReloj() && solo.cartaEmpezadaEn && Date.now() - solo.cartaEmpezadaEn > CT.Duelo.GRACIA_MS) cierraCartaDuelo("salida");
    else { estrenaPlazoTrasPausa(saveCompetition); soloView(); }
  }

  // La competición con las mismas cartas. Quien la crea sortea los temas entre los mazos que tiene
  // y estrena semilla; quien acepta un enlace juega los temas, la semilla, las cartas y el plazo
  // que trae. Lo demás es la competición en solitario, con las reglas del duelo (`enCompDuelo`).
  function startCompDuel(duel = null, ajustes = null) {
    solo = null;
    previousModeKey = selectedModeKey;
    const C = CT.Duelo.Competicion;
    const temas = duel ? [...duel.temas] : shuffle(compModes()).slice(0, Math.max(1, Math.min(Number(ajustes.rounds) || C.TEMAS, C.TEMAS)));
    const porTema = duel ? duel.porTema : Math.max(1, Math.min(Number(ajustes.cards) || 1, C.CARTAS));
    comp = {
      decks: CT.Saves.clone(Object.fromEntries(temas.map(key => [key, CT.cards(key)]))),
      difficulty: "easy", queue: [...temas], roundsSummary: [], totalHits: 0, totalFailed: [],
      totalThemes: temas.length, cardsPerRound: porTema,
      ms: duel ? Number(duel.ms) || 0 : Number(ajustes.ms) || 0,
      duelo: { seed: duel ? duel.seed : CT.Duelo.crearSemilla(), temas, rival: duel ? duel.rival : null }
    };
    compRoundIntro();
  }
  function startCompetition() {
    if (loadCompetition()) { resumeCompetition(); return; }
    solo = null;
    previousModeKey = selectedModeKey;
    const temas = compModes();
    // «Jugar otra vez» desde el final no tiene los desplegables delante: repite los ajustes de la última.
    const opciones = competitionOptions();
    comp = { decks: CT.Saves.clone(Object.fromEntries(temas.map(key => [key, CT.cards(key)]))), difficulty: competitionDifficulty, queue: shuffle(temas).slice(0, opciones.rounds || temas.length), roundsSummary: [], totalHits: 0, totalFailed: [] };
    comp.totalThemes = comp.queue.length;
    comp.cardsPerRound = COMP_SOLO_CARDS;
    comp.ms = CT.Ghost.level(comp.difficulty).seconds * 1000;
    compRoundIntro();
  }

  // El cartel de cada tema: cada ronda sale al azar, así que antes de jugarla la pantalla
  // no dice nada más que a qué se va a jugar. Nada de dificultad, marcador ni número de
  // cartas —eso ya se ve dentro de la partida—: un cartel, un botón y a jugar. No se
  // retira solo; hace falta tocar «Empezar», igual en el primer tema que en los demás.
  function compRoundIntro(resuming = false) {
    screen = "comp-intro";
    const introMode = resuming ? solo.mode : comp.queue[0];
    selectedModeKey = introMode;
    saveCompetition();
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel pass-card comp-splash">
      <div class="chapter-art" aria-hidden="true">${blockArt(CT.blockOf(introMode).art, true)}</div>
      <div class="chapter-number">Tema ${comp.roundsSummary.length + 1} de ${comp.totalThemes}</div>
      <h2 data-focus tabindex="-1"><span class="comp-splash-lead">${resuming ? "Vas a continuar" : "Vas a jugar a"}</span>${escapeHtml(CT.mode(introMode).name)}</h2>
      <button class="btn btn-block comp-splash-start" data-action="${resuming ? "comp-confirm-resume" : "comp-next-round"}"${comp.duelo ? " data-comp-duelo" : ""}>${resuming ? "Continuar partida" : "Empezar"}</button>
    </div></section></div>`);
  }

  function beginCompRound() {
    const modeKey = comp.queue.shift();
    selectedModeKey = modeKey;
    cardsById = new Map(comp.decks[modeKey].map(card => [card.id, card]));
    const extra = CT.Ghost.level(comp.difficulty).extra;
    const count = comp.cardsPerRound || ROUND_CARDS;
    // Con las mismas cartas reparte la semilla, como en el duelo: cada tema mezcla su mazo con
    // ella, y las dos partes reciben las mismas cartas en el mismo orden.
    const barajado = comp.duelo
      ? CT.Duelo.reparto(modeKey, comp.duelo.seed, count)
      : shuffle(CT.uniqueValueIds(modeKey, comp.decks[modeKey].map(card => card.id))).slice(0, count + 1 + extra * (count - 1));
    const timeline = [barajado.shift()];
    solo = {
      savedDeck: comp.decks[modeKey], kind: "comp", difficulty: comp.difficulty, ghostTurns: comp.difficulty === "hard" ? CT.Ghost.soloSchedule(count) : [], mode: modeKey, timeline, deck: barajado,
      ms: Number(comp.ms) || 0, cartaEmpezadaEn: Number(comp.ms) > 0 ? Date.now() : null,
      current: barajado.shift(), lives: SOLO_LIVES, hits: 0, played: 0,
      total: count, finished: false, failed: []
    };
    pendingIndex = null;
    selectedCardId = null;
    result = null;
    saveCompetition();
    soloView();
  }

  function compRoundFinish() {
    // Con las mismas cartas, la cuadrícula del tema viaja en el enlace y sale en el cara a cara.
    comp.roundsSummary.push({ mode: solo.mode, hits: solo.hits, total: solo.total, ...(comp.duelo ? { sequence: [...(solo.sequence || [])] } : {}) });
    comp.totalHits += solo.hits;
    comp.totalFailed.push(...(solo.failed || []).map(id => ({ id, mode: solo.mode })));
    // Cada ronda es una partida de su propio mazo, y así es como la cuenta el perfil. El
    // logro de la competición entera se apunta al final, en `compFinish`.
    anotaLogros(CT.Progreso.finishGame({ mode: solo.mode, kind: "comp", hits: solo.hits, total: solo.total, difficulty: comp.difficulty }));
    solo = null;
    if (comp.queue.length) compRoundIntro();
    else compFinish();
  }

  function compFinish() {
    if (comp.duelo) return compDuelFinish();
    screen = "comp-end";
    comp.finished = true;
    saveCompetition();
    selectedModeKey = previousModeKey;
    cardsById = new Map(CT.cards(selectedModeKey).map(card => [card.id, card]));
    const totalCards = comp.roundsSummary.reduce((sum,r)=>sum+r.total,0);
    const fallosUnicos = new Set(comp.totalFailed.map(item => item.id)).size;
    const filas = comp.roundsSummary.map(r => `<li><b>${escapeHtml(CT.mode(r.mode).name)}</b><span>${r.hits} de ${r.total}</span></li>`).join("");
    const logros = CT.Progreso.finishCompetition();
    if (logros.length) CT.Effects.achievement?.();
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel">
      <div class="big-icon">🏆</div>
      <div class="eyebrow">Competición terminada</div>
      <h1 data-focus tabindex="-1" class="titular-marcador">${comp.totalHits} de ${totalCards} en total</h1>
      <ul class="comp-summary">${filas}</ul>
      ${logrosMarkup(logros)}
      <div class="actions actions-centro">${fallosUnicos ? `<button class="btn btn-ghost" data-action="review-comp">Ver lo que se falló (${fallosUnicos})</button>` : ""}<button class="btn btn-primary" data-action="start-competition">Jugar otra vez</button><button class="btn btn-secondary" data-action="home">Ir al inicio</button></div>
    </div></section></div>`);
  }

  // El final de una competición con las mismas cartas tiene las dos caras del duelo. Si la has
  // creado tú, no hay todavía con quién compararse: toca mandar el enlace. Si has aceptado un
  // reto, sí hay marcador: en total, que es lo que decide, y tema a tema.
  // Los ajustes de la última, para «Devolver el reto» (otros temas, misma forma).
  let compDuelAjustes = null;
  function compDuelFinish() {
    screen = "comp-end";
    comp.finished = true;
    saveCompetition();
    selectedModeKey = previousModeKey;
    cardsById = new Map(CT.cards(selectedModeKey).map(card => [card.id, card]));
    const d = comp.duelo, porTema = comp.cardsPerRound, temas = d.temas.length, rival = d.rival;
    const total = comp.roundsSummary.reduce((sum, r) => sum + r.total, 0);
    const mio = { hits: comp.totalHits, sequence: comp.roundsSummary.flatMap(r => r.sequence || []) };
    compDuelAjustes = { rounds: temas, cards: porTema, ms: Number(comp.ms) || 0 };
    const gano = !!rival && mio.hits > rival.hits, empate = !!rival && mio.hits === rival.hits;
    // Terminarla cuenta para «Vuelta completa» una vez por enlace y papel; ganar un reto
    // aceptado, además, como duelo ganado.
    const logros = CT.Progreso.finishCompetition({ clave: `enlace:${d.seed}:${rival ? "acepta" : "crea"}`, won: gano });
    if (logros.length) CT.Effects.achievement?.();
    const fallosUnicos = new Set(comp.totalFailed.map(item => item.id)).size;
    const quien = rival?.nombre || "quien te retaba";
    const suyos = i => rival.sequence.slice(i * porTema, (i + 1) * porTema).filter(Boolean).length;
    const filas = comp.roundsSummary.map((r, i) => `<li><b>${escapeHtml(CT.mode(r.mode).name)}</b><span>${rival ? `Tú ${r.hits} · ${escapeHtml(quien)} ${suyos(i)}` : `${r.hits} de ${r.total}`}</span></li>`).join("");
    let cara;
    if (!rival) {
      const payload = CT.Duelo.Competicion.codificar({ temas: d.temas, seed: d.seed, porTema, sequence: mio.sequence, nombre: duelName(), decks: comp.decks, ms: comp.ms });
      lastDuelShare = shareLater(CT.Duelo.Competicion.invitacion, { nombre: duelName(), temas, hits: mio.hits, total, payload, ms: comp.ms });
      cara = {
        icono: "🎯", eyebrow: "Competición lista", titular: `${mio.hits} de ${total}`,
        cuerpo: `<p class="lead centrado">Manda el enlace a quien quieras: jugará estos mismos ${temas} temas, con las mismas cartas y en el mismo orden, y al terminar verá el cara a cara. Vale para todo el grupo: cada uno se compara contigo.</p>`,
        acciones: `<button class="btn btn-primary" data-action="share-duel">Mandar el reto <span>→</span></button>`
      };
    } else {
      lastDuelShare = shareLater(CT.Duelo.Competicion.marcador, { temas, porTema, rival, mio });
      cara = {
        icono: empate ? "🤝" : gano ? "🏆" : "🎯",
        eyebrow: empate ? "Empate" : gano ? "Has ganado la competición" : "Competición perdida",
        titular: `${mio.hits} <span style="opacity:.6">a</span> ${rival.hits}`,
        cuerpo: `<p class="lead centrado">${empate ? `Habéis acertado lo mismo que ${escapeHtml(quien)}.` : gano ? `Has superado a ${escapeHtml(quien)}.` : `${escapeHtml(quien)} te ha ganado esta vez.`}</p>`,
        acciones: `<button class="btn btn-primary" data-action="share-duel">Compartir el resultado</button>`
      };
    }
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel">
      <div class="big-icon">${cara.icono}</div>
      <div class="eyebrow">${cara.eyebrow}</div>
      <h1 data-focus tabindex="-1" class="titular-marcador">${cara.titular}</h1>
      ${cara.cuerpo}
      <ul class="comp-summary">${filas}</ul>
      ${rival ? duelGridMarkup(quien, rival.sequence, mio.sequence) : ""}
      ${logrosMarkup(logros)}
      <div class="actions actions-centro">${cara.acciones}${fallosUnicos ? `<button class="btn btn-ghost" data-action="review-comp">Ver lo que se falló (${fallosUnicos})</button>` : ""}<button class="btn btn-secondary" data-action="comp-friends-open">Preparar otra competición</button><button class="btn btn-secondary" data-action="home">Ir al inicio</button></div>
    </div></section></div>`);
  }


  // ── Guía, salidas de la partida y logros ───────────────────────────────────────────
  // La guía explica la forma de jugar que se tiene delante. Con una partida en marcha la
  // dice ella; sin partida empezada la dice la pantalla, porque abrir la guía desde el
  // menú del solitario y leer las reglas de una partida entre varios no ayuda a nadie.
  function rules() {
    const returnTo = screen;
    const enSolitario = ["solo-home", "duel-home", "solo", "solo-end", "cifras", "cifras-end", "duelo-intro", "duelo-listo", "comp-duelo-listo", "daily-intro", "comp-intro", "comp-end"].includes(screen);
    const enGrupo = ["setup", "pass", "pulse-pass", "game", "winner", "final-local", "tournament-intro", "timeline-review"].includes(screen);
    const entreMoviles = ["duelos", "friends-join", "competition-friends"].includes(screen);
    const context = enSolitario ? (comp || screen === "comp-duelo-listo" || (screen === "duelo-intro" && pendingDuel?.competicion) ? "competition" : "solo") : enGrupo ? "local" : entreMoviles ? "online" : "general";
    const modeKey = screen === 'solo' ? solo.mode : CT.UI.isPlaying(screen) ? (game?.mode || selectedModeKey) : selectedModeKey;
    overlay(`<div class="overlay" data-overlay="rules"><div class="modal rules"><div class="guide-tools"><button type="button" class="icon-btn guide-close" data-action="close-rules" aria-label="Cerrar guía">×</button></div><div class="guide-content">${CT.guideMarkup(modeKey, context, { pulse: !!game?.pulse, ghost: game ? !!game.ghost : true })}</div><button class="btn btn-primary btn-block" data-action="close-rules" data-return="${returnTo}">Volver</button></div></div>`, true);
  }

  function returnFromPlay() {
    // «Guardar y salir»: lo jugado hasta aquí ya cuenta en el perfil.
    if (screen === 'solo') vuelcaCartas(solo); else vuelcaCartas(game);
    // Salir por el menú es una pausa pedida: la carta o el turno estrenan plazo al volver.
    // El duelo por enlace no se pausa, porque su reloj no se para nunca (lo avisa requestPlayExit).
    // La competición con las mismas cartas tampoco: juega con las reglas del duelo.
    if (screen === 'solo' && solo && solo.kind !== 'duel' && !enCompDuelo() && !solo.pendingResult) solo.cartaEmpezadaEn = null;
    if (screen !== 'solo' && game) delete game.turnClock;
    if ((screen === 'solo' && solo?.kind === 'comp') || screen === 'comp-intro') {
      const eraDuelo = !!comp?.duelo;
      saveCompetition(); solo = null; comp = null;
      if (eraDuelo) competitionFriends(); else competitionMenu();
      return;
    }
    if (solo && screen === 'solo') saveSolo();
    else if (game) saveGame();
    result = null; selectedCardId = null; pendingIndex = null;
    if (screen !== 'solo' && game?.tournament) { competitionMenu(); return; }
    if (soloSlot === 'daily' && screen === 'solo') { solo = null; soloSlot = 'mode'; home(); return; }
    if (playReturn === 'setup') setup();
    else if (playReturn === 'duel-home' || solo?.kind === 'duel') duelHome();
    else if (playReturn === 'solo-home' || screen === 'solo') soloHome();
    else if (playReturn === 'duelo-intro') duelIntro();
    else jugarView();
  }
  // Salir sin guardar de una competición: se borra la competición en curso (todas sus rondas)
  // y se restaura la modalidad de antes de empezar. Las rondas ya terminadas siguen contando en
  // el perfil, porque se anotaron al acabar cada una.
  function discardCompetition() {
    const eraDuelo = !!comp?.duelo;
    CT.Storage.removeItem(eraDuelo ? COMP_DUEL_KEY : COMP_KEY);
    if (comp && previousModeKey) { selectedModeKey = previousModeKey; cardsById = new Map(CT.cards(selectedModeKey).map(card => [card.id, card])); }
    solo = null; comp = null; result = null; pendingIndex = null; selectedCardId = null;
    if (eraDuelo) competitionFriends(); else competitionMenu();
  }
  function discardMultiCompetition() {
    CT.Storage.removeItem(MULTI_COMP_KEY);
    game = null; pendingTournament = null; result = null; pendingIndex = null; selectedCardId = null;
    competitionMenu();
  }
  // La misma salida sin guardar que ya ofrece el menú de la partida (los tres puntos),
  // pero también aquí, en la flecha de volver: es la salida que de verdad se usa más a
  // menudo, así que no debería hacer falta abrir otro menú para encontrarla.
  function requestPlayExit() {
    if (screen === "solo" && solo?.kind === "practice") {
      CT.UI.confirmExit("La práctica no afecta a tus marcas ni al álbum.", () => {
        solo = null; result = null; pendingIndex = null; selectedCardId = null; home();
      }, "¿Salir de la práctica?", "Ir al inicio");
      return;
    }
    if (screen === "cifras") { salirDeCifras(); return; }
    // El reto diario es un solo intento: no se puede descartar para volver a empezarlo.
    const discard = screen === 'solo' && solo?.kind === 'daily'
      ? null
      : screen === 'solo' && solo && solo.kind !== 'comp'
      ? { label: 'Salir sin guardar', proceed: abandonSolo }
      : (screen === 'solo' && solo?.kind === 'comp') || screen === 'comp-intro'
        ? { label: 'Salir sin guardar', proceed: discardCompetition }
        : game && game.tournament
          ? { label: 'Salir sin guardar', proceed: discardMultiCompetition }
          : game
            ? { label: 'Salir sin guardar', proceed: () => { game = null; saveGame(); home(); } }
            : null;
    const cartaDeDuelo = screen === 'solo' && (solo?.kind === 'duel' || enCompDuelo()) && enDueloConReloj() && solo.cartaEmpezadaEn && !solo.pendingResult;
    CT.UI.confirmExit(cartaDeDuelo
      ? `${enCompDuelo() ? 'Tu competición quedará guardada' : 'Tu duelo quedará guardado'}, pero su reloj no se para: la carta que tienes delante contará como fallada.`
      : screen === 'solo' && discard ? 'Con «Guardar y salir» tu partida quedará guardada. Si la descartas, conservarás tus láminas.'
      : 'Tu partida quedará guardada para continuar después.', returnFromPlay, undefined, undefined, discard);
  }
  function uiBack() {
    if (["quick-game","quick-lobby"].includes(screen)) { app.querySelector('[data-quick="exit"]')?.click(); return; }
    // La espera y el error de conexión los pinta este archivo: online.js puede no haber cargado.
    if (app.dataset.screen?.startsWith('online-') && !TRANSIENT_SCREENS.includes(app.dataset.screen)) { CT.onlineNavigate?.('back'); return; }
    if (CT.UI.isPlaying(screen)) { requestPlayExit(); return; }
    backMenu();
  }
  // El menú ⋯ de una partida es el mismo en Grandes colecciones y en Retos rápidos (quick-challenges.js, `menu`):
  // de qué parte del juego es, la regla en una línea, «Seguir jugando», Guía y Ajustes en una fila,
  // «Guardar y salir» y, aparte, «Salir sin guardar». El zoom de las cartas lo añade immersion.js debajo de la regla.
  function menuPartida({ regla, guardar, descartar }) {
    const [izquierda, derecha] = CT.axis(selectedModeKey).ends || ["Antes", "Después"];
    overlay(`<div class="overlay"><div class="modal room-menu"><div class="eyebrow">Grandes colecciones</div><h2>Opciones de la partida</h2>
      <p class="hint">De ${escapeHtml(izquierda.toLowerCase())} a ${escapeHtml(derecha.toLowerCase())}.${regla ? ` ${regla}` : ""}</p>
      <div class="actions actions-columna"><button class="btn btn-primary" data-action="close-menu">Seguir jugando</button>
        <div class="actions-par"><button class="btn btn-secondary" data-action="rules">Guía</button>${CT.settingsButton()}</div>
        <button class="btn btn-secondary" data-action="${guardar}">Guardar y salir</button></div>
      <div class="actions actions-columna">${descartar ? `<button class="btn btn-ghost exit-discard" data-action="${descartar}">Salir sin guardar</button>` : ""}</div>
    </div></div>`, true);
  }
  function soloOptions() {
    if (solo?.kind === "practice") { requestPlayExit(); return; }
    // En la competición, salir sin guardar borra el progreso de todas las rondas, no solo
    // del intento actual (`abandon-solo` lo pregunta con su propio mensaje).
    const vidas = solo && !sinVidas() && Number.isFinite(solo.lives) ? solo.lives : null;
    menuPartida({
      regla: solo?.kind === "duel" ? "Se juegan todas las cartas: gana quien más acierte." : vidas !== null ? `Cada fallo cuesta una vida: ${vidas === 1 ? "te queda 1" : `te quedan ${vidas}`}.` : "",
      // El reto diario es un solo intento: sin «Salir sin guardar», que dejaría empezarlo de nuevo.
      guardar: "solo-menu", descartar: solo && solo.kind !== "daily" ? "abandon-solo" : ""
    });
  }

  // Salir sin guardar: se descarta el intento entero, no cuenta para las estadísticas ni
  // para la racha del reto diario, y no deja nada a medias para continuar después.
  function abandonSolo() {
    const eraDuelo = solo?.kind === "duel";
    solo = null;
    saveSolo();
    soloFailedForReview = [];
    result = null;
    pendingIndex = null;
    selectedCardId = null;
    if (soloSlot === "daily") { soloSlot = "mode"; home(); } else if (eraDuelo) duelHome(); else soloHome();
  }
  function gameMenu() {
    menuPartida({ regla: "", guardar: "ui-back", descartar: "abandon" });
  }

  const showToast = message => CT.toast(message);

  // Un logro puede caer a mitad de partida, y ahí no hay pantalla donde ponerlo: se avisa
  // y se sigue jugando. En una pantalla de fin, en cambio, hay sitio para enseñarlo
  // entero, así que ahí se usa `logrosMarkup` en vez de esto.
  // Las láminas de solitario se descubren al acertar. El resto (aciertos, puntos débiles y logros que
  // traigan) se apunta en la propia partida y pasa al perfil al terminarla o al «Guardar y
  // salir». «Salir sin guardar» la descarta entera, con todo lo apuntado: no cuenta nada.
  function anotaCarta(partida, evento) {
    if (!partida) return;
    (partida.pendientes = partida.pendientes || []).push(evento);
  }
  function vuelcaCartas(partida) {
    const eventos = partida?.pendientes || [];
    if (!eventos.length) return;
    partida.pendientes = [];
    for (const evento of eventos) anotaLogros(CT.Progreso.record(evento));
  }
  function anotaLogros(nuevos) {
    if (!nuevos || !nuevos.length) return;
    if (solo) { solo.earnedAchievements = [...(solo.earnedAchievements || []), ...nuevos]; }
    else if (game) { game.earnedAchievements = [...(game.earnedAchievements || []), ...nuevos]; }
    CT.Effects.achievement?.();
    showToast(nuevos.length === 1 ? `Logro: ${nuevos[0].name}` : `${nuevos.length} logros nuevos`);
    announce(nuevos.map(item => `Logro desbloqueado: ${item.name}.`).join(" "));
  }

  function finalMetrics(score,scoreLabel,best,bestLabel,newPlates,achievements) {
    return `<div class="final-metrics"><div class="final-score"><strong>${escapeHtml(score)}</strong><span>${escapeHtml(scoreLabel)}</span></div><div class="final-stat"><small>${escapeHtml(bestLabel)}</small><b>${escapeHtml(best)}</b></div><div class="final-stat"><small>Láminas nuevas</small><b>${Number(newPlates)||0}</b></div><div class="final-stat"><small>Logros</small><b>${Number(achievements)||0}</b></div></div>`;
  }

  function logrosMarkup(nuevos) {
    if (!nuevos || !nuevos.length) return "";
    return `<div class="logros-nuevos" role="status">
      <div class="eyebrow">${nuevos.length === 1 ? "Logro nuevo" : `${nuevos.length} logros nuevos`}</div>
      ${nuevos.map(item => `<div class="logro-chip"><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.desc)}</small></div>`).join("")}
    </div>`;
  }

  // ── Partidas en varios móviles ─────────────────────────────────────────────────────
  // A diferencia de `online.js`, no hace falta un `import()` dinámico: no descarga nada
  // de fuera (ni Firebase ni ninguna CDN), así que se carga siempre con el resto de la
  // aplicación, igual que `duelo.js`. `launchLocalMultiplayer` solo entrega el control.
  function launchLocalMultiplayer() {
    const fromFriends = ['online', 'wifi'].includes(sessionStorage.getItem('continuum-entry-route'));
    CT.LocalMultiplayer.open({ modeKey: selectedModeKey, createOnly: fromFriends, onBack: fromFriends ? duelHome : jugarView });
  }

  CT.launchPublicMatch = () => launchPublicMatch();
  // El tablón de mesas (como en Risk): abrir una mesa con su configuración
  // ({create:true, mode, capacity, seconds}) o entrar en una concreta ({code}).
  CT.openPublicTable = table => launchPublicMatch(table);
  async function launchPublicMatch(table = null) {
    screen = "online-loading";
    const [title, text] = table?.create ? ["Abriendo tu mesa", "Aparecerá en la lista de mesas abiertas."]
      : table?.code ? ["Entrando en la mesa", "Ocupando tu plaza…"] : ["Buscando partida", "Buscando una mesa pública compatible…"];
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel"><div class="spinner"></div><h2 data-focus tabindex="-1">${title}</h2><p>${text}</p></div></section></div>`);
    try {
      const matchmaking = await import("../online/public-matchmaking-online.js");
      if (table) {
        let timer;
        const pending = table.create
          ? matchmaking.createTable(table.mode, table.capacity, table.seconds, table.handSize).then(code => ({ code, mode: table.mode }))
          : matchmaking.joinTable(table.code).then(mode => ({ code: table.code, mode }));
        // Si se agota la espera pero la búsqueda termina después, la plaza que se ocupó tarde se libera.
        const { code, mode } = await Promise.race([pending, new Promise((_, reject) => { timer = setTimeout(() => { reject(Error("MATCH_TIMEOUT")); pending.then(late => matchmaking.abandonSeat(late.code), () => {}); }, 30000); })]).finally(() => clearTimeout(timer));
        const online = await import("../online/online.js");
        await online.openOnlineMode({ roomCode: code, modeKey: mode, onBack: () => CT.ModeHubs ? CT.ModeHubs.open("hub-online") : home() });
        return;
      }
      const intent=sessionStorage.getItem('continuum-public-kind');
      const capacity=Number(sessionStorage.getItem('continuum-public-capacity') ?? 4);
      let preferred=[];
      try{preferred=JSON.parse(sessionStorage.getItem('continuum-public-topics')||'[]');}catch{}
      const available=Object.keys(CT.MODES).filter(mode=>mode!=='mixed' && (!CT.Cartera?.tiene || CT.Cartera.tiene(mode)));
      const pool=intent==='collections-vote' && preferred.length ? preferred.filter(mode=>available.includes(mode))
        : intent ? available : [selectedModeKey];
      // Sin límite, una conexión colgada dejaba el spinner para siempre.
      let timer;
      const search=matchmaking.findAcrossModes(pool.length?pool:[selectedModeKey],capacity);
      const found=await Promise.race([
        search,
        // Si se agota la espera pero la búsqueda termina después, la plaza que se ocupó tarde se libera.
        new Promise((_,reject)=>{timer=setTimeout(()=>{reject(Error('MATCH_TIMEOUT'));search.then(late=>matchmaking.abandonSeat(late.code),()=>{});},30000);})
      ]).finally(()=>clearTimeout(timer));
      const {code,mode}=found;
      const online = await import("../online/online.js");
      // Al salir de una mesa pública se vuelve a «Jugar online», no al menú de un mazo.
      await online.openOnlineMode({ roomCode: code, modeKey: mode, onBack: () => CT.ModeHubs ? CT.ModeHubs.open("hub-online") : home() });
    } catch (error) {
      console.error("PUBLIC_MATCH_ERROR", error?.code || "", error?.message || error);
      screen = "public-match-error";
      const detail = table?.code && (error?.code === "permission-denied" || /TABLE_(FULL|GONE)/.test(error?.message || ""))
        ? "Esa mesa ya está completa o ha empezado. Elige otra en la lista o crea la tuya."
        : error?.code === "permission-denied"
        ? "No se pudo crear la mesa pública. Inténtalo de nuevo en unos segundos."
        : error?.message === "AUTH_NOT_READY"
          ? "Tu perfil todavía no está preparado."
        : error?.message === "MATCH_TIMEOUT"
          ? "La conexión con el servidor tarda demasiado. Comprueba tu internet e inténtalo de nuevo."
          : "No se pudo crear ni encontrar una mesa pública.";
      paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel"><div class="big-icon">☁️</div><h2 data-focus tabindex="-1">No se pudo preparar la partida</h2><p class="lead centrado">${detail}</p>${table ? '<button class="btn btn-primary btn-block" data-action="online-hub">Ver mesas abiertas</button>' : '<button class="btn btn-primary btn-block" data-action="public-match">Buscar otra vez</button>'}<button class="btn btn-ghost btn-block" data-action="public-match-back">Volver</button></div></section></div>`);
    }
  }

  // «Reintentar conexión» repite el último intento tal cual: con su código de invitación o su competición.
  let lastOnlineLaunch = [];
  async function launchOnline(roomCode = "", competition = null, { createOnly = false } = {}) {
    lastOnlineLaunch = [roomCode, competition, { createOnly }];
    screen = "online-loading";
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel"><div class="spinner"></div><h2 data-focus tabindex="-1">Conectando la sala</h2><p>Preparando la sala…</p></div></section></div>`);
    try {
      const online = await import("../online/online.js");
      await online.openOnlineMode({ roomCode, modeKey: selectedModeKey, competition, createOnly, onBack: backMenu });
    } catch (error) {
      console.error(error);
      screen = "online-error";
      paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel"><div class="big-icon">☁️</div><h2 data-focus tabindex="-1">No se pudo conectar</h2><p class="lead centrado">Comprueba la conexión a internet y vuelve a intentarlo. No se ha borrado ninguna partida guardada.</p><button class="btn btn-primary btn-block" data-action="retry-online">Reintentar conexión</button><button class="btn btn-ghost btn-block" data-action="home">Ir al inicio</button></div></section></div>`);
    }
  }

  // ── Eventos: el repartidor de acciones ─────────────────────────────────────────────
  // Colocar es la única acción cuyo resultado no se ve en ningún titular: hay que decirlo.
  function anunciaHueco(index, cartas) {
    announce(`Hueco ${index + 1} de ${cartas + 1} elegido. Confirma o elige otro.`);
  }

  app.addEventListener("change", event => {
    if (event.target.id === "enc-mode-select") { openEnciclopedia(event.target.value, { returnTo: encReturn }); return; }
    // Cambiar de modalidad no repinta: repintar cerraría el desplegable que se acaba de
    // abrir para llegar hasta aquí. Se enseña un bloque y se esconde el otro.
    if (event.target.name === "comp-pace") {
      CT.Storage.setItem(COMP_PACE_KEY, event.target.value);
      const ritmo = compPace();
      app.querySelectorAll("[data-comp-net-field]").forEach(campo => { campo.hidden = ritmo !== "directo"; });
      app.querySelectorAll("[data-comp-turn-field]").forEach(campo => { campo.hidden = ritmo !== "turnos"; });
      const empezar = app.querySelector("[data-comp-start]");
      if (empezar) empezar.textContent = compStartLabel(ritmo);
      // «Todos los temas» solo cabe en directo: por turnos y con las mismas cartas hay un tope de temas.
      const todos = app.querySelector("[data-comp-all]"), select = document.getElementById("competition-length");
      const cabe = ritmo === "directo";
      if (todos) { todos.hidden = todos.disabled = !cabe; if (!cabe && select?.value === todos.value) select.value = String(COMP_TURN_THEMES); }
      // Y las cartas por persona, al tope que deja el número de temas.
      compSyncCards();
      const lead = app.querySelector("[data-comp-lead]");
      if (lead) lead.textContent = compLead(ritmo);
      app.querySelectorAll(".segmented-option").forEach(opcion => opcion.classList.toggle("is-on", opcion.querySelector("input").checked));
      return;
    }
    if (event.target.id === "competition-length" && screen === "competition-menu") {
      app.querySelector("[data-comp-limit]").textContent = compLimit(event.target.value);
      return;
    }
    // Competición con amigos: con más temas caben menos cartas por persona si se juega por turnos.
    if (event.target.id === "competition-length" && screen === "competition-friends") { compSyncCards(); return; }
    if (event.target.id === "duel-group") { CT.Storage.setItem(DUEL_GROUP_KEY, event.target.value); return; }
    if (event.target.name === "duel-pace" || event.target.name === "live-net") {
      const value = event.target.value;
      if (event.target.name === "duel-pace") CT.Storage.setItem(DUEL_PACE_KEY, value);
      else CT.Storage.setItem(LIVE_NET_KEY, value);
      const selectedPace = event.target.name === "duel-pace" ? value : duelPace();
      app.querySelectorAll("[data-duel-block]").forEach(bloque => { bloque.hidden = bloque.dataset.duelBlock !== duelBlockKey(selectedPace); });
      app.querySelectorAll("[data-duel-pre]").forEach(bloque => { bloque.hidden = selectedPace !== "directo"; });
      app.querySelectorAll("[data-duel-group]").forEach(campo => { campo.hidden = !groupShown(selectedPace); });
      // La pastilla elegida se marca en el propio elemento: el `:has()` del CSS lo haría
      // solo, pero no todos los navegadores en los que se juega esto lo soportan.
      app.querySelectorAll(".segmented-option").forEach(opcion => {
        opcion.classList.toggle("is-on", opcion.querySelector("input").checked);
      });
      return;
    }
    if (event.target.matches?.('input[name="competition-difficulty"], input[name="solo-difficulty"]')) {
      event.target.closest(".difficulty-grid").querySelectorAll(".difficulty-card").forEach(card => card.classList.toggle("is-on", card.querySelector("input").checked));
    }
    if (event.target.name === "competition-difficulty") {
      const elegida = event.target.value;
      if (!CT.Ghost.LEVELS[elegida]) return;
      competitionDifficulty = elegida;
      CT.Storage.setItem("continuum-competition-difficulty-v1", elegida);
      return;
    }
    if (event.target.name !== "solo-difficulty") return;
    const key = event.target.value;
    if (!CT.Ghost.LEVELS[key]) return;
    selectedDifficulty = key;
    CT.Storage.setItem("continuum-difficulty-v1", key);
    const record = app.querySelector("[data-level-record]");
    const records = modeRecords();
    if (record) record.textContent = textoRondaRecord(records, key);
    const maraton = app.querySelector("[data-marathon-record]");
    if (maraton) maraton.textContent = textoMaratonRecord(records, key);
  });

  app.addEventListener("toggle", event => {
    const deck = event.target;
    if (screen !== "enciclopedia" || !encIsCatalog(encMode) || !deck.matches?.("[data-enc-deck]") || !deck.open || deck.dataset.loaded) return;
    deck.querySelector(".enc-deck-cards").innerHTML = CT.Enciclopedia.resultsMarkup(deck.dataset.encDeck, CT.Enciclopedia.filterCards(deck.dataset.encDeck, { query: encQuery, lock: encLock }), { compact: true });
    deck.dataset.loaded = "true";
  }, true);

  app.addEventListener("input", event => {
      if (event.target.closest("#players")) { syncStarterOptions(); renderRecentPlayers(); }
    else if (event.target.id === "enc-search-input") {
      // Se actualiza solo el resultado, sin repintar la pantalla entera: repintarla
      // destruiría el campo justo mientras se escribe en él.
      encQuery = event.target.value;
      const browse = app.querySelector('[data-enc-browse-hint]');
      if (browse) browse.hidden = !!encQuery.trim();
      const matches = encMatches();
      document.getElementById("enc-results").innerHTML = matches.html;
      document.getElementById("enc-count").textContent = encCountText(encMode, matches.count);
    }
  });

  document.addEventListener('continuum:language', () => {
    const search = document.getElementById('enc-search-input');
    if (!search || screen !== 'enciclopedia') return;
    const open = new Set([...app.querySelectorAll('[data-enc-deck][open]')].map(deck => deck.dataset.encDeck));
    search.dispatchEvent(new Event('input', { bubbles: true }));
    for (const deck of app.querySelectorAll('[data-enc-deck]')) {
      if (open.has(deck.dataset.encDeck)) deck.open = true;
    }
  });

  document.addEventListener("contextmenu", event => {
    if (event.target.closest(".hand-card, .timeline-card, .card-visual, .animal-card-art")) event.preventDefault();
  });
  // Al arrastrar texto seleccionado, el origen es el nodo de texto, que no tiene `closest`: sin esto, la
  // excepción abría la pantalla de fallo.
  document.addEventListener("dragstart", event => {
    const origen = event.target instanceof Element ? event.target : event.target?.parentElement;
    if (origen?.closest(".hand-card, .timeline-card, .card-visual, .animal-card-art")) event.preventDefault();
  });

  app.addEventListener("click", event => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    if (target.dataset.action === "enc-card" && event.target.closest("a")) return;
    const action = target.dataset.action;
    // La tarjeta gira antes de navegar. Con movimiento reducido (o sin forma de
    // saberlo) no hay giro que esperar: se navega en el acto, sin aplazar el clic.
    const sinMovimiento = !window.matchMedia || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!sinMovimiento && screen === "home" && target.matches(".home-door") &&
        ["daily-start", "jugar", "perfil"].includes(action) &&
        target.dataset.homeTransition !== "done") {
      event.preventDefault();
      target.classList.add("home-door-leaving");
      const delay = 240;
      window.setTimeout(() => {
        app.classList.add("home-transition-enter");
        target.dataset.homeTransition = "done";
        target.click();
        delete target.dataset.homeTransition;
        window.setTimeout(() => app.classList.remove("home-transition-enter"), 520);
      }, delay);
      return;
    }
    if (app.dataset.screen?.startsWith('online-') && ['home-top', 'jugar', 'home-encyclopedia', 'perfil', 'rules'].includes(action)) {
      CT.onlineNavigate?.(action); return;
    }
    if (action === 'quick-challenges') quickChallenges();
    else if (action === 'ui-back') uiBack();
    else if (action === 'solo-options') soloOptions();
    else if (action === "retry-online") launchOnline(...lastOnlineLaunch);
    else if (action === "home") { sessionStorage.removeItem('continuum-entry-route'); home(); }
    else if (action === "back-menu") backMenu();
    else if (action === "home-top") { homeDestination = "home"; home(); window.scrollTo({ top: 0, behavior: "instant" }); }
    // La enciclopedia se abre desde el Atlas, y al cerrarla se vuelve a él.
    else if (action === "home-encyclopedia") openEnciclopedia("all", { returnTo: screen === "perfil" ? "perfil" : "home" });
    else if (action === "collection-back") backMenu();
    else if (action === "jugar") {
      const entry = sessionStorage.getItem('continuum-entry-route');
      jugarSection = entry ? 'collections' : null; collectionOpen = false; collectionDetails = false; collectionIndexExpanded = !!jugarSection; jugarView();
      window.scrollTo(0, 0);
    }
    else if (action === "duels-open") openPendingDuels();
    else if (action === "duels-list") duelsView();
    else if (action === "quick-history") CT.Quick?.stats?.();
    else if (action === "share-daily-home") shareDailyFromHome();
    else if (action === "set-mode") openMode(target.dataset.mode);
    else if (action === "mazo-desbloquear") tiendaSimulada(target.dataset.paquete, target.dataset.mode);
    else if (action === "compra-simular") {
      const modeKey = target.dataset.mode;
      const comprado = CT.Cartera.compraSimulada(target.dataset.paquete);
      CT.closeDialog();
      if (!comprado) return showToast("No se pudo simular la compra");
      showToast("Compra simulada: ya es tuyo");
      if (CT.has(modeKey)) openMode(modeKey); else home();
    }
    // Una colección de un solo mazo (Gran mezcla temporal) lo abre directamente. Si el mazo está
    // cerrado se despliega como las demás, para que se vean su candado y su precio.
    else if (action === "set-block" && CT.hasBlock(target.dataset.block) && CT.block(target.dataset.block).games.length === 1 && CT.Cartera.tiene(CT.block(target.dataset.block).games[0])) {
      selectedBlockKey = target.dataset.block;
      openMode(CT.block(target.dataset.block).games[0]);
    }
    else if (action === "set-block") {
      const open = !(collectionOpen && target.dataset.block === selectedBlockKey);
      setBlock(target.dataset.block);
      collectionIndexExpanded = true;
      jugarSection = "collections";
      homeDestination = "collection";
      collectionOpen = open;
      collectionDetails = open;
      // Cerrar una colección suena a plegar; abrirla se despliega (y suena) más abajo.
      if (!open) CT.Effects?.transition?.('fold');
      app.querySelectorAll("#deck-collection .collection-entry").forEach(entry => {
        const button = entry.querySelector(".gallery-panel");
        const active = open && button.dataset.block === selectedBlockKey;
        const drawer = entry.querySelector(".collection-drawer");
        if (active) drawer.firstElementChild.innerHTML = `<div class="collection-decks"><p class="lead">Elige tu mazo</p>${gameList()}</div>`;
        if (active) void drawer.offsetHeight;
        // La carátula desplegada se ve grande: se pide su versión de 700 px y se cambia cuando ya
        // está descargada y decodificada, para que la portada no parpadee en blanco al cambiar de imagen.
        if (active) button.querySelectorAll('img[src$="-400.webp"]').forEach(img => {
          const grande = img.getAttribute('src').replace(/-400\.webp$/, '-700.webp'), precarga = new Image();
          precarga.src = grande;
          const poner = () => { if (!img.isConnected) return; img.src = grande; img.width = 700; img.removeAttribute('height'); };
          (precarga.decode ? precarga.decode() : Promise.resolve()).then(poner, poner);
        });
        entry.classList.toggle("active", active);
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
        button.setAttribute("aria-expanded", String(active));
        button.setAttribute("aria-label", `${CT.block(button.dataset.block).name}. ${active ? "Mazos visibles debajo." : "Toca para ver sus mazos."}`);
        drawer.inert = !active;
        if (active) CT.unrollCollection?.(entry);
      });
      rememberView();
    }
    // En una competición la partida es la competición (su propia clave): borrar aquí la partida
    // normal del mazo del último tema sería perder otra partida que no tiene nada que ver.
    else if (action === "home-new") { if (game?.tournament) game = null; else { game = null; saveGame(); } home(); }
    else if (action === "competition-menu") competitionMenu();
    else if (action === "setup") { pendingTournament=null;setup(); }
    // Revancha: la misma mesa y los mismos ajustes. Se vuelve a jugar el minijuego de
    // quién empieza, como en cualquier partida nueva, y se baraja al terminarlo.
    else if (action === "rematch-local") {
      pendingTournament = null;
      if (game?.players?.length) lastLocalSetup = { ...(lastLocalSetup || {}), names: game.players.map(p => p.name) };
      // El mismo mazo u otro, antes de volver a la preparación.
      void CT.UI.chooseRematchDeck({ current: game?.mode || selectedModeKey }).then(mode => {
        if (!mode) return;
        if (mode !== selectedModeKey && !setMode(mode)) return;
        setup(); beginStarterDraw();
      });
    }
    else if (action === "competition-next") nextTournamentRound();
    else if (action === "competition-resume") resumeMultiCompetition();
    else if (action === "competition-round-start") { game.tournamentIntro = false; saveGame(); renderPass(); }
    else if (action === "online") launchOnline();
    else if (action === "public-match") launchPublicMatch();
    else if (action === "public-match-back") backMenu();
    // Una partida guardada a mitad de un duelo vuelve a su pantalla de paso, no a la de
    // un turno normal: si volviera a esa, quien reta colocaría su carta por segunda vez.
    else if (action === "continue") { cardsById = new Map(game.savedDeck.map(card => [card.id, card])); game.winners ? renderWinner(game.players.filter(p => game.winners.includes(p.id))) : [PULSE_PASE, PULSE_DEFENSA].includes(pulseStage()) ? renderPulsePass() : renderPass(); }
    else if (action === "add-player") {
      appendPlayer();
    } else if (action === "add-recent-player") {
      const name = decodeURIComponent(target.dataset.recentName || "");
      const active = [...document.querySelectorAll("#players input")].map(input => CT.RecentPlayers.identity(playerValue(input)));
      if (active.includes(CT.RecentPlayers.identity(name))) return showToast("Ese jugador ya está añadido");
      appendPlayer(name);
    } else if (action === "remove-recent-player") {
      CT.RecentPlayers.remove(decodeURIComponent(target.dataset.recentName || ""));
      renderRecentPlayers();
    } else if (action === "clear-recent-players") {
      CT.RecentPlayers.clear();
      renderRecentPlayers();
    } else if (action === "remove-player") {
      if (document.querySelectorAll("#players .player-row").length <= 2) return showToast("Se necesitan al menos 2 jugadores");
      target.closest(".player-row").remove(); syncStarterOptions(); renderRecentPlayers();
    } else if (action === "draw-starter") beginStarterDraw();
    else if (action === "starter-guess-submit") starterGuessSubmit();
    else if (action === "simple-local") {
      document.getElementById("hand-size").value = "4";
      document.getElementById("ghost-toggle").checked = false;
      document.getElementById("pulse-toggle").checked = false;
      app.querySelector('input[data-tiempo="local"][value="0"]').click();
      startGame();
    }
    else if (action === "start") startGame();
    else if (action === "ready") {
      if (game.pulseGift && game.pulseGift.to === currentPlayer().id) { game.pulseGift = null; saveGame(); }
      if (game.pendingResult) { result = game.pendingResult; renderResult(); }
      else {
        // Con tiempo por turno, el plazo empieza cuando la mano ha terminado de subir, no al pulsar.
        if (Number(game.turnSeconds) > 0 && !game.pulseTurn && game.turnClock?.key !== localTurnKey()) {
          game.turnClock = { key: localTurnKey(), at: Date.now() + (CT.UI.handArrival?.(actingPlayer().hand.length) || 0) };
          saveGame();
        }
        gameView();
      }
    }
    else if (action === "ghost-use") useGhost();
    else if (action === "select-card") {
      if (screen === "solo" && (solo?.pendingResult || !manoSolo().includes(Number(target.dataset.id)))) return;
      selectedCardId = Number(target.dataset.id);
      pendingIndex = null;
      announce(`Elegida la carta ${cardsById.get(selectedCardId).title}. Ahora elige un hueco.`);
      screen === "solo" ? soloView() : gameView();
    }
    else if (action === "place") { pendingIndex = Number(target.dataset.index); anunciaHueco(pendingIndex, game.timeline.length); gameView(); }
    else if (action === "confirm-place") { screen === "solo" ? soloPlace(pendingIndex) : game.pulseTurn ? (pulseStage() === PULSE_DEFENSA ? placePulseDefense(pendingIndex) : placePulse(pendingIndex)) : placeCard(pendingIndex); }
    else if (action === "cancel-place") { pendingIndex = null; screen === "solo" ? soloView() : gameView(); }
    else if (action === "finish-turn") finishTurn();
    else if (action === "final-ready") renderFinalPass(true);
    else if (action === "final-next") nextLocalFinal();
    else if (action === "solo") soloHome();
    else if (action === "duel-home") duelHome();
    else if (action === "change-solo-deck" && screen === "solo-end") {
      CT.ModeHubs.openCollections();
    }
    else if (action === "again-solo" && screen === "solo-end") {
      selectedDifficulty = target.dataset.level;
      startSolo(target.dataset.kind, null, true);
    }
    else if (action === "practice-deck") startSolo("practice");
    else if (action === "start-free" || action === "start-marathon") {
      const start = () => startSolo(action === "start-free" ? "free" : "marathon");
      if (solo && !solo.finished && solo.mode === selectedModeKey) CT.UI.confirmReplace(start);
      else start();
    }
    // Atajos del hub de Jugar solo: abrir un mazo en solitario (y, si hay partida a medias, seguirla).
    else if (action === "solo-open-deck") {
      try { sessionStorage.setItem('continuum-entry-route', 'collections'); } catch { /* sin espacio: se abre igual */ }
      if (!setMode(target.dataset.soloDeck)) return;
      if (target.dataset.resume === "true") resumeSolo(); else soloHome();
    }
    else if (action === "friends-join-scan") CT.LocalShare.scanQr({ title: "Escanear invitación", hint: "Encuadra el código QR de la sala o del duelo.", onText: friendsJoinWith }).catch(() => friendsJoinWith(""));
    else if (action === "friends-join-camera") void askCamera();
    else if (action === "comp-friends-start") startCompFriends();
    else if (action === "friends-join-nearby") { sessionStorage.setItem("continuum-entry-route", "wifi"); CT.LocalMultiplayer.open({ join: true, nearby: true, onBack: friendsJoin }); }
    else if (action === "start-live-room") { if ((app.querySelector('input[name="live-net"]:checked')?.value || liveNet()) === "wifi") launchLocalMultiplayer(); else launchOnline("", null, { createOnly: true }); }
    else if (action === "start-turn-duel") {
      if (navigator.onLine === false) { avisoSinRed(SIN_RED_TURNOS); return; }
      guardaNombreSiLoHay();
      // Ordenar las cartas por turnos va con las reglas de Retos rápidos; escribir la cifra sigue con su duelo de siempre.
      if (duelKind() === "orden") startCollectionTurnDuel(); else duelReady(duelKind(), null, "turnos");
    }
    else if (action === "resume-online") resumeOnline();
    else if (action === "open-quick-duel") { CT.Quick.openRoom((html, playing) => { screen = playing === 'lobby' ? 'quick-lobby' : playing ? 'quick-game' : 'quick-challenges'; paint(html); }, target.dataset.quickCode, duelsView).catch(() => showToast('No se pudo abrir el duelo. Comprueba tu conexión.')); }
    else if (action === "rematch-quick-duel" || action === "challenge-quick-rival") {
      target.disabled = true;
      CT.Quick.challenge((html, playing) => { screen = playing === 'lobby' ? 'quick-lobby' : playing ? 'quick-game' : 'quick-challenges'; paint(html); }, target.dataset.quickCode, duelsView)
        .catch(error => showToast(error?.message || 'No se pudo enviar el reto.')).finally(() => { target.disabled = false; });
    }
    else if (action === "preview-quick-invite") {
      CT.Quick.previewInvite((html, playing) => { screen = playing === 'lobby' ? 'quick-lobby' : playing ? 'quick-game' : 'quick-challenges'; paint(html); }, target.dataset.quickCode, duelsView)
        .catch(error => showToast(error?.message || 'No se pudo abrir el reto.'));
    }
    else if (action === "close-quick-duel") {
      const mode = target.dataset.mode, code = target.dataset.quickCode;
      if (!confirmMessage(mode === 'cancel' ? '¿Cancelar esta invitación? No contará como derrota.' : mode === 'decline' ? '¿Rechazar este reto? Se cerrará el duelo y a quien te retó le saldrá cancelado.' : '¿Rendirte? Tu rival ganará esta partida. Se conservará en el historial.')) return;
      target.disabled = true;
      (mode === 'cancel' ? CT.Quick.cancelInvitation(code) : mode === 'decline' ? CT.Quick.declineInvite(code) : CT.Quick.resignDuel(code))
        .then(() => { showToast('Partida actualizada'); duelsRefresh(); }).catch(error => { target.disabled = false; showToast(error.code==='permission-denied' ? 'No se pudo actualizar el duelo: revisa los permisos de la cuenta.' : error.message || 'No se pudo actualizar el duelo. Comprueba tu conexión.'); duelsRefresh(); });
    }
    else if (action === "reshare-quick-duel") { Promise.resolve(CT.Quick.reshare(target.dataset.quickCode)).catch(() => showToast('No se pudo compartir el enlace')); }
    else if (action === "open-turn-duel") { const back = screen === "duelos" ? duelsView : perfilView; turnDuelReady.then(() => CT.TurnDuel?.open({ gameId: target.dataset.turnId, back })); }
    else if (action === 'favorite-duel-rival') { CT.TurnDuel.favorite(target.dataset.rivalId); duelsRefresh(); }
    else if (action === 'rematch-turn-duel') { target.disabled = true; const back = screen === "duelos" ? duelsView : perfilView; turnDuelReady.then(() => CT.TurnDuel.challenge(target.dataset.turnId, back)).catch(() => showToast('No se pudo enviar la invitación')).finally(() => { target.disabled = false; }); }
    else if (action === "close-turn-duel") {
      if (!confirmMessage(target.dataset.playing === 'true' ? '¿Rendirte? Tu rival ganará esta partida. Se conservará en el historial.' : target.dataset.rechazo === 'true' ? '¿Rechazar este reto? Se cerrará el duelo y a quien te retó le saldrá cancelado.' : '¿Cancelar esta invitación? No contará como derrota.')) return;
      target.disabled = true;
      turnDuelReady.then(() => CT.TurnDuel.cancel(target.dataset.turnId, target.dataset.playing === 'true' ? 'playing' : 'waiting')).then(() => { showToast('Partida actualizada'); duelsRefresh(); }).catch(() => { target.disabled = false; showToast('No se pudo actualizar el duelo. Puede haber cambiado: vuelve a abrir la lista.'); });
    }
    else if (action === 'archive-turn-duel') {
      target.disabled = true;
      CT.TurnDuel.archive(target.dataset.turnId, target.dataset.restore === 'true').then(duelsRefresh).catch(() => { target.disabled = false; showToast('No se pudo cambiar el archivo'); });
    }
    else if (action === 'reshare-turn-duel') { CT.TurnDuel.reshare(target.dataset.turnId).catch(() => showToast('No se pudo compartir el enlace')); }
    else if (action === 'block-duel-rival' || action === 'unblock-duel-rival') {
      const unblock = action === 'unblock-duel-rival';
      if (!unblock && !confirmMessage('¿Bloquear los retos de este rival? No cancela las partidas en curso. Puedes deshacerlo desde «Tus duelos».')) return;
      target.disabled = true;
      CT.TurnDuel.block(target.dataset.rivalId, target.dataset.rivalName, unblock).then(duelsRefresh).catch(() => { target.disabled = false; showToast('No se pudo cambiar el bloqueo'); });
    }
    else if (action === "duel-play") duelPlay();
    else if (action === "resume-cifras") resumeCifras();
    else if (action === "cifra-answer") cierraCarta("respuesta");
    else if (action === "cifras-next") cifrasNext();
    else if (action === "accept-duel") acceptDuel();
    else if (action === "share-duel") {
      const text = lastDuelShare?.();
      compartir(text, /https?:\/\//.test(text || "") ? "Enlace copiado" : "Resultado copiado");
    }
    else if (action === "resume-solo") resumeSolo();
    else if (action === "daily-start") startDaily();
    else if (action === "daily-play") playDaily();
    else if (action === "identidad-nombre") editaNombre();
    else if (action === "identidad-avatar") eligeAvatar();
    else if (action === "entrada-apple") entradaConApple();
    else if (action === "entrada-invitado") entradaInvitado();
    else if (action === "avatar-select") seleccionaAvatar(target.dataset.avatarId);
    // Con el resultado de la carta a la vista, los huecos siguen pintados pero ya no se
    // eligen: la carta está resuelta y solo queda «Siguiente carta». Elegir uno aquí
    // quitaba ese botón y dejaba la partida sin forma de avanzar.
    else if (action === "solo-place") { if (solo?.pendingResult) return; pendingIndex = Number(target.dataset.index); anunciaHueco(pendingIndex, solo.timeline.length); soloView(); }
    else if (action === "solo-next") soloNext();
    else if (action === "solo-menu") requestPlayExit();
    else if (action === "rules") rules();
    else if (action === "close-rules") CT.closeDialog();
    else if (action === "game-menu") gameMenu();
    else if (action === "close-menu") CT.closeDialog();
    else if (action === "starter-start") { CT.closeDialog(); startGame(); }
    else if (action === "abandon" && screen === "cifras") salirDeCifras();
    else if (action === "abandon") CT.UI.confirmExit('Se borrará la partida actual y no contará nada de ella: ni cartas, ni aciertos, ni láminas. Esta acción no se puede deshacer.', game?.tournament ? discardMultiCompetition : () => { game = null; saveGame(); home(); }, '¿Salir sin guardar?', 'Salir sin guardar');
    else if (action === "abandon-solo" && solo?.kind === "comp") CT.UI.confirmExit('Se borrará la competición. Conservarás las láminas y los temas ya terminados.', discardCompetition, '¿Salir sin guardar?', 'Salir sin guardar');
    else if (action === "abandon-solo" && solo?.kind === "daily") return;
    else if (action === "abandon-solo") CT.UI.confirmExit('Se borrará el intento. Conservarás las láminas descubiertas.', abandonSolo, '¿Salir sin guardar?', 'Salir sin guardar');
    else if (action === "pulse-open") pulseTargetMenu();
    else if (action === "pulse-defend") { game.pulseTurn.stage = PULSE_DEFENSA; pendingIndex = null; saveGame(); gameView(); }
    else if (action === "pulse-target") { CT.closeDialog(); pulseChooseGift(Number(target.dataset.target)); }
    else if (action === "pulse-place") { pendingIndex = Number(target.dataset.index); anunciaHueco(pendingIndex, game.timeline.length); gameView(); }
    else if (action === "review-game") reviewScreen((game.failed || []).map(id => ({ id, mode: game.mode })), `<button class="btn btn-primary" data-action="setup">Otra partida</button><button class="btn btn-secondary" data-action="home-new">Ir al inicio</button>`);
    else if (action === "review-timeline") timelineReviewScreen(game.timeline, game.mode, `<button class="btn btn-primary" data-action="setup">Otra partida</button><button class="btn btn-secondary" data-action="home-new">Ir al inicio</button>`);
    else if (action === "review-solo") reviewScreen(soloFailedForReview, soloFailedForReview.some(item => item.markup) ? `<button class="btn btn-primary" data-action="home">Ir al inicio</button>` : `<button class="btn btn-primary" data-action="solo">Elegir otra partida</button><button class="btn btn-secondary" data-action="home">Ir al inicio</button>`);
    else if (action === "share-daily") compartir(lastShareText?.(), "Resultado copiado");
    else if (action === "review-comp") reviewScreen(comp.totalFailed, comp.duelo
      ? `<button class="btn btn-primary" data-action="comp-friends-open">Preparar otra competición</button><button class="btn btn-secondary" data-action="home">Ir al inicio</button>`
      : `<button class="btn btn-primary" data-action="start-competition">Jugar otra vez</button><button class="btn btn-secondary" data-action="home">Ir al inicio</button>`);
    // La competición con las mismas cartas: seguir la que quedó a medias, devolver el reto
    // (otros temas al azar con la misma forma) y volver a su formulario.
    else if (action === "resume-comp-duel") resumeCompetition(false, COMP_DUEL_KEY);
    else if (action === "comp-friends-open") competitionFriends();
    else if (action === "resume-competition") resumeCompetition();
    else if (action === "start-competition") startCompetition();
    else if (action === "comp-next-round") beginCompRound();
    else if (action === "comp-confirm-resume") resumeCompetition(true, target.hasAttribute("data-comp-duelo") ? COMP_DUEL_KEY : COMP_KEY);
    else if (action === "enc-view") openEnciclopedia(target.dataset.mode, { highlight: Number(target.dataset.id), returnTo: ["review", "timeline-review"].includes(screen) ? "review" : "perfil" });
    else if (action === "enc-family") openEnciclopedia(target.dataset.family, { returnTo: "perfil" });
    else if (action === "enc-play") playAtlasDeck(target.dataset.mode);
    else if (action === "enc-card") openEnciclopediaCard(target.dataset.mode, target.dataset.id);
    else if (action === "enc-card-close") CT.closeDialog();
    else if (action === "enc-band") { encBand = target.dataset.band; enciclopediaView(); }
    else if (action === "enc-lock") { encLock = ["all", "seen", "locked"].includes(target.dataset.lock) ? target.dataset.lock : "all"; enciclopediaView(); }
    else if (action === "enc-back") CT.closeDialog();
    else if (action === "perfil") perfilView();
    else if (action === "perfil-export") perfilExport();
    else if (action === "perfil-import" && !CT.Accounts) perfilImport();
    else if (action === "perfil-reset" && !CT.Accounts) perfilResetMenu();
    else if (action === "perfil-reset-confirm" && !CT.Accounts) { CT.Progreso.reset(); CT.closeDialog(); showToast("Perfil borrado"); perfilView(); }
  });

  app.addEventListener("submit", event => {
    const form = event.target.closest("[data-friends-join-form]");
    if (!form) return;
    event.preventDefault();
    friendsJoinWith(form.querySelector("#friends-join-code")?.value);
  });

  // Los dos formularios de nombre (bienvenida y Atlas) se envían con Intro igual que con
  // el botón.
  app.addEventListener("submit", event => {
    const form = event.target.closest("[data-bienvenida], [data-identidad]");
    if (!form) return;
    event.preventDefault();
    const boton = form.querySelector('[type="submit"]');
    if (form.dataset.bienvenida) bienvenidaNombreEnviado(boton); else nombreEditado(boton);
  });

  app.addEventListener("keydown", event => {
    if ((event.key !== "Enter" && event.key !== " ") || event.target.dataset.action !== "enc-card") return;
    event.preventDefault();
    event.target.click();
  });

  // ── Lo que se comparte con otros módulos ───────────────────────────────────────────
  CT.localNavigate = action => {
    if (action === 'home-encyclopedia') openEnciclopedia('all');
    else if (action === 'perfil') perfilView();
    else if (action === 'daily') { CT.closeDialog(); startDaily(); }
    else if (action === 'jugar') jugarView();
    else { sessionStorage.removeItem('continuum-entry-route'); homeDestination = 'home'; home(); window.scrollTo(0, 0); }
  };
  // Las pantallas de elección de home-modes-v1.js pintan por aquí para entrar en el rastro
  // de «Volver», igual que las de este archivo.
  CT.showScreen = (name, html) => { screen = name; paint(html); };
  // La galería de colecciones también se despliega dentro de «Jugar solo», sin cambiar de pantalla.
  // Abre un mazo respetando la ruta de entrada (por ejemplo, Gran mezcla en un solo móvil).
  CT.openMode = openMode;
  // Abre el mazo elegido con una forma de jugar, como lo hacen las pantallas de Jugar: `collections`
  // (en solitario), `local` (un solo móvil) u `online` (cada uno en su móvil).
  // Solo lo usan las pruebas: abre el mazo elegido como si se llegara por una ruta de
  // entrada (`collections`, `local`, `online`…) sin recorrer los paneles de Inicio.
  CT.openDeckAs = route => { sessionStorage.setItem('continuum-entry-route', route); openMode(selectedModeKey); };
  // `keep`: al volver a la pantalla se conserva la colección que estaba desplegada.
  CT.competitionPanel = audience => `<div class="gallery">${competitionPanel(audience)}</div>`;
  CT.collectionsGallery = (keep = false, audience = "") => {
    if (!keep) { collectionOpen = false; collectionDetails = false; }
    collectionIndexExpanded = true; jugarSection = "collections";
    return `<p class="catalog-hint">Elige una colección para desplegar sus mazos.</p><section id="deck-collection">${gallery(audience)}</section>`;
  };
  CT.resumeQuick = () => quickChallenges({resume: true});
  CT.pendingCompetition = () => {
    const saved = loadCompetition();
    if (!saved) return null;
    const mode = saved.solo?.mode || saved.queue[0];
    return { title: CT.mode(mode).name, played: saved.roundsSummary.length, total: saved.totalThemes || CT.Tournament.modes().length };
  };
  CT.resumeCompetition = () => {
    sessionStorage.setItem('continuum-competition-audience', 'solo');
    resumeCompetition();
  };
  CT.firstPractice = () => {
    if (!setMode(CT.Cartera.tiene("history") ? "history" : CT.Tournament.modes()[0])) return;
    startSolo("practice");
  };
  CT.navigateBack = backMenu;
  // La flecha de volver de la pantalla visible, la pinte este archivo o un módulo propio.
  const screenBackArrow = () => app.querySelector('.topbar .atlas-back, .topbar [data-local-action][aria-label="Volver"], .topbar [data-local-action][data-back-link]');
  CT.openQuickPublic = (capacity, table = {}) => {
    screen = 'quick-lobby';
    return CT.Quick.openPublic((html, playing) => { screen = playing === 'lobby' ? 'quick-lobby' : playing ? 'quick-game' : 'quick-challenges'; paint(html); }, capacity, table);
  };
  CT.isSessionActive = () => ["pass", "game", "pulse-pass", "final-local", "solo", "cifras", "comp-intro", "quick-game", "quick-lobby"].includes(screen) || !!CT.onlineActive;
  CT.Updates.start();
  CT.AvisoTienda?.start();
  // El botón/gesto Atrás de Android: `window.Capacitor` solo existe dentro del contenedor
  // nativo (Capacitor lo inyecta al arrancar la WebView), así que esto no toca la versión
  // web ni iOS, que no lo tienen. Un diálogo abierto se cierra como con Escape; una partida
  // en curso pregunta antes de abandonarla, igual que el resto del juego; cualquier otra
  // pantalla recupera su menú anterior; desde el inicio, el gesto cierra la aplicación.
  if (window.Capacitor?.isNativePlatform?.()) {
    const nativeApp = window.Capacitor.registerPlugin?.('App') || window.Capacitor.Plugins?.App;
    nativeApp?.addListener?.("backButton", () => {
      if (CT.backPressed()) return;
      if (app.dataset.screen?.startsWith('online-') || CT.UI.isPlaying(screen)) { uiBack(); return; }
      if ((app.dataset.screen || screen) !== "home") { const flecha = screenBackArrow(); if (flecha) flecha.click(); else backMenu(); return; }
      nativeApp.exitApp();
    });
  }
  // Y deslizar de izquierda a derecha hace lo mismo que el botón «Volver» de la pantalla,
  // en todas las versiones: web, Android e iOS. Cuándo un movimiento del dedo cuenta como
  // «atrás» lo decide swipe.js; a dónde se vuelve, esto:
  //
  // - Con un diálogo descartable encima (la guía, los ajustes, la enciclopedia) se cierra,
  //   igual que con Escape o con el botón Atrás. Un paso obligado de la jugada se queda
  //   donde está y se come el gesto, que para eso `backPressed` devuelve `true`.
  // - Dentro de una partida no navega. Un deslizamiento se puede hacer sin querer mirando
  //   la mesa, y abandonar una partida no puede depender de eso: ahí se sale por el menú
  //   de la partida, que pregunta primero, como hasta ahora.
  // - El modo de varios móviles pinta sus propias pantallas y sabe cómo salir de una sala,
  //   así que el gesto pulsa su salida en vez de repintar por encima de la sala.
  // - Desde el inicio no hay nada detrás: el gesto no hace nada. Cerrar la aplicación sigue
  //   siendo cosa del botón Atrás de Android y de nadie más.
  // La llamada es opcional a propósito: si `swipe.js` no llegara a cargarse, se sigue
  // jugando sin el gesto; con una excepción aquí, la aplicación no arrancaría.
  CT.enableSwipeBack?.(() => {
    if (CT.backPressed()) return;
    if (CT.isSessionActive()) return;
    // La pantalla la manda el DOM y no la variable local: durante una sala es online.js
    // quien pinta, y `screen` se quedó en la última pantalla que pintó este archivo.
    if ((app.dataset.screen || screen) === "home") return;
    // swipe.js se traga el clic que sigue al gesto; pulsar una salida en el mismo
    // instante también se lo tragaría, así que se pulsa justo después.
    const pulsa = boton => setTimeout(() => boton.isConnected && boton.click(), 0);
    const salidaOnline = app.querySelector('[data-online-action="back"]');
    if (salidaOnline) { pulsa(salidaOnline); return; }
    // Las pantallas que pintan otros módulos (Wi-Fi local, Retos rápidos, duelo por
    // turnos) saben a dónde lleva su flecha; el gesto hace lo mismo que ella. Salir de una
    // sala Wi-Fi cierra la conexión sin preguntar, así que eso no se hace con un gesto.
    const flecha = screenBackArrow();
    if (flecha?.dataset.localAction === "leave") return;
    if (flecha) { pulsa(flecha); return; }
    backMenu();
  }, () => {
    // Qué sigue al dedo mientras se desliza: lo mismo que decide arriba a dónde se vuelve.
    // Un diálogo descartable se aparta él; uno obligado, nada. Sin diálogo, la pantalla,
    // salvo donde el gesto no navega.
    const encima = CT.topDialog?.();
    if (encima) return encima.cerrable ? encima.overlay : null;
    if (CT.isSessionActive() || (app.dataset.screen || screen) === "home") return null;
    if (screenBackArrow()?.dataset.localAction === "leave" && !app.querySelector('[data-online-action="back"]')) return null;
    return app;
  }, () => {
    // Qué pantalla asoma detrás mientras se desliza: la que pintará «Volver». Solo se sabe
    // si la visible la pintó este archivo; las de otros módulos las resuelve swipe.js con
    // las pantallas que se han ido dejando.
    if ((app.dataset.screen || screen) !== screen) return null;
    if (screenBackArrow()?.dataset.action === "home") return "home";
    for (let i = navigationTrail.length - 1; i >= 0; i--) {
      if (screenGroup(navigationTrail[i].screen) !== screenGroup(screen)) return navigationTrail[i].screen;
    }
    return null;
  });
  // ── Arranque ───────────────────────────────────────────────────────────────────────
  // Qué mazos tiene abiertos quien juega lo decide `CT.Cartera.arranque()`, que ya se ha
  // ejecutado al cargarse `cartera.js`: este archivo necesita saberlo antes de elegir el
  // mazo de la última partida, mucho antes de llegar hasta aquí. El día que haya tienda,
  // es en `arranque` donde se le pregunta a Apple o a Google qué tiene comprado esta
  // cuenta. El resto del juego ya pregunta a la cartera.

  // Dos maneras de entrar por enlace: la invitación a una sala, que necesita conexión, y
  // el reto de un duelo, que no necesita nada porque el enlace ya lo lleva todo dentro.
  // También la usa «Unirme» con lo que se pega o se escanea, que puede ser además una
  // invitación por Wi-Fi.
  function openInvitation(target) {
    const abrir = () => {
      if (target.wifiRoom) { sessionStorage.setItem("continuum-entry-route", "wifi"); CT.LocalMultiplayer.open({ join: true, offer: target.wifiRoom, onBack: friendsJoin }); }
      else if (target.quickLocal) { sessionStorage.setItem("continuum-entry-route", "wifi-join-quick"); quickChallenges(target); }
      else if (target.quickRoom || target.quickDuel) quickChallenges(target);
      else if (target.room) launchOnline(target.room);
      else if (target.turnDuel) turnDuelReady.then(() => CT.TurnDuel?.open({ gameId: target.turnDuel, mode: selectedModeKey, back: home }));
      else { const value = CT.Duelo.descodificar(target.duelo); if (value.ok) { pendingDuel = value.duelo; duelIntro(); } else duelInvalido(value.motivo, value.mode); }
    };
    if (CT.isSessionActive()) CT.UI.confirmDialog('Tu partida local quedará guardada.', abrir, { title: '¿Abrir la invitación?', confirmLabel: 'Abrir la invitación', cancelLabel: 'Ahora no' });
    else abrir();
  }
  CT.Links.start(openInvitation);
  const params = new URLSearchParams(location.hash.slice(1) || location.search);
  const invitedRoom = params.get("room") || "";
  const duelPayload = params.get("duelo") || "";
  const turnDuelId = params.get("turnoduelo") || "";
  CT.openQuickChallenges = quickChallenges;
  if (params.has("quick-room") || params.has("quick-duel")) quickChallenges({quickRoom: params.get("quick-room"), quickDuel: params.get("quick-duel")});
  else if (invitedRoom) launchOnline(invitedRoom);
  else if (turnDuelId) turnDuelReady.then(() => CT.TurnDuel?.open({ gameId: turnDuelId, mode: selectedModeKey, back: home }));
  else if (duelPayload) {
    const leido = CT.Duelo.descodificar(duelPayload);
    if (leido.ok) { pendingDuel = leido.duelo; duelIntro(); }
    else duelInvalido(leido.motivo, leido.mode);
  } else if (!CT.Identidad.reconoce()) { if (pideEntrada()) entrada(); else bienvenida(); }
  // Abrir el juego (pulsando «Jugar» en la portada) lleva siempre al Inicio: la pantalla
  // que dejó la pestaña no se restaura. Una partida a medias se sigue desde su «Continuar».
  else home();
  sincronizaNombrePendiente();
})();
