// Partidas por internet con amigos (salas con código) y mesas públicas: crear y unirse a una sala,
// turnos, jugadas y final, todo guardado en Firestore (`rooms/{código}` y sus subcolecciones
// `presence`, `starter` y `finalRounds`). Cada jugada es una transacción que las reglas
// (firestore.rules) validan campo a campo; local-room.js lleva las mismas reglas para el modo sin
// conexión.
//
// Secciones, en este orden (cada una empieza con «// ── Nombre ──»):
//   - Estado de la sala
//   - Presencia y conexión
//   - Minijuego de quién empieza: datos
//   - Caja de conexión y relevo del anfitrión
//   - Mesas públicas: cola, tablón y relevo automático
//   - Ayudantes del mazo y de la pantalla
//   - Códigos, enlaces y entrada en la sala
//   - Efectos y progreso de cada cambio de la sala
//   - Sala de espera privada y minijuego
//   - Mesa pública: sala de espera
//   - Competición
//   - Empezar la partida
//   - Partida: reloj, tablero y jugadas
//   - El Pulso y Fantasma
//   - Fin de turno, desempate y final secreta
//   - Fin de partida y menú de la sala
//   - Salir, saltar turnos y expulsar
//   - Compartir, QR y cámara
//   - Cerrar la sala y navegar
//   - Reconexión y oyentes de la página
import { auth, db } from '../nube/firebase-client.js';
import { deleteDoc, disableNetwork, doc, enableNetwork, getDoc, onSnapshot, runTransaction, serverTimestamp, setDoc, writeBatch } from "../../vendor/firebase/firebase-firestore.js";
import { CLIENT_VERSION } from './public-matchmaking.js';

// ── Estado de la sala ────────────────────────────────────────────────────────────────────────────
const appEl = document.getElementById("app");
// Las modalidades, sus ejes y estos ayudantes están en modes.js, que ya está cargado
// cuando este módulo se descarga: se pide al entrar en el modo de varios móviles.
const CT = window.CONTINUUM;
const { escapeHtml, shuffle, announce } = CT;
const namesAttr = names => ` data-i18n-names="${escapeHtml(JSON.stringify(names))}"`;
// Nombre de otra persona tal como se enseña: uno ofensivo o que se haga pasar por el juego se ve neutro (moderacion.js).
const shownName = name => CT.Moderacion?.visible?.(name) ?? name;
// Igual que en el juego local: pintar conserva el foco del teclado, y las capas se abren
// como diálogos de verdad. Está en `a11y.js`, compartido por los dos motores.
const paint = (html, pantalla) => { if (CT.Accounts && !CT.Accounts.ready) return; CT.Scene.apply(modeKey(), pantalla); CT.paint(appEl, html, pantalla); queueMicrotask(renderPresence); };
const abreCapa = (capa, cerrable) => CT.openDialog(capa, cerrable);

let user = null;
let returnToMenu = null;
let entryRequest = 0;
let roomCode = "";
let roomRef = null;
let roomState = null;
let unsubscribeRoom = null;
let selectedCardId = null;
let pendingIndex = null;
let busy = false;
let selectedModeKey = "history";
let competitionOptions = null;
let onlineCompetitionIntroIndex = null;
let seenSelfInRoom = false;
let lastEffectVersion = null;
let lastObservedTurnUid = null;
let lastObservedRoomVersion = null;
let sessionNewDiscoveries = 0;
let sessionAchievements = [];
// Las cartas falladas en la mesa, de cualquier participante, para «Ver lo que se falló» al
// terminar, como en un solo móvil. Cada una con su mazo: una competición cambia de mazo.
let sessionFailed = new Map();
let fallbackTimerVersion = null;
let fallbackTimerStartedAt = 0;
let turnTimerHandle = null;
// El tiempo por turno es de la sala (`turnSeconds`, 0 = sin límite): lo fija quien la crea con lo
// elegido en «Partida con amigos», o la mesa pública. Si se agota, el móvil del anfitrión pasa el
// turno. `turnStartedAt` es la marca del servidor, así que la cuenta atrás se ve igual en todos
// los móviles aunque sus relojes no coincidan.
const TURN_SECONDS = 20; // Salas sin `turnSeconds`: el mismo valor por omisión que usan las reglas.
const turnSeconds = () => roomState?.turnSeconds ?? TURN_SECONDS;
let presenceRoom = "", presenceTimer = null, presenceBusy = false, relayTimer = null, relayKick = null, queueTimer = null;
// Temporizadores y marcas de la sala de espera pública (ver `renderPublicLobby`).
// Tiempo que se deja ver quién empieza antes de arrancar la mesa pública.
const STARTER_RESULT_MS = 8000;
// Y lo mínimo que la carta se deja a la vista para responder, aunque la cuenta atrás de la mesa ya haya llegado a cero.
const STARTER_ANSWER_MS = 20000;
let starterShown = { card: null, at: 0 };
function starterAge() {
  const card = starterCardId();
  if (card == null) return 0;
  if (starterShown.card !== card) starterShown = { card, at: Date.now() };
  return Date.now() - starterShown.at;
}
// La mesa arranca con todas las respuestas o, agotada la cuenta atrás, cuando los que faltan ya han tenido su tiempo.
function publicStartDue(left, full) {
  const age = starterAge(); // Se lee siempre: la carta cuenta desde que sale, no desde que acaba la cuenta atrás.
  return (full && starterEveryoneAnswered()) || (left === 0 && (starterEveryoneAnswered() || age >= STARTER_ANSWER_MS));
}
let publicStarterTimer = null, publicClock = null, publicDrawFor = "", publicStartFor = "";
const presenceListeners = new Map(), presenceRecords = new Map();
let connectionMessage = "Conectando con la sala…";
// El minijuego de quién empieza: cada persona adivina la fecha de una única carta que
// reparte el anfitrión, y gana quien se acerque más. `starterRoom` recuerda de qué sala
// son los oyentes activos, para no dejarlos abiertos al cambiar de sala.
let starterRoom = "";
const starterListeners = new Map(), starterRecords = new Map();
let starterBusy = false;
let lastGameSignature = "";

// ── Presencia y conexión ─────────────────────────────────────────────────────────────────────────
function stopPresence() {
  clearInterval(presenceTimer); presenceTimer = null; presenceRoom = "";
  clearInterval(relayTimer); relayTimer = null; relayKick = null;
  clearInterval(queueTimer); queueTimer = null;
  clearTimeout(publicStarterTimer); publicStarterTimer = null; clearInterval(publicClock); publicClock = null;
  for (const stop of presenceListeners.values()) stop();
  presenceListeners.clear(); presenceRecords.clear();
}
async function heartbeat() {
  if (presenceBusy || !roomRef || !user || !navigator.onLine) return;
  presenceBusy = true;
  const code = roomCode, sent = performance.now();
  try {
    const reference = doc(db, "rooms", code, "presence", user.uid);
    await setDoc(reference, { seenAt: serverTimestamp(), visible: document.visibilityState === "visible" });
    const confirmed = await getDoc(reference);
    if (code !== roomCode) return;
    const time = confirmed.data()?.seenAt?.toMillis?.();
    CT.Session.calibrate(time, sent);
    connectionMessage = "Conexión confirmada";
  } catch { connectionMessage = "Sin confirmación del servidor. Conserva esta pantalla y reintenta al volver la conexión."; }
  finally { presenceBusy = false; renderPresence(); }
}
function ensurePresence() {
  if (presenceRoom !== roomCode) {
    stopPresence(); presenceRoom = roomCode;
    void heartbeat();
    presenceTimer = setInterval(() => { if (document.visibilityState === "visible") void heartbeat(); }, 45000);
    relayTimer = setInterval(() => { if (document.visibilityState === "visible") maybeAutoRelay(); }, 5000);
    queueTimer = setInterval(keepPublicQueueAlive, 45000);
    void keepPublicQueueAlive();
  }
  for (const uid of roomState.playerOrder) {
    if (presenceListeners.has(uid)) continue;
    const stop = onSnapshot(doc(db, "rooms", roomCode, "presence", uid), snap => {
      const p = snap.data();
      if (p?.seenAt?.toMillis) presenceRecords.set(uid, { seenAt: p.seenAt.toMillis(), visible: p.visible });
      if (roomState?.matchmaking === "public" && roomState.status === "lobby") renderLobby(); else renderPresence();
    }, () => { connectionMessage = "No se puede ver quién está conectado en este momento."; renderPresence(); });
    presenceListeners.set(uid, stop);
  }
  for (const [uid, stop] of presenceListeners) if (!roomState.playerOrder.includes(uid)) { stop(); presenceListeners.delete(uid); presenceRecords.delete(uid); }
}

// ── Minijuego de quién empieza: datos ────────────────────────────────────────────────────────────
function stopStarterListeners() {
  starterRoom = "";
  for (const stop of starterListeners.values()) stop();
  starterListeners.clear(); starterRecords.clear();
}

// Igual que la presencia, un documento por persona en su propia subcolección: el
// anfitrión escribe la carta en el suyo al repartir, y cada quien escribe su respuesta en
// el suyo propio. Las reglas solo dejan a cada quien tocar su documento, así que no hace
// falta una transacción para ir guardando las adivinanzas.
function ensureStarterListeners() {
  if (starterRoom !== roomCode) { stopStarterListeners(); starterRoom = roomCode; }
  for (const uid of roomState.playerOrder) {
    if (starterListeners.has(uid)) continue;
    const stop = onSnapshot(doc(db, "rooms", roomCode, "starter", uid), snap => {
      if (snap.exists()) starterRecords.set(uid, snap.data()); else starterRecords.delete(uid);
      if (roomState?.status === "lobby") renderLobby();
    }, () => {});
    starterListeners.set(uid, stop);
  }
  for (const [uid, stop] of starterListeners) if (!roomState.playerOrder.includes(uid)) { stop(); starterListeners.delete(uid); starterRecords.delete(uid); }
}

// La carta que reparte el anfitrión: la de su propio documento, la única que cuenta.
function starterCardId() { return starterRecords.get(roomState.hostUid)?.cardId ?? null; }

// Quién ha respondido a la carta que está en juego ahora mismo: una respuesta de una
// carta anterior, de antes de un «repetir sorteo», no cuenta.
function starterAnswers() {
  const cardId = starterCardId();
  if (cardId == null) return null;
  return roomState.playerOrder.map(uid => {
    const record = starterRecords.get(uid);
    return record && record.cardId === cardId && record.value !== null ? { uid, value: record.value } : null;
  });
}

function starterEveryoneAnswered() {
  const answers = starterAnswers();
  return !!answers && answers.every(Boolean);
}

// El orden de juego que sale del minijuego, con el mismo criterio que el resto de
// modalidades (`CT.Starter`): de quien más se acerca a quien menos. Solo cuando todos han
// respondido, salvo en una mesa pública cuyo tiempo de respuesta se ha agotado: ahí
// quien no respondió juega al final.
function starterRanking(allowMissing = false) {
  const answers = starterAnswers();
  if (!answers || (!allowMissing && !answers.every(Boolean))) return null;
  return CT.Starter.order(modeKey(), starterCardId(), roomState.playerOrder.map((uid, i) => ({ id: uid, value: answers[i]?.value ?? null })));
}

async function drawStarterCard() {
  if (starterBusy || roomState.hostUid !== user.uid) return;
  starterBusy = true;
  try {
    const cardId = shuffle(modeCards(roomState.mode).map(card => card.id))[0];
    await setDoc(doc(db, "rooms", roomCode, "starter", user.uid), { cardId, value: null, guessedAt: null });
    return true;
  } catch { showToast("No se pudo repartir la carta. Inténtalo de nuevo."); return false; }
  finally { starterBusy = false; }
}

async function submitStarterGuess() {
  const cardId = starterCardId();
  const campo = document.getElementById("starter-guess-input");
  const value = CT.Duelo.Cifras.leer(modeKey(), campo ? campo.value : "");
  if (value === null) return showToast("Escribe una cifra válida");
  if (starterBusy) return;
  starterBusy = true;
  try {
    await setDoc(doc(db, "rooms", roomCode, "starter", user.uid), { cardId, value, guessedAt: serverTimestamp() });
  } catch { showToast("No se pudo enviar la respuesta"); }
  finally { starterBusy = false; }
}

// ── Caja de conexión y relevo del anfitrión ──────────────────────────────────────────────────────
function canClaimHost() {
  if (!roomState || !user || roomState.hostUid === user.uid || !navigator.onLine || roomState.status === "ended") return false;
  const now = CT.Session.now(), host = presenceRecords.get(roomState.hostUid);
  const last = host?.seenAt ?? roomState.updatedAt?.toMillis?.();
  return now !== null && Number.isFinite(last) && now - last > (host?.visible === false ? 45000 : 90000);
}
// ¿Ha dejado de dar señales esta persona? Los mismos plazos que exigen las reglas (`seatStale`): 90 s sin señal, o
// 45 s con la app en segundo plano; sin ninguna señal, un minuto desde que se sentó. Con 5 s de margen por los relojes.
function seatGone(uid) {
  const now = CT.Session.now(), record = presenceRecords.get(uid);
  if (now === null || !roomState?.players?.[uid]) return false;
  if (!record) return now - (roomState.players[uid].joinedAt || now) > 65000;
  return now - record.seenAt > (record.visible === false ? 50000 : 95000);
}
function renderPresence() {
  if (!roomState || !user) return;
  // La presencia sigue activa para reconexión y relevo del anfitrión, pero durante la
  // partida no se muestra: la pantalla debe quedar centrada en el juego.
  // En una mesa pública el estado de cada persona ya se ve en la lista de jugadores: la
  // caja de conexión solo aparece si hay un problema de verdad.
  const publicOk = roomState.matchmaking === "public" && navigator.onLine && !/Sin confirmación/.test(connectionMessage);
  // En plena partida la caja solo sale si el anfitrión ha dejado de dar señales: para poder tomar el relevo
  // (si no, nadie podría saltar el turno de quien se ha ido y la sala se quedaría parada).
  if ((roomState.status === "playing" && !canClaimHost()) || (roomState.status !== "playing" && publicOk)) {
    appEl.querySelector("#room-connection")?.remove();
    return;
  }
  const shell = appEl.querySelector(".shell");
  if (!shell) return;
  let box = shell.querySelector("#room-connection");
  if (!box) { box = document.createElement("aside"); box.id = "room-connection"; box.className = "room-connection"; shell.querySelector("header")?.after(box); }
  const current = roomState.playerOrder[roomState.current];
  const task = roomState.phase === "pulse" ? (roomState.pulseTurn?.stage === "defensa" ? roomState.pulseTurn.targetUid : current) : current;
  const waitingFor = roomState.status === "playing" && roomState.phase !== "reveal" && task !== user.uid && roomState.players[task]?.name;
  const instruction = roomState.status === "playing" ? (roomState.phase === "reveal" ? "Resultado listo: podéis continuar." : task === user.uid ? (roomState.phase === "pulse" ? "Te toca colocar la carta del Pulso." : "Te toca elegir una carta y colocarla.") : "Esperando a " + (waitingFor || "otro participante") + ".") : "";
  box.innerHTML = `<p role="status"${waitingFor ? namesAttr([waitingFor]) : ""}>` + escapeHtml(navigator.onLine ? connectionMessage : "Sin conexión. La sala se recuperará al volver la red.") + ' ' + escapeHtml(instruction) + '</p><details><summary>Conexión de participantes</summary><ul>'
    + roomState.playerOrder.map(uid => '<li>' + escapeHtml(shownName(roomState.players[uid].name)) + ': ' + escapeHtml(CT.Session.presence(presenceRecords.get(uid))) + '</li>').join("") + '</ul></details>'
    + (canClaimHost() ? '<button class="btn btn-secondary" data-online-action="claim-host">Tomar relevo del anfitrión</button>' : '');
}
async function claimHost(auto = false) {
  if (busy || !canClaimHost()) return;
  busy = true;
  const previousHost = roomState.hostUid;
  try {
    await runTransaction(db, async tx => {
      const current = (await tx.get(roomRef)).data();
      if (!current.playerOrder.includes(user.uid) || current.status === "ended") throw Error("Sala no disponible");
      if (current.hostUid !== previousHost) throw Error("Ya hubo relevo");
      tx.update(roomRef, { hostUid: user.uid, version: current.version + 1, updatedAt: serverTimestamp() });
    });
    // En una mesa pública que todavía espera jugadores, quien se fue deja de ocupar su
    // plaza: se le saca de la mesa y la mesa vuelve a aparecer en la búsqueda.
    if (roomState?.matchmaking === "public") relayKick = previousHost;
    if (auto) showToast("Quien creó la partida se ha ido: ahora la llevas tú");
  } catch { if (!auto) showToast("El anfitrión ha vuelto o alguien ya tomó el relevo. La sala sigue guardada."); }
  finally { busy = false; }
}

// ── Mesas públicas: cola, tablón y relevo automático ─────────────────────────────────────────────
// Mientras alguien espera en una mesa pública con plazas libres, su móvil renueva la cola:
// así la búsqueda sabe que la mesa sigue viva. Una cola sin renovar en dos minutos se da
// por abandonada y la siguiente búsqueda abre una mesa nueva (ver
// `public-matchmaking-online.js` y la regla de `publicQueues`).
function keepPublicQueueAlive() {
  if (!roomState || roomState.matchmaking !== "public" || roomState.status !== "lobby" || roomState.playerOrder.length >= roomState.capacity) return;
  syncPublicTable();
  return reopenPublicQueue(roomCode, roomState.queueKey, true);
}

// El tablón de mesas abiertas (`public-tables.js`): quien lleva una mesa pública que
// espera jugadores mantiene su ficha al día —quién hay sentado, plazas y tiempo— y la
// quita cuando la mesa se llena o empieza. Si hay relevo, la ficha pasa al nuevo anfitrión.
let tablesModule = null, tableState = "";
const publicTables = () => (tablesModule ??= import("./public-tables.js"));
const publicSeconds = () => [0, 15, 20, 30].includes(roomState?.turnSeconds) ? roomState.turnSeconds : 30;
// Las cartas iniciales son de la mesa: quien la abre las elige y se guardan en la sala.
const publicHand = () => Number.isInteger(roomState?.handSize) && roomState.handSize >= 1 && roomState.handSize <= 6 ? roomState.handSize : 4;
function publicTableEntry() {
  return {
    kind: "collections", code: roomCode, mode: roomState.mode, capacity: roomState.capacity,
    seconds: publicSeconds(), handSize: publicHand(), players: roomState.playerOrder.length,
    names: roomState.playerOrder.slice(0, 4).map(uid => String(roomState.players[uid]?.name || "Jugador").slice(0, 24)),
    hostUid: user.uid, hostAvatar: roomState.players[user.uid]?.avatarId || null,
    clientVersion: roomState.clientVersion || CLIENT_VERSION, fingerprint: roomState.deckFingerprint || CT.deckFingerprint(roomState.mode)
  };
}
function syncPublicTable() {
  if (!roomState || !user || roomState.matchmaking !== "public" || roomState.hostUid !== user.uid) return;
  const code = roomCode;
  if (roomState.status === "lobby" && roomState.playerOrder.length < roomState.capacity) {
    tableState = code;
    const entry = publicTableEntry();
    void publicTables().then(t => t.publishTable(entry)).catch(() => {});
  } else if (tableState !== "-" + code) {
    tableState = "-" + code;
    void publicTables().then(t => t.removeTable(code)).catch(() => {});
  }
}

