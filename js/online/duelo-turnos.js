// Duelo por turnos entre dos móviles. El documento de la partida es la autoridad:
// el cliente solo puede escribir la jugada del turno que le corresponde.
import { auth, db } from '../nube/firebase-client.js';
import { collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, runTransaction, serverTimestamp, setDoc, Timestamp, where } from '../../vendor/firebase/firebase-firestore.js';

const CT = window.CONTINUUM;
const confirmMessage = text => window.confirm(window.ContinuumLanguage?.t(text) ?? text);
// Alias de otra persona tal como se enseña: uno ofensivo o que se haga pasar por el juego se ve neutro (moderacion.js).
const shownAlias = alias => CT.Moderacion?.visible?.(alias) ?? alias;
// Sin plazo por turno (`seconds` = 0), tope del tiempo que se apunta en `ms`; y plazo con el que se
// puntúan las partidas de cifras antiguas, de cuando cada carta sumaba hasta 100 puntos.
const TURN_SECONDS = 15;
const INACTIVE_DAYS = 7;
// Quien crea el duelo juega su primera carta antes de que entre el rival (salvo en una revancha que empieza el otro).
const firstTurnOf = game => game?.status === 'waiting' && game.playersOrder?.length === 1 && game.playersOrder[0] === uid() && !game.turnIndex && !game.starter;
const ended = game => ['finished', 'cancelled', 'expired', 'resigned'].includes(game.status);
// Los recordatorios (a las 24 horas y a los 3 días) llegan como aviso al móvil: mientras estén apagados
// (`nativePush` en js/nube/deployment.js), no se promete.
const recordatorio = () => CT.Deployment?.pushDisponible?.() === true;
const inactive = game => !ended(game) && game.updatedAt?.seconds && Date.now() - game.updatedAt.seconds * 1000 >= INACTIVE_DAYS * 86400000;
const asVisible = game => inactive(game) ? { ...game, status: 'expired', turnUid: null, resultText: 'Duelo caducado tras siete días sin actividad.' } : game;
let cachedGames = [], busy = false;
let preparingTurn = null;
// ¿Ha empezado ya el reloj de este turno? Con plazo, no hasta que quien juega pulsa «Ver la carta».
let turnStarted = true;
let archivedIds = new Set(), blockedPlayers = new Map();
const sending = new Set();
let retryTimer = null, delivery = '';
// Se alternan carta a carta, así que el total tiene que ser par para que los dos jueguen las
// mismas: con un número impar, quien creaba el duelo jugaba una más. Diez, como en el resto del
// juego. Los duelos ya empezados guardan su `total` y terminan con el que tenían.
const TOTAL = 10;
let stop = null, current = null, onBack = null, enteredAt = 0, shareLink = '', pendingIndex = null;

