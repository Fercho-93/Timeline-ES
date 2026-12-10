import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
const source = fs.readFileSync('js/online/duelo-turnos.js', 'utf8').replace(/^import .*;\r?\n/gm, '');
const dom = new JSDOM('<main id="app"></main><div id="toast"></div>', { url: 'https://continuum.test/', runScripts: 'outside-only' });
const w = dom.window;
w.scrollTo = () => {};
w.setInterval = w.setTimeout = () => 0;
let now = 1700000000000;
w.Date.now = () => now;
const games = new Map();
let offline = false, loseAck = false, writes = 0;
const clone = value => value && JSON.parse(JSON.stringify(value));
const cards = [{ id: 1, title: 'Primera', year: 100, detail: 'Una explicación' }, { id: 2, title: 'Segunda', year: 200, detail: 'Otra explicación' }, { id: 3, title: 'Tercera', year: 300, detail: 'Detalle tercero' }];
w.CONTINUUM = {
  escapeHtml: v => String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'), cards: () => cards,
  mode: () => ({ name: 'Historia' }), eraForCard: () => ({ key: 'modern', name: 'Historia', symbol: '✦' }),
  categoryBadge: () => '', animalArt: () => '', cardBack: () => '', sortValue: (_, c) => c.year,
  formatValue: (_, c) => String(c.year), hiddenLabel: () => 'Año oculto', timelineTitle: () => 'Cronología',
  placementHint: () => 'Debía ir después de Primera.', slotLabel: (_, i) => `Hueco ${i}`,
  timelineEnds: () => '', timelineMap: () => '', axis: () => ({ cifra: { negativos: true } }),
  Accounts: { user: { uid: 'me' }, profile: { alias: 'Yo' } },
  // Como CT.Storage en el juego: los duelos guardan por él (separado por cuenta).
  Storage: { getItem: k => w.localStorage.getItem(k), setItem: (k, v) => (w.localStorage.setItem(k, v), true), removeItem: k => w.localStorage.removeItem(k) },
  Duelo: { CARTAS: 2, reparto: () => [1,2,3], Cifras: { CARTAS: 2, reparto: () => [2,3], factorDe: () => 1, leer: (_, value) => Number(value), campo: (_, id) => `<input id="${id}">`, puntosCarta: () => 75, acierto: () => true, banda: () => ({ nombre: 'Muy cerca' }), formato: (_, v) => `${v} años`, regla: () => ({ anos: true }) } }
};
w.eval(fs.readFileSync('js/online/links.js', 'utf8'));
// El duelo de cifras pinta la carta con la lámina común del minijuego.
w.eval(fs.readFileSync('js/interfaz/starter-presentation.js', 'utf8'));
w.__deps = {
  auth: { currentUser: { uid: 'me' } }, db: {}, doc: (_, ...args) => args.at(-1), Timestamp: { now: () => ({ seconds: now / 1000 }) }, serverTimestamp: () => ({ seconds: now / 1000 }),
  runTransaction: async (_, callback) => {
    if (offline) throw Object.assign(Error('offline'), { code: 'unavailable' });
    const changes = [];
    const result = await callback({ get: async key => ({ data: () => clone(games.get(key)), exists: () => games.has(key) }), update: (key, data) => changes.push([key, data]) });
    for (const [key, data] of changes) { games.set(key, { ...games.get(key), ...clone(data) }); writes++; }
    if (loseAck) { loseAck = false; throw Object.assign(Error('lost ack'), { code: 'unavailable' }); }
    return result;
  }
};
w.eval(`const {auth,db,doc,Timestamp,serverTimestamp,runTransaction}=window.__deps;\n${source}\nwindow.testDuel={
  show: game=>{current=game;preparingTurn=null;prepareTurn();render();}, ready:()=>{prepareTurn(true);render();}, refresh:()=>render(),
  place, queueMove, retryPending, outbox, pendingMove, cancel,
  deadline:()=>enteredAt,
  snapshot:game=>{current=game;prepareTurn();render();},
  restore:game=>{current=game;preparingTurn=null;enteredAt=0;prepareTurn();render();}
};`);
const t = w.testDuel;
const game = (id, extra = {}) => ({ id, mode: 'history', kind: 'orden', status: 'playing', turnUid: 'me', turnIndex: 0, total: 2, seed: 'test', timeline: [1], plays: [], playersOrder: ['me','them'], players: { me: { alias: 'Yo' }, them: { alias: 'Rival' } }, scores: { me: 0, them: 0 }, updatedAt: { seconds: now/1000 }, ...extra });
try {
  games.set('one', game('one'));
  t.show(clone(games.get('one')));
  // Sin reloj: la carta está lista nada más entrar, sin pantalla de «Estoy listo» ni cuenta atrás.
  assert.ok(w.document.querySelector('.hand-card'), 'la carta se ve al entrar');
  assert.equal(w.document.querySelector('.turn-duel-clock'), null, 'no hay reloj');
  assert.equal(w.document.querySelector('.turn-duel-ready'), null);
  now += 4000;
  offline = true;
  await t.place(1);
  const saved = clone(t.pendingMove('one'));
  assert.equal(saved.ms, 4000);
  assert.equal(saved.timeout, false);
  assert.equal(saved.index, 1);
  assert.equal(writes, 0);
  await t.place(0);
  assert.equal(t.pendingMove('one').index, 1, 'cannot change a queued answer');
  assert.equal(w.document.querySelector('.hand-card'), null);
  now += 20000;
  t.restore(clone(games.get('one')));
  assert.equal(w.document.querySelector('.hand-card'), null, 'reload with outbox does not reveal card');
  offline = false; loseAck = true;
  await t.retryPending();
  assert.equal(writes, 1);
  assert.equal(games.get('one').plays[0].ms, 4000, 'retry preserves answer time');
  assert.equal(games.get('one').scores.me, 1);
  assert.ok(t.pendingMove('one'), 'lost acknowledgement retains pending operation');
  games.set('other', game('other'));
  t.show(clone(games.get('other')));
  await t.retryPending();
  assert.equal(writes, 1, 'idempotent retry does not award points twice');
  assert.equal(t.pendingMove('one'), undefined);
  assert.equal(games.get('other').turnIndex, 0, 'navigation never retargets a pending move');
  t.show(clone(games.get('one')));
  assert.equal(w.document.querySelector('.reveal .year').textContent, '200');
  assert.doesNotMatch(w.document.querySelector('.turn-duel-solution').textContent, /Debía ir después/);
  t.show({ ...clone(games.get('one')), plays: [{ uid: 'them', cardId: 2, index: 0, correct: false }], timeline: [1], status: 'playing', turnUid: 'me' });
  // Al entrar, lo que hizo el rival sale arriba con la carta destapada, hasta pulsar «Seguir».
  const panel = w.document.querySelector('.turn-duel-rival-move');
  assert.ok(panel, 'la jugada del rival se enseña al entrar');
  assert.match(panel.textContent, /Lo que ha hecho .*falló al colocar su carta/);
  assert.match(panel.textContent, /Debía ir después/);
  assert.equal(w.document.querySelector('.turn-duel-solution'), null, 'sin repetirla debajo');
  w.document.querySelector('[data-turn-action="seen-rival"]').click();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(w.document.querySelector('.turn-duel-rival-move'), null, '«Seguir» la quita');
  assert.match(w.document.querySelector('.turn-duel-solution').textContent, /Debía ir después/);
  t.show({ ...clone(games.get('one')), plays: [{ uid: 'them', cardId: 2, index: 0, correct: false }], timeline: [1], status: 'playing', turnUid: 'me' });
  assert.equal(w.document.querySelector('.turn-duel-rival-move'), null, 'vista una vez, no vuelve a salir');
  games.set('late', game('late'));
  t.show(clone(games.get('late'))); now += 3600000;
  await t.place(1);
  assert.equal(games.get('late').plays[0].timeout, false, 'tardar horas ya no es un fallo por tiempo');
  assert.ok(games.get('late').plays[0].ms < 15000, 'ms sigue por debajo del tope antiguo');
  assert.equal(games.get('late').scores.me, 1);
  games.set('numbers', game('numbers', {kind:'cifras',timeline:[]}));
  t.show(clone(games.get('numbers'))); now += 4000;
  await t.queueMove({respuesta:190});
  t.snapshot(clone(games.get('numbers')));
  assert.match(w.document.querySelector('.turn-duel-solution').textContent, /190 años/);
  assert.match(w.document.querySelector('.turn-duel-solution').textContent, /10 años/);
  assert.match(w.document.querySelector('.turn-duel-solution').textContent, /Acierto/, 'cada carta de cifras es acierto o no');
  assert.equal(games.get('numbers').scores.me, 1, 'un acierto suma 1');
  const stats = w.CONTINUUM.TurnDuel.headToHead('them', [game('win',{status:'finished',scores:{me:2,them:1}}),game('loss',{status:'resigned',winnerUid:'them'}),game('tie',{status:'finished',kind:'cifras',scores:{me:5,them:5}}),game('ignore',{status:'cancelled',scores:{me:20,them:0}})]);
  assert.equal(stats.orden.wins, 1); assert.equal(stats.orden.losses, 1); assert.equal(stats.cifras.draws, 1);
  // El cara a cara con cada amigo junta las dos modalidades y ordena por duelos jugados.
  const partida = (id, rival, alias, extra) => ({ ...game(id, extra), playersOrder: ['me', rival], players: { me: { alias: 'Yo' }, [rival]: { alias } } });
  const tabla = w.CONTINUUM.TurnDuel.rivalStandings([
    partida('m1', 'mario', 'Mario', { status: 'finished', scores: { me: 3, mario: 1 } }),
    partida('m2', 'mario', 'Mario', { status: 'finished', kind: 'cifras', scores: { me: 4, mario: 2 } }),
    partida('m3', 'mario', 'Mario', { status: 'resigned', winnerUid: 'mario' }),
    partida('m4', 'mario', 'Mario', { status: 'finished', scores: { me: 5, mario: 5 } }),
    partida('l1', 'lucia', 'Lucía', { status: 'finished', scores: { me: 0, lucia: 2 } }),
    partida('x1', 'nadie', 'Nadie', { status: 'cancelled' })
  ]);
  assert.equal(JSON.stringify(tabla.map(r => [r.alias, r.wins, r.losses, r.draws])), JSON.stringify([['Mario', 2, 1, 1], ['Lucía', 0, 1, 0]]));
  assert.match(w.CONTINUUM.TurnDuel.standingsMarkup([partida('m1', 'mario', 'Mario', { status: 'finished', scores: { me: 3, mario: 1 } })]), /Mario[\s\S]*1 duelo[\s\S]*<b class="is-ahead">1<\/b><i aria-hidden="true">–<\/i><b class="">0<\/b>/);
  // Los duelos terminados de Retos rápidos cuentan en el mismo cara a cara (y quien solo juega ahí también sale).
  const conRapidos = w.CONTINUUM.TurnDuel.rivalStandings([partida('m1', 'mario', 'Mario', { status: 'finished', scores: { me: 3, mario: 1 } })], [
    { done: true, rivalUid: 'mario', rival: 'Mario', result: 'win' }, { done: true, rivalUid: 'zoe', rival: 'Zoe', result: 'loss' }, { done: false, rivalUid: 'zoe', rival: 'Zoe' }]);
  assert.equal(JSON.stringify(conRapidos.map(r => [r.alias, r.wins, r.losses, r.draws])), JSON.stringify([['Mario', 2, 0, 0], ['Zoe', 0, 1, 0]]));
  // Quien crea el duelo juega primero, antes de que entre el rival; después invita.
  games.set('first', game('first', { status: 'waiting', turnUid: null, playersOrder: ['me'], players: { me: { alias: 'Yo' } }, scores: { me: 0 } }));
  t.show(clone(games.get('first')));
  assert.ok(w.document.querySelector('.hand-card'), 'quien crea ve su carta sin esperar a nadie');
  assert.equal(w.document.querySelector('.turn-duel-share'), null, 'y aún no se le pide invitar');
  await t.place(1);
  assert.equal(games.get('first').turnIndex, 1); assert.equal(games.get('first').status, 'waiting'); assert.equal(games.get('first').turnUid, null);
  assert.equal(games.get('first').plays[0].uid, 'me');
  t.snapshot(clone(games.get('first')));
  assert.ok(w.document.querySelector('.turn-duel-share'), 'jugada su carta, toca invitar al rival');
  assert.equal(w.document.querySelector('.hand-card'), null);
  // En una revancha que empieza el rival, quien crea no juega: solo invita.
  games.set('rival-first', game('rival-first', { status: 'waiting', turnUid: null, starter: 1, playersOrder: ['me'], players: { me: { alias: 'Yo' } }, scores: { me: 0 } }));
  t.show(clone(games.get('rival-first')));
  assert.equal(w.document.querySelector('.hand-card'), null); assert.ok(w.document.querySelector('.turn-duel-share'));
  games.set('race',game('race'));
  await assert.rejects(t.cancel('race','waiting'), /ha cambiado/);
  // Con plazo, el reloj no corre al abrir el duelo: primero se ve qué carta toca y cuánto tiempo hay.
  const tick = () => new Promise(r => Promise.resolve().then(r));
  games.set('timed', game('timed', { seconds: 15 }));
  t.show(clone(games.get('timed')));
  assert.ok(w.document.querySelector('[data-turn-action="start-turn"]'), 'pantalla previa con el plazo');
  assert.match(w.document.querySelector('.turn-duel-gate').textContent, /15 s/);
  assert.equal(w.document.querySelector('.hand-card'), null, 'la carta no se ve antes de empezar');
  assert.equal(t.deadline(), 0, 'el reloj no ha empezado');
  now += 60000;
  w.document.querySelector('[data-turn-action="start-turn"]').click(); await tick(); await tick();
  assert.ok(w.document.querySelector('.hand-card'), 'al pulsar «Ver la carta» se ve la carta');
  assert.equal(t.deadline(), now, 'y el reloj empieza entonces, con el plazo entero');
  t.restore(clone(games.get('timed')));
  assert.equal(t.deadline(), now, 'salir y volver no reinicia el reloj ya empezado');
  // La primera carta de quien crea un duelo con plazo: se puede cancelar antes de verla.
  games.set('timed-first', game('timed-first', { seconds: 20, status: 'waiting', turnUid: null, playersOrder: ['me'], players: { me: { alias: 'Yo' } }, scores: { me: 0 } }));
  t.show(clone(games.get('timed-first')));
  assert.ok(w.document.querySelector('[data-turn-action="decline-own"]'), 'quien crea puede cancelar antes de ver su primera carta');
  // Abrir el enlace de un duelo ajeno: antes de entrar se ve quién reta, el mazo y el plazo, y se puede rechazar.
  games.set('link', game('link', { seconds: 30, status: 'waiting', turnUid: null, turnIndex: 1, playersOrder: ['them'], players: { them: { alias: 'Rival' } }, scores: { them: 1 } }));
  t.show(clone(games.get('link')));
  const preview = w.document.querySelector('.turn-duel-preview');
  assert.ok(preview, 'vista previa del duelo por enlace');
  assert.match(preview.textContent, /Rival te reta/); assert.match(preview.textContent, /30 s por carta/);
  assert.ok(preview.querySelector('[data-turn-action="accept"]') && preview.querySelector('[data-turn-action="refuse"]'), 'aceptar o rechazar');
  assert.equal(w.document.querySelector('.hand-card'), null);
  assert.equal(games.get('link').playersOrder.length, 1, 'abrirlo no te sienta en el duelo');
  console.log('OK: sin reloj ni pantalla de listo, offline recovery, lost acknowledgement, idempotency, navigation, timeout, shared solutions, head-to-head, cancellation race; con plazo, pantalla previa, y vista previa del enlace.');
} finally { dom.window.close(); }