// Mesas públicas: nadie conoce a nadie, así que no se espera a que alguien pulse «Tomar
// relevo». Si el anfitrión deja de dar señales, lo toma solo la primera persona de la mesa
// que sigue conectada (las reglas solo lo permiten con el anfitrión ausente, y la
// transacción impide que lo tomen dos a la vez).
// En plena partida pasa lo mismo en una sala privada: si quien la lleva se va, nadie más puede saltar turnos ni
// seguir, así que el relevo también es automático. En la sala de espera privada se ofrece el botón.
function maybeAutoRelay() {
  maybeClearSeats();
  if (!roomState || !user || (roomState.matchmaking !== "public" && roomState.status !== "playing") || busy || !canClaimHost()) return;
  const now = CT.Session.now();
  const alive = uid => {
    if (uid === user.uid) return true;
    const record = presenceRecords.get(uid);
    return !!record && record.visible !== false && now !== null && now - record.seenAt < 90000;
  };
  const candidate = roomState.playerOrder.find(uid => uid !== roomState.hostUid && alive(uid));
  if (candidate === user.uid) void claimHost(true);
}
// Plazas fantasma de una mesa pública: quien cerró la app sigue sentado. Quien lleva la mesa le saca en la sala de
// espera (para que no empiece la partida con él) y, ya empezada, cuando le toca y no da señales (las reglas solo
// dejan sacar a quien ha dejado de darlas). Una persona cada vez.
let clearingSeat = null;
function maybeClearSeats() {
  if (!roomState || !user || roomState.matchmaking !== "public" || roomState.hostUid !== user.uid || busy || clearingSeat) return;
  const others = roomState.playerOrder.filter(uid => uid !== user.uid);
  const target = roomState.status === "lobby" ? others.find(seatGone)
    : roomState.status === "playing" && roomState.phase === "turn" ? others.find(uid => uid === roomState.playerOrder[roomState.current] && seatGone(uid)) : null;
  if (!target) return;
  clearingSeat = target;
  const playerName = roomState.players[target]?.name;
  const name = shownName(playerName || "Alguien");
  removePlayer(target, { silent: true })
    .then(done => { if (done) CT.toast(`${name} ha dejado de responder y ya no está en la mesa`, 3000, playerName && name); })
    .finally(() => { setTimeout(() => { clearingSeat = null; }, 10000); });
}

// La cola pública vuelve a ofrecer esta mesa cuando se queda una plaza libre en la sala
// de espera (alguien se fue o se le sacó por ausencia).
async function reopenPublicQueue(code = roomCode, queueKey = roomState?.queueKey, touch = false) {
  if (!queueKey) return;
  try {
    await runTransaction(db, async tx => {
      const reference = doc(db, "publicQueues", queueKey);
      const queue = await tx.get(reference);
      if (!queue.exists() || queue.data().roomCode !== code || (!touch && queue.data().status === "waiting")) return;
      tx.update(reference, { status: "waiting", updatedAt: serverTimestamp() });
    });
  } catch (error) { console.warn("PUBLIC_QUEUE_REOPEN", error?.code || error); }
}

// ── Ayudantes del mazo y de la pantalla ──────────────────────────────────────────────────────────
// La modalidad la manda la sala; solo antes de entrar en una vale la elegida en la portada.
function modeKey() { return roomState?.mode || selectedModeKey; }

function formatValue(card) { return CT.formatValue(modeKey(), card); }

function sortValue(card) { return CT.sortValue(modeKey(), card); }

function hiddenLabel() { return CT.hiddenLabel(modeKey()); }

function timelineTitle() { return CT.timelineTitle(modeKey()); }

function playerProgress(handLength) {
  const players = roomState.playerOrder.map(uid => roomState.players[uid]);
  const largestHand = Math.max(1, ...players.map(player => player.hand.length));
  return Math.round(Math.max(12, Math.min(100, ((largestHand - handLength + 1) / (largestHand + 1)) * 100)));
}

function eraForCard(card) { return CT.eraForCard(modeKey(), card); }

function modeCards(key = modeKey()) { return CT.cards(key); }

// Igual que en el juego local: qué mazos tienen lámina, para la carta ya colocada.
function usesAnimalArt() { return CT.usesAnimalArt(modeKey()); }
function animalArt(card) { return CT.animalArt(modeKey(), card); }
// En la mano nunca va la lámina, sino el reverso del mazo: por qué, en `modes.js`.
function cardBack() { return CT.cardBack(modeKey()); }
function categoryBadge(card) { return CT.categoryBadge(modeKey(), card); }

// Un mapa por modalidad, no uno solo: la modalidad puede cambiar entre partidas (aunque
// nunca a mitad de una) y cada mazo conserva sus propios identificadores. Se construye la
// primera vez que se pide y se reutiliza después, en vez de recorrer el mazo entero —hasta
// 769 cartas en Gran mezcla— en cada carta de la línea y de la mano, en cada instantánea
// de la sala.
const cardsByIdCache = new Map();
function cardsById(key = modeKey()) {
  let map = cardsByIdCache.get(key);
  if (!map) {
    map = new Map(modeCards(key).map(card => [card.id, card]));
    cardsByIdCache.set(key, map);
  }
  return map;
}

function getCard(id) {
  return cardsById().get(id);
}

function header() {
  const playing = roomState?.status === 'playing';
  return CT.UI.header('data-online-action="back"', playing || roomRef ? 'data-online-action="room"' : '', !!playing);
}

const showToast = message => CT.toast(message, 3000);
const mayuscula = texto => String(texto).charAt(0).toUpperCase() + String(texto).slice(1);

function showGuide() {
  const mode = modeKey();
  appEl.insertAdjacentHTML("beforeend", `<div class="overlay" data-online-guide><div class="modal rules"><div class="guide-tools"><button type="button" class="icon-btn guide-close" data-online-action="close-guide" aria-label="Cerrar guía">×</button></div><div class="guide-content">${CT.guideMarkup(mode, "online", { pulse: roomState?.status === "playing" ? !!roomState.pulse : !roomState?.tournament && !!lobbySettings.pulse, ghost: roomState?.status === "playing" ? !!roomState.ghost : !roomState?.tournament && !!lobbySettings.ghost })}</div><button class="btn btn-primary btn-block" data-online-action="close-guide">Volver</button></div></div>`);
  abreCapa(appEl.querySelector("[data-online-guide]"), true);
}

// ── Códigos, enlaces y entrada en la sala ────────────────────────────────────────────────────────
function createRoomCode() { return CT.Links.roomCode(8); }

function cleanCode(value) {
  return String(value || "").toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 8);
}

function invitationUrl(code = roomCode) {
  return CT.Links.invitation({room:code});
}

// El enlace público sirve para compartir, no para cambiar la URL de Capacitor.
// Actualizar la barra del navegador es opcional: nunca debe impedir entrar a una
// sala que Firebase ya ha guardado.
function updateRoomAddress(code) {
  if (window.Capacitor?.isNativePlatform?.()) return;
  try {
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("room", code);
    history.replaceState({}, "", url.toString());
  } catch (error) {
    console.warn("No se pudo actualizar la dirección de la sala", error);
  }
}

function roomErrorMessage(error, fallback) {
  if (error.code === "unavailable" || error.code === "auth/network-request-failed") {
    return "No se pudo contactar con el servidor. Comprueba la conexión y vuelve a intentarlo.";
  }
  if (error.code === "permission-denied") {
    return "El servidor ha rechazado la operación. Si acabas de crear una sala, espera 30 segundos; si persiste, hay que revisar los permisos del juego.";
  }
  return fallback;
}

function rememberRoom(code, name) {
  CT.Storage.setItem(`hilo-online-${code}`, JSON.stringify({ name }));
}

function rememberedRoom(code) {
  try { return JSON.parse(CT.Storage.getItem(`hilo-online-${code}`)); }
  catch { return null; }
}

// App Check se inicia con Firebase (firebase-client.js). Una versión pública no abre salas
// en una plataforma que aún no tenga su atestación configurada.
async function ensureProtection() {
  const config = CT.Deployment;
  if (config?.audience === 'public' && !config.salasProtegidas?.(window.Capacitor)) throw Error('Las salas online todavía no están disponibles en este dispositivo.');
}
async function ensureAuth() {
  await ensureProtection();
  const current = auth.currentUser;
  if (!current || !CT.Accounts?.ready) throw Error('Espera a que se prepare tu invitado para jugar.');
  user = current;
  return user;
}

export async function openOnlineMode(options = {}) {
  const request = ++entryRequest;
  returnToMenu = typeof options.onBack === "function" ? options.onBack : null;
  selectedModeKey = CT.published(options.modeKey) ? options.modeKey : CT.DEFAULT_MODE;
  competitionOptions = options.competition || null;
  joinOnly = !!options.joinOnly;
  // Desde «Crear partida» ya se sabe que se crea: unirse está en su propia entrada.
  createOnly = !!options.createOnly && !joinOnly;
  sessionNewDiscoveries = 0;
  sessionAchievements = [];
  sessionFailed = new Map();
  // Desde «Crear partida» el nombre ya es el del perfil: no se vuelve a pedir, se crea la sala.
  const profileName = String(CT.Identidad?.propio?.() || "").trim().slice(0, 18);
  const autoCreate = createOnly && !cleanCode(options.roomCode) && !!profileName;
  if (autoCreate) {
    paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel"><div class="spinner"></div><h2 data-focus tabindex="-1">Creando tu sala</h2><p>Un momento…</p></div></section></div>`, "online-loading");
  } else renderEntry(cleanCode(options.roomCode));
  await ensureAuth();
  if (request !== entryRequest) return;
  if (autoCreate) {
    // Si algo falla, se vuelve a la entrada para poder reintentarlo con el nombre a la vista.
    if (!(await createRoom(profileName)) && request === entryRequest) renderEntry();
    return;
  }
  const invited = cleanCode(options.roomCode);
  if (!invited) return;
  try {
    const reference = doc(db, "rooms", invited);
    const snapshot = await getDoc(reference);
    if (request !== entryRequest) return;
    if (snapshot.exists() && snapshot.data().playerOrder.includes(user.uid)) {
      connectToRoom(invited);
    }
  } catch {
    // Un invitado nuevo solo puede leer la sala de espera después de escribir su nombre.
  }
}

let joinOnly = false, createOnly = false;
function renderEntry(invited = "") {
  const known = invited ? rememberedRoom(invited) : null;
  // El nombre del perfil manda: el que se usó antes en esta misma sala solo se propone si
  // este móvil todavía no tiene perfil.
  const ownName = escapeHtml(CT.Identidad?.propio?.() || known?.name || "");
  paint(`<div class="shell online-shell">${header()}
    <section class="online-intro"><div class="eyebrow"><span class="eyebrow-line"></span> ${joinOnly || invited ? "Sala privada" : CT.mode(selectedModeKey).name}</div><h2 data-focus tabindex="-1">Cada uno<br>en su móvil</h2><p class="lead">Todos ven la línea avanzar en directo, estén donde estén.</p></section>
    <div class="online-entry-grid${invited ? " online-entry-invited" : ""}${!invited && createOnly ? " online-entry-single" : ""}">
      ${!invited && createOnly ? "" : `<form class="panel online-form" data-online-form="join"><span class="form-number">01</span><h3>${invited ? "Te han invitado a una sala" : "Entrar en una sala"}</h3><p>${invited ? "Introduce tu nombre para unirte a la partida compartida." : "Usa el código que aparece en el móvil del anfitrión."}</p><div class="field"><label for="online-code">Código de sala</label><input id="online-code" name="code" class="room-code-input" maxlength="8" required placeholder="ABCD2345" value="${escapeHtml(invited)}" autocapitalize="characters" autocomplete="off"></div><div class="field"><label for="online-player-name">Tu nombre</label><input id="online-player-name" name="name" maxlength="18" required placeholder="Ej. Lucía" autocomplete="name" value="${ownName}"></div>${invited ? "" : '<button class="btn btn-secondary btn-block" type="button" data-online-action="scan-qr">Escanear código QR</button>'}<button class="btn btn-primary btn-block" type="submit">Unirme <span>→</span></button></form>`}
      ${invited || joinOnly ? "" : `<form class="panel online-form" data-online-form="create">${createOnly ? "" : '<span class="form-number">02</span>'}<h3>Crear una sala</h3><p>Tú preparas la partida y compartes el código, el enlace o el QR.</p><div class="field"><label for="online-host-name">Tu nombre</label><input id="online-host-name" name="name" maxlength="18" required placeholder="Ej. Fernando" autocomplete="name" value="${ownName}"></div><button class="btn ${createOnly ? "btn-primary" : "btn-secondary"} btn-block" type="submit">Crear sala${createOnly ? " <span>→</span>" : ""}</button></form>`}
    </div>
    <p class="online-note">Necesita conexión a internet durante la partida compartida.</p>
  </div>`, "online-entry");
  if (competitionOptions && !invited) {
    appEl.querySelector('.online-intro .eyebrow').textContent='Competición con amigos';
    appEl.querySelector('.online-intro .lead').textContent=`${competitionOptions.rounds} temas al azar de las Grandes colecciones, ${competitionOptions.cards} cartas por persona. ${CT.Tournament.PUNTOS}`;
  }
}

async function createRoom(name) {
  if (busy) return;
  busy = true;
  try {
    await ensureAuth();
    const tournament = competitionOptions ? CT.Tournament.create(competitionOptions.rounds,competitionOptions.cards) : null;
    if (tournament) selectedModeKey=tournament.queue[0];
    const code = createRoomCode();
    const reference = doc(db, "rooms", code);
    const batch = writeBatch(db);
    batch.set(doc(db,'roomCreation',user.uid),{lastCreatedAt:serverTimestamp(),roomCode:code});
    batch.set(reference, {
      roomCode: code,
      ...(tournament ? {tournament} : {}),
      mode: selectedModeKey,
      deckFingerprint: CT.deckFingerprint(selectedModeKey),
      hostUid: user.uid,
      status: "lobby",
      phase: "lobby",
      version: 1,
      handSize: tournament?.handSize || (CT.ManoInicial?.get?.() ?? 4), turnSeconds: (CT.Tiempo?.get?.("amigos", 15) ?? 15),
      ...(tournament ? {} : { poderes: (() => { const p = CT.ManoInicial?.poderes?.() ?? {}; return { pulse: !!p.pulse, ghost: !!p.ghost }; })() }),
      capacity: CT.ManoInicial?.maximo?.() ?? 9,
      playerOrder: [user.uid],
      players: { [user.uid]: { name, avatarId: CT.Avatares.ownId(), hand: [], joinedAt: Date.now(), clientVersion: CLIENT_VERSION } },
      deck: [], discard: [], timeline: [], current: 0, starter: user.uid,
      turnsInRound: 0, round: 1, winner: null, winners: null, reveal: null,
      createdAt: serverTimestamp(), updatedAt: serverTimestamp()
    });
    await batch.commit();
    rememberRoom(code, name);
    updateRoomAddress(code);
    connectToRoom(code);
    return true;
  } catch (error) {
    console.error(error);
    showToast(roomErrorMessage(error, "No se pudo crear la sala. Vuelve a intentarlo; si persiste, comunica el error."));
  } finally { busy = false; }
}

async function joinRoom(code, name) {
  if (busy) return;
  busy = true;
  try {
    await ensureAuth();
    const reference = doc(db, "rooms", code);
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(reference);
      if (!snapshot.exists()) throw new Error("ROOM_NOT_FOUND");
      const data = snapshot.data();
      // Si los dos móviles llevan versiones distintas, el mazo puede haber cambiado —ha
      // pasado con animales, países y distancias— y entonces un mismo identificador de
      // carta señalaría cosas distintas en cada pantalla. Mejor avisar aquí que dejar
      // que la partida se reparta mal o se rompa a mitad de jugarla.
      if (data.deckFingerprint && data.deckFingerprint !== CT.deckFingerprint(data.mode)) throw new Error("DECK_MISMATCH");
      // Una sala de una colección sin publicar solo puede venir de un móvil de antes del lanzamiento.
      if (!CT.published(data.mode) && !data.playerOrder.includes(user.uid)) throw new Error("DECK_HIDDEN");
      if (data.playerOrder.includes(user.uid)) return;
      if (data.status !== "lobby") throw new Error("ALREADY_STARTED");
      if (data.playerOrder.length >= (data.capacity ?? 9)) throw new Error("ROOM_FULL");
      transaction.update(reference, {
        players: { ...data.players, [user.uid]: { name, avatarId: CT.Avatares.ownId(), hand: [], joinedAt: Date.now(), clientVersion: CLIENT_VERSION } },
        playerOrder: [...data.playerOrder, user.uid],
        version: data.version + 1,
        updatedAt: serverTimestamp()
      });
    });
    rememberRoom(code, name);
    updateRoomAddress(code);
    connectToRoom(code);
  } catch (error) {
    const messages = { ROOM_NOT_FOUND: "No existe ninguna sala con ese código", ALREADY_STARTED: "La partida ya ha comenzado", ROOM_FULL: "La sala ya tiene el máximo de jugadores", DECK_MISMATCH: "Tu móvil lleva una versión distinta del juego. Actualiza la aplicación para poder entrar.", DECK_HIDDEN: "Esa sala juega un mazo que aún no está disponible. Pide que actualicen la aplicación y creen otra sala." };
    console.error(error);
    showToast(messages[error.message] || roomErrorMessage(error, "No se pudo entrar en la sala. Vuelve a intentarlo; si persiste, comunica el error."));
  } finally { busy = false; }
}