const safe = value => CT.escapeHtml(String(value ?? ''));
// Una lista vacía marca un rótulo automático. No guardar en atributos el apodo
// original si la moderación lo ha reemplazado por «Jugador».
const namesAttr = names => ` data-i18n-names="${safe(JSON.stringify(names))}"`;
const unnamed = ' data-i18n-names="[]"';
const visibleAlias = name => name && shownAlias(name) === name ? name : null;
const uid = () => auth.currentUser?.uid || CT.Accounts?.user?.uid;
const alias = () => CT.Identidad?.propio?.() || 'Explorador';
const id = () => crypto.randomUUID().replaceAll('-', '');
// El aviso de turno se pide al crear o aceptar un duelo, que es cuando tiene sentido, y no al abrir cualquiera:
// en la app del móvil, el aviso push (js/nube/push.js); en el navegador, el de la pestaña en segundo plano.
function askTurnAlerts() {
  if (window.Capacitor?.isNativePlatform?.()) { CT.PushNotifications?.ask?.().catch(() => {}); return; }
  if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
}
function notify(text, notificationEn) {
  CT.toast?.(text, 2800);
  if (document.visibilityState === 'hidden' && 'Notification' in window && Notification.permission === 'granted') {
    const language = window.ContinuumLanguage;
    const body = language?.current === 'en' ? (notificationEn ? notificationEn(language.t) : language.t(text)) : text;
    new Notification('Continuum', { body });
  }
}
// Competición por turnos: varios temas al azar en una misma partida, con las mismas cartas
// por tema. Los temas viajan en el propio campo `mode` («comp:history,science,…»), así que
// el documento y las reglas de Firestore son los de siempre. Cada tema reparte con su propia
// semilla, y su línea se rehace a partir de las jugadas: la guardada en `timeline` solo crece
// una carta por acierto, que es lo que las reglas aceptan.
const COMP = 'comp:', MAX_CARDS = 30, MAX_THEMES = 5;
// `cards` son las de cada persona en cada tema: el tema reparte el doble y siempre queda par.
const compTotal = (mode, cards) => { const themes = mode.slice(COMP.length).split(',').length; return themes * 2 * Math.max(1, Math.min(Number(cards) || 1, Math.floor(MAX_CARDS / (2 * themes)))); };
const compModes = game => typeof game?.mode === 'string' && game.mode.startsWith(COMP) ? game.mode.slice(COMP.length).split(',').filter(key => CT.has(key)) : null;
// Un duelo de una colección sin publicar (`PUBLISHED_BLOCKS` en modes.js) no se acepta ni se revancha: pudo crearlo un
// móvil de antes del lanzamiento. Los que ya estaban empezados se pueden terminar.
const HIDDEN_DECK = 'Ese mazo aún no está disponible.';
const publishedGame = game => { const themes = compModes(game); return themes ? themes.length > 0 && themes.every(key => CT.published(key)) : CT.published(game?.mode); };
const perTheme = game => { const themes = compModes(game); return themes?.length ? Math.max(1, Math.floor(game.total / themes.length)) : game.total; };
const themeAt = (game, turn = game.turnIndex) => { const themes = compModes(game); return themes?.length ? Math.min(themes.length - 1, Math.floor(turn / perTheme(game))) : 0; };
const modeAt = (game, turn = game.turnIndex) => compModes(game)?.[themeAt(game, turn)] ?? game.mode;
function themeDeal(game, theme) {
  const mode = compModes(game)[theme], byId = new Map(CT.cards(mode).map(card => [String(card.id), card]));
  return CT.Duelo.reparto(mode, `${game.seed}:${theme}`, perTheme(game)).map(item => byId.get(String(item))).filter(Boolean);
}
function deckCards(game) {
  if (compModes(game)) return themeDeal(game, themeAt(game));
  const deck = CT.cards(game.mode), byId = new Map(deck.map(card => [String(card.id), card]));
  const dealt = game.kind === 'cifras' ? CT.Duelo.Cifras.reparto(game.mode, game.seed, game.total) : CT.Duelo.reparto(game.mode, game.seed, game.total);
  return dealt.map(item => byId.get(String(item?.id ?? item))).filter(Boolean);
}
function localCard(game) {
  if (compModes(game)) return themeDeal(game, themeAt(game))[game.turnIndex - themeAt(game) * perTheme(game) + 1];
  const cards = deckCards(game); return cards[game.turnIndex + (game.kind === 'orden' ? 1 : 0)];
}
// Quién juega el turno `turn`: los dos se alternan desde `starter`.
const ownerOf = (game, turn) => game.playersOrder?.[(turn + (game.starter || 0)) % 2];
function cardAt(game, turn) {
  if (compModes(game)) { const theme = themeAt(game, turn); return themeDeal(game, theme)[turn - theme * perTheme(game) + 1]; }
  return deckCards(game)[turn + (game.kind === 'orden' ? 1 : 0)];
}
// La mano de cada jugador, como en el resto de partidas de colecciones: las cartas de sus
// turnos (en una competición, las del tema en juego) que todavía no ha colocado. Cada turno
// se juega una, la que se elija; la de cifras sigue siendo una carta por turno.
function handOf(game, player = uid()) {
  if (game.kind !== 'orden') { const card = localCard(game); return card ? [card] : []; }
  const themed = !!compModes(game), from = themed ? themeAt(game) * perTheme(game) : 0, to = themed ? from + perTheme(game) : game.total;
  const played = new Set((game.plays || []).filter((_, turn) => turn >= from && turn < to).map(play => String(play.cardId)));
  const hand = [];
  for (let turn = from; turn < to; turn++) {
    const card = ownerOf(game, turn) === player ? cardAt(game, turn) : null;
    if (card && !played.has(String(card.id))) hand.push(card);
  }
  if (!hand.length) { const card = localCard(game); if (card) hand.push(card); }
  return hand;
}
// La carta elegida de la mano; sin elegir, la primera.
let selectedId = null;
const chosenCard = (hand, id = selectedId) => hand.find(card => String(card.id) === String(id)) || hand[0] || null;
// La línea de un tema de la competición: su carta de salida y, en orden, cada acierto de ese tema.
function themeLine(game, theme) {
  const deal = themeDeal(game, theme), byId = new Map(CT.cards(compModes(game)[theme]).map(card => [String(card.id), card]));
  const line = deal.slice(0, 1);
  (game.plays || []).forEach((play, turn) => {
    if (themeAt(game, turn) !== theme || !play.correct || play.timeout) return;
    const card = byId.get(String(play.cardId));
    if (card) line.splice(Math.max(0, Math.min(line.length, play.index)), 0, card);
  });
  return line;
}
function timelineCards(game, theme = themeAt(game)) {
  if (compModes(game)) return themeLine(game, theme);
  const byId = new Map(CT.cards(game.mode).map(card => [String(card.id), card]));
  const ids = game.timeline?.length ? game.timeline : game.kind === 'orden' ? [deckCards(game)[0]?.id] : [];
  return ids.map(item => byId.get(String(item))).filter(Boolean);
}
function correctPlacement(game, card, index) { const mode = modeAt(game); const line = timelineCards(game); const value = CT.sortValue(mode, card); const left = line[index - 1], right = line[index]; return (!left || CT.sortValue(mode, left) <= value) && (!right || value <= CT.sortValue(mode, right)); }
// El nombre de lo que se juega: el mazo o, en una competición, cuántos temas.
function gameLabel(game) { const themes = compModes(game); return themes ? `Competición · ${themes.length} temas` : CT.mode(game.mode).name; }
function statusText(game) { return game.turnUid === uid() ? 'Es tu turno' : `Turno de ${game.players?.[game.turnUid]?.alias || 'tu rival'}`; }
function lastMove(game) {
  const play = game.plays?.at(-1);
  if (!play) return '';
  const card = CT.cards(modeAt(game, game.plays.length - 1)).find(c => String(c.id) === String(play.cardId));
  const who = game.players?.[play.uid]?.alias;
  const names = game.playersOrder.map(player => visibleAlias(game.players?.[player]?.alias));
  const result = play.timeout ? 'agotó el tiempo' : game.kind === 'cifras' ? (play.points > 1 ? `sumó ${play.points} puntos` : play.points ? 'acertó' : 'no acertó') : play.correct ? 'acertó la posición' : 'falló la posición';
  return `<aside class="turn-duel-last" aria-label="Última jugada"><b>Última jugada</b><p${who ? '' : unnamed}>${safe(who || 'Tu rival')} ${result}${card ? `: ${safe(card.title)}` : ''}.</p><small${names.includes(null) ? namesAttr(names) : ''}>${game.playersOrder.map((player, index) => `${safe(names[index] || 'Jugador')}: ${game.scores?.[player] || 0}`).join(' · ')}</small></aside>`;
}
function solution(game, bare = false) {
  const play = game.plays?.at(-1);
  const playTurn = (game.plays?.length || 1) - 1, mode = modeAt(game, playTurn);
  const card = play && CT.cards(mode).find(c => String(c.id) === String(play.cardId));
  if (!card) return '';
  // En una competición la jugada puede ser del tema anterior: su línea y su mazo son los de ese tema.
  const line = timelineCards(game, themeAt(game, playTurn)).filter(c => c.id !== card.id);
  game = { ...game, mode };
  const cifras = game.kind === 'cifras', correct = cifras ? play.points > 0 : play.correct;
  const title = play.timeout ? 'Se acabó el tiempo' : cifras ? CT.Duelo.Cifras.banda(game.mode, card, play.respuesta).nombre : correct ? '¡Bien colocado!' : 'No encaja ahí';
  const explanation = cifras
    ? `<p>${play.timeout ? 'Sin respuesta a tiempo.' : `Respuesta: <strong>${safe(CT.Duelo.Cifras.formato(game.mode, play.respuesta))}</strong>. Diferencia respecto al valor correcto: ${safe(Math.abs(play.respuesta - CT.sortValue(game.mode, card)).toLocaleString('es-ES', { maximumFractionDigits: 3 }))}${CT.Duelo.Cifras.regla(game.mode)?.anos ? ' años' : ' (en la unidad del mazo)'}.`}</p><p class="cifra-puntos"><b>${Number(play.points) > 1 ? `+${play.points} puntos` : play.points ? "Acierto" : "Sin acierto"}</b></p>`
    : !correct && !play.timeout ? `<p>${CT.placementHint?.(game.mode, line, card) || ''}</p>` : '';
  const result = `<div class="turn-duel-result ${correct ? 'success' : 'failure'}"><div class="result-mark" aria-hidden="true">${correct ? '✓' : '×'}</div><div class="eyebrow">${safe(title)}</div><h2>${safe(card.title)}</h2><div class="reveal">${CT.categoryBadge(game.mode, card)}${CT.Art?.button?.(game.mode, card) || ''}<div class="year">${safe(CT.formatValue(game.mode, card))}</div><p>${safe(card.detail)}</p></div>${explanation}</div>`;
  return bare ? result : `<details class="turn-duel-solution" ${play.uid === uid() ? 'open' : ''}><summary>Ver solución · ${safe(card.title)}</summary>${result}</details>`;
}
// Lo que hizo el rival desde la última vez que miraste este duelo: se enseña al entrar, arriba y
// con la carta destapada, hasta pulsar «Seguir» o empezar tu turno. Se recuerda por duelo y cuenta.
const SEEN = 'continuum-duelo-visto-v1';
function seenPlays() { try { return JSON.parse(CT.Storage.getItem(SEEN)) || {}; } catch { return {}; } }
function markSeen(game = current) {
  if (!game?.id) return;
  const seen = seenPlays(); delete seen[game.id]; seen[game.id] = game.plays?.length || 0;
  const keys = Object.keys(seen); keys.slice(0, Math.max(0, keys.length - 200)).forEach(key => delete seen[key]);
  CT.Storage.setItem(SEEN, JSON.stringify(seen));
}
function rivalNews(game) {
  const play = game?.plays?.at(-1);
  if (!play || play.uid === uid() || !game.playersOrder?.includes(uid()) || !['playing', 'finished'].includes(game.status)) return null;
  return (seenPlays()[game.id] || 0) < game.plays.length ? play : null;
}
function rivalMove(game) {
  const play = rivalNews(game);
  if (!play) return '';
  const who = shownAlias(game.players?.[play.uid]?.alias || 'Tu rival');
  const fallback = visibleAlias(game.players?.[play.uid]?.alias) ? '' : unnamed;
  const card = solution(game, true);
  const what = play.timeout ? `${safe(who)} agotó el tiempo y perdió su carta.` : game.kind === 'cifras' ? `${safe(who)} escribió su cifra.` : play.correct ? `${safe(who)} colocó bien su carta: ya está en la línea.` : `${safe(who)} falló al colocar su carta.`;
  // Sólo aquí se sustituye el nombre propio por «Tú». Se traduce por separado
  // porque el apodo del rival también puede ser «Tú», en cualquier posición.
  const scores = game.playersOrder.map(player => {
    const points = game.scores?.[player] || 0;
    return player === uid() ? `<span>Tú</span>: ${points}` : `<span${fallback}>${safe(shownAlias(game.players?.[player]?.alias || 'Jugador'))}: ${points}</span>`;
  }).join(' · ');
  return `<section class="panel turn-duel-rival-move" aria-labelledby="turn-duel-rival-title"><h2 id="turn-duel-rival-title"${fallback || namesAttr([who])}>Lo que ha hecho ${safe(who)}</h2><p${fallback}>${what}</p>${card}<p class="turn-duel-rival-score">${scores}</p><button class="btn btn-primary btn-block" data-turn-action="seen-rival">Seguir</button></section>`;
}
function timelineCardMarkup(game, card) {
  const era = CT.eraForCard(modeAt(game), card), art = CT.animalArt(modeAt(game), card);
  const visual = art || `<span>${era.symbol}</span><small>${safe(era.name)}</small>`;
  return `<article class="timeline-card ${art ? 'animal-timeline-card card-flippable' : ''}" data-id="${card.id}" ${art ? `role="button" tabindex="0" aria-label="${safe(card.title)}. Toca para ver la lámina y los datos."` : ''}><div class="card-visual era-${era.key}">${visual}</div><div class="card-content">${CT.categoryBadge(modeAt(game), card)}<h3>${safe(card.title)}</h3>${art ? `<p>${safe(card.detail || '')}</p>` : ''}<div class="year">${safe(CT.formatValue(modeAt(game), card))}</div></div></article>`;
}
function orderBoard(game, card, cards = card ? [card] : []) {
  const line = timelineCards(game), slots = [];
  for (let index = 0; index <= line.length; index++) {
    if (card) slots.push(pendingIndex === index
      ? `<div class="slot-confirm provisional-placement" data-index="${index}"><div class="slot-confirm-card"><small>Vista previa · sin confirmar</small><strong>${safe(card.title)}</strong><span aria-hidden="true">${safe(CT.hiddenLabel(modeAt(game)))}</span></div><button class="btn btn-primary btn-block" data-turn-action="confirm-place">Colocar carta →</button><button class="btn btn-ghost btn-block" data-turn-action="cancel-place">Cambiar</button></div>`
      : `<button class="slot" data-turn-action="select-slot" data-index="${index}" aria-label="${safe(CT.slotLabel(line, index))}"><span>${index === 0 ? "−" : "+"}</span></button>`);
    if (index < line.length) slots.push(timelineCardMarkup(game, line[index]));
  }
  const shown = cards.filter(c => !(pendingIndex !== null && c.id === card.id));
  const hand = card ? `<section class="turn-duel-hand"><div class="hand-title"><h3>Tus cartas</h3><small class="solo-lectores">${cards.length} en mano</small></div>${shown.length ? `<div class="hand turn-duel-cards${cards.length === 1 ? ' hand-solo' : ''}">${shown.map(c => { const on = pendingIndex === null && c.id === card.id; return `<button class="hand-card${on ? ' selected' : ''}" data-turn-action="select-card" data-id="${safe(c.id)}" aria-pressed="${on}">${CT.categoryBadge(modeAt(game), c)}<span class="hidden-date">${safe(CT.hiddenLabel(modeAt(game)))}</span>${CT.cardBack(modeAt(game))}<strong>${safe(c.title)}</strong></button>`; }).join('')}</div>` : '<p class="hint provisional-hand-note">La carta está en la línea como vista previa.</p>'}</section>` : '';
  return `${hand}<section class="turn-duel-board"><div class="hand-title"><h3>${safe(CT.timelineTitle(modeAt(game)))}</h3></div>${CT.timelineEnds(modeAt(game))}${CT.timelineMap?.(modeAt(game), line) || ''}<div class="timeline-wrap" tabindex="0" role="region" aria-label="Mesa de cartas, desplaza para ver más"><div class="timeline">${slots.join('')}</div></div></section>`;
}
function cifraBoard(game, card) {
  return `<section class="turn-duel-answer starter-presentation cifra-presentation">${CT.StarterPresentation.plate(modeAt(game), card, false, {kicker: 'Duelo por turnos'})}${CT.StarterPresentation.answer(modeAt(game), 'turn-cifra-input')}<button class="btn btn-primary btn-block" data-turn-action="submit-cifra">Enviar cifra</button></section>`;
}
async function share() {
  if (!current) return;
  const link = shareLink || CT.Links.invitation({turnDuel:current.id});
  // Con el enlace mandado el duelo sigue su curso esperando al rival: se vuelve a la lista de duelos.
  const toList = () => { if (current?.status === 'waiting' && !firstTurnOf(current)) window.dispatchEvent(new CustomEvent('continuum:duels-list')); };
  if (navigator.share) {
    const message = window.ContinuumLanguage?.current === 'en'
      ? { title: 'Turn-based duel in Continuum', text: 'Join my turn-based duel in Continuum' }
      : { title: 'Duelo por turnos en Continuum', text: 'Únete a mi duelo por turnos en Continuum' };
    try { await navigator.share({ ...message, url: link }); toList(); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(link); notify('Enlace copiado. Ya puedes enviárselo a tu rival.'); toList(); }
  catch { document.querySelector('.turn-duel-share details')?.setAttribute('open', ''); notify('Copia el enlace que aparece en la invitación.'); }
}
async function reshare(gameId) {
  const link = CT.Links.invitation({turnDuel:gameId});
  if (navigator.share) { try { await navigator.share({ title: window.ContinuumLanguage?.current === 'en' ? 'Continuum duel' : 'Duelo en Continuum', url: link }); return; } catch (error) { if (error.name === 'AbortError') return; } }
  await navigator.clipboard.writeText(link);
  notify('Enlace copiado. La invitación es la misma, no se crea otro duelo.');
}
// La barra de arriba de las mesas (`CT.UI.header`): volver, el título y nada más.
function topbar(title) {
  if (CT.UI?.header) return CT.UI.header('data-turn-action="back"', '', true, safe(title));
  return `<header class="topbar atlas-topbar atlas-game-topbar"><button class="icon-btn atlas-back" data-turn-action="back" aria-label="Volver a la pantalla anterior">←</button><div class="topbar-title">${safe(title)}</div><div class="atlas-topbar-actions"></div></header>`;
}
function render() {
  if (!current) return;
  const app = document.getElementById('app');
  const sameGame = app.querySelector('.turn-duel-shell')?.dataset.duelId === current.id;
  const oldWrap = app.querySelector('.timeline-wrap');
  const oldLeft = sameGame ? oldWrap?.scrollLeft || 0 : 0;
  const oldHandLeft = sameGame ? app.querySelector('.turn-duel-cards')?.scrollLeft || 0 : 0;
  const oldTop = sameGame ? window.scrollY : 0;
  const focused = document.activeElement;
  const oldInput = app.querySelector('#turn-cifra-input');
  const inputValue = oldInput?.value;
  const sameTurn = app.querySelector('.turn-duel-shell')?.dataset.turn === String(current.turnIndex);
  const firstTurn = firstTurnOf(current);
  const mine = current.turnUid === uid() || firstTurn;
  const pending = pendingMove(current.id);
  const hand = mine && !current.timeout && !pending ? handOf(current) : [];
  const card = chosenCard(hand);
  const waiting = current.status === 'waiting';
  const showInvite = waiting && !firstTurn, showBoard = !waiting || firstTurn || current.turnIndex > 0;
  const themes = compModes(current);
  // Encima del turno, el mazo que se juega (como en el resto de partidas), sin la consigna «Ordenar las cartas».
  const kindLabel = themes ? `Competición · tema ${themeAt(current) + 1} de ${themes.length} · ${CT.mode(modeAt(current)).name}` : current.kind === 'cifras' ? 'Escribir la cifra' : CT.mode(current.mode).name;
  // Por qué carta se va: en una competición, dentro del tema que se está jugando.
  const cardOf = () => themes ? `Carta ${Math.min(current.turnIndex - themeAt(current) * perTheme(current) + 1, perTheme(current))} de ${perTheme(current)} del tema` : `Carta ${Math.min(current.turnIndex + 1, current.total)} de ${current.total}`;
  const rival = current.players?.[current.playersOrder?.find(x => x !== uid())]?.alias || '';
  const finished = ended(current);
  const active = mine && (!waiting || firstTurn) && !finished && !current.timeout && !pending;
  const outsider = outsiderOf(current);
  const seconds = Number(current.seconds) || 0;
  // Con plazo, antes de ver la carta: qué carta toca, cuánto tiempo hay y, en la primera de quien crea, cancelar.
  const gate = active && !!card && seconds > 0 && !turnStarted;
  const heading = finished ? current.status === 'expired' ? 'Duelo caducado' : current.status === 'cancelled' ? 'Duelo cerrado' : 'Duelo terminado' : firstTurn ? 'Empiezas tú' : outsider ? 'Te retan a un duelo' : waiting ? current.invitedUid ? current.invitedUid === uid() ? 'Te han retado' : 'Reto enviado' : 'Invita a tu rival' : statusText(current);
  const waitingHint = current.invitedUid ? 'La invitación se acepta desde «Tus duelos», sin compartir enlaces.' : current.turnIndex ? 'Ya has hecho tu jugada: mándale el enlace a tu rival para que siga.' : 'Comparte el enlace para empezar la partida.';
  const link = shareLink || CT.Links.invitation({turnDuel:current.id});
  const nextTargets = cachedGames.filter(game => game.id !== current.id && game.status === 'playing' && game.turnUid === uid());
  // La cabecera es la de todas las mesas: volver, el nombre de la partida en la barra y debajo una
  // franja con la carta que va y una píldora por jugador (la de quien tiene el turno, resaltada).
  // Lo que no es una jugada normal (empezar, invitar, terminar…) se cuenta en una nota bajo ella.
  const topTitle = themes ? kindLabel : `Duelo · ${CT.mode(current.mode).name}`;
  const showCount = !finished && !outsider && !(waiting && !firstTurn);
  const cardNumber = () => themes ? Math.min(current.turnIndex - themeAt(current) * perTheme(current) + 1, perTheme(current)) : Math.min(current.turnIndex + 1, current.total);
  const unit = current.kind === 'cifras' && (current.plays || []).some(p => (p.points || 0) > 1) ? 'puntos' : 'aciertos';
  const note = firstTurn ? 'Juegas tú y después invitas a tu rival.' : outsider ? 'Mira cómo es antes de entrar.' : waiting ? waitingHint : finished ? 'Así queda la partida.' : '';
  const news = outsider ? '' : rivalMove(current);
  const html = `<div class="shell turn-duel-shell" data-duel-id="${safe(current.id)}" data-turn="${current.turnIndex}">
    ${topbar(topTitle)}
    <h1 class="solo-lectores" data-focus tabindex="-1">${safe(heading)}${rival && !waiting ? `, contra ${safe(shownAlias(rival))}` : ''}</h1>
    <div class="game-head game-head-slim turn-duel-head">${showCount ? `<div class="deck-count"><strong>${cardNumber()}</strong><span>de ${themes ? perTheme(current) : current.total}</span></div>` : ''}<section class="scoreboard-panel" aria-label="Marcador"><div class="scoreboard">${current.playersOrder.map(player => { const mine = player === uid(); const name = mine ? (current.players?.[player]?.alias || 'Jugador') : shownAlias(current.players?.[player]?.alias || 'Jugador'); const activePlayer = current.turnUid === player && !finished; return `<span class="score ${activePlayer ? 'active' : ''}"${activePlayer ? ' aria-current="true"' : ''} data-player="${safe(player)}"><i class="score-avatar">${CT.Avatares?.forUser(name, player, { size: 40 }) || safe(name.trim().charAt(0).toUpperCase() || '?')}</i><span class="score-copy"><b>${safe(name)}${mine ? ' · tú' : ''}</b></span><em><strong>${current.scores?.[player] || 0}</strong><small>${unit}</small></em></span>`; }).join('')}</div></section></div>
    <section class="turn-duel-screen">
      ${news}
      ${note ? `<header class="turn-duel-state"><h2>${safe(heading)}</h2><p>${note}</p></header>` : ''}
      ${outsider ? `<div class="panel turn-duel-share turn-duel-preview"><h2${rival ? namesAttr([shownAlias(rival)]) : ''}>${rival ? `${safe(shownAlias(rival))} te reta` : 'Te retan a un duelo'}</h2><p>${safe(kindLabel)} · ${current.total} ${current.total === 1 ? 'carta' : 'cartas'} · ${seconds ? `${seconds} s por carta` : 'sin tiempo por carta'}. Cada uno juega su carta cuando puede; caduca a los 7 días sin actividad.</p><button class="btn btn-primary btn-block" data-turn-action="accept">Aceptar y jugar</button><button class="btn btn-ghost btn-block" data-turn-action="refuse">Rechazar</button></div>` : ''}
      ${gate ? `<div class="panel turn-duel-gate"><h2>${firstTurn ? 'Tu primera carta' : 'Te toca'}</h2><p>${cardOf()}. Tienes ${seconds} s para ${current.kind === 'cifras' ? 'escribir la cifra' : hand.length > 1 ? 'colocar una de tus cartas' : 'colocarla'}: el tiempo empieza al pulsar «${hand.length > 1 ? 'Ver tus cartas' : 'Ver la carta'}».</p><button class="btn btn-primary btn-block" data-turn-action="start-turn">${hand.length > 1 ? 'Ver tus cartas' : 'Ver la carta'}</button>${firstTurn ? '<button class="btn btn-ghost btn-block" data-turn-action="decline-own">Cancelar el duelo</button>' : ''}</div>` : ''}
      ${showInvite && !outsider ? current.invitedUid ? `<div class="panel turn-duel-share"><h2${current.invitedUid !== uid() && current.invitedAlias ? namesAttr([current.invitedAlias]) : ''}>${current.invitedUid === uid() ? 'Te han retado' : `Reto enviado a ${safe(current.invitedAlias || 'tu rival')}`}</h2><p>${current.invitedUid === uid() ? (compModes(current) ? 'Mismos temas. Cartas nuevas para otra partida.' : 'Mismo mazo y modalidad. Cartas nuevas para otra partida.') : 'La invitación ya le aparece en «Tus duelos». No necesitas enviar otro enlace.'}</p>${current.invitedUid === uid() ? '<button class="btn btn-primary" data-turn-action="accept">Aceptar el duelo</button><button class="btn btn-ghost" data-turn-action="decline">Rechazar</button>' : ''}</div>` : `<div class="panel turn-duel-share"><span class="turn-duel-share-icon" aria-hidden="true">↗</span><h2>Una partida, dos móviles</h2><p>Envía la invitación por WhatsApp, mensaje o la aplicación que prefieras.</p><button class="btn btn-primary btn-block" data-turn-action="share">Compartir el duelo</button><details><summary>Ver enlace de invitación</summary><code>${safe(link)}</code></details><small>Tu rival empieza su turno cuando abra el enlace.</small></div>` : ''}
      ${news ? '' : lastMove(current)}
      ${news ? '' : solution(current)}
      ${pending ? `<div class="turn-duel-status" role="status"><b>${sending.has(pending.operationId) ? 'Enviando jugada…' : 'Jugada guardada en este móvil, pendiente de confirmar'}</b><p>No vuelvas a jugar esta carta. Se enviará al recuperar la conexión, sin cambiar tu respuesta ni tu tiempo.</p>${delivery ? `<p>${safe(delivery)}</p>` : ''}<button class="btn btn-secondary" data-turn-action="retry">Comprobar y reintentar</button></div>` : delivery ? `<p class="turn-duel-status" role="status">${safe(delivery)}</p>` : ''}
      ${!waiting && !finished && !mine ? '<p class="turn-duel-status" role="status">Tu rival está jugando. La partida se actualizará sola.</p>' : ''}
      ${turnClockMarkup(active && !!card && !gate)}
      ${showBoard && !outsider && current.kind === 'orden' ? orderBoard(current, active && !gate ? card : null, hand) : ''}
      ${active && !gate && current.kind === 'cifras' && card ? cifraBoard(current, card) : ''}
      ${active && !card ? '<p role="alert">No se pudo cargar la carta. Actualiza Continuum en los dos móviles.</p>' : ''}
      ${finished ? `<p class="turn-duel-status">${safe(current.resultText || 'Gracias por jugar.')}</p>` : ''}
      ${!active && (finished || nextTargets.length) ? `<div class="turn-duel-actions">${finished && current.playersOrder.length === 2 ? '<button class="btn btn-primary" data-turn-action="rematch">Revancha</button>' : ''}${nextTargets.length ? `<button class="btn btn-secondary" data-turn-action="next" aria-label="Ver los duelos pendientes en Tus duelos">Ver los pendientes <small>(${nextTargets.length})</small></button>` : ''}${finished && !nextTargets.length ? '<button class="btn btn-secondary" data-turn-action="next">Volver a Tus duelos</button>' : ''}</div>` : ''}
      ${!finished && !active ? `<p class="hint">${recordatorio() ? 'Recordatorio a las 24 horas y a los 3 días. ' : ''}Caduca a los 7 días sin actividad.</p>` : ''}
    </section></div>`;
  const mismaPantalla = app.dataset.screen === 'turn-duel';
  app.dataset.screen = 'turn-duel';
  // Como en CT.paint: las imágenes que siguen a la vista conservan su nodo y no parpadean en Safari.
  if (mismaPantalla && CT.conservaImagenes) CT.conservaImagenes(app, () => { app.innerHTML = html; });
  else app.innerHTML = html;
  CT.applyTimelineZoom?.(app);
  const wrap = app.querySelector('.timeline-wrap');
  if (wrap) wrap.scrollLeft = oldLeft;
  // La fila de la mano conserva su desplazamiento al repintar y enseña entera la carta elegida.
  const row = app.querySelector('.turn-duel-cards');
  if (row) {
    row.scrollLeft = oldHandLeft;
    const chosen = row.querySelector('.hand-card.selected');
    if (chosen) {
      const box = chosen.getBoundingClientRect(), frame = row.getBoundingClientRect();
      if (box.left < frame.left) row.scrollLeft -= frame.left - box.left + 4;
      else if (box.right > frame.right) row.scrollLeft += box.right - frame.right + 4;
    }
  }
  const input = app.querySelector('#turn-cifra-input');
  if (sameTurn && input && inputValue !== undefined) {
    input.value = inputValue;
    if (focused === oldInput) input.focus({ preventScroll: true });
  }
  if (focused?.dataset.turnAction === 'select-slot') app.querySelector('[data-turn-action="confirm-place"]')?.focus({ preventScroll: true });
  window.scrollTo({ left: 0, top: oldTop, behavior: 'instant' });
  startTurnClock(active && !!card && !gate);
  // Arrastrar una carta hasta un hueco lleva, como en el resto de mesas, a la confirmación.
  if (active && card && !gate && current.kind === 'orden') CT.enableDrag?.({
    cardSelector: '.turn-duel-hand .hand-card', slotSelector: '.turn-duel-board .slot', parseCardId: id => id,
    onDrop: (dropped, index) => {
      if (!current || !handOf(current).some(c => String(c.id) === String(dropped))) return;
      selectedId = dropped; pendingIndex = index; render();
    }
  });
  // Al abrir el duelo, la portada de lo que se juega, como en el resto de modalidades (una vez por duelo y sesión).
  if (!sameGame && !ended(current)) {
    const key = `turn:${current.id}`;
    if (compModes(current)) CT.UI?.gameSplash?.({ title: gameLabel(current), key }); else CT.UI?.deckSplash?.(current.mode, { key });
  }
}
async function place(index) {
  if (!Number.isInteger(index) || index < 0 || !current || index > timelineCards(current).length) return;
  return queueMove({ index, cardId: chosenCard(handOf(current))?.id });
}
async function submitCifra() {
  if (!current || current.kind !== 'cifras') return;
  const value = CT.Duelo.Cifras.leer(current.mode, document.getElementById('turn-cifra-input')?.value || '');
  if (value === null) return notify('Escribe una cifra válida.');
  CT.Effects?.stamp();
  return queueMove({ respuesta: value });
}
// Lo que el duelo guarda en el móvil va por CT.Storage, que lo separa por cuenta (y al borrarla se
// va con ella) y avisa si no se puede guardar. Lo guardado antes, sin separar, se lee una vez y se muda.
function guardado(key) {
  const value = CT.Storage.getItem(key);
  if (value !== null) return value;
  try {
    const antiguo = localStorage.getItem(key);
    if (antiguo !== null && CT.Storage.setItem(key, antiguo)) localStorage.removeItem(key);
    return antiguo;
  } catch { return null; }
}
const outboxKey = () => `continuum-duel-outbox-${uid()}`;
function outbox() { try { return JSON.parse(guardado(outboxKey()) || '{}'); } catch { return {}; } }
function pendingMove(gameId) { return outbox()[gameId]; }
function savePending(gameId, move) {
  const saved = outbox();
  if (move) saved[gameId] = move; else delete saved[gameId];
  CT.Storage.setItem(outboxKey(), JSON.stringify(saved));
}
async function queueMove(extra) {
  if (!current || !(firstTurnOf(current) || (current.status === 'playing' && current.turnUid === uid())) || pendingMove(current.id)) return;
  // Con plazo (`seconds`), agotarlo manda la jugada como fallo por tiempo; sin plazo, `ms` es solo un dato.
  const ms = Math.max(0, Date.now() - (enteredAt || Date.now()));
  const tope = Number(current.seconds) > 0 ? Number(current.seconds) * 1000 : TURN_SECONDS * 1000 - 1;
  const move = { ...extra, ms: Math.min(ms, tope), timeout: !!extra.timeout, gameId: current.id, turnIndex: current.turnIndex, uid: uid(), operationId: id() };
  try { savePending(current.id, move); }
  catch { return notify('No hay espacio para proteger el envío. Libera almacenamiento antes de continuar.'); }
  delivery = '';
  return sendPending(move);
}
async function sendPending(move) {
  if (!move || move.uid !== uid() || sending.has(move.operationId)) return;
  sending.add(move.operationId);
  if (current?.id === move.gameId) render();
  let result;
  try {
    result = await runTransaction(db, async tx => {
      // Aquí no se usa `current`: una instantánea, la navegación o un reintento pueden cambiarlo.
      const ref = doc(db, 'turnDuels', move.gameId), game = (await tx.get(ref)).data();
      if (game?.plays?.[move.turnIndex]?.operationId === move.operationId) return 'confirmed';
      const first = firstTurnOf(game) && game.playersOrder[0] === move.uid;
      if (!game || ended(game) || inactive(game) || game.turnIndex !== move.turnIndex || (game.turnUid !== move.uid && !first)) return 'superseded';
      // La carta elegida tiene que seguir en la mano de quien juega; una jugada guardada por una
      // versión anterior (sin `cardId`) juega la primera, que es la de su turno.
      const card = game.kind === 'orden' ? chosenCard(handOf(game, move.uid), move.cardId) : localCard(game);
      if (!card) throw Error('No se pudo cargar la carta.');
      const nextIndex = game.turnIndex + 1, finished = nextIndex >= game.total;
      const play = { uid: move.uid, cardId: card.id, operationId: move.operationId, ms: move.ms, timeout: move.timeout, at: Timestamp.now() };
      let line = game.timeline || [], points = 0;
      if (game.kind === 'cifras') {
        play.respuesta = move.timeout ? 0 : move.respuesta;
        // Cada carta es un acierto o no, como en el duelo por enlace. Una partida que empezó cuando se
        // sumaban puntos (hasta 100 por carta) sigue con ellos, para no mezclar las dos cuentas.
        const conPuntos = (game.plays || []).some(p => (p.points || 0) > 1);
        play.points = points = move.timeout ? 0 : conPuntos ? CT.Duelo.Cifras.puntosCarta(game.mode, card, play, TURN_SECONDS * 1000) : CT.Duelo.Cifras.acierto(game.mode, card, play) ? 1 : 0;
      } else {
        play.index = move.timeout ? -1 : move.index;
        play.correct = !move.timeout && correctPlacement(game, card, move.index);
        // En una competición la línea visible se rehace desde las jugadas; la guardada solo suma la carta acertada.
        if (play.correct) { points = 1; if (compModes(game)) line = [...line, card.id]; else { line = timelineCards(game).map(c => c.id); line.splice(move.index, 0, card.id); } }
      }
      tx.update(ref, { plays: [...(game.plays || []), play], timeline: line, scores: { ...game.scores, [move.uid]: (game.scores?.[move.uid] || 0) + points }, turnIndex: nextIndex, turnUid: first || finished ? null : game.playersOrder[(nextIndex + (game.starter || 0)) % 2], status: first ? 'waiting' : finished ? 'finished' : 'playing', updatedAt: serverTimestamp(), resultText: finished ? 'Los dos jugadores han completado la partida.' : null });
      return 'confirmed';
    });
    // No se borra una jugada más nueva guardada desde otra pestaña u otra cuenta.
    if (move.uid === uid() && pendingMove(move.gameId)?.operationId === move.operationId) savePending(move.gameId, null);
    if (current?.id === move.gameId) delivery = result === 'confirmed' ? 'Jugada confirmada' : 'La partida ya cambió o terminó. No se ha repetido la jugada.';
  } catch (error) {
    if (current?.id === move.gameId) delivery = error.code === 'permission-denied' ? 'No se pudo confirmar el envío. Inténtalo de nuevo en unos segundos.' : 'Esperando conexión para confirmar tu jugada.';
    if (error.code !== 'permission-denied') { clearTimeout(retryTimer); retryTimer = setTimeout(retryPending, 15000); }
  } finally {
    sending.delete(move.operationId);
    if (current?.id === move.gameId) render();
  }
}
function retryPending() { return Promise.all(Object.values(outbox()).map(sendPending)); }
window.addEventListener('online', retryPending);
// `competition` ({ rounds, cards }) crea una competición: temas al azar y las mismas cartas por tema.
async function create(mode, kind, back, competition = null) {
  askTurnAlerts();
  if (busy) return;
  busy = true;
  try {
  onBack = back;
  if (!competition && !CT.published(mode)) throw Error(HIDDEN_DECK);
  if (competition) {
    const themes = CT.Tournament.create(competition.rounds, competition.cards).queue.slice(0, MAX_THEMES);
    mode = COMP + themes.join(','); kind = 'orden';
  }
  // Se reaprovecha una invitación propia aún sin mandar, pero solo si se juega igual: mismo mazo, prueba y tiempo.
  const seconds = CT.Tiempo?.get?.('amigos', 15) || 0;
  const existing = competition ? null : (await list()).find(g => g.status === 'waiting' && !g.invitedUid && g.playersOrder[0] === uid() && g.mode === mode && g.kind === kind && (Number(g.seconds) || 0) === seconds);
  if (existing) { shareLink = ''; subscribe(existing.id); return; }
  const draftKey = `continuum-duel-draft-${uid()}-${mode}-${kind}`;
  const gameId = guardado(draftKey) || id();
  CT.Storage.setItem(draftKey, gameId);
  // Las reglas admiten hasta 30 cartas por partida: en una competición, temas × cartas por tema.
  const total = competition ? compTotal(mode, competition.cards) : kind === 'cifras' ? CT.Duelo.Cifras.CARTAS : TOTAL;
  const seed = CT.Duelo.crearSemilla(), openingCard = competition ? themeDeal({ mode, seed, total }, 0)[0]?.id : kind === 'orden' ? CT.Duelo.reparto(mode, seed, total)[0] : null;
  const game = { id: gameId, mode, kind, seed, total, seconds, turnIndex: 0, turnUid: null, playersOrder: [uid()], players: { [uid()]: { alias: alias() } }, status: 'waiting', plays: [], timeline: openingCard == null ? [] : [openingCard], scores: { [uid()]: 0 }, createdAt: serverTimestamp(), updatedAt: serverTimestamp() };
  shareLink = CT.Links.invitation({turnDuel:gameId});
  await CT.creationSlot?.();
  await runTransaction(db, async tx => { const ref = doc(db, 'turnDuels', gameId); if (!(await tx.get(ref)).exists()) { tx.set(ref, game); tx.set(doc(db, 'creationQuota', uid()), { lastCreatedAt: serverTimestamp(), kind: 'turnDuel', target: gameId }); } });
  CT.Storage.removeItem(draftKey);
  await navigator.clipboard?.writeText(shareLink).catch(() => {}); notify('Duelo creado. Juega tu primera carta y después invita a tu rival.');
  subscribe(gameId);
  } finally { busy = false; }
}
async function join(gameId, back, accept = false) {
  onBack = back;
  const ref = doc(db, 'turnDuels', gameId);
  await runTransaction(db, async tx => {
    const game = (await tx.get(ref)).data();
    if (!game) throw Error('no encontrado');
    if (game.playersOrder.includes(uid()) || ended(game) || inactive(game)) return;
    if (!publishedGame(game)) throw Error(HIDDEN_DECK);
    if (game.invitedUid && !accept) return;
    if (game.status !== 'waiting' || game.playersOrder.length >= 2 || (game.invitedUid && game.invitedUid !== uid())) throw Error('invitación');
    const playersOrder = [...game.playersOrder, uid()];
    tx.update(ref, { playersOrder, players: { ...game.players, [uid()]: { alias: alias() } }, scores: { ...game.scores, [uid()]: 0 }, timeline: game.kind === 'orden' && !game.timeline?.length ? [deckCards(game)[0].id] : game.timeline, status: 'playing', turnUid: playersOrder[((game.turnIndex || 0) + (game.starter || 0)) % 2], updatedAt: serverTimestamp() });
  });
  subscribe(gameId);
}
// Al entrar en tu turno se anota cuándo empezó (`enteredAt`). Si el duelo tiene plazo (`seconds`), esa
// hora se guarda en el móvil para que salir y volver no reinicie el reloj; sin plazo, la carta espera lo
// que haga falta y `ms` es solo un dato.
function prepareTurn() {
  if (!firstTurnOf(current) && (current?.status !== 'playing' || current.turnUid !== uid())) return;
  const key = `${current.id}-${current.turnIndex}`;
  if (preparingTurn !== key) {
    preparingTurn = key;
    const saved = Number(guardado(`continuum-duel-turn-start-${key}`));
    // Con plazo, el reloj no empieza al abrir el duelo sino al pulsar «Ver la carta» en la pantalla que avisa del
    // plazo (`startTurn`). Si ya había empezado (se salió y se vuelve), sigue donde iba.
    if (Number(current.seconds) > 0) { turnStarted = saved > 0 && saved <= Date.now(); enteredAt = turnStarted ? saved : 0; }
    else { turnStarted = true; enteredAt = Date.now(); }
  }
}
function startTurn() {
  if (!current || turnStarted) return;
  enteredAt = Date.now(); turnStarted = true;
  CT.Storage.setItem(`continuum-duel-turn-start-${current.id}-${current.turnIndex}`, String(enteredAt));
  render();
}
// Un duelo por enlace en el que aún no estás: antes de entrar se ve quién reta, con qué mazo y qué plazo, y se puede
// rechazar. Antes, abrir el enlace te sentaba directamente y, si te tocaba, el reloj ya corría.
const outsiderOf = game => !!game && game.status === 'waiting' && !game.invitedUid && !game.playersOrder?.includes(uid());
async function openExisting(gameId, back) {
  onBack = back;
  const game = await getDoc(doc(db, 'turnDuels', gameId)).then(snap => snap.data(), () => null);
  if (outsiderOf(game)) { subscribe(gameId); return; }
  return join(gameId, back);
}
// La barra y el aviso del plazo del turno, si la partida lo lleva.
let turnClock = null;
function turnClockMarkup(active) {
  const seconds = Number(current?.seconds) || 0;
  if (!seconds || !active) return '';
  return CT.Tiempo?.bar?.(seconds * 1000 - (Date.now() - enteredAt), seconds * 1000) || '';
}
function startTurnClock(active) {
  turnClock?.stop(); turnClock = null;
  const seconds = Number(current?.seconds) || 0;
  if (!seconds || !active || !CT.Tiempo) return;
  const turn = current.turnIndex, gameId = current.id;
  turnClock = CT.Tiempo.clock({ empezadoEn: enteredAt, ms: seconds * 1000, root: document.getElementById('app'), onTimeout: () => {
    if (current?.id !== gameId || current.turnIndex !== turn || pendingMove(gameId)) return;
    queueMove(current.kind === 'cifras' ? { respuesta: 0, timeout: true } : { index: -1, timeout: true, cardId: chosenCard(handOf(current))?.id });
  } });
}
// Devuelve si alguna jugada propia ha dejado una lámina nueva en el álbum.
function discoverOwnPlays(game) {
  let nueva = false;
  (game.plays || []).forEach((play, turn) => {
    const mode = modeAt(game, turn);
    const card = CT.cards(mode).find(c => c.id === play.cardId);
    nueva = CT.Progreso?.discover?.({
      mode, cardId: play.cardId, mine: play.uid === uid(),
      correct: !play.timeout && (game.kind === 'cifras'
        ? !!card && CT.Duelo.Cifras.acierto(game.mode, card, play)
        : play.correct === true)
    }) || nueva;
  });
  return nueva;
}
function subscribe(gameId) {
  stop?.();
  stop = onSnapshot(doc(db, 'turnDuels', gameId), snap => {
    const next = snap.data(); if (!next) return;
    const previousTurn = current?.turnIndex;
    const wasPlayingAway = current?.status === 'playing' && current.turnUid !== uid();
    const newPlay=current?.id===gameId && current?.plays && next.plays?.length===current.plays.length+1 ? next.plays.at(-1) : null;
    const ownPlay=current?.plays && next.plays?.length===current.plays.length+1 ? next.plays.at(-1) : null;
    if(ownPlay?.uid===uid())CT.Effects?.feedback(next.kind==='cifras'?ownPlay.points>0:ownPlay.correct===true);
    // El duelo acaba de terminar delante de ti (no al abrir uno ya terminado).
    const justEnded = current?.id === gameId && !ended(current) && ['finished', 'resigned'].includes(next.status);
    current = asVisible({ ...next, id: gameId, shareLink });
    if (discoverOwnPlays(current) && ownPlay?.uid === uid()) CT.Effects?.discovery?.();
    if (justEnded) CT.Effects?.transition?.('end');
    // Terminar una competición por turnos también la cierra entera (logro «Vuelta completa»).
    if (current.status === 'finished' && compModes(current) && current.playersOrder.includes(uid())) {
      const logros = CT.Progreso?.finishCompetition?.({ clave: `turnos:${gameId}` }) || [];
      if (logros.length) { CT.Effects?.achievement?.(); notify(`Logro: ${logros[0].name}`, t => `Achievement: ${t(logros[0].name)}`); }
    }
    if (previousTurn !== current.turnIndex) { pendingIndex = null; selectedId = null; delivery = ''; }
    prepareTurn();
    if (wasPlayingAway && current.turnUid === uid() && !ended(current)) { CT.Effects?.transition?.('turn'); notify('Tu rival ya ha jugado. Te toca.', () => 'Your opponent has played. It’s your turn.'); }
    render();
    // Una carta bien colocada (tuya o de tu rival, si estás mirando) cae en la línea con el
    // mismo golpe que en el resto de partidas.
    if (newPlay && next.kind !== 'cifras' && newPlay.correct === true && !newPlay.timeout) {
      const placed = [...document.querySelectorAll('#app .turn-duel-board .timeline-card[data-id]')].find(el => el.dataset.id === String(newPlay.cardId));
      if (placed) CT.celebrateCard?.(placed);
    }
    const pending = pendingMove(gameId);
    if (pending && !snap.metadata?.fromCache) sendPending(pending);
  }, () => notify('No se pudo sincronizar el duelo.'));
}
async function cancel(gameId, expectedStatus) {
  await runTransaction(db, async tx => {
    const ref = doc(db, 'turnDuels', gameId), game = (await tx.get(ref)).data();
    if (!game || !(game.playersOrder.includes(uid()) || game.invitedUid === uid())) throw Error('No perteneces a este duelo.');
    if (!['waiting', 'playing'].includes(game.status)) return;
    if (expectedStatus && game.status !== expectedStatus) throw Error('La partida ha cambiado. Vuelve a revisarla antes de cerrarla.');
    const playing = game.status === 'playing';
    tx.update(ref, { status: playing ? 'resigned' : 'cancelled', turnUid: null, closedBy: uid(), ...(playing ? { winnerUid: game.playersOrder.find(player => player !== uid()) } : {}), updatedAt: serverTimestamp(), resultText: playing ? `${alias()} se ha rendido. Gana su rival.` : 'Invitación cancelada. No cuenta como derrota.' });
  });
}
async function list() {
  if (!uid()) return [];
  retryPending();
  const results = await Promise.all([
    getDocs(query(collection(db, 'turnDuels'), where('playersOrder', 'array-contains', uid()))),
    getDocs(query(collection(db, 'turnDuels'), where('invitedUid', '==', uid()))),
    getDocs(collection(db, 'duelPreferences', uid(), 'archived')),
    getDocs(collection(db, 'duelPreferences', uid(), 'blocked'))
  ]);
  archivedIds = new Set(results[2].docs.map(d => d.id));
  blockedPlayers = new Map(results[3].docs.map(d => [d.id, d.data().alias || 'Jugador']));
  cachedGames = [...new Map(results.slice(0, 2).flatMap(s => s.docs.map(d => [d.id, asVisible({ ...d.data(), id: d.id })]))).values()];
  cachedGames.forEach(discoverOwnPlays);
  return cachedGames;
}
// Avisa con `change` de cualquier cambio en tus duelos (los de `turnDuels` y los de `quickRooms`: lo que juega el rival,
// un reto nuevo, una rendición…) mientras el juego está abierto. Se rehace si cambia la cuenta o si la escucha se corta,
// y al volver a la app se reabre la conexión, que puede haberse quedado colgada.
function watch(change) {
  let stops = [], retry = null, timer = null;
  const soon = () => { clearTimeout(timer); timer = setTimeout(change, 300); };
  const listen = () => {
    clearTimeout(retry); stops.forEach(end => end()); stops = [];
    const me = auth.currentUser?.uid;
    if (!me) return;
    stops = [['turnDuels', 'playersOrder', 'array-contains'], ['turnDuels', 'invitedUid', '=='], ['quickRooms', 'members', 'array-contains'], ['quickRooms', 'invitedUid', '==']].map(([name, field, op]) => {
      let first = true;
      return onSnapshot(query(collection(db, name), where(field, op, me)), snap => {
        if (first) { first = false; return; }
        if (!snap.metadata.hasPendingWrites && snap.docChanges().length) soon();
      }, () => { clearTimeout(retry); retry = setTimeout(listen, 60000); });
    });
  };
  auth.onAuthStateChanged(listen);
  import('../retos/quick-online.js').then(m => m.watchReturn()).catch(() => {});
}
async function archive(gameId, restore = false) {
  const ref = doc(db, 'duelPreferences', uid(), 'archived', gameId);
  if (restore) await deleteDoc(ref); else await setDoc(ref, { updatedAt: serverTimestamp() });
}
async function block(player, name, unblock = false) {
  const ref = doc(db, 'duelPreferences', uid(), 'blocked', player);
  if (unblock) await deleteDoc(ref); else await setDoc(ref, { alias: String(name || 'Jugador').slice(0, 24), updatedAt: serverTimestamp() });
  // La misma lista que usa «Denunciar o bloquear» en el resto del juego.
  void CT.Bloqueos?.reload?.();
}
function headToHead(player, games = cachedGames) {
  const totals = { orden: { wins: 0, losses: 0, draws: 0 }, cifras: { wins: 0, losses: 0, draws: 0 } };
  for (const g of games) {
    if (!['finished', 'resigned'].includes(g.status) || !g.playersOrder.includes(uid()) || !g.playersOrder.includes(player) || !totals[g.kind]) continue;
    const diff = g.status === 'resigned' ? g.winnerUid === uid() ? 1 : -1 : (g.scores?.[uid()] || 0) - (g.scores?.[player] || 0);
    totals[g.kind][diff > 0 ? 'wins' : diff < 0 ? 'losses' : 'draws']++;
  }
  return totals;
}
// El cara a cara con cada amigo: todas las partidas terminadas contra esa persona, juntas (ordenar y
// cifras), de más a menos jugadas. «Tú 3 — 1 Mario».
function rivalStandings(games = cachedGames, quick = []) {
  const found = new Map(rivals(games).map(r => {
    const t = headToHead(r.uid, games);
    const wins = t.orden.wins + t.cifras.wins, losses = t.orden.losses + t.cifras.losses, draws = t.orden.draws + t.cifras.draws;
    return [r.uid, { ...r, wins, losses, draws, played: wins + losses + draws }];
  }));
  // Los duelos terminados de Retos rápidos cuentan contra la misma persona, en el mismo marcador.
  for (const x of quick) {
    if (!x.done || !x.rivalUid || !['win', 'loss', 'draw'].includes(x.result)) continue;
    const r = found.get(x.rivalUid) || { uid: x.rivalUid, alias: x.rival, favorite: favoriteIds().includes(x.rivalUid), wins: 0, losses: 0, draws: 0, played: 0 };
    r[x.result === 'win' ? 'wins' : x.result === 'loss' ? 'losses' : 'draws']++; r.played++;
    found.set(x.rivalUid, r);
  }
  return [...found.values()].filter(r => r.played > 0).sort((a, b) => b.played - a.played || b.wins - a.wins);
}
function standingsMarkup(games = cachedGames, quick = []) {
  const rows = rivalStandings(games, quick);
  if (!rows.length) return '<p class="hint">Cuando termines un duelo por turnos con un amigo, aquí verás cuántas veces ha ganado cada uno.</p>';
  return `<ol class="duel-standings">${rows.map(r => {
    const fallback = r.unnamed ? unnamed : '';
    return `<li><span class="duel-standings-avatar">${CT.Avatares?.forUser(r.alias, r.uid, { size: 44 }) || ''}</span><span class="duel-standings-who"><b${fallback}>${safe(shownAlias(r.alias))}</b><small>${r.played} ${r.played === 1 ? 'duelo' : 'duelos'}${r.draws ? ` · ${r.draws} ${r.draws === 1 ? 'empate' : 'empates'}` : ''}</small></span><span class="duel-standings-score"${fallback} aria-label="Tú ${r.wins} victorias, ${safe(shownAlias(r.alias))} ${r.losses}"><b class="${r.wins > r.losses ? 'is-ahead' : ''}">${r.wins}</b><i aria-hidden="true">–</i><b class="${r.losses > r.wins ? 'is-ahead' : ''}">${r.losses}</b><small aria-hidden="true"${fallback}>Tú · ${safe(shownAlias(r.alias))}</small></span></li>`;
  }).join('')}</ol><p class="hint">Primero tus victorias y después las de tu amigo. Cancelaciones y caducidades no cuentan.</p>`;
}
async function standings() { return standingsMarkup(await list(), await Promise.resolve(CT.Quick?.duels?.() || []).catch(() => [])); }
// Una fila de un duelo por turnos de Retos rápidos, con el mismo aspecto que las de Grandes colecciones.
function quickRowMarkup(x) {
  const archived = archivedIds.has(x.code), code = safe(x.code);
  const archive = label => `<button class="btn btn-ghost" data-action="archive-turn-duel" data-turn-id="${code}" data-restore="${archived}">${archived ? 'Restaurar' : label}</button>`;
  // Las mismas acciones que en las colecciones: revancha y archivar al terminar, rendirse en marcha, y cancelar o reenviar
  // la invitación mientras nadie la ha abierto. Un reto que te han mandado se puede rechazar.
  const acts = x.done ? `${x.rivalUid && x.result ? `<button class="btn btn-ghost" data-action="rematch-quick-duel" data-quick-code="${code}">Revancha</button>` : ''}${archive('Archivar')}`
    : x.grupo === 'retado' ? `<button class="btn btn-ghost" data-action="close-quick-duel" data-quick-code="${code}" data-mode="decline">Rechazar</button>`
    : x.canCancel ? `<button class="btn btn-ghost" data-action="close-quick-duel" data-quick-code="${code}" data-mode="cancel">Cancelar invitación</button>${x.host ? `<button class="btn btn-ghost" data-action="reshare-quick-duel" data-quick-code="${code}">Reenviar enlace</button>` : ''}`
    : x.canResign ? `<button class="btn btn-ghost" data-action="close-quick-duel" data-quick-code="${code}" data-mode="resign">Rendirse</button>` : '';
  const avatar = CT.Avatares?.forUser(x.rival, x.rivalUid, { size: 44 }) || '';
  // Los duelos por turnos de Grandes colecciones también los lleva Retos rápidos (`collection`: el mazo).
  const section = x.collection ? 'Grandes colecciones' : 'Retos rápidos';
  // En un duelo de dos la plaza vacía y un apodo real pueden decir «tu amigo».
  // La etiqueta accesible y el marcador necesitan la misma distinción.
  const pending = x.players === 2 && !x.rivalIn && !x.rivalUid;
  const rivals = pending ? [] : x.rivalUid ? [x.rival] : null;
  const names = rivals ? ` data-i18n-names="${safe(JSON.stringify(rivals))}"` : '';
  const player = pending ? ' data-i18n-pending' : x.rivalUid ? ' data-i18n-player' : '';
  return `<div class="turn-duel-profile-row turn-duel-row-${safe(x.grupo)}"><button class="turn-duel-entry${x.pendiente ? ' is-pending' : ''}" data-action="${x.grupo === 'retado' ? 'preview-quick-invite' : 'open-quick-duel'}" data-quick-code="${safe(x.code)}"${names} aria-label="${safe(`${x.rival}, ${section}, ${x.deck}. ${x.estado}. ${x.detalle}. ${x.marcador}`)}"><span class="turn-duel-entry-avatar">${avatar}</span><span class="turn-duel-entry-copy"><b${player}>${safe(x.rival)}</b><small>${section} · ${safe(x.deck)}</small><span class="turn-duel-entry-state">${safe(x.estado)} <em>· ${safe(x.detalle)}</em></span>${x.marcador ? `<span class="turn-duel-entry-score"${names}>${safe(x.marcador)}</span>` : ''}</span><i aria-hidden="true">→</i></button><div class="turn-duel-row-actions">${acts}</div></div>`;
}
function profileMarkup(games, extras = []) {
  const visible = games.filter(g => !archivedIds.has(g.id));
  // Primero lo que espera algo de ti (tu turno, retos recibidos), después lo que espera
  // al rival y, plegado al final, el historial.
  const groups = [ ['Tu turno', g => (g.status === 'playing' && g.turnUid === uid()) || firstTurnOf(g)], ['Te han retado', g => g.status === 'waiting' && g.invitedUid === uid()], ['Esperando al rival', g => g.status === 'playing' && g.turnUid !== uid()], ['Invitaciones enviadas', g => g.status === 'waiting' && g.invitedUid !== uid() && !firstTurnOf(g)], ['Historial', ended] ];
  const row = g => {
    const rivalUid = g.playersOrder?.find(player => player !== uid()) || g.invitedUid;
    const archived = archivedIds.has(g.id), e = CT.Duelo.estadoTurnos(g, uid()), avatar = CT.Avatares?.forUser(e.rival, rivalUid, { size: 44 }) || '';
    // La fila entera es el botón que entra en el duelo: quién, de qué mazo, a quién le
    // toca, por qué carta vais y cómo va el marcador, sin tener que abrirlo para saberlo.
    return `<div class="turn-duel-profile-row turn-duel-row-${e.grupo}"><button class="turn-duel-entry${e.pendiente ? ' is-pending' : ''}" data-action="open-turn-duel" data-turn-id="${safe(g.id)}" aria-label="${safe(`${e.rival}, ${gameLabel(g)}. ${e.estado}. ${e.detalle}. ${e.marcador}`)}"><span class="turn-duel-entry-avatar">${avatar}</span><span class="turn-duel-entry-copy"><b>${safe(e.rival)}</b><small>${safe(gameLabel(g))} · ${g.kind === 'cifras' ? 'Cifras' : 'Ordenar'}</small><span class="turn-duel-entry-state">${safe(e.estado)} <em>· ${safe(e.detalle)}</em></span>${e.marcador ? `<span class="turn-duel-entry-score">${safe(e.marcador)}</span>` : ''}</span><i aria-hidden="true">→</i></button><div class="turn-duel-row-actions">${ended(g) ? `${g.playersOrder.length === 2 && g.playersOrder.includes(uid()) ? `<button class="btn btn-ghost" data-action="rematch-turn-duel" data-turn-id="${safe(g.id)}">Revancha</button>` : ''}<button class="btn btn-ghost" data-action="archive-turn-duel" data-turn-id="${safe(g.id)}" data-restore="${archived}">${archived ? 'Restaurar' : 'Archivar'}</button>` : `<button class="btn btn-ghost" data-action="close-turn-duel" data-turn-id="${safe(g.id)}" data-playing="${g.status === 'playing'}" data-rechazo="${g.status !== 'playing' && g.invitedUid === uid()}">${g.status === 'playing' ? 'Rendirse' : g.invitedUid === uid() ? 'Rechazar' : 'Cancelar invitación'}</button>${g.status === 'waiting' && g.playersOrder[0] === uid() ? `<button class="btn btn-ghost" data-action="reshare-turn-duel" data-turn-id="${safe(g.id)}">Reenviar enlace</button>` : ''}`}</div></div>`;
  };
  // Los duelos de Retos rápidos (`extras`) van en los mismos grupos, mezclados por fecha con los de las colecciones.
  const rows = (entries, quick = []) => [...entries.map(g => ({ t: g.updatedAt?.seconds || 0, html: row(g) })), ...quick.map(x => ({ t: x.updatedAt?.seconds || 0, html: quickRowMarkup(x) }))].sort((a, b) => b.t - a.t).map(x => x.html).join('');
  const keys = ['tu-turno', 'retado', 'su-turno', 'enviada', 'historial'];
  const history = groups.map(([title, filter], i) => { const entries = visible.filter(filter), quick = extras.filter(x => !archivedIds.has(x.code) && x.grupo === keys[i]), n = entries.length + quick.length; return !n ? '' : i === 4 ? `<details><summary>${title} (${n})</summary>${rows(entries, quick)}</details>` : `<h3>${title} (${n})</h3>${rows(entries, quick)}`; }).join('');
  const rivalRows = rivals(games, extras).map(r => {
    const stats = headToHead(r.uid, games), qs = quickHeadToHead(r.uid, extras);
    const fallback = r.unnamed ? unnamed : '';
    return `<div class="turn-duel-rival"><span class="turn-duel-rival-avatar">${CT.Avatares?.forUser(r.alias, r.uid, { size: 40 }) || ''}</span><span><b${fallback}>${safe(shownAlias(r.alias))}</b>${Object.entries(stats).filter(([, s]) => r.source || s.wins + s.losses + s.draws > 0).map(([kind, s]) => `<small>${kind === 'orden' ? 'Ordenar' : 'Cifras'}: tú ${s.wins}, rival ${s.losses}${s.draws ? ` · ${s.draws} ${s.draws === 1 ? 'empate' : 'empates'}` : ''}</small>`).join('')}${qs.wins + qs.losses + qs.draws ? `<small>Retos rápidos: tú ${qs.wins}, rival ${qs.losses}${qs.draws ? ` · ${qs.draws} ${qs.draws === 1 ? 'empate' : 'empates'}` : ''}</small>` : ''}</span><div class="turn-duel-row-actions"><button class="btn btn-ghost" data-action="favorite-duel-rival" data-rival-id="${safe(r.uid)}" aria-pressed="${r.favorite}"${fallback} aria-label="Favorito: ${safe(shownAlias(r.alias))}">${r.favorite ? '★ Favorito' : '☆ Favorito'}</button>${!blockedPlayers.has(r.uid) ? `${r.source ? `<button class="btn btn-secondary" data-action="rematch-turn-duel" data-turn-id="${safe(r.source)}">Retar${r.quickSource ? ' · Colecciones' : ''}</button>` : ''}${r.quickSource ? `<button class="btn btn-secondary" data-action="challenge-quick-rival" data-quick-code="${safe(r.quickSource)}">Retar${r.source ? ' · Retos rápidos' : ''}</button>` : ''}<button class="btn btn-ghost" data-action="block-duel-rival" data-rival-id="${safe(r.uid)}" data-rival-name="${safe(shownAlias(r.alias))}">Bloquear retos</button>` : '<small>Retos bloqueados</small>'}${CT.Moderacion?.botonDenuncia(r.uid, r.alias, 'duelo') || ''}</div></div>`;
  }).join('');
  const archived = games.filter(g => archivedIds.has(g.id)), archivedQuick = extras.filter(x => archivedIds.has(x.code));
  return `<h2>Tus duelos</h2><h3>Cara a cara con tus amigos</h3>${standingsMarkup(games, extras)}${history || '<p>No tienes duelos abiertos.</p>'}${archived.length + archivedQuick.length ? `<details><summary>Archivados (${archived.length + archivedQuick.length})</summary>${rows(archived, archivedQuick)}</details>` : ''}${rivalRows ? `<details><summary>Rivales: retar, favoritos y bloqueos</summary><p class="hint">Victorias separadas por modalidad. Archivar solo cambia tu lista.</p>${rivalRows}</details>` : ''}${blockedPlayers.size ? `<details><summary>Rivales bloqueados</summary>${[...blockedPlayers].map(([player, name]) => `<p>${safe(name)} <button class="btn btn-ghost" data-action="unblock-duel-rival" data-rival-id="${safe(player)}">Desbloquear</button></p>`).join('')}</details>` : ''}`;
}
function favoriteIds() { try { const saved = JSON.parse(guardado(`continuum-duel-favorites-${uid()}`) || '[]'); return Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : []; } catch { return []; } }
function favorite(player) {
  const favorites = new Set(favoriteIds());
  favorites.has(player) ? favorites.delete(player) : favorites.add(player);
  CT.Storage.setItem(`continuum-duel-favorites-${uid()}`, JSON.stringify([...favorites]));
}
function rivals(games = cachedGames, quick = []) {
  const favorites = new Set(favoriteIds()), found = new Map();
  for (const game of [...games].sort((a,b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0))) {
    if (!game.playersOrder.includes(uid()) || game.playersOrder.length !== 2) continue;
    const player = game.playersOrder.find(p => p !== uid());
    if (!found.has(player)) {
      const name = game.players?.[player]?.alias;
      found.set(player, { uid: player, alias: name || 'Jugador', unnamed: !visibleAlias(name), source: game.id, mode: game.mode, kind: game.kind, favorite: favorites.has(player) });
    }
  }
  // Quien solo ha jugado contigo en Retos rápidos también es un rival; `quickSource` es su último duelo de ahí.
  for (const x of [...quick].sort((a, b) => (b.updatedAt?.seconds || 0) - (a.updatedAt?.seconds || 0))) {
    if (!x.rivalUid || x.invited || x.grupo === 'enviada') continue;
    const r = found.get(x.rivalUid) || { uid: x.rivalUid, alias: x.rival, favorite: favorites.has(x.rivalUid) };
    if (!r.quickSource) r.quickSource = x.code;
    found.set(x.rivalUid, r);
  }
  return [...found.values()].sort((a,b) => Number(b.favorite) - Number(a.favorite));
}
function quickHeadToHead(player, quick = []) {
  const t = { wins: 0, losses: 0, draws: 0 };
  for (const x of quick) if (x.done && x.rivalUid === player) t[x.result === 'win' ? 'wins' : x.result === 'loss' ? 'losses' : 'draws']++;
  return t;
}
async function challenge(sourceId, back = onBack) {
  if (busy) return;
  busy = true;
  try {
    const source = (await getDoc(doc(db, 'turnDuels', sourceId))).data();
    if (!source || source.playersOrder.length !== 2 || !source.playersOrder.includes(uid())) throw Error('rival');
    if (!publishedGame(source)) throw Error(HIDDEN_DECK);
    const invitedUid = source.playersOrder.find(p => p !== uid());
    const games = await list();
    if (blockedPlayers.has(invitedUid)) throw Error('Has bloqueado los retos de este rival.');
    const existing = games.find(g => g.status === 'waiting' && g.mode === source.mode && g.kind === source.kind && ((g.invitedUid === invitedUid && g.playersOrder[0] === uid()) || (g.invitedUid === uid() && g.playersOrder[0] === invitedUid)));
    if (existing) { open({ gameId: existing.id, back }); return; }
    let round = 0, gameId;
    // Una revancha de una competición anterior a la v817 podía traer un total impar: se rehace por persona.
    const seed = CT.Duelo.crearSemilla(), total = compModes(source) ? compTotal(source.mode, Math.ceil(perTheme(source) / 2)) : source.kind === 'cifras' ? CT.Duelo.Cifras.CARTAS : TOTAL;
    // Un identificador acotado evita que los enlaces de revancha crezcan sin fin. Una invitación
    // terminada pasa a la ronda siguiente; dos toques seguidos siguen apuntando al mismo documento.
    const previous = games.filter(g => g.sourceDuel === sourceId && g.playersOrder[0] === uid() && Number.isInteger(g.invitationRound));
    if (previous.length) round = Math.max(...previous.map(g => g.invitationRound)) + 1;
    let available = false;
    await CT.creationSlot?.();
    while (!available && round < 1000) {
    gameId = `invite-${source.seed}-${uid()}-${round}`;
    available = await runTransaction(db, async tx => {
      const ref = doc(db, 'turnDuels', gameId);
      const existing = await tx.get(ref);
      if (existing.exists()) return !ended(existing.data()) && !inactive(existing.data());
      tx.set(ref, { id: gameId, sourceDuel: sourceId, invitationRound: round, invitedUid, invitedAlias: source.players[invitedUid].alias,
        // La revancha la empieza quien no empezó el duelo anterior: si lo empecé yo, empieza mi rival.
        starter: source.playersOrder[source.starter || 0] === uid() ? 1 : 0,
        mode: source.mode, kind: source.kind, seed, total, seconds: Number(source.seconds) || 0, turnIndex: 0, turnUid: null,
        playersOrder: [uid()], players: { [uid()]: { alias: alias() } }, scores: { [uid()]: 0 },
        status: 'waiting', plays: [], timeline: compModes(source) ? [themeDeal({ mode: source.mode, seed, total }, 0)[0]?.id] : source.kind === 'orden' ? [CT.Duelo.reparto(source.mode, seed, total)[0]] : [],
        createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
      tx.set(doc(db, 'creationQuota', uid()), { lastCreatedAt: serverTimestamp(), kind: 'turnDuel', target: gameId });
      return true;
    });
    if (!available) round++;
    }
    if (!available) throw Error('No se pudo reservar la invitación.');
    open({ gameId, back });
  } finally { busy = false; }
}
async function next(back = onBack) {
  const games = await list();
  const target = games.filter(g => g.id !== current?.id && g.status === 'playing' && g.turnUid === uid()).sort((a,b) => (a.updatedAt?.seconds || 0) - (b.updatedAt?.seconds || 0))[0];
  if (!target) return notify('No tienes más duelos pendientes de jugar.');
  open({ gameId: target.id, back });
}
function open({ mode = 'history', kind = 'orden', gameId = '', back, competition = null } = {}) { stop?.(); current = null; preparingTurn = null; enteredAt = 0; turnStarted = true; delivery = ''; pendingIndex = null; selectedId = null; onBack = back; shareLink = ''; retryPending(); if (gameId) openExisting(gameId, back).catch(error => notify(error?.message === HIDDEN_DECK ? HIDDEN_DECK : 'No se pudo abrir este duelo.')); else create(mode, kind, back, competition).catch(error => notify(error?.message === HIDDEN_DECK ? HIDDEN_DECK : 'No se pudo crear el duelo.')); }
function leave() { stop?.(); stop = null; turnClock?.stop(); turnClock = null; current = null; }
function close() { leave(); onBack?.(); }
document.addEventListener('click', e => { const target = e.target.closest('[data-turn-action]'), action = target?.dataset.turnAction; if (action === 'select-card') { CT.Effects?.tap(); selectedId = target.dataset.id; pendingIndex = null; render(); } if (action === 'select-slot') { CT.Effects?.tap(); pendingIndex = Number(target.dataset.index); render(); } if (action === 'confirm-place') { CT.Effects?.stamp(); place(pendingIndex); } if (action === 'cancel-place') { pendingIndex = null; render(); } if (action === 'submit-cifra') submitCifra(); if (action === 'share') share(); if (action === 'back') close(); });
CT.TurnDuel = { open, close, leave, list, watch, cancel, standings };
// Los duelos que esperan algo de quien juega: los suyos en los que le toca y los retos
// que le han mandado. Es lo que la portada avisa; lo demás se ve en la lista completa.
function pending(games = cachedGames) {
  return games.filter(g => !archivedIds.has(g.id) && ((g.status === 'playing' && g.turnUid === uid()) || firstTurnOf(g) || (g.status === 'waiting' && g.invitedUid === uid() && !blockedPlayers.has(g.playersOrder[0]))))
    .sort((a, b) => (a.updatedAt?.seconds || 0) - (b.updatedAt?.seconds || 0));
}
Object.assign(CT.TurnDuel, { isBlocked: player => blockedPlayers.has(player), pendingQuick: rows => rows.filter(x => x.pendiente && !archivedIds.has(x.code)), rivals, rivalStandings, standingsMarkup, favorite, challenge, next, archive, block, headToHead, profileMarkup, reshare, pending });
document.addEventListener('click', event => {
  const button = event.target.closest('[data-turn-action]');
  const actions = { retry: retryPending, rematch: () => challenge(current.id), next: () => window.dispatchEvent(new CustomEvent('continuum:duels-list')), accept: () => { askTurnAlerts(); return join(current.id, onBack, true); }, decline: () => cancel(current.id, 'waiting'),
    'start-turn': () => { markSeen(); return startTurn(); }, refuse: () => close(),
    'seen-rival': () => { markSeen(); render(); document.querySelector('#app [data-turn-action="start-turn"], #app .turn-duel-hand .hand-card, #app #turn-cifra-input, #app [data-focus]')?.focus({ preventScroll: true }); },
    'decline-own': () => { if (!confirmMessage('¿Cancelar este duelo? Nadie más podrá entrar con el enlace.')) return; return cancel(current.id, 'waiting').then(() => close()); } };
  const action = actions[button?.dataset.turnAction];
  if (!action || button.disabled) return;
  button.disabled = true;
  Promise.resolve().then(action).catch(error => notify(error?.message === HIDDEN_DECK ? HIDDEN_DECK : 'No se pudo completar la acción. Comprueba tu conexión.')).finally(() => { button.disabled = false; });
});