function connectToRoom(code) {
  unsubscribeRoom?.();
  roomCode = code;
  roomRef = doc(db, "rooms", code);
  CT.Storage.setItem("continuum-last-room", code);
  seenSelfInRoom = false;
  lastEffectVersion = null;
  lastObservedTurnUid = null;
  lastObservedRoomVersion = null;
  fallbackTimerVersion = null;
  fallbackTimerStartedAt = 0;
  unsubscribeRoom = onSnapshot(roomRef, snapshot => {
    if (!snapshot.exists()) {
      // Mismo motivo: una caché aún sin la sala no significa que la hayan cerrado.
      if (!seenSelfInRoom && snapshot.metadata.fromCache) return;
      leaveOnline("La sala ha sido cerrada");
      return;
    }
    const previousTurnUid = lastObservedTurnUid;
    const previousRoomVersion = lastObservedRoomVersion;
    const previousState = roomState;
    roomState = snapshot.data();
    CT.onlineActive = roomState.status !== "ended";
    const observedTurnUid = roomState.status === "playing"
      ? roomState.playerOrder[roomState.current]
      : null;
    const turnChanged = Boolean(
      previousTurnUid &&
      observedTurnUid &&
      previousTurnUid !== observedTurnUid &&
      previousRoomVersion !== roomState.version &&
      roomState.phase === "turn"
    );
    lastObservedTurnUid = observedTurnUid;
    lastObservedRoomVersion = roomState.version;
    roomState.mode = roomState.mode || "history";
    selectedModeKey = roomState.mode;
    if (roomState.playerOrder.includes(user.uid)) seenSelfInRoom = true;
    else if (!seenSelfInRoom && snapshot.metadata.fromCache) {
      // Al abrir el enlace de invitación se lee la sala, así que la primera instantánea
      // llega de la caché con la foto anterior a nuestra entrada. No es una expulsión.
      return;
    } else {
      leaveOnline("Ya no estás en esta sala");
      return;
    }
    ensurePresence();
    syncPublicTable();
    // Una partida empezada se apunta para poder volver a ella tras salir o cerrar el juego (js/online/partida-en-curso.js).
    if (roomState.status === "playing") CT.PartidaEnCurso?.guarda({ tipo: "sala", code: roomCode, mode: roomState.mode, titulo: CT.mode?.(roomState.mode)?.name || "" });
    else if (roomState.status === "ended") CT.PartidaEnCurso?.borra(roomCode);
    if (roomState.status === "lobby") ensureStarterListeners(); else stopStarterListeners();
    if (roomState.phase !== "turn") pendingIndex = null;
    anotaProgreso();
    if (relayKick && roomState.hostUid === user.uid && roomState.status === "lobby" && roomState.matchmaking === "public") {
      const target = relayKick; relayKick = null;
      if (roomState.playerOrder.includes(target)) void removePlayer(target);
    }
    if (roomState.status === "lobby") renderLobby();
    else if (roomState.status === "ended") renderWinner();
    else if (roomState.phase === "final") { clearTurnTimer(); void renderOnlineFinal(); }
    else if (roomState.phase === "tiebreak") {
      clearTurnTimer();
      paint(`<div class="shell">${header()}<h1 data-focus tabindex="-1">Repartiendo el desempate</h1><p>${roomState.tieQueue.length === 1 ? "Queda 1 carta" : `Quedan ${roomState.tieQueue.length} cartas`} por repartir. La partida continúa cuando termine el reparto.</p><button class="btn btn-primary" data-online-action="continue-tie">Continuar reparto</button></div>`, 'online-tiebreak');
      if (!snapshot.metadata.fromCache) void continueTie();
    }
    else {
      if (roomState.tournament && onlineCompetitionIntroIndex !== roomState.tournament.index) {
        onlineCompetitionIntroIndex = roomState.tournament.index;
        renderCompetitionIntro();
        return;
      }
      // Una instantánea idéntica a la ya pintada (solo cambian los metadatos de Firestore: caché → servidor,
      // escritura confirmada) no cambia nada que se vea: repintar toda la mesa gasta batería sin motivo.
      const firma = `${roomCode}|${JSON.stringify(roomState)}`;
      const igual = firma === lastGameSignature && appEl.dataset.screen === "online-game" && !turnChanged;
      lastGameSignature = firma;
      if (!igual) renderGame();
      if (turnChanged) showTurnChangeSplash(observedTurnUid, previousState);
    }
  }, error => {
    console.error(error);
    if (error.code === "permission-denied") leaveOnline("Ya no estás en esta sala");
    else showToast("Se perdió la conexión con la sala");
  });
}

// ── Efectos y progreso de cada cambio de la sala ─────────────────────────────────────────────────
function showTurnChangeSplash(nextUid, previousState = null) {
  CT.Effects.transition('turn');
  const nextName = roomState?.players?.[nextUid]?.name || "el siguiente jugador";
  const isMine = nextUid === user.uid;
  // El cambio de jugador no implica perder el turno: también ocurre al acertar.
  // Sin un resultado confirmado, mostramos un mensaje neutral (salto o reconexión).
  const myResult = previousState?.phase === "reveal" && previousState.reveal?.playerUid === user.uid
    ? previousState.reveal : null;
  const heading = isMine ? "Ahora te toca a ti" : myResult?.correct ? "¡Carta bien colocada!" : myResult ? "Turno completado" : "Cambio de turno";
  appEl.querySelector("[data-turn-change-splash]")?.remove();
  appEl.insertAdjacentHTML("beforeend", `<div class="overlay turn-change-splash" data-turn-change-splash role="status" aria-live="assertive">
    <div class="modal turn-change-card">
      <div class="turn-change-mark" aria-hidden="true">${myResult?.correct && !isMine ? "✓" : isMine ? "✦" : "→"}</div>
      <div class="eyebrow">${isMine ? "Tu turno" : "Cambio de turno"}</div>
      <h2>${heading}</h2>
      <p>${isMine ? "Elige una carta y colócala en la línea." : `Le toca a <strong>${escapeHtml(nextName)}</strong>.`}</p>
    </div>
  </div>`);
  const splash = appEl.querySelector("[data-turn-change-splash]");
  window.setTimeout(() => splash?.remove(), TURN_SPLASH_MS);
}
// El aviso de cambio de turno tapa la mesa `TURN_SPLASH_MS`: el plazo empieza al retirarse. Se
// suma en todos los móviles por igual (también en el del anfitrión, que es quien salta el turno),
// así que la cuenta atrás sigue siendo la misma para toda la sala.
const TURN_SPLASH_MS = 2000;
// Avisa cuando te llega una carta de poder: antes no tenías ninguno por usar y ahora sí.
let teniaPoder = null;
function avisaPoder() {
  const tiene = roomState?.status === "playing" && CT.Powers.holds(roomState, user.uid);
  if (teniaPoder === false && tiene) CT.Effects.power?.();
  teniaPoder = tiene;
}
// El perfil se alimenta desde aquí, en el único sitio por el que pasa cada cambio de la
// sala, y no dentro de las transacciones: una transacción puede reintentarse, y la
// instantánea que la confirma es la que cuenta. Todo lo demás —no contar las jugadas
// ajenas, no contar dos veces la misma— lo resuelve `CT.Progreso`, que es quien recuerda
// entre recargas qué versiones de la sala ya vio.
function anotaProgreso() {
  avisaPoder();
  const fresca = lastEffectVersion !== null && lastEffectVersion !== roomState.version && roomState.phase === "reveal";
  if (fresca && roomState.reveal?.playerUid === user.uid) CT.Effects.feedback(roomState.reveal.correct);
  // A quien defiende un Pulso también le llega su resultado.
  else if (fresca && roomState.reveal?.targetUid === user.uid) CT.Effects.feedback(!!roomState.reveal.targetOk);
  lastEffectVersion = roomState.version;
  const nuevos = [];
  if (roomState.phase === "reveal" && roomState.reveal) {
    const { reveal } = roomState;
    const mine=reveal.playerUid===user.uid;
    // Un fallo, o un Pulso en el que fallan los dos: lo mismo que apunta el modo de un solo móvil.
    if (reveal.pulse ? !reveal.correct && !reveal.targetOk : !reveal.correct) sessionFailed.set(`${modeKey()}:${reveal.cardId}`, { id: reveal.cardId, mode: modeKey() });
    if (CT.Progreso.discover({ mode: modeKey(), cardId: reveal.cardId, mine: reveal.targetUid === user.uid, correct: !!reveal.targetOk })) CT.Effects.discovery?.();
    const card=mine?CT.cards(modeKey()).find(item=>item.id===reveal.cardId):null;
    const nuevaLamina=mine&&reveal.correct&&card&&!CT.Progreso.seenCards().has(card.id)&&!!CT.cardArt(modeKey(),card);
    nuevos.push(...CT.Progreso.recordOnline({
      code: roomCode, version: roomState.version, mine,
      mode: modeKey(), cardId: reveal.cardId, correct: !!reveal.correct,
      hidden: !!roomState.ghost?.pending.length, pulse: !!reveal.pulse
    }));
    if(nuevaLamina){sessionNewDiscoveries+=1;CT.Effects.discovery?.();}
  }
  if (roomState.status === "ended") {
    const ganadores = roomState.winners || (roomState.winner ? [roomState.winner] : []);
    nuevos.push(...CT.Progreso.finishOnline({
      code: roomCode, version: roomState.version, mode: modeKey(), won: ganadores.includes(user.uid)
    }));
    // El último tema de una competición la cierra entera (logro «Vuelta completa»).
    const t = roomState.tournament;
    if (t && t.index + 1 >= t.queue.length) nuevos.push(...CT.Progreso.finishCompetition({ clave: `${roomCode}:${t.queue.join(",")}` }));
  }
  if (nuevos.length) {
    sessionAchievements=[...new Map([...sessionAchievements,...nuevos].map(item=>[item.id||item.name,item])).values()];
    CT.Effects.achievement?.();
    showToast(nuevos.length === 1 ? `Logro: ${nuevos[0].name}` : `${nuevos.length} logros nuevos`);
    announce(nuevos.map(item => `Logro desbloqueado: ${item.name}.`).join(" "));
  }
}

// ── Sala de espera privada y minijuego ───────────────────────────────────────────────────────────
// El panel del minijuego de quién empieza, para el anfitrión y para el resto por igual:
// mientras no hay carta, solo el anfitrión puede repartirla; en cuanto la hay, cada
// persona adivina la suya y ve cuándo le toca esperar o ya puede empezar.
function starterPanelMarkup(isHost) { return `<div class="starter-presentation starter-inline">${starterPanelMarkupContent(isHost)}</div>`; }
function starterPanelMarkupContent(isHost) {
  if ((roomState.tournament?.index || 0) > 0) {
    const next = roomState.players[roomState.playerOrder[roomState.tournament.index % roomState.playerOrder.length]];
    const aviso = `<p>Empieza <b data-i18n-player>${escapeHtml(next?.name || "")}</b>: el orden del primer tema se mantiene y el turno de empezar rota en cada tema.</p>`;
    return isHost ? `${aviso}<button class="btn btn-primary btn-block" data-online-action="start">Empezar <span>→</span></button>` : `${aviso}<p class="hint">Esperando al anfitrión para empezar.</p>`;
  }
  const cardId = starterCardId();
  if (cardId == null) {
    return isHost
      ? CT.StarterPresentation.startButton('data-online-action="starter-draw"', roomState.playerOrder.length < 2)
      : `<div class="waiting-orbit"><span></span></div><h3>Esperando al anfitrión</h3><p>Va a repartir una carta para decidir quién empieza.</p>`;
  }
  const card = getCard(cardId);
  const regla = CT.axis(modeKey()).cifra || {};
  const mine = starterRecords.get(user.uid);
  const answered = mine && mine.cardId === cardId && mine.value !== null;
  const everyone = starterEveryoneAnswered();
  const repetir = isHost ? `${CT.StarterPresentation.repeatButton('data-online-action="starter-draw"')}` : "";
  const cardMarkup = (revealed = false) => CT.StarterPresentation.plate(modeKey(), card, revealed);
  if (!everyone) {
    if (answered) {
      const faltan = roomState.playerOrder.filter(uid => { const r = starterRecords.get(uid); return !(r && r.cardId === cardId && r.value !== null); }).map(uid => roomState.players[uid].name);
      return `${cardMarkup()}<p class="hint"${namesAttr(faltan)}>Ya has respondido. Esperando a ${escapeHtml(faltan.join(", "))}.</p>${repetir}`;
    }
    return `${cardMarkup()}
      ${CT.StarterPresentation.answer(modeKey(), "starter-guess-input")}
      <button type="button" class="btn btn-primary btn-block" data-online-action="starter-guess-submit">Adivinar <span>→</span></button>${repetir}`;
  }
  // Todos han respondido: el orden de juego está decidido.
  CT.Effects.starterResult?.(`online:${roomCode}:${cardId}:${roomState.playerOrder.join(',')}`);
  const ranking = starterRanking();
  const winner = ranking[0];
  const valueOf = uid => starterRecords.get(uid)?.value;
  const lista = CT.StarterPresentation.order(ranking.map(uid => ({name: roomState.players[uid].name + (uid === user.uid ? " · tú" : ""), value: CT.Duelo.Cifras.formato(modeKey(), valueOf(uid))})));
  const resultado = `${cardMarkup(true)}${lista}<p>${escapeHtml(shownName(roomState.players[winner].name))} se ha acercado más y empieza.</p>`;
  if (!isHost) return `${resultado}<p class="hint">Esperando al anfitrión para empezar.</p>`;
  return `${resultado}${repetir}<button class="btn btn-primary btn-block" data-online-action="start" ${roomState.playerOrder.length < 2 ? "disabled" : ""}>Empezar <span>→</span></button>`;
}

// En una mesa pública no hay anfitrión que importe a quien juega (lo lleva el propio
// juego); lo útil es saber quién sigue conectado.
function seatSilent(uid) {
  const now = CT.Session.now(), record = presenceRecords.get(uid);
  if (now === null) return false;
  // Recién sentado, su primera señal puede tardar un momento en llegar.
  if (!record) return now - (roomState.players[uid]?.joinedAt || 0) > 30000;
  return record.visible === false || now - record.seenAt > 90000;
}

// Los ajustes con los que el anfitrión abre la sala (tiempo, cartas iniciales y poderes) salen de
// lo que eligió en «Partida con amigos» y se leen una vez por sala: la sala de espera se repinta con
// cada persona que entra o sale y con cada respuesta del minijuego, y solo los enseña. `startRoom`
// los recoge de los campos ocultos que pinta `renderLobby`.
const LOBBY_DEFAULTS = { turnSeconds: "15", handSize: "4", pulse: false, ghost: false };
const lobbySettings = { room: "", ...LOBBY_DEFAULTS };

function renderLobby() {
  clearTurnTimer();
  // La sala privada arranca con el tiempo, las cartas y los poderes elegidos en «Partida con amigos».
  // Lo elegido al crear la sala viaja en ella (`poderes` marca las salas que lo guardan): si
  // cambia el anfitrión, el nuevo enseña y usa eso mismo, no sus propias preferencias.
  const deSala = roomState.poderes ? { turnSeconds: String(roomState.turnSeconds ?? 15), handSize: String(roomState.handSize ?? 4), pulse: !!roomState.poderes.pulse, ghost: !!roomState.poderes.ghost } : null;
  if (lobbySettings.room !== roomCode) Object.assign(lobbySettings, LOBBY_DEFAULTS, { room: roomCode, ...(deSala || { turnSeconds: String((CT.Tiempo?.get?.("amigos", 15) ?? 15)), handSize: String(CT.ManoInicial?.get?.() ?? 4), ...(() => { const p = CT.ManoInicial?.poderes?.() ?? {}; return { pulse: !!p.pulse, ghost: !!p.ghost }; })() }) });
  if (roomState.matchmaking === "public") return renderPublicLobby();
  // Cada respuesta ajena repinta la sala de espera: lo que se estaba escribiendo en el
  // minijuego no se pierde por eso.
  const draft = document.getElementById("starter-guess-input")?.value || "";
  const isHost = roomState.hostUid === user.uid;
  const capacity = roomState.capacity ?? 9;
  const people = roomState.playerOrder.map(uid => roomState.players[uid]);
  const seats = Array.from({length:capacity},(_,index)=>{
    const uid=roomState.playerOrder[index], player=uid ? roomState.players[uid] : null;
    if(!player) return `<div class="table-seat empty" data-seat="${index+1}" aria-label="Plaza ${index+1} libre"><span>+</span><small>Libre</small></div>`;
    return `<div class="table-seat occupied${uid===user.uid?' is-you':''}" data-seat="${index+1}"><span class="seat-avatar">${CT.Avatares.markup(player.name,{size:44,seed:'uid:'+uid,id:uid===user.uid?CT.Avatares.ownId():player.avatarId})}</span><strong>${escapeHtml(shownName(player.name))}${uid===user.uid?' · tú':''}</strong><small>${uid===roomState.hostUid?'Anfitrión':`Plaza ${index+1}`}</small><i class="ready-seal">Listo</i>${isHost&&uid!==roomState.hostUid?`<button class="kick-btn" data-online-action="kick" data-uid="${uid}" aria-label="Expulsar a ${escapeHtml(shownName(player.name))}">×</button>`:''}</div>`;
  }).join('');
  paint(`<div class="shell online-shell">${header(`<button class="icon-btn" data-online-action="guide">Guía</button><button class="icon-btn" data-online-action="lobby-exit">Salir</button>`)}
    <section class="lobby-head"><div><div class="eyebrow"><span class="eyebrow-line"></span> Sala de espera</div><h2 data-focus tabindex="-1">Preparando la sala</h2></div><div class="room-code-card"><small>Código de sala</small><strong>${roomCode}</strong><div class="room-invite-actions"><button data-online-action="share">Compartir enlace</button><button data-online-action="qr">Mostrar QR</button></div></div></section>
    <div class="online-lobby-grid"><section class="panel lobby-table-panel"><div class="section-label">Jugadores en la sala <small>${people.length}/${capacity}</small></div><div class="lobby-table" data-seats="${capacity}"><div class="lobby-table-core"><span>CONTINUUM</span><strong>${people.length}</strong><small>${people.length===1?'explorador':'exploradores'}</small></div>${seats}</div><p class="lobby-ready-note"><i>Listo</i> La plaza queda preparada al entrar en la sala.</p></section>
      <section class="panel lobby-settings">${isHost ? `<div class="section-label">Ajustes</div><input type="hidden" id="online-turn-seconds" value="${lobbySettings.turnSeconds}"><div class="field"><span class="field-label">Tiempo por carta</span><p class="hint">${mayuscula(CT.Tiempo?.texto?.(lobbySettings.turnSeconds) ?? lobbySettings.turnSeconds + " s")}.</p></div>${roomState.tournament ? "" : `<input type="hidden" id="online-hand-size" value="${lobbySettings.handSize}"><div class="field"><span class="field-label">Cartas iniciales</span><p class="hint">${lobbySettings.handSize} por persona.</p></div>`}${roomState.tournament ? "" : `<input type="checkbox" hidden id="online-pulse"${lobbySettings.pulse ? " checked" : ""}><input type="checkbox" hidden id="online-ghost"${lobbySettings.ghost ? " checked" : ""}><div class="field"><span class="field-label">Poderes</span><p class="hint">${mayuscula(CT.ManoInicial?.poderesTexto?.({ pulse: lobbySettings.pulse, ghost: lobbySettings.ghost }) ?? "sin poderes")}.</p></div>`}${people.length < 2 ? `<p class="hint">Esperando a alguien más…</p>` : `<div class="field starter-field"><span class="field-label">Quién empieza</span>${starterPanelMarkup(true)}</div>`}` : `${roomState.playerOrder.length < 2 ? `<div class="waiting-orbit"><span></span></div><h3>Esperando al anfitrión</h3><p>La partida comenzará en todos los móviles al mismo tiempo.</p>` : `<div class="field starter-field"><span class="field-label">Quién empieza</span>${starterPanelMarkup(false)}</div>`}`}</section>
    </div>
  </div>`, "online-lobby");
  if (draft) { const input = document.getElementById("starter-guess-input"); if (input && !input.value) { input.value = draft; CT.StarterPresentation.syncAnswer(input); } }
  if (roomState.tournament) {
    // En la sala de espera no se enseña qué mazos vienen: cada ronda se descubre en su cartel. Solo
    // el resumen de la competición, sin nombres.
    const t = roomState.tournament;
    appEl.querySelector('.lobby-head').insertAdjacentHTML('afterend', `<section class="panel tournament-board tournament-summary"><div class="tournament-score-head"><div><span>Competición</span><h2>${t.queue.length} ${t.queue.length === 1 ? 'tema' : 'temas'} al azar</h2></div><p>${t.handSize} ${t.handSize === 1 ? 'carta' : 'cartas'} por persona. ${CT.Tournament.PUNTOS}</p></div></section>`);
  }
}

// ── Mesa pública: sala de espera ─────────────────────────────────────────────────────────────────
// Mesa pública. Como en las salas públicas de otros juegos en línea: nadie organiza, el
// juego lleva la mesa solo y nadie se queda esperando para siempre.
// - Con una sola persona, se busca.
// - Desde que hay dos, corre una cuenta atrás de `PUBLIC_WAIT_SECONDS`, que vuelve a
//   empezar cada vez que entra alguien más. Al llegar a cero —o al completarse la mesa y
//   haber respondido todos— empieza la partida.
// - Mientras tanto se juega el minijuego de quién empieza: la carta sale en cuanto hay
//   dos personas y quien entra después responde a la misma. Quien no responde a tiempo
//   juega al final.
// La cuenta atrás se mide con la hora del servidor (la última entrada en la mesa,
// `updatedAt`), igual en todos los móviles; las reglas no dejan empezar antes de 25 s.
const PUBLIC_WAIT_SECONDS = 30;
let publicJoinedAt = { room: "", at: 0 };
function publicNow() { return CT.Session.now() ?? Date.now(); }
function publicSecondsLeft() {
  const last = roomState?.updatedAt?.toMillis?.();
  if (!Number.isFinite(last)) return PUBLIC_WAIT_SECONDS;
  return Math.max(0, Math.ceil((last + PUBLIC_WAIT_SECONDS * 1000 - publicNow()) / 1000));
}
function publicElapsed() {
  if (publicJoinedAt.room !== roomCode) publicJoinedAt = { room: roomCode, at: Date.now() };
  return CT.Tiempo.minutos((Date.now() - publicJoinedAt.at) / 1000);
}
const clockText = seconds => CT.Tiempo.minutos(seconds);
function answeredStarter(uid) {
  const cardId = starterCardId(), record = starterRecords.get(uid);
  return cardId != null && record?.cardId === cardId && record.value !== null && record.value !== undefined;
}

function publicStatusMarkup() {
  const count = roomState.playerOrder.length, capacity = roomState.capacity;
  const full = count >= capacity;
  if (count < 2) {
    return `<div class="public-status-title">Buscando jugadores<span class="public-dots" aria-hidden="true"></span></div>
      <p>Llevas <b id="public-elapsed">${publicElapsed()}</b> en la mesa. En cuanto entre alguien más, empieza una cuenta atrás de ${PUBLIC_WAIT_SECONDS} s.</p>`;
  }
  const left = publicSecondsLeft();
  if (publicStartDue(left, full)) {
    return `<div class="public-status-title">Empezando la partida…</div><p>Repartiendo las cartas.</p>`;
  }
  return `<div class="public-status-title">La partida empieza en <b id="public-clock" class="public-clock">${clockText(left)}</b></div>
    <p>${full ? "Mesa completa: empieza antes si respondéis todos al minijuego." : `Puede entrar alguien más (${count} de ${capacity}). Si entra, la cuenta vuelve a ${PUBLIC_WAIT_SECONDS} s.`}</p>`;
}

function publicRosterMarkup() {
  const capacity = roomState.capacity;
  const cardDrawn = starterCardId() != null;
  return Array.from({ length: capacity }, (_, index) => {
    const uid = roomState.playerOrder[index], player = uid ? roomState.players[uid] : null;
    if (!player) return `<li class="public-seat is-empty"><span class="public-seat-avatar" aria-hidden="true">+</span><span class="public-seat-copy"><b>Plaza libre</b><small>Esperando a alguien…</small></span></li>`;
    const mine = uid === user.uid;
    const state = !mine && seatSilent(uid) ? ["Sin señal", "is-silent"]
      : cardDrawn ? (answeredStarter(uid) ? ["Ha respondido ✓", "is-done"] : ["Pensando su cifra…", "is-thinking"])
      : ["En la mesa", "is-ready"];
    return `<li class="public-seat ${state[1]}${mine ? " is-you" : ""}"><span class="public-seat-avatar">${CT.Avatares.markup(player.name, { size: 40, seed: 'uid:' + uid, id: mine ? CT.Avatares.ownId() : player.avatarId })}</span><span class="public-seat-copy"><b>${escapeHtml(shownName(player.name))}${mine ? ' <span class="public-you">tú</span>' : ""}</b><small>${state[0]}</small>${mine ? '' : CT.Moderacion?.botonDenuncia(uid, player.name, 'mesa') || ''}</span></li>`;
  }).join("");
}

function publicStarterMarkup() { return `<div class="starter-presentation starter-inline">${publicStarterMarkupContent()}</div>`; }
function publicStarterMarkupContent() {
  const cardId = starterCardId();
  if (cardId == null) return "";
  const card = getCard(cardId);
  const regla = CT.axis(modeKey()).cifra || {};
  const cardMarkup = (revealed = false) => CT.StarterPresentation.plate(modeKey(), card, revealed);
  const head = `<div class="section-label">¿Quién empieza?</div><p class="hint">Escribe la cifra de esta carta. Empieza quien más se acerque y el resto juega por orden de cercanía.</p>`;
  if (starterEveryoneAnswered()) {
    const ranking = starterRanking();
    return `${head}${cardMarkup(true)}${CT.StarterPresentation.order(ranking.map(uid => ({name: roomState.players[uid].name + (uid === user.uid ? " · tú" : ""), value: CT.Duelo.Cifras.formato(modeKey(), starterRecords.get(uid)?.value)})))}<p class="public-answered"><b>${escapeHtml(roomState.players[ranking[0]].name)}${ranking[0] === user.uid ? " (tú)" : ""}</b> acertó más cerca y empieza. La partida arranca en unos segundos.</p>`;
  }
  if (answeredStarter(user.uid)) {
    return `${head}${cardMarkup()}<p class="public-answered">Tu respuesta: <b>${escapeHtml(CT.Duelo.Cifras.formato(modeKey(), starterRecords.get(user.uid).value))}</b>. Las cifras se enseñan cuando empieza la partida.</p>`;
  }
  return `${head}${cardMarkup()}
    ${CT.StarterPresentation.answer(modeKey(), "starter-guess-input")}
    <button type="button" class="btn btn-primary btn-block" data-online-action="starter-guess-submit">Responder <span>→</span></button>`;
}

function renderPublicLobby() {
  const draft = document.getElementById("starter-guess-input")?.value || "";
  const mode = CT.mode(modeKey());
  const count = roomState.playerOrder.length;
  const starter = publicStarterMarkup();
  paint(`<div class="shell online-shell public-lobby">${header()}
    <section class="public-lobby-head"><div class="eyebrow"><span class="eyebrow-line"></span> Mesa pública · hasta ${roomState.capacity} jugadores</div><h2 data-focus tabindex="-1">${escapeHtml(mode.name)}</h2><p class="hint">Partida con conexión: cada uno juega desde su móvil, con ${publicHand()} ${publicHand() === 1 ? "carta inicial" : "cartas iniciales"} y ${publicSeconds() ? `con ${publicSeconds()} s por turno` : "sin límite de tiempo por turno"}.</p></section>
    <section class="panel public-status" role="status" aria-live="polite">${publicStatusMarkup()}</section>
    <section class="panel public-roster"><div class="section-label">Jugadores <small>${count}/${roomState.capacity}</small></div><ul class="public-seats">${publicRosterMarkup()}</ul></section>
    ${starter ? `<section class="panel public-starter">${starter}</section>` : ""}
    <input type="hidden" id="online-hand-size" value="${publicHand()}"><input type="hidden" id="online-turn-seconds" value="${publicSeconds()}">
    <button class="btn btn-ghost btn-block public-leave" data-online-action="leave-public">Dejar de buscar</button>
  </div>`, "online-lobby");
  if (draft) { const input = document.getElementById("starter-guess-input"); if (input && !input.value) { input.value = draft; CT.StarterPresentation.syncAnswer(input); } }
  managePublicStarter();
}

// El reloj de la sala de espera pública y, en el móvil que lleva la mesa, las decisiones
// que nadie tiene que tomar a mano: repartir la carta del minijuego y empezar.
function managePublicStarter() {
  clearInterval(publicClock); publicClock = null;
  // El arranque ya programado sobrevive a los repintados (cada respuesta ajena repinta la sala).
  if (!roomState || roomState.matchmaking !== "public" || roomState.status !== "lobby") { clearTimeout(publicStarterTimer); publicStarterTimer = null; }
  if (!roomState || roomState.matchmaking !== "public" || roomState.status !== "lobby") return;
  const tick = () => {
    if (!roomState || roomState.status !== "lobby") { clearInterval(publicClock); publicClock = null; return; }
    const count = roomState.playerOrder.length;
    const elapsed = document.getElementById("public-elapsed");
    if (elapsed) elapsed.textContent = publicElapsed();
    const left = publicSecondsLeft();
    const clock = document.getElementById("public-clock");
    if (clock) { clock.textContent = clockText(left); clock.classList.toggle("is-low", left <= 5); }
    if (roomState.hostUid !== user.uid || count < 2) return;
    if (starterCardId() == null) {
      if (publicDrawFor !== roomCode) { publicDrawFor = roomCode; void drawStarterCard().then(ok => { if (!ok) publicDrawFor = ""; }); }
      return;
    }
    const ready = publicStartDue(left, count >= roomState.capacity);
    const key = `${roomCode}:${roomState.version}`;
    if (!ready || publicStartFor === key) return;
    publicStartFor = key;
    // Con todas las respuestas se deja un momento para ver el orden.
    const code = roomCode;
    clearTimeout(publicStarterTimer);
    publicStarterTimer = setTimeout(() => {
      if (roomCode !== code || roomState?.status !== "lobby" || roomState.hostUid !== user.uid) return;
      if (!publicStartDue(publicSecondsLeft(), roomState.playerOrder.length >= roomState.capacity)) { publicStartFor = ""; return; }
      void startRoom().finally(() => { if (roomState?.status === "lobby") setTimeout(() => { publicStartFor = ""; }, 2000); });
    }, STARTER_RESULT_MS);
  };
  tick();
  publicClock = setInterval(tick, 1000);
}

// ── Competición ──────────────────────────────────────────────────────────────────────────────────
function tournamentBoard(winners = []) {
  return CT.Tournament.board(roomState.tournament,roomState.playerOrder.map(id=>({id,name:roomState.players[id].name,hand:roomState.players[id].hand})),winners);
}

function renderCompetitionIntro() {
  const mode = CT.mode(roomState.mode);
  const art = { history: ["hero-history", 467], entertainment: ["hero-entertainment", 1050], science: ["hero-science", 1050], nature: ["hero-nature", 1050], globe: ["hero-geography", 859], mixed: ["hero-mixed", 992] }[CT.blockOf(roomState.mode).art] || ["hero-history", 467];
  paint(`<div class="shell online-shell">${header()}<section class="pass-screen"><div class="panel pass-card comp-splash">
    <div class="chapter-art" aria-hidden="true"><img src="assets/${art[0]}-700.webp" alt="" width="700" height="${art[1]}" decoding="async" fetchpriority="high"></div>
    ${CT.Tournament.journey(roomState.tournament)}
    <div class="chapter-number">Tema ${roomState.tournament.index + 1} de ${roomState.tournament.queue.length}</div>
    <h2 data-focus tabindex="-1"><span class="comp-splash-lead">Competición · tema ${roomState.tournament.index + 1}</span>${escapeHtml(mode.name)}</h2>
    <button class="btn btn-block comp-splash-start" data-online-action="competition-round-start">Empezar</button>
  </div></section></div>`, "online-competition-intro");
}

async function nextTournamentRound() {
  if(busy || !roomState?.tournament || user.uid!==roomState.hostUid || roomState.tournament.index+1>=roomState.tournament.queue.length) return;
  busy=true;
  const reference=roomRef, expected=roomState.tournament.index;
  try {
    await runTransaction(db,async tx=>{
      const data=(await tx.get(reference)).data();
      if(data.status!=='ended' || data.tournament.index!==expected || data.hostUid!==user.uid) return;
      const tournament=CT.Tournament.next(data.tournament,data.players,data.winners || [data.winner]);
      const mode=tournament.queue[tournament.index];
      const next={...data,tournament,mode,deckFingerprint:CT.deckFingerprint(mode),status:'lobby',phase:'lobby',handSize:tournament.handSize,players:data.players,deck:[],discard:[],timeline:[],current:0,starter:data.playerOrder[0],turnsInRound:0,round:1,winner:null,winners:null,reveal:null,pulseTurn:null,version:data.version+1,updatedAt:serverTimestamp()};
      next.finalRoundOffset=data.final?.round || data.finalRoundOffset || 0;
      for(const key of ['ghost','pulsePower','final','tieQueue','turnStartedAt']) delete next[key];
      tx.set(reference,next);
    });
  } catch(error) {console.error(error);showToast('No se pudo abrir el siguiente tema. La sala y el resultado siguen guardados.');}
  finally {busy=false;}
}

// Revancha en una sala privada: la misma mesa vuelve a la sala de espera, lista para otro minijuego y otro reparto,
// como en un solo móvil y por Wi-Fi. La pide quien lleva la sala; la final sigue la numeración de rondas.
async function rematchRoom(mode = null) {
  if (busy || !roomState || roomState.hostUid !== user.uid || roomState.status !== "ended" || roomState.tournament || roomState.matchmaking === "public") return;
  busy = true;
  try {
    await runTransaction(db, async tx => {
      const data = (await tx.get(roomRef)).data();
      if (!data || data.status !== "ended" || data.hostUid !== user.uid || data.tournament) return;
      const players = Object.fromEntries(data.playerOrder.map(uid => [uid, { ...data.players[uid], hand: [] }]));
      const next = { ...data, status: "lobby", phase: "lobby", players, deck: [], discard: [], timeline: [], current: 0, starter: data.hostUid,
        turnsInRound: 0, round: 1, winner: null, winners: null, reveal: null, version: data.version + 1, updatedAt: serverTimestamp() };
      if ("pulseTurn" in data) next.pulseTurn = null;
      // Otro mazo para la revancha: la sala vuelve a la espera con ese mazo (y su huella, como al pasar de tema en una competición).
      if (mode && mode !== data.mode && CT.published(mode)) { next.mode = mode; next.deckFingerprint = CT.deckFingerprint(mode); }
      next.finalRoundOffset = data.final?.round || data.finalRoundOffset || 0;
      for (const key of ["ghost", "pulsePower", "final", "tieQueue", "turnStartedAt"]) delete next[key];
      tx.set(roomRef, next);
    });
    // La carta del minijuego de la partida anterior no vale para esta: quien lleva la sala sorteará otra.
    await deleteDoc(doc(db, "rooms", roomCode, "starter", user.uid)).catch(() => {});
  } catch (error) { console.error(error); showToast("No se pudo empezar la revancha. La sala y el resultado siguen guardados."); }
  finally { busy = false; }
}

// ── Empezar la partida ───────────────────────────────────────────────────────────────────────────
async function startRoom(withGhost = true) {
  if (busy || roomState.hostUid !== user.uid) return;
  const handSize = roomState.tournament?.handSize || Number(document.getElementById("online-hand-size")?.value || 4);
  const isPublic = roomState.matchmaking === "public";
  // En una competición, el minijuego se juega en la primera ronda y ordena la mesa; en
  // las siguientes, el turno de empezar rota por ese mismo orden, igual que en la
  // competición de un solo móvil.
  const laterRound = (roomState.tournament?.index || 0) > 0;
  const starterCard = laterRound ? null : starterCardId();
  const ranking = laterRound ? null : starterRanking(isPublic);
  const rotated = laterRound ? roomState.playerOrder[roomState.tournament.index % roomState.playerOrder.length] : null;
  // En una mesa pública la partida puede arrancar con respuestas pendientes (quien no respondió va al final del
  // orden); si nadie llegó a responder, empieza alguien al azar. En una sala de amigos el minijuego es obligatorio.
  const starterUid = rotated || ranking?.[0] || roomState.playerOrder[Math.floor(Math.random() * roomState.playerOrder.length)];
  // La competición se juega sin poderes, como dice la Guía.
  const pulse = !roomState.tournament && !!document.getElementById("online-pulse")?.checked;
  const enableGhost = withGhost && !roomState.tournament && !!document.getElementById("online-ghost")?.checked;
  busy = true;
  try {
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(roomRef);
      const data = snapshot.data();
      if (data.hostUid !== user.uid || data.status !== "lobby" || data.playerOrder.length < 2) throw new Error("INVALID_START");
      // El anfitrión pudo abrir la sala y esperar con la pestaña de fondo mientras la
      // aplicación se actualizaba sola: se comprueba también aquí, no solo al entrar.
      if (data.deckFingerprint && data.deckFingerprint !== CT.deckFingerprint(data.mode)) throw new Error("DECK_MISMATCH");
      if (data.playerOrder.some(uid => (data.players[uid].clientVersion || 0) < CLIENT_VERSION)) throw new Error("UPDATE_CLIENTS");
      // La carta que se adivinó ya se ha visto de sobra: se aparta del mazo antes de
      // repartir, así nadie vuelve a encontrársela en la partida.
      const deck = shuffle(CT.uniqueValueIds(data.mode || "history", modeCards(data.mode || "history").map(card => card.id).filter(id => id !== starterCard)));
      // Una carta para la línea y al menos una para robar, como en un solo móvil.
      const actualHand = Math.min(handSize, Math.floor((deck.length - 2) / data.playerOrder.length));
      const powers = CT.Powers.create(deck, data.playerOrder.length, actualHand, enableGhost, pulse);
      const players = { ...data.players };
      data.playerOrder.forEach(uid => { players[uid] = { ...players[uid], hand: deck.splice(0, actualHand), pulseUsed: false, shieldRound: 0 }; });
      const timeline = [deck.shift()];
      data.playerOrder.forEach(uid => players[uid].hand.forEach(id => CT.Powers.claim(powers, id, uid, deck)));
      // La mesa se sienta por orden de cercanía, si el minijuego sigue siendo de estas
      // mismas personas (alguien pudo entrar o salir mientras tanto).
      const sameTable = ranking && ranking.length === data.playerOrder.length && data.playerOrder.every(uid => ranking.includes(uid));
      const reorder = sameTable && ranking.some((uid, i) => uid !== data.playerOrder[i]);
      const order = reorder ? ranking : data.playerOrder;
      const startUid = order.includes(starterUid) ? starterUid : order[0];
      transaction.update(roomRef, {
        ...(reorder ? { playerOrder: order } : {}),
        handSize: actualHand, turnSeconds: Number(document.getElementById("online-turn-seconds")?.value ?? lobbySettings.turnSeconds ?? 15), pulse, ...(powers.ghost ? { ghost: powers.ghost } : {}), ...(powers.pulsePower ? { pulsePower: powers.pulsePower } : {}), players, deck, timeline, discard: [], status: "playing", phase: "turn",
        current: order.indexOf(startUid), starter: startUid,
        turnsInRound: 0, round: 1, winner: null, winners: null, reveal: null, pulseTurn: null,
        turnStartedAt: serverTimestamp(),
        version: data.version + 1, updatedAt: serverTimestamp()
      });
    });
  } catch (error) {
    console.error(error);
    showToast(error.message === "DECK_MISMATCH" ? "Alguien de la sala lleva una versión distinta del juego. Actualizad todos los móviles y cread una sala nueva." : error.message === "UPDATE_CLIENTS" ? `Para usar esta sala, actualizad todos los móviles a v${CLIENT_VERSION} y cread una sala nueva.` : "No se pudo iniciar la partida");
  } finally { busy = false; }
}

// ── Partida: reloj, tablero y jugadas ────────────────────────────────────────────────────────────
function clearTurnTimer() {
  if (turnTimerHandle) { clearInterval(turnTimerHandle); turnTimerHandle = null; }
}

function turnRemainingMs() {
  const total = turnSeconds() * 1000;
  const serverStartedAt = roomState?.turnStartedAt?.toMillis?.();
  const now = CT.Session.now();
  if (total && now !== null && Number.isFinite(serverStartedAt)) return Math.max(0, Math.min(total, serverStartedAt + TURN_SPLASH_MS + total - now));
  if (fallbackTimerVersion !== roomState?.version) {
    fallbackTimerVersion = roomState?.version;
    fallbackTimerStartedAt = performance.now();
  }
  return Math.max(0, Math.min(total, fallbackTimerStartedAt + TURN_SPLASH_MS + total - performance.now()));
}
function turnRemaining() { return Math.ceil(turnRemainingMs() / 1000); }
let lastClockSecond = null;
function manageTurnTimer() {
  clearTurnTimer();
  lastClockSecond = null;
  if (!roomState || roomState.status !== "playing" || roomState.phase !== "turn" || !turnSeconds()) return;
  const tick = () => {
    const remaining = turnRemaining();
    CT.Tiempo.pinta(appEl, turnRemainingMs(), turnSeconds() * 1000);
    // Los tres últimos segundos de tu turno suenan y vibran, como en un solo móvil.
    if (remaining !== null && remaining <= 3 && remaining !== lastClockSecond && roomState.playerOrder[roomState.current] === user.uid) { lastClockSecond = remaining; CT.Effects.clock?.(remaining); }
    if (remaining === 0 && roomState.hostUid === user.uid && navigator.onLine) { clearTurnTimer(); skipTurn(roomState.version); }
  };
  tick(); turnTimerHandle = setInterval(tick, 500);
}

function renderGame() {
  if (!roomState.playerOrder.includes(user.uid)) return renderEntry(roomCode);
  const me = roomState.players[user.uid];
  const currentUid = roomState.playerOrder[roomState.current];
  const currentPlayer = roomState.players[currentUid];
  const myTurn = currentUid === user.uid && roomState.phase === "turn";
  // Como en el resto de mesas, la carta del centro de la mano ya viene elegida: basta tocar un hueco.
  if (myTurn && me?.hand?.length && !me.hand.includes(selectedCardId)) selectedCardId = me.hand[0];
  // Mientras se resuelve un Pulso la mano no se toca: la única carta jugable es la que
  // sacó el mazo, y solo quien lo lanzó puede colocarla.
  const pulsing = roomState.phase === "pulse" && roomState.pulseTurn;
  const defensa = pulsing && roomState.pulseTurn.stage === "defensa";
  // En un duelo coloca quien reta primero y quien defiende después: el turno no cambia
  // de manos, pero la jugada sí.
  const myPulse = pulsing && (defensa ? roomState.pulseTurn.targetUid === user.uid : currentUid === user.uid);
  const pulseCard = pulsing ? getCard(roomState.pulseTurn.cardId) : null;
  const pulseTargetName = pulsing ? roomState.players[roomState.pulseTurn.targetUid]?.name || "" : "";
  const timelineCards = roomState.timeline.map(id => getCard(id));
  const selectedCard = selectedCardId ? getCard(selectedCardId) : null;
  // Igual que en la partida local: mientras se ve el aviso de fallo, `roomState.timeline`
  // todavía no lleva la carta fallada, así que se puede señalar dónde iba de verdad.
  const failIndex = roomState.phase === "reveal" && !roomState.reveal.correct
    ? CT.correctIndex(modeKey(), timelineCards, getCard(roomState.reveal.cardId))
    : null;
  const slots = [];
  for (let index = 0; index <= timelineCards.length; index++) {
    const confirmable = myPulse ? pulseCard : (myTurn ? selectedCard : null);
    slots.push(confirmable && pendingIndex === index
      ? `<div class="slot-confirm" data-index="${index}"><small>Colocar aquí</small><strong>${escapeHtml(confirmable.title)}</strong><button class="btn btn-primary btn-block" data-online-action="${myPulse ? (defensa ? "confirm-defense" : "confirm-pulse") : "confirm-place"}" data-autofocus>Colocar carta →</button><button class="btn btn-ghost btn-block" data-online-action="cancel-place">Cambiar</button></div>`
      : myPulse
        ? `<button class="slot" data-online-action="pulse-place" data-index="${index}" aria-label="${escapeHtml(CT.slotLabel(timelineCards, index))}"><span>${index === 0 ? "−" : "+"}</span></button>`
      : index === failIndex
        ? `<button class="slot slot-correct" data-online-action="place" data-index="${index}" disabled aria-label="Aquí iba la carta que se acaba de fallar"><span>✦</span><small>Aquí</small></button>`
        : `<button class="slot" data-online-action="place" data-index="${index}" ${myTurn && selectedCardId ? "" : "disabled"} aria-label="${escapeHtml(CT.slotLabel(timelineCards, index))}"><span>${index === 0 ? "−" : "+"}</span></button>`);
    if (index < timelineCards.length) {
      const card = timelineCards[index];
      const era = eraForCard(card);
      const animal = usesAnimalArt();
      // Con ilustración, la temática va fuera de la imagen (franja propia arriba) y el
      // resultado al fondo del todo, para que el título no empuje el zócalo sobre el dibujo.
      const body = `<div class="card-visual era-${era.key}">${animalArt(card)}</div><div class="card-content">${categoryBadge(card)}<h3>${escapeHtml(card.title)}</h3><p>${escapeHtml(card.detail)}</p><div class="year">${formatValue(card)}</div></div>`;
      slots.push(roomState.ghost?.pending.length ? CT.Ghost.hiddenCard(card) : `<article class="timeline-card card-flippable ${animal ? "animal-timeline-card" : ""}" data-id="${card.id}" role="button" tabindex="0" aria-label="${escapeHtml(card.title)}. Toca para ver ${animal ? "la lámina y los datos" : "la explicación"}.">${body}</article>`);
    }
  }
  // El primer pintado ya arranca con la cuenta atrás en su punto real, no siempre en 20:
  // quien abre la sala a mitad de turno ve lo que de verdad queda, no un contador que
  // vuelve a empezar de cero en su pantalla.
  const msLeft = roomState.phase === "turn" && turnSeconds() ? turnRemainingMs() : null;
  paint(`<div class="shell">${header()}
    <h1 class="solo-lectores" data-focus tabindex="-1">${myTurn ? "Tu turno" : `Turno de ${escapeHtml(shownName(currentPlayer.name))}`}, vuelta ${roomState.round}</h1>
    <div class="game-head"><div><div class="turn-label" aria-hidden="true">${roomState.tournament ? `Competición · tema ${roomState.tournament.index + 1} de ${roomState.tournament.queue.length}` : `Vuelta ${roomState.round} · Turno ${roomState.turnsInRound + 1} de ${roomState.playerOrder.length}`}</div><div class="turn-name" aria-hidden="true">${myTurn ? "Tu turno" : `Turno de ${escapeHtml(shownName(currentPlayer.name))}`}</div></div><div class="deck-count"><strong>${roomState.deck.length}</strong><span>mazo</span></div></div>
    <section class="scoreboard-panel" aria-label="Jugadores"><div class="scoreboard-title">Jugadores</div><div class="scoreboard">${roomState.playerOrder.map(uid => { const player = roomState.players[uid]; return `<span class="score ${uid === currentUid ? "active" : ""}"${uid === currentUid ? ' aria-current="true"' : ""}><i class="score-avatar">${CT.Avatares.markup(player.name, { size: 40, seed: 'uid:' + uid, id: uid === user.uid ? CT.Avatares.ownId() : player.avatarId })}</i><span class="score-copy"><b>${escapeHtml(shownName(player.name))}${uid === user.uid ? " · tú" : ""}</b><span class="score-progress" aria-hidden="true"><i style="--player-progress:${playerProgress(player.hand.length)}%"></i></span></span><em><strong>${player.hand.length}</strong><small>cartas</small></em></span>`; }).join("")}</div></section>
    ${pulsing ? `<div class="pulse-banner"><span aria-hidden="true">ϟ</span> Pulso · <b>${escapeHtml(shownName(currentPlayer.name))}</b> reta a <b>${escapeHtml(pulseTargetName)}</b>${defensa ? " · defiende" : ""}</div>` : ""}
    ${msLeft !== null ? `<div id="turn-timer">${CT.Tiempo.bar(msLeft, turnSeconds() * 1000)}</div>` : ""}
    ${CT.Ghost.banner(roomState.ghost, roomState.playerOrder.map(id => ({ id, name: roomState.players[id].name })))}
    ${pulsing
      ? `<section><div class="hand-title"><h3>Carta del Pulso</h3><small>${defensa ? `te reta ${escapeHtml(shownName(currentPlayer.name))}` : `contra ${escapeHtml(pulseTargetName)}`}</small></div><div class="hand hand-solo"><div class="hand-card selected" data-id="${pulseCard.id}">${categoryBadge(pulseCard)}<span class="hidden-date">${hiddenLabel()}</span>${cardBack()}<strong>${escapeHtml(pulseCard.title)}</strong></div></div><p class="hint">${myPulse
        ? (pendingIndex !== null ? "Confirma el hueco elegido o toca otro"
          : defensa ? `Colócala tú también. Si aciertas, no te llevas ninguna carta de ${escapeHtml(shownName(currentPlayer.name))}`
          : `Colócala. Si aciertas y ${escapeHtml(pulseTargetName)} falla, le pasas una carta tuya`)
        : defensa ? `${escapeHtml(pulseTargetName)} está colocando la misma carta…`
        : `${escapeHtml(shownName(currentPlayer.name))} está colocando la carta del Pulso…`}</p></section>`
      : `<section><div class="hand-title"><h3>Tus cartas</h3><small>${me.hand.length} en mano</small></div><div class="hand">${me.hand.map(id => { const card = getCard(id); return `<button class="hand-card ${pendingIndex === null && selectedCardId === id ? "selected" : ""}" data-online-action="select" data-id="${id}" aria-pressed="${pendingIndex === null && selectedCardId === id}" ${myTurn ? "" : "disabled"}>${categoryBadge(card)}<span class="hidden-date">${hiddenLabel()}</span>${cardBack()}<strong>${escapeHtml(card.title)}</strong><span class="card-arrow">→</span></button>`; }).join("")}</div><p class="hint">${myTurn ? (pendingIndex !== null ? "Confirma el hueco elegido o toca otro" : selectedCardId ? "Ahora toca uno de los huecos + de la línea" : "Toca una carta para seleccionarla y después un hueco +, o mantenla pulsada y arrástrala hasta el hueco") : `${escapeHtml(shownName(currentPlayer.name))} está pensando dónde colocar su carta…`}</p>${myTurn && !roomState.pulsePower && pulseAvailable() ? `<button class="btn btn-secondary btn-block pulse-btn" data-online-action="pulse-open"><span aria-hidden="true">ϟ</span> Usar mi Pulso <small>una vez por partida</small></button>` : ""}</section>`}
    <section class="board-timeline-section"><div class="hand-title"><h3>${timelineTitle()}</h3></div>${CT.timelineEnds(modeKey())}${CT.timelineMap(modeKey(), timelineCards, { hidden: !!roomState.ghost?.pending.length })}<div class="timeline-wrap"><div class="timeline">${slots.join("")}</div></div></section>
    ${!pulsing && roomState.phase !== "reveal" ? CT.Ghost.power(roomState.ghost, user.uid, roomState.timeline.length, me.hand.length, 'data-online-action="ghost-use"', myTurn) : ""}
    ${roomState.phase === "reveal" ? revealOverlay(currentUid) : ""}
    ${!pulsing && roomState.phase !== "reveal" ? CT.Powers.pulsePower(roomState.pulsePower, user.uid, me.hand.length, 'data-online-action="pulse-open"', myTurn && !roomState.ghost?.fresh && roomState.deck.length + roomState.discard.length > 0 && pulseTargetUids().length > 0) : ""}
  </div>`, "online-game");
  manageTurnTimer();
  // Al empezar la partida, la portada del mazo, como en el resto de modalidades (la competición tiene su propio cartel).
  if (roomState.round === 1 && !roomState.turnsInRound && roomState.timeline?.length === 1 && !roomState.tournament) CT.UI.deckSplash(modeKey(), { key: `online:${roomCode}:${roomState.timeline[0]}` });
  // Igual que en el juego local: arrastrar una carta hasta un hueco es otra forma de
  // llegar a la confirmación. Fuera de turno las cartas están desactivadas y no arrancan.
  CT.enableDrag({
    cardSelector: ".hand-card", slotSelector: ".slot",
    onDrop: (id, index) => {
      // En un Pulso la carta ya está decidida: arrastrar solo elige el hueco.
      if (!myPulse) selectedCardId = id;
      pendingIndex = index;
      if (index !== null) announce(`Hueco ${index + 1} de ${roomState.timeline.length + 1} elegido. Confirma o elige otro.`);
      renderGame();
    }
  });
  // La capa del revelado viaja dentro del repintado, y este se repite con cada
  // instantánea que llega de la sala. Solo se abre como diálogo al aparecer, o el foco
  // saltaría dentro de ella una y otra vez.
  const revelando = roomState.phase === "reveal";
  if (revelando) abreCapa(appEl.querySelector(".overlay"), false);
  renderGame.revelando = revelando;
  if (failIndex !== null) setTimeout(() => CT.scrollToElement(document.querySelector(".timeline-wrap"), document.querySelector(".slot-correct")), 0);
}

function revealOverlay(currentUid) {
  const reveal = roomState.reveal;
  const card = getCard(reveal.cardId);
  const era = eraForCard(card);
  const canContinue = user.uid === currentUid || user.uid === roomState.hostUid;
  // El hueco resaltado en la línea, detrás de esta capa, ya lo enseña; esta frase lo dice
  // también con palabras, que es lo único que le llega a quien usa un lector de pantalla.
  const hint = reveal.correct ? "" : `<p>${CT.placementHint(modeKey(), roomState.timeline.map(id => getCard(id)), card)}</p>`;
  // El título de la carta que cambia de mano solo lo ven las dos personas implicadas: el
  // resto de la sala se entera de que hubo trasvase, pero no de cuál era la carta.
  const implicado = reveal.pulse && (user.uid === reveal.playerUid || user.uid === reveal.targetUid);
  const seguir = canContinue ? '<button class="btn btn-primary btn-block" data-dialog-focus data-online-action="finish-turn">Siguiente turno <span>→</span></button>' : `<div class="waiting-inline"${namesAttr([reveal.playerName])}><i></i> Esperando a ${escapeHtml(reveal.playerName)}…</div>`;
  const fichaCarta = `<div class="reveal">${categoryBadge(card)}<div class="reveal-era era-${era.key}"><span>${era.symbol}</span>${era.name}</div>${CT.Art.button(modeKey(), card)}<div class="year">${formatValue(card)}</div><p>${escapeHtml(card.detail)}</p></div>`;
  // Un duelo no lo gana ni lo pierde una sola persona, así que no lleva la marca grande de
  // acierto: cada jugada trae la suya y debajo se cuenta el desenlace.
  if (reveal.duel) {
    const cartas = roomState.timeline.map(id => getCard(id));
    // La línea ya lleva la carta del duelo si alguien la colocó bien, así que para decir
    // dónde la puso cada cual hay que mirar la línea sin ella.
    const sinLaCarta = reveal.correct || reveal.targetOk ? cartas.filter(item => item.id !== card.id) : cartas;
    const donde = index => {
      const antes = sinLaCarta[index - 1], despues = sinLaCarta[index];
      if (!antes && !despues) return "en la línea vacía";
      if (!antes) return `antes de «${escapeHtml(despues.title)}»`;
      if (!despues) return `después de «${escapeHtml(antes.title)}»`;
      return `entre «${escapeHtml(antes.title)}» y «${escapeHtml(despues.title)}»`;
    };
    const fila = (nombre, ok, index) => `<div class="pulse-duel-row ${ok ? "pulse-duel-hit" : "pulse-duel-miss"}"><span class="pulse-duel-mark" aria-hidden="true">${ok ? "✓" : "×"}</span><span><b>${escapeHtml(nombre)}</b><small>${ok ? "Acierta" : "Falla"}: la puso ${donde(index)}</small></span></div>`;
    const regalo = implicado && reveal.giftId != null ? `<b>${escapeHtml(getCard(reveal.giftId).title)}</b>` : "una carta";
    const cierre = reveal.correct && reveal.targetOk
      ? `Empate: los dos la habéis colocado bien, así que no cambia ninguna mano. La carta se queda en la línea.`
      : reveal.correct
        ? `Solo acierta <b>${escapeHtml(reveal.playerName)}</b>: <b>${escapeHtml(reveal.targetName)}</b> se lleva ${regalo}. La carta se queda en la línea.`
        : reveal.targetOk
          ? `<b>${escapeHtml(reveal.targetName)}</b> se defiende y coloca la carta en la línea. <b>${escapeHtml(reveal.playerName)}</b> ${reveal.penaltySkipped ? "no roba: el mazo y el descarte están agotados" : "roba una por fallar el reto"}.`
          : `No la acierta ninguno de los dos: la carta va al descarte y <b>${escapeHtml(reveal.playerName)}</b> roba una por haber lanzado el reto.`;
    return `<div class="overlay" data-result-card="${reveal.correct || reveal.targetOk ? card.id : ''}"><div class="modal pulse-duel-modal">
      <div class="eyebrow" aria-hidden="true">ϟ Pulso · ${escapeHtml(reveal.playerName)} contra ${escapeHtml(reveal.targetName)}</div>
      <h2>${escapeHtml(card.title)}</h2>
      ${fichaCarta}
      <div class="pulse-duel-rows">
        ${fila(reveal.playerName, reveal.correct, reveal.byIndex)}
        ${fila(reveal.targetName, reveal.targetOk, reveal.targetIndex)}
      </div>
      <p class="pulse-outcome">${cierre}</p>
      ${seguir}
    </div></div>`;
  }
  const desenlace = `<p>${reveal.correct ? "La carta se queda en la línea." : reveal.returned ? "No quedan cartas que robar, así que vuelve a su mano." : `${escapeHtml(reveal.playerName)} descarta la carta y roba una nueva.`}</p>`;
  return `<div class="overlay" data-result-card="${reveal.correct ? card.id : ''}"><div class="modal ${reveal.correct ? "success" : "failure"}"><div class="result-mark" aria-hidden="true">${reveal.correct ? "✓" : "×"}</div><div class="eyebrow" aria-hidden="true">${reveal.correct ? "¡Bien colocado!" : "No encaja ahí"}</div><h2><span class="solo-lectores">${reveal.correct ? "Bien colocado:" : "No encaja ahí:"} </span>${escapeHtml(card.title)}</h2>${fichaCarta}${hint}${desenlace}${seguir}</div></div>`;
}

async function placeCard(index) {
  if (busy || !selectedCardId) return;
  const playedId = selectedCardId;
  pendingIndex = null;
  busy = true;
  try {
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(roomRef);
      const data = snapshot.data();
      const currentUid = data.playerOrder[data.current];
      if (data.status !== "playing" || data.phase !== "turn" || currentUid !== user.uid) throw new Error("NOT_TURN");
      const played = CT.Engine.play({...data, hand:data.players[user.uid].hand}, playedId, index, id => sortValue(getCard(id)));
      const {hand, timeline, deck, discard, correct, returned} = played;
      const ghost = data.ghost ? structuredClone(data.ghost) : null;
      const pulsePower = data.pulsePower ? structuredClone(data.pulsePower) : null;
      if (played.drawnCardId != null) CT.Powers.claim({ghost, pulsePower}, played.drawnCardId, user.uid, deck);
      const players = { ...data.players, [user.uid]: { ...data.players[user.uid], hand } };
      transaction.update(roomRef, {
        players, ...(ghost ? { ghost } : {}), ...(pulsePower ? { pulsePower } : {}), deck, discard, timeline, phase: "reveal",
        reveal: { cardId: playedId, correct, returned, playerUid: user.uid, playerName: data.players[user.uid].name },
        version: data.version + 1, updatedAt: serverTimestamp()
      });
    });
    selectedCardId = null;
  } catch (error) {
    console.error(error);
    showToast("La jugada no se pudo enviar. Inténtalo de nuevo.");
  } finally { busy = false; }
}

// ── El Pulso y Fantasma ──────────────────────────────────────────────────────────────────────────
// El Pulso en la sala compartida. Las reglas son las mismas que en un solo móvil, y están
// explicadas en `app.js`. Lo propio de aquí es que se resuelve en dos transacciones y no
// en una: entre lanzarlo y colocar la carta hay que enseñársela a quien reta, así que
// `turn` → `pulse` la saca del mazo y `pulse` → `reveal` la resuelve.
//
// Es la única jugada del juego que toca dos manos a la vez, y por eso `firestore.rules`
// necesita reglas propias: `onlyMyHand()`, que protege el resto de jugadas, aquí no vale.
const PULSE_MIN_HAND = 2;

function pulseTargetUids() {
  if (!roomState) return [];
  return roomState.playerOrder.filter(uid =>
    uid !== user.uid && (roomState.players[uid].shieldRound || 0) !== roomState.round);
}

function pulseAvailable() {
  const me = roomState.players[user.uid];
  const hasPower = roomState.pulsePower ? CT.Powers.ownsPulse(roomState.pulsePower, user.uid) : !!roomState.pulse;
  return !roomState.ghost?.fresh && hasPower && !me.pulseUsed && me.hand.length >= PULSE_MIN_HAND
    && roomState.deck.length + roomState.discard.length > 0 && pulseTargetUids().length > 0;
}

function openPulse() {
  const opciones = pulseTargetUids().map(uid => {
    const player = roomState.players[uid];
    return `<button class="btn btn-secondary btn-block pulse-target" data-online-action="pulse-target" data-target="${uid}"><b>${escapeHtml(shownName(player.name))}</b><small>${player.hand.length} ${player.hand.length === 1 ? "carta" : "cartas"}</small></button>`;
  }).join("");
  appEl.insertAdjacentHTML("beforeend", `<div class="overlay" data-pulse-overlay><div class="modal">
    <div class="eyebrow">Pulso</div>
    <h2>¿A quién retas?</h2>
    <p class="lead centrado">${CT.pulseRules}</p>
    <div class="actions actions-columna" style="margin-top:6px">${opciones}</div>
    <button class="btn btn-ghost btn-block" style="margin-top:10px" data-online-action="close-pulse">Mejor no</button>
  </div></div>`);
  abreCapa(appEl.querySelector("[data-pulse-overlay]"), true);
}

async function useGhost() {
  if (busy) return;
  selectedCardId = null; pendingIndex = null;
  busy = true;
  try {
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(roomRef);
      const data = snapshot.data();
      if (data.status !== "playing" || data.phase !== "turn" || data.playerOrder[data.current] !== user.uid
        || !CT.Ghost.available(data.ghost, user.uid, data.timeline.length, data.players[user.uid].hand.length)) throw new Error("NO_GHOST");
      const ghost = structuredClone(data.ghost);
      CT.Ghost.activate(ghost, user.uid, data.playerOrder);
      transaction.update(roomRef, { ghost, version: data.version + 1, updatedAt: serverTimestamp() });
    });
    selectedCardId = null; pendingIndex = null;
  } catch (error) {
    console.error(error); showToast("No se pudo activar Fantasma. Inténtalo de nuevo.");
  } finally { busy = false; }
}

// Segundo paso del Pulso: quien reta elige de su mano la carta que pasaría al rival.
function pulseChooseGift(targetUid) {
  const me = roomState?.players[user.uid], target = roomState?.players[targetUid];
  if (!me || !target) return;
  CT.UI.pulseGiftDialog({
    cards: me.hand.map(id => ({ id, title: getCard(id).title })), targetName: target.name,
    onPick: giftId => startPulse(targetUid, giftId)
  });
}

async function startPulse(targetUid, giftId) {
  if (busy) return;
  busy = true;
  try {
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(roomRef);
      const data = snapshot.data();
      const currentUid = data.playerOrder[data.current];
      if (data.status !== "playing" || data.phase !== "turn" || currentUid !== user.uid) throw new Error("NOT_TURN");
      const me = data.players[user.uid];
      const hasPower = data.pulsePower ? CT.Powers.ownsPulse(data.pulsePower, user.uid) : !!data.pulse;
      if (data.ghost?.fresh || !hasPower || me.pulseUsed || me.hand.length < PULSE_MIN_HAND) throw new Error("NO_PULSE");
      if (!data.playerOrder.includes(targetUid) || targetUid === user.uid) throw new Error("NO_TARGET");
      if (!me.hand.includes(giftId)) throw new Error("NO_GIFT");
      if ((data.players[targetUid].shieldRound || 0) === data.round) throw new Error("SHIELDED");
      let deck = [...data.deck];
      let discard = [...data.discard];
      if (!deck.length) { deck = shuffle(discard); discard = []; }
      const cardId = deck.shift();
      if (cardId == null) throw new Error("NO_CARDS");
      const ghost = data.ghost ? structuredClone(data.ghost) : null;
      const pulsePower = data.pulsePower ? structuredClone(data.pulsePower) : null;
      CT.Powers.consumePulse(pulsePower, user.uid);
      CT.Powers.claim({ ghost, pulsePower }, cardId, user.uid, deck);
      transaction.update(roomRef, {
        players: { ...data.players, [user.uid]: { ...me, pulseUsed: true } },
        ...(ghost ? { ghost } : {}), ...(pulsePower ? { pulsePower } : {}), deck, discard, phase: "pulse",
        // La carta que se pasaría si ganas el duelo la elige quien reta, con la mano intacta y
        // antes de que nadie coloque: queda fijada en la sala y no se cambia después.
        pulseTurn: { targetUid, cardId, stage: "reto", giftId },
        version: data.version + 1, updatedAt: serverTimestamp()
      });
    });
  } catch (error) {
    console.error(error);
    showToast("No se pudo lanzar el Pulso");
  } finally { busy = false; }
}

// Primera mitad del duelo: quien reta coloca y su jugada se guarda sin resolver nada.
// Ninguna mano, ni la línea, ni el mazo se tocan todavía: lo único que cambia es el
// propio `pulseTurn`, que es lo que hace la transición barata de validar en las reglas.
async function placePulse(index) {
  if (busy || roomState?.phase !== "pulse") return;
  pendingIndex = null;
  busy = true;
  try {
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(roomRef);
      const data = snapshot.data();
      const currentUid = data.playerOrder[data.current];
      if (data.status !== "playing" || data.phase !== "pulse" || currentUid !== user.uid) throw new Error("NOT_TURN");
      if ((data.pulseTurn.stage || "reto") !== "reto") throw new Error("NOT_STAGE");
      transaction.update(roomRef, {
        pulseTurn: { ...data.pulseTurn, stage: "defensa", byIndex: index, byOk: aciertaEn(data, data.pulseTurn.cardId, index) },
        version: data.version + 1, updatedAt: serverTimestamp()
      });
    });
  } catch (error) {
    console.error(error);
    showToast("La jugada no se pudo enviar. Inténtalo de nuevo.");
  } finally { busy = false; }
}

function aciertaEn(data, cardId, index) {
  return CT.Engine.fits(data.timeline, cardId, index, id => sortValue(getCard(id)));
}

// Segunda mitad: defiende quien ha sido retado, y su transacción reparte las
// consecuencias de las dos jugadas a la vez. Es la única escritura del juego que hace
// alguien que no tiene el turno, y por eso `firestore.rules` la valida aparte.
async function defendPulse(index) {
  if (busy || roomState?.phase !== "pulse") return;
  pendingIndex = null;
  busy = true;
  try {
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(roomRef);
      const data = snapshot.data();
      if (data.status !== "playing" || data.phase !== "pulse") throw new Error("NOT_PULSE");
      const { targetUid, cardId, byOk, giftId } = data.pulseTurn;
      // Quien retó es quien tiene el turno; no hace falta un campo aparte que las reglas
      // tendrían que validar por su cuenta.
      const byUid = data.playerOrder[data.current];
      if (data.pulseTurn.stage !== "defensa" || targetUid !== user.uid) throw new Error("NOT_DEFENSE");
      const resolved = CT.Engine.pulse({...data, byHand:data.players[byUid].hand, targetHand:data.players[user.uid].hand},
        data.pulseTurn, index, id => sortValue(getCard(id)));
      const {targetOk, timeline, deck, discard, penaltySkipped} = resolved;
      const players = {...data.players,
        [byUid]: {...data.players[byUid], hand:resolved.byHand},
        [user.uid]: {...data.players[user.uid], hand:resolved.targetHand}};
      if (resolved.giftId != null) players[user.uid].shieldRound = data.round;
      const ghost = data.ghost ? structuredClone(data.ghost) : null;
      const pulsePower = data.pulsePower ? structuredClone(data.pulsePower) : null;
      if (resolved.drawnCardId != null) CT.Powers.claim({ghost, pulsePower}, resolved.drawnCardId, byUid, deck);
      transaction.update(roomRef, {
        players, ...(ghost ? { ghost } : {}), ...(pulsePower ? { pulsePower } : {}), deck, discard, timeline, phase: "reveal", pulseTurn: null,
        reveal: {
          cardId, correct: byOk, returned: false, pulse: true, duel: true, targetOk, penaltySkipped,
          giftId: byOk && !targetOk ? giftId : null,
          byIndex: data.pulseTurn.byIndex, targetIndex: index,
          playerUid: byUid, playerName: data.players[byUid].name,
          targetUid: user.uid, targetName: players[user.uid].name
        },
        version: data.version + 1, updatedAt: serverTimestamp()
      });
    });
  } catch (error) {
    console.error(error);
    showToast("La defensa no se pudo enviar. Inténtalo de nuevo.");
  } finally { busy = false; }
}

function takeCard(deckInput, discardInput) {
  return CT.Engine.draw(deckInput, discardInput);
}

// ── Fin de turno, desempate y final secreta ──────────────────────────────────────────────────────
// Las cartas cuyo valor ya se ha visto, que la final de desempate no repite: la línea, el descarte
// y la del minijuego de quién empieza, que el anfitrión dejó en su documento de `starter` (se lee
// dentro de la transacción, antes de escribir nada). Si no se puede leer, la final sigue sin ella.
async function seenCards(transaction, data, discard, code = roomCode) {
  let starter = [];
  try {
    const snap = await transaction.get(doc(db, "rooms", code, "starter", data.hostUid));
    if (snap.exists() && Number.isInteger(snap.data().cardId)) starter = [snap.data().cardId];
  } catch { /* sin la carta del minijuego, se apartan las demás */ }
  return [...data.timeline, ...discard, ...starter];
}
async function finishTurn() {
  if (busy || roomState?.phase !== "reveal") return;
  busy = true;
  try {
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(roomRef);
      const data = snapshot.data();
      const currentUid = data.playerOrder[data.current];
      if (data.phase !== "reveal" || (user.uid !== currentUid && user.uid !== data.hostUid)) throw new Error("NOT_ALLOWED");
      const ghost = data.ghost ? structuredClone(data.ghost) : null;
      const pulsePower = data.pulsePower ? structuredClone(data.pulsePower) : null;
      CT.Ghost.advance(ghost, currentUid, data.playerOrder);
      let turnsInRound = data.turnsInRound + 1;
      let round = data.round;
      let players = { ...data.players };
      let deck = [...data.deck];
      let discard = [...data.discard];
      if (turnsInRound >= data.playerOrder.length) {
        const {empty} = CT.Engine.roundOutcome(data.playerOrder, players);
        // Varios jugadores sin cartas disputan una final numérica secreta.
        if (empty.length === 1) {
          transaction.update(roomRef, { status: "ended", phase: "finished", winner: empty[0], winners: empty, reveal: null, version: data.version + 1, updatedAt: serverTimestamp() });
          return;
        }
        if (empty.length > 1) {
          const seen = await seenCards(transaction, data, discard);
          transaction.update(roomRef, {phase:'final',final:CT.Final.create(data.mode, empty, data.finalRoundOffset ? {round:data.finalRoundOffset,used:[]} : null, seen),reveal:null,version:data.version+1,updatedAt:serverTimestamp()});
          return;
        }
        turnsInRound = 0;
        round += 1;
      }
      transaction.update(roomRef, {
        players, ...(ghost ? { ghost } : {}), ...(pulsePower ? { pulsePower } : {}), deck, discard, current: (data.current + 1) % data.playerOrder.length,
        turnsInRound, round, phase: "turn", reveal: null, turnStartedAt: serverTimestamp(),
        version: data.version + 1, updatedAt: serverTimestamp()
      });
    });
  } catch (error) {
    // NOT_ALLOWED = alguien se adelantó a cerrar el turno; no hay nada que avisar.
    if (error.message !== "NOT_ALLOWED") {
      console.error(error);
      showToast("No se pudo avanzar el turno");
    }
  } finally { busy = false; }
}

async function continueTie(retries = 1) {
  if (busy || !roomRef) return;
  busy = true;
  let attemptedVersion, retry = false;
  try {
    for (let step=0;step<10;step++) {
      const more = await runTransaction(db, async transaction => {
        const data=(await transaction.get(roomRef)).data();
        attemptedVersion = data?.version;
        if (data?.phase !== 'tiebreak' || !data.playerOrder.includes(user.uid)) return false;
        const ghost=data.ghost ? structuredClone(data.ghost) : null;
        if (!data.tieQueue.length) {
          CT.Ghost.advance(ghost,data.playerOrder[data.current],data.playerOrder);
          transaction.update(roomRef,{...(ghost?{ghost}:{}),phase:'turn',current:(data.current+1)%data.playerOrder.length,round:data.round+1,turnsInRound:0,turnStartedAt:serverTimestamp(),version:data.version+1,updatedAt:serverTimestamp()});
          return false;
        }
        const who=data.tieQueue[0], drawn=takeCard(data.deck,data.discard);
        if (drawn.cardId == null) throw Error('Desempate sin cartas');
        const pulsePower=data.pulsePower ? structuredClone(data.pulsePower) : null;
        CT.Powers.claim({ghost,pulsePower},drawn.cardId,who,drawn.deck);
        transaction.update(roomRef,{players:{...data.players,[who]:{...data.players[who],hand:[drawn.cardId]}},deck:drawn.deck,discard:drawn.discard,tieQueue:data.tieQueue.slice(1),...(ghost?{ghost}:{}),...(pulsePower?{pulsePower}:{}),version:data.version+1,updatedAt:serverTimestamp()});
        return true;
      });
      if (!more) break;
    }
  } catch(error) {
    let latest;
    try { latest=(await getDoc(roomRef)).data(); } catch { /* Se conserva la cola para reintentar con conexión. */ }
    if (latest && latest.version !== attemptedVersion && latest.playerOrder.includes(user.uid)) {
      retry = latest.phase === 'tiebreak' && retries > 0;
      if (latest.phase === 'tiebreak' && !retry) showToast('Otra persona está continuando el reparto');
    } else { console.error(error); showToast('El desempate sigue guardado. Pulsa Continuar reparto para reintentarlo.'); }
  }
  finally { busy=false; }
  if (retry) await continueTie(retries - 1);
}

let finalRenderId = 0;
const finalDrafts = new Map();
function finalAnswerRef(code, round, uid) {
  return doc(db, 'rooms', code, 'finalRounds', String(round), 'answers', uid);
}
async function renderOnlineFinal() {
  const request = ++finalRenderId, code = roomCode, final = roomState.final;
  if (!CT.Final.valid(modeKey(), final)) {
    paint(`<div class="shell">${header(roomState.hostUid === user.uid ? '<button class="icon-btn" data-online-action="close-room">Cerrar sala</button>' : '')}<h1 data-focus tabindex="-1">Final de desempate</h1><section class="panel"><h2>Esta final no es válida</h2><p>La cifra correcta guardada en la sala no coincide con la de la carta: alguien ha modificado la partida y el resultado no cuenta.</p></section></div>`, 'online-final');
    return;
  }
  const draftKey = `${code}:${final.round}`;
  const oldForm = appEl.querySelector('[data-final-online]');
  if (oldForm?.dataset.round === String(final.round)) finalDrafts.set(draftKey, {guess:oldForm.elements.guess.value, era:oldForm.elements.era?.value});
  const complete = final.submitted.length === final.players.length;
  const submitted = final.submitted.includes(user.uid);
  const finalist = final.players.includes(user.uid);
  const name = uid => roomState.players[uid].name;
  const missing = final.players.filter(uid => !final.submitted.includes(uid)).map(name);
  const shell = body => `<div class="shell">${header(roomState.hostUid === user.uid ? '<button class="icon-btn" data-online-action="close-room">Cerrar sala</button>' : '')}<h1 data-focus tabindex="-1">Final de desempate</h1>${CT.Final.question(modeKey(), final)}${body}</div>`;
  paint(shell(complete ? '<p role="status">Revelando las respuestas…</p>' : `<p>Respuestas guardadas: ${final.submitted.length} de ${final.players.length}.</p>${finalist && !submitted ? CT.Final.form(modeKey(), `data-final-online data-round="${final.round}"`) : `<section class="panel"><h2>${submitted ? 'Tu respuesta está guardada' : 'Estás siguiendo la final'}</h2><p${namesAttr(missing)}>Esperando a ${escapeHtml(missing.join(', '))}. Las cifras se revelan cuando todos hayan respondido.</p></section>`}`), 'online-final');
  const form = appEl.querySelector('[data-final-online]'), draft = finalDrafts.get(draftKey);
  if (form && draft) { form.elements.guess.value = draft.guess; if (form.elements.era) form.elements.era.value = draft.era || 'ad'; }
  if (!complete) return;
  try {
    const answers = Object.fromEntries(await Promise.all(final.players.map(async uid => [uid, (await getDoc(finalAnswerRef(code, final.round, uid))).data().value])));
    if (request !== finalRenderId || roomCode !== code || roomState.phase !== 'final' || roomState.final.round !== final.round) return;
    const ranking = CT.Final.rank(final, answers);
    paint(shell(`${CT.Final.results(modeKey(), final, answers, name)}<button class="btn btn-primary btn-block" data-online-action="final-next">${ranking.winners.length === 1 ? 'Ver ganador' : 'Otra carta de desempate'}</button>`), 'online-final');
    finalDrafts.delete(draftKey);
  } catch (error) {
    if (request !== finalRenderId || roomState?.phase !== 'final' || roomCode !== code) return;
    console.error(error);
    paint(shell('<p>Las respuestas siguen guardadas. No se pudo cargar el resultado.</p><button class="btn btn-primary" data-online-action="final-refresh">Reintentar</button>'), 'online-final');
  }
}

document.addEventListener('submit', async event => {
  if (!event.target.matches('[data-final-online]')) return;
  event.preventDefault();
  if (busy || roomState?.phase !== 'final') return;
  const round = roomState.final.round, code = roomCode;
  let value;
  try {
    const values = new FormData(event.target);
    value = CT.Final.parse(modeKey(), values.get('guess'), values.get('era') === 'bc');
  } catch (error) { showToast(error.message); return; }
  busy = true;
  const button = event.target.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await runTransaction(db, async tx => {
      const reference = doc(db, 'rooms', code), data = (await tx.get(reference)).data();
      if (data.phase !== 'final' || data.final.round !== round || !data.final.players.includes(user.uid)) throw Error('La final ha cambiado.');
      if (data.final.submitted.includes(user.uid)) return;
      tx.set(finalAnswerRef(code, round, user.uid), {value});
      tx.update(reference, {final:{...data.final, submitted:[...data.final.submitted, user.uid]}, version:data.version + 1, updatedAt:serverTimestamp()});
    });
  } catch (error) { console.error(error); showToast('No se pudo guardar tu respuesta. Reintenta cuando vuelva la conexión.'); }
  finally { busy = false; if (button.isConnected) button.disabled = false; }
});

async function nextOnlineFinal() {
  if (busy || roomState?.phase !== 'final') return;
  busy = true;
  const reference = roomRef, code = roomCode, expectedRound = roomState.final.round;
  try {
    await runTransaction(db, async tx => {
      const data = (await tx.get(reference)).data(), final = data.final;
      if (data.phase !== 'final' || final.round !== expectedRound || final.submitted.length !== final.players.length) return;
      if (!CT.Final.valid(data.mode, final)) throw Error('FINAL_TAMPERED');
      const answers = Object.fromEntries(await Promise.all(final.players.map(async uid => [uid, (await tx.get(finalAnswerRef(code, final.round, uid))).data().value])));
      const ranking = CT.Final.rank(final, answers);
      const seen = ranking.winners.length === 1 ? [] : await seenCards(tx, data, data.discard, code);
      tx.update(reference, ranking.winners.length === 1
        ? {status:'ended', phase:'finished', winner:ranking.winners[0], winners:ranking.winners, version:data.version + 1, updatedAt:serverTimestamp()}
        : {final:CT.Final.create(data.mode, ranking.winners, final, seen), version:data.version + 1, updatedAt:serverTimestamp()});
    });
  } catch (error) { console.error(error); showToast('No se pudo continuar la final. Puedes reintentarlo.'); }
  finally { busy = false; }
}

// ── Fin de partida y menú de la sala ─────────────────────────────────────────────────────────────
function renderWinner() {
  clearTurnTimer();
  const uids = (roomState.winners || [roomState.winner]).filter(uid => roomState.players[uid]);
  const names = uids.map(uid => escapeHtml(shownName(roomState.players[uid].name)));
  // En una competición esta pantalla cierra un tema; quién gana la competición lo dice el marcador.
  const delTema = roomState.tournament ? " el tema" : "";
  const title = names.length === 1 ? `${names[0]} gana${delTema}` : `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]} ganan${delTema}`;
  const lead = roomState.final && !CT.Final.valid(modeKey(), roomState.final) ? "La final se manipuló: este resultado no es válido."
    : CT.Final.verdict({ ganadores: names.length, final: !!roomState.final, quedan: roomState.playerOrder.length });
  const logroMarkup=sessionAchievements.length?`<div class="logros-nuevos" role="status"><div class="eyebrow">${sessionAchievements.length===1?'Logro nuevo':`${sessionAchievements.length} logros nuevos`}</div>${sessionAchievements.map(item=>`<div class="logro-chip"><b>${escapeHtml(item.name)}</b><small>${escapeHtml(item.desc)}</small></div>`).join('')}</div>`:'';
  paint(`<div class="shell">${header()}<section class="pass-screen"><div class="panel winner-online final-composition"><div class="eyebrow">${roomState.tournament ? `Fin del tema ${roomState.tournament.index + 1}` : "Fin de la partida"} · Sala ${roomCode}</div><h1 class="final-title" data-focus tabindex="-1">${title}</h1><p class="final-lead">${lead}</p>${onlineFinalMetrics(roomState.timeline.length,sessionNewDiscoveries,sessionAchievements.length)}${logroMarkup}<div class="actions final-actions"><button class="btn btn-ghost" data-online-action="review-timeline">Ver las ${roomState.timeline.length} ${roomState.timeline.length === 1 ? "carta" : "cartas"} jugadas</button>${failedHere().length ? `<button class="btn btn-ghost" data-online-action="review-failed">Ver lo que se falló (${failedHere().length})</button>` : ""}${roomState.matchmaking === "public" ? '<button class="btn btn-primary" data-online-action="public-again">Buscar otra partida</button><button class="btn btn-secondary" data-online-action="home">Ir al inicio</button>' : `${!roomState.tournament && roomState.hostUid === user.uid ? '<button class="btn btn-primary" data-online-action="rematch">Revancha con los mismos jugadores <span>→</span></button>' : ""}<button class="btn ${!roomState.tournament && roomState.hostUid === user.uid ? "btn-secondary" : "btn-primary"}" data-online-action="home">Ir al inicio</button>${roomState.hostUid === user.uid ? '<button class="btn btn-secondary" data-online-action="close-room">Cerrar sala</button>' : ""}`}</div>${roomState.matchmaking !== "public" && !roomState.tournament && roomState.hostUid !== user.uid ? '<p class="hint">Si el anfitrión pide revancha, volveréis todos a la sala de espera.</p>' : ""}</div></section></div>`, "online-winner");
  if(roomState.tournament) {
    const section=appEl.querySelector('.pass-screen');
    section.insertAdjacentHTML('afterbegin',tournamentBoard(uids));
    if(roomState.tournament.index+1<roomState.tournament.queue.length) section.insertAdjacentHTML('beforeend',roomState.hostUid===user.uid ? '<button class="btn btn-primary btn-block" data-online-action="competition-next">Siguiente tema</button>' : '<p role="status">Esperando a que el anfitrión pase al siguiente tema.</p>');
  }
}

function onlineFinalMetrics(cards,newPlates,achievements) {
  return `<div class="final-metrics"><div class="final-score"><strong>${cards}</strong><span>${cards === 1 ? "carta en la línea" : "cartas en la línea"}</span></div><div class="final-stat"><small>Vueltas</small><b>${roomState.round||1}</b></div><div class="final-stat"><small>Láminas nuevas</small><b>${newPlates}</b></div><div class="final-stat"><small>Logros</small><b>${achievements}</b></div></div>`;
}

// Igual que en el juego local: quien gana su partida también quiere repasar la línea
// entera tal y como quedó, no solo lo que falló por el camino.
function reviewCard(id) {
  const card = getCard(id);
  if (!card) return "";
  const era = eraForCard(card);
  return `<article class="timeline-card"><div class="card-visual era-${era.key}"><span>${era.symbol}</span><small>${era.name}</small></div><div class="card-content">${categoryBadge(card)}<div class="year">${formatValue(card)}</div><h3>${escapeHtml(card.title)}</h3><p>${escapeHtml(card.detail)}</p></div></article>`;
}
function renderTimelineReview() {
  paint(`<div class="shell">${header()}<section>
    <div class="eyebrow">La línea completa</div>
    <h1 data-focus tabindex="-1">${roomState.timeline.length} ${roomState.timeline.length === 1 ? "carta jugada" : "cartas jugadas"}</h1>
    <div class="review-grid">${roomState.timeline.map(reviewCard).join("")}</div>
    <div class="actions actions-centro"><button class="btn btn-primary" data-online-action="back-from-timeline">Volver</button></div>
  </section></div>`, "online-timeline-review");
}
// Las falladas de esta partida: las de su mazo, que en una competición es el del tema que acaba.
const failedHere = () => [...sessionFailed.values()].filter(item => item.mode === modeKey()).map(item => item.id);
function renderFailedReview() {
  const ids = failedHere();
  paint(`<div class="shell">${header()}<section>
    <div class="eyebrow">Repaso</div>
    <h1 data-focus tabindex="-1">${ids.length} ${ids.length === 1 ? "carta" : "cartas"} para recordar</h1>
    <div class="review-grid">${ids.map(reviewCard).join("")}</div>
    <div class="actions actions-centro"><button class="btn btn-primary" data-online-action="back-from-timeline">Volver</button></div>
  </section></div>`, "online-timeline-review");
}

function roomMenu() {
  const isHost = roomState?.hostUid === user.uid;
  const playing = roomState?.status === "playing";
  const inFinal = roomState?.phase === 'final';
  const currentUid = playing ? roomState.playerOrder[roomState.current] : null;
  const currentName = currentUid ? roomState.players[currentUid].name : "";
  const contexto = roomState?.matchmaking === 'public' ? 'mesa' : 'sala';
  // Quien lleva la sala puede expulsar a los demás (no en la final); el resto solo ve la lista.
  const puedeExpulsar = isHost && !inFinal;
  const otros = (roomState?.playerOrder || []).filter(uid => uid !== user.uid && (!puedeExpulsar || uid !== roomState.hostUid));
  const fila = uid => `<div class="manage-player"><span class="seat-avatar">${CT.Avatares.markup(roomState.players[uid].name, { size: 34, seed: 'uid:' + uid, id: roomState.players[uid].avatarId })}</span><span class="manage-player-copy"><strong>${escapeHtml(shownName(roomState.players[uid].name))}</strong>${CT.Moderacion?.botonDenuncia(uid, roomState.players[uid].name, contexto) || ''}</span>${puedeExpulsar ? `<button class="kick-btn" data-online-action="kick" data-uid="${uid}" aria-label="Expulsar a ${escapeHtml(shownName(roomState.players[uid].name))}">Expulsar</button>` : ''}</div>`;
  const saltar = isHost && playing && !inFinal ? `<button class="btn btn-secondary btn-block" data-online-action="skip">Saltar el turno de ${escapeHtml(currentName)}</button>` : "";
  // Orden: seguir (lo más probable), ayuda, invitar, salir de la pantalla; luego la gestión de
  // jugadores y, separada al final, la salida que cierra o abandona la sala.
  appEl.insertAdjacentHTML("beforeend", `<div class="overlay" data-room-overlay><div class="modal room-menu">
    <div class="eyebrow">Sala ${roomCode}</div><h2>${playing ? "Opciones de la partida" : "Opciones de la sala"}</h2>${playing ? '<p class="hint">La partida continúa mientras consultas este menú.</p>' : ""}
    <div class="actions actions-columna">
      <button class="btn btn-primary" data-online-action="close-room-menu">${playing ? "Seguir jugando" : "Seguir en la sala"}</button>
      <div class="actions-par"><button class="btn btn-secondary" data-online-action="guide">Guía</button>${CT.settingsButton()}</div>
      <div class="actions-par"><button class="btn btn-secondary" data-online-action="share">Compartir enlace</button><button class="btn btn-secondary" data-online-action="qr">Mostrar QR</button></div>
      ${canClaimHost() ? '<button class="btn btn-secondary" data-online-action="claim-host">Tomar relevo del anfitrión</button>' : ""}
      <button class="btn btn-secondary" data-online-action="back">Volver a la pantalla anterior</button>
    </div>
    ${saltar || otros.length ? `<div class="manage-players"><div class="section-label">Jugadores</div>${saltar}${otros.map(fila).join("")}</div>` : ""}
    ${inFinal ? '<p>La final espera a todos los finalistas. Si alguien se desconecta, puede volver a entrar y responder.</p>' : ''}
    <div class="actions actions-columna">
      ${isHost && playing ? '<button class="btn btn-ghost exit-discard" data-online-action="close-room">Terminar partida y cerrar sala</button>' : isHost ? '<button class="btn btn-ghost exit-discard" data-online-action="close-room">Cerrar la sala</button>' : inFinal ? '<button class="btn btn-ghost" data-online-action="home">Ir al inicio</button>' : `<button class="btn btn-ghost exit-discard" data-online-action="leave-room">${playing ? "Salir de la partida" : "Salir de la sala"}</button>`}
    </div>
  </div></div>`);
  abreCapa(appEl.querySelector("[data-room-overlay]"), true);
}

// ── Salir, saltar turnos y expulsar ──────────────────────────────────────────────────────────────
// Dejar una mesa pública que todavía espera jugadores: se libera la plaza al momento y, si
// se iba quien la llevaba, la lleva quien queda primero. Si no quedaba nadie, se cierra.
async function leavePublicLobby() {
  if (busy || !roomRef || roomState?.matchmaking !== "public") return;
  const code = roomCode, queueKey = roomState.queueKey;
  busy = true;
  try {
    if (roomState.playerOrder.length <= 1 && roomState.hostUid === user.uid) {
      tableState = "-" + code;
      await publicTables().then(t => t.removeTable(code)).catch(() => {});
      await deleteDoc(roomRef);
    }
    else {
      await runTransaction(db, async transaction => {
        const data = (await transaction.get(roomRef)).data();
        if (!data || data.status !== "lobby" || !data.playerOrder.includes(user.uid)) return;
        const players = { ...data.players };
        delete players[user.uid];
        const playerOrder = data.playerOrder.filter(uid => uid !== user.uid);
        // Si se va quien lleva la mesa, la pasa a quien queda primero.
        transaction.update(roomRef, { players, playerOrder, ...(data.hostUid === user.uid ? { hostUid: playerOrder[0] } : {}), version: data.version + 1, updatedAt: serverTimestamp() });
      });
      void reopenPublicQueue(code, queueKey);
    }
  } catch (error) { console.error(error); }
  finally { busy = false; }
  leaveOnline();
}

// El anfitrión desatasca la partida cuando alguien se queda sin batería o sin cobertura.
async function skipTurn(expectedVersion = null) {
  if (busy || roomState?.hostUid !== user.uid || roomState?.status !== "playing") return;
  busy = true;
  try {
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(roomRef);
      const data = snapshot.data();
      if (data.hostUid !== user.uid || data.status !== "playing") throw new Error("NOT_ALLOWED");
      if (expectedVersion !== null && (data.version !== expectedVersion || data.phase !== "turn")) return;
      const roundEnds = data.turnsInRound + 1 >= data.playerOrder.length;
      const cleanup = data.phase === "pulse" ? { discard: [...data.discard, data.pulseTurn.cardId], pulseTurn: null } : {};
      // Saltar el último turno de la vuelta también la cierra: quien se haya quedado sin
      // cartas gana, o se va a la final, igual que en `finishTurn`.
      if (roundEnds) {
        const {empty} = CT.Engine.roundOutcome(data.playerOrder, data.players);
        if (empty.length === 1) {
          transaction.update(roomRef, { ...cleanup, status: "ended", phase: "finished", winner: empty[0], winners: empty, reveal: null, version: data.version + 1, updatedAt: serverTimestamp() });
          return;
        }
        if (empty.length > 1) {
          const seen = await seenCards(transaction, data, cleanup.discard || data.discard);
          transaction.update(roomRef, { ...cleanup, phase: 'final', final: CT.Final.create(data.mode, empty, data.finalRoundOffset ? {round:data.finalRoundOffset,used:[]} : null, seen), reveal: null, version: data.version + 1, updatedAt: serverTimestamp() });
          return;
        }
      }
      const ghost = data.ghost ? structuredClone(data.ghost) : null;
      CT.Ghost.advance(ghost, data.playerOrder[data.current], data.playerOrder);
      transaction.update(roomRef, {
        ...(ghost ? { ghost } : {}),
        ...cleanup,
        current: (data.current + 1) % data.playerOrder.length,
        turnsInRound: roundEnds ? 0 : data.turnsInRound + 1,
        round: roundEnds ? data.round + 1 : data.round,
        phase: "turn", reveal: null, turnStartedAt: serverTimestamp(),
        version: data.version + 1, updatedAt: serverTimestamp()
      });
    });
    showToast("Turno saltado");
  } catch (error) {
    console.error(error);
    showToast("No se pudo saltar el turno");
  } finally { busy = false; }
}

// Expulsar (anfitrión) o marcharse: las cartas de quien sale vuelven al descarte.
async function removePlayer(targetUid, { silent = false } = {}) {
  if (busy) return false;
  if (targetUid !== user.uid && roomState?.hostUid !== user.uid) return false;
  if (targetUid === user.uid) CT.PartidaEnCurso?.borra(roomCode);
  busy = true;
  const publicLobby = roomState?.matchmaking === "public" && roomState.status === "lobby";
  const code = roomCode, queueKey = roomState?.queueKey;
  try {
    await runTransaction(db, async transaction => {
      const snapshot = await transaction.get(roomRef);
      const data = snapshot.data();
      const index = data.playerOrder.indexOf(targetUid);
      if (index < 0) return;
      if (targetUid === data.hostUid) throw new Error("HOST");
      const playerOrder = data.playerOrder.filter(uid => uid !== targetUid);
      const players = { ...data.players };
      const ghost = data.ghost ? structuredClone(data.ghost) : null;
      // Una salida cierra la jugada en curso; no deja participantes pendientes
      // que nunca volverán a jugar ni permite combinar poderes en el mismo turno.
      if (targetUid === data.playerOrder[data.current]) CT.Ghost.advance(ghost, targetUid, playerOrder);
      CT.Ghost.remove(ghost, targetUid, playerOrder);
      const cancelPulse = data.phase === "pulse" && (targetUid === data.playerOrder[data.current] || targetUid === data.pulseTurn.targetUid);
      const hand = players[targetUid]?.hand || [];
      delete players[targetUid];
      const update = {
        players, ...(ghost ? { ghost } : {}), playerOrder, discard: [...data.discard, ...hand, ...(cancelPulse ? [data.pulseTurn.cardId] : [])],
        ...(cancelPulse ? { pulseTurn: null } : {}),
        version: data.version + 1, updatedAt: serverTimestamp()
      };
      if (data.status === "playing") {
        if (playerOrder.length < 2) {
          Object.assign(update, { status: "ended", phase: "finished", winner: playerOrder[0], current: 0, turnsInRound: 0, reveal: null });
        } else {
          const before = index < data.current;
          const current = (before ? data.current - 1 : data.current) % playerOrder.length;
          const turnsInRound = before ? Math.max(0, data.turnsInRound - 1) : data.turnsInRound;
          Object.assign(update, {
            current, turnsInRound: Math.min(turnsInRound, playerOrder.length - 1),
            phase: cancelPulse || targetUid === data.playerOrder[data.current] ? "turn" : data.phase,
            reveal: targetUid === data.playerOrder[data.current] ? null : data.reveal
          });
        }
      }
      transaction.update(roomRef, update);
    });
    if (publicLobby) void reopenPublicQueue(code, queueKey);
    return true;
  } catch (error) {
    console.error(error);
    if (!silent) showToast(error.message === "HOST" ? "El anfitrión no puede salir: cierra la sala" : "No se pudo actualizar la sala");
    return false;
  } finally { busy = false; }
}

// ── Compartir, QR y cámara ───────────────────────────────────────────────────────────────────────
async function shareRoom() {
  const url = invitationUrl();
  try {
    if (navigator.share) await navigator.share({ title: "Continuum", text: window.ContinuumLanguage?.current === "en" ? `Join my game. Room code: ${roomCode}` : `Únete a mi partida. Código: ${roomCode}`, url });
    else { await navigator.clipboard.writeText(url); showToast("Enlace copiado"); }
  } catch (error) {
    if (error.name !== "AbortError") showToast("No se pudo compartir el enlace");
  }
}

function showQr() {
  document.body.insertAdjacentHTML("beforeend", `<div class="overlay qr-overlay" data-qr-overlay><div class="modal qr-modal"><div class="eyebrow">Invitación a la sala</div><h2>Escanea para entrar</h2><div class="qr-frame"><canvas id="room-qr" aria-label="Código QR de invitación a la sala"></canvas></div><div class="qr-room-code">${roomCode}</div><p>Desde el otro móvil, escanéalo con la cámara o en «Unirme a una partida». Entrará directo en esta sala.</p><div class="actions actions-columna"><button class="btn btn-primary" data-online-action="share">Compartir enlace</button><button class="btn btn-primary btn-block" data-online-action="close-qr">Cerrar</button></div></div></div>`);
  try { CT.QrEncode.draw(document.getElementById("room-qr"), invitationUrl()); }
  catch (error) { console.error(error); showToast("La dirección es demasiado larga para generar el QR"); }
  abreCapa(document.querySelector("[data-qr-overlay]"), true);
}

// Entrar leyendo el QR de la sala con la cámara: vale el enlace de invitación o el código suelto.
// Con el nombre ya escrito entra directamente; si no, deja el código puesto y pide el nombre.
function roomCodeFromText(text) {
  const raw = String(text || "").trim();
  try {
    const url = new URL(raw);
    return cleanCode(url.searchParams.get("room") || new URLSearchParams(url.hash.slice(1)).get("room") || "");
  } catch { return cleanCode(raw); }
}
async function scanRoomQr() {
  if (!CT.QrScanner?.isSupported()) { showToast("Este navegador no permite usar la cámara aquí"); return; }
  try {
    await CT.LocalShare.scanQr({
      title: "Escanear el QR de la sala", hint: "Encuadra el código QR que enseña quien creó la sala.",
      onText: text => {
        // El QR de una sala de Retos rápidos también se puede leer desde aquí: abre esa pantalla con el código puesto.
        const quick = String(text).match(/quick-room=([^&#\s]+)/);
        if (quick && CT.openQuickChallenges) { CT.closeDialog?.(); location.hash = "quick-room=" + quick[1]; CT.openQuickChallenges(); return; }
        const code = roomCodeFromText(text);
        if (code.length !== 8) { showToast("Ese código QR no es de una sala de Continuum"); return; }
        const codeInput = document.getElementById("online-code"), nameInput = document.getElementById("online-player-name");
        if (!codeInput) return;
        codeInput.value = code;
        if (nameInput?.value.trim()) codeInput.closest("form").requestSubmit(); else nameInput?.focus();
      }
    });
  } catch (error) { console.error(error); showToast("No se pudo abrir la cámara. Revisa los permisos."); }
}

// ── Cerrar la sala y navegar ─────────────────────────────────────────────────────────────────────
async function deleteRoom() {
  if (!roomRef || roomState?.hostUid !== user.uid) return;
  CT.PartidaEnCurso?.borra(roomCode);
  await deleteDoc(roomRef);
}
function closeRoom() {
  if (!roomRef || roomState?.hostUid !== user.uid) return;
  const jugando = roomState?.status === "playing";
  CT.UI.confirmDialog(jugando ? "La partida no se guarda: se cerrará la sala para todos los jugadores." : "Se cerrará la sala para todos los jugadores.", () => { void deleteRoom(); }, { title: jugando ? "¿Salir de la partida?" : "¿Cerrar la sala?", confirmLabel: jugando ? "Salir sin guardar" : "Cerrar sala", cancelLabel: jugando ? "Seguir jugando" : "Seguir en la sala" });
}
// Salir de la sala: quien no organiza deja su plaza (sus cartas pasan al descarte si se estaba
// jugando); en una mesa pública, además, es dejar de buscar.
function requestLeaveRoom() {
  if (roomState?.matchmaking === "public" && roomState.status === "lobby") { void leavePublicLobby(); return; }
  const message = roomState?.status === "playing" ? "Tus cartas pasarán al descarte." : roomState?.matchmaking === "public" ? "Tu plaza quedará libre para otra persona." : "Podrás volver a entrar con el código de la sala.";
  const jugando = roomState?.status === "playing", buscando = roomState?.matchmaking === "public" && !jugando;
  // En mitad de una partida la salida se llama igual que en el resto del juego: «Salir sin guardar».
  const title = buscando ? "¿Dejar de buscar partida?" : jugando ? "¿Salir de la partida?" : "¿Salir de la sala?";
  CT.UI.confirmDialog(message, () => removePlayer(user.uid), { title, confirmLabel: buscando ? "Dejar de buscar" : jugando ? "Salir sin guardar" : "Salir de la sala", cancelLabel: "Quedarme" });
}
// La sala de espera tiene una sola salida para todos. Quien organiza elige entre cerrarla para
// todos o dejarla abierta (se puede volver a entrar con el código); el resto, dejar su plaza.
function requestLobbyExit() {
  if (roomState?.hostUid !== user.uid) { requestLeaveRoom(); return; }
  CT.UI.askDialog({
    title: "¿Salir de la sala?", message: "Puedes cerrarla para todos o dejarla abierta y volver a entrar con su código.", stay: "Seguir en la sala",
    actions: [{ label: "Salir sin cerrarla", proceed: () => navigateOnline("back") }, { label: "Cerrar sala para todos", kind: "ghost", proceed: () => { void deleteRoom(); } }]
  });
}

// Desconecta la vista sin eliminar al participante ni recargar la aplicación.
function detachOnline() {
  entryRequest++;
  // Quien deja la pantalla de la sala avisa de que ya no la está mirando: así, si era el
  // anfitrión de una mesa pública, el relevo llega en segundos y no al minuto y medio.
  if (roomRef && user && roomCode) setDoc(doc(db, "rooms", roomCode, "presence", user.uid), { seenAt: serverTimestamp(), visible: false }).catch(() => {});
  clearTurnTimer(); stopPresence(); stopStarterListeners();
  CT.onlineActive = false;
  unsubscribeRoom?.(); unsubscribeRoom = null;
  roomState = null; roomRef = null; roomCode = '';
  selectedCardId = null; pendingIndex = null;
  history.replaceState({}, '', location.pathname);
}
function leaveOnline(message = '') {
  // Solo se llega aquí si la sala se ha cerrado o ya no estás en ella: no hay partida a la que volver.
  CT.PartidaEnCurso?.borra(roomCode);
  detachOnline();
  if (returnToMenu) returnToMenu(); else CT.localNavigate?.('home-top');
  if (message) showToast(message);
}
function navigateOnline(action) {
  if (action === 'rules') { showGuide(); return; }
  // Salir de la sala de espera de una mesa pública es dejar de buscar: se libera la plaza.
  if (roomState?.matchmaking === 'public' && roomState.status === 'lobby' && ['back', 'home-top'].includes(action)) { void leavePublicLobby(); return; }
  const go = () => {
    const code = roomCode;
    const wasInRoom = !!roomRef;
    detachOnline();
    if (action === 'back') {
      // La sala se conserva en el servidor. «Volver» muestra la entrada y permite
      // reanudar; solo «Salir de la sala» devuelve las cartas al mazo.
      if (wasInRoom) renderEntry(code);
      else if (returnToMenu) returnToMenu();
      else CT.localNavigate?.('home-top');
    } else CT.localNavigate?.(action);
  };
  // Como en el resto del juego, salir de una partida ofrece siempre «Salir sin guardar»: aquí es abandonarla
  // (las cartas pasan al descarte); quien organiza, en cambio, tendría que cerrar la sala para todos.
  const esAnfitrion = roomState?.hostUid === user?.uid;
  const salirSinGuardar = { label: 'Salir sin guardar', proceed: () => { if (esAnfitrion) closeRoom(); else void removePlayer(user.uid); } };
  if (roomState?.status === 'playing') CT.UI.confirmExit(esAnfitrion
    ? 'La sala seguirá en marcha y podrás volver con «Volver a la partida», en el inicio o en «Jugar online», aunque cierres el juego. Si se acaba tu tiempo, la mesa juega tu turno por ti. «Salir sin guardar» cierra la sala para todos.'
    : 'La sala seguirá en marcha y podrás volver con «Volver a la partida», en el inicio o en «Jugar online», aunque cierres el juego. Si se acaba tu tiempo, la mesa juega tu turno por ti. «Salir sin guardar» abandona la partida y tus cartas pasan al descarte.', go, '¿Salir de la partida?', 'Guardar y salir', salirSinGuardar);
  else go();
}
CT.onlineNavigate = navigateOnline;

// ── Reconexión y oyentes de la página ────────────────────────────────────────────────────────────
// Un móvil que se bloquea, cambia de pestaña o pierde cobertura un momento puede dejar el
// listener de Firestore colgado: la conexión persistente se corta y, en algunos
// navegadores, no se reanuda sola hasta recargar. Al volver a primer plano o recuperar
// red, se fuerza a Firestore a reconectar (cortando y reabriendo la conexión) para que
// la sala se ponga al día sin que nadie tenga que refrescar a mano.
async function forceResync() {
  if (!roomRef) return;
  try {
    await disableNetwork(db);
    await enableNetwork(db);
  } catch (error) { console.error(error); }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") forceResync();
  void heartbeat();
});
window.addEventListener("offline", renderPresence);
window.addEventListener("online", () => void heartbeat());
window.addEventListener("online", forceResync);
window.addEventListener("pageshow", event => { if (event.persisted) forceResync(); });

document.addEventListener("submit", event => {
  const form = event.target.closest("[data-online-form]");
  if (!form) return;
  event.preventDefault();
  const values = new FormData(form);
  const name = String(values.get("name") || "").trim().slice(0, 18);
  if (!name) return showToast("Escribe tu nombre");
  // Lo que se escribe aquí lo ven los demás jugadores de la sala: pasa por el mismo filtro que el perfil.
  const rechazado = CT.Moderacion?.problema(name);
  if (rechazado) return showToast(rechazado);
  if (form.dataset.onlineForm === "create") createRoom(name);
  else {
    const code = cleanCode(values.get("code"));
    if (code.length !== 8) return showToast("El código debe tener 8 caracteres");
    joinRoom(code, name);
  }
});

document.addEventListener("input", event => {
  if (event.target.matches(".room-code-input")) event.target.value = cleanCode(event.target.value);
});

document.addEventListener("click", event => {
  const target = event.target.closest("[data-online-action]");
  if (!target) return;
  const action = target.dataset.onlineAction;
  if (action === "back") navigateOnline("back");
  else if (action === "home") navigateOnline("home-top");
  else if (action === "claim-host") { CT.closeDialog(); claimHost(); }
  else if (action === "review-timeline") renderTimelineReview();
  else if (action === "review-failed") renderFailedReview();
  else if (action === "back-from-timeline") renderWinner();
  else if (action === "guide") showGuide();
  else if (action === "close-guide") CT.closeDialog();
  else if (action === "share") shareRoom();
  else if (action === "qr") showQr();
  else if (action === "close-qr") CT.closeDialog();
  else if (action === "start") startRoom();
  else if (action === "starter-draw") void drawStarterCard();
  else if (action === "starter-guess-submit") void submitStarterGuess();
  else if (action === "competition-next") nextTournamentRound();
  else if (action === "rematch") void CT.UI.chooseRematchDeck({ current: modeKey() }).then(mode => { if (mode) void rematchRoom(mode); });
  else if (action === "competition-round-start") renderGame();
  else if (action === "select") {
    selectedCardId = Number(target.dataset.id);
    pendingIndex = null;
    announce(`Elegida la carta ${getCard(selectedCardId).title}. Ahora elige un hueco.`);
    renderGame();
  }
  else if (action === "ghost-use") useGhost();
  else if (action === "pulse-open") openPulse();
  else if (action === "close-pulse") CT.closeDialog();
  else if (action === "pulse-target") { CT.closeDialog(); pulseChooseGift(target.dataset.target); }
  else if (action === "pulse-place") { pendingIndex = Number(target.dataset.index); announce(`Hueco ${pendingIndex + 1} de ${roomState.timeline.length + 1} elegido. Confirma o elige otro.`); renderGame(); }
  else if (action === "confirm-pulse") placePulse(pendingIndex);
  else if (action === "confirm-defense") defendPulse(pendingIndex);
  else if (action === "place") {
    pendingIndex = Number(target.dataset.index);
    announce(`Hueco ${pendingIndex + 1} de ${roomState.timeline.length + 1} elegido. Confirma o elige otro.`);
    renderGame();
  }
  else if (action === "confirm-place") placeCard(pendingIndex);
  else if (action === "cancel-place") { pendingIndex = null; renderGame(); }
  else if (action === "continue-tie") void continueTie();
  else if (action === "finish-turn") finishTurn();
  else if (action === "final-refresh") void renderOnlineFinal();
  else if (action === "final-next") void nextOnlineFinal();
  else if (action === "close-room") closeRoom();
  else if (action === "room") roomMenu();
  else if (action === "close-room-menu") CT.closeDialog();
  else if (action === "skip") { CT.closeDialog(); skipTurn(); }
  else if (action === "kick") {
    const uid = target.dataset.uid, name = roomState?.players[uid]?.name;
    CT.UI.confirmDialog(roomState?.status === "playing" ? "Saldrá de la sala y sus cartas pasarán al descarte." : "Saldrá de la sala.", () => { CT.closeDialog(); removePlayer(uid); }, { titleName: name, title: `¿Expulsar a ${name || "esta persona"}?`, confirmLabel: "Expulsar", cancelLabel: "Cancelar" });
  } else if (action === "leave-public") void leavePublicLobby();
  else if (action === "public-again") { detachOnline(); CT.launchPublicMatch?.(); }
  else if (action === "leave-room") requestLeaveRoom();
  else if (action === "lobby-exit") requestLobbyExit();
  else if (action === "scan-qr") void scanRoomQr();
});
