const assert = require('node:assert/strict');
const { DAY, lifecycle, movementMessage, quickDuelMessages } = require('../functions/duel-policy');
const start = 1700000000000;
const game = { status: 'playing', turnUid: 'a', turnIndex: 2, updatedAt: { seconds: start / 1000 } };
assert.equal(lifecycle(game, start + DAY - 1), null);
assert.deepEqual(lifecycle(game, start + DAY), { type: 'remind', recipient: 'a', turnKey: 'playing:2' });
assert.equal(lifecycle({ ...game, remindedTurn: 'playing:2' }, start + 3 * DAY - 1), null);
assert.equal(lifecycle({ ...game, remindedTurn: 'playing:2' }, start + 3 * DAY).turnKey, 'playing:2#2', 'a los tres días, el segundo');
assert.equal(lifecycle({ ...game, remindedTurn: 'playing:2#2' }, start + 5 * DAY), null, 'y ninguno más');
assert.equal(lifecycle({ ...game, remindedTurn: 'playing:2', turnIndex: 4 }, start + 3 * DAY).type, 'remind');
assert.equal(lifecycle(game, start + 7 * DAY).type, 'expire');
assert.equal(lifecycle({ ...game, status: 'finished' }, start + 9 * DAY), null);
assert.equal(lifecycle({ ...game, status: 'waiting', turnUid: null }, start + 3 * DAY), null);
assert.equal(lifecycle({ ...game, status: 'waiting', invitedUid: 'b' }, start + 3 * DAY).recipient, 'b');
assert.equal(movementMessage(game, { ...game, remindedTurn: 'playing:2' }), null);
assert.equal(movementMessage(game, { ...game, status: 'expired', turnUid: null }), null);
assert.equal(movementMessage(game, { ...game, turnUid: 'b' }).recipient, 'b');
// Aceptan el duelo: se entera quien lo creó, no quien acaba de aceptar, y solo se le dice «te toca» si es así.
{
  const open = { ...game, status: 'waiting', turnUid: null, playersOrder: ['a'] }, taken = { ...game, playersOrder: ['a', 'b'] };
  const theirs = movementMessage(open, { ...taken, turnUid: 'b' });
  assert.equal(theirs.recipient, 'a'); assert.doesNotMatch(theirs.body, /Te toca/);
  const mine = movementMessage(open, { ...taken, turnUid: 'a' });
  assert.equal(mine.recipient, 'a'); assert.match(mine.body, /Te toca/);
}
// Fin del duelo: avisa a quien no hizo la última jugada, con el resultado; rendición: a quien no se rindió.
{
  const duel = { ...game, playersOrder: ['a', 'b'], scores: { a: 3, b: 5 } };
  const end = movementMessage(duel, { ...duel, status: 'finished', turnUid: null });
  assert.equal(end.recipient, 'b'); assert.equal(end.title, 'Duelo terminado'); assert.match(end.body, /Has ganado/);
  assert.match(movementMessage({ ...duel, turnUid: 'b' }, { ...duel, status: 'finished', turnUid: null }).body, /gana tu rival/);
  assert.match(movementMessage(duel, { ...duel, scores: { a: 4, b: 4 }, status: 'finished', turnUid: null }).body, /empatado/);
  const gaveUp = movementMessage(duel, { ...duel, status: 'resigned', turnUid: null, closedBy: 'b', winnerUid: 'a' });
  assert.equal(gaveUp.recipient, 'a'); assert.equal(gaveUp.title, 'Tu rival se ha rendido');
  // Cancelar una invitación (waiting → cancelled) no avisa; un duelo ya terminado tampoco vuelve a avisar.
  assert.equal(movementMessage({ ...duel, status: 'waiting', turnUid: null }, { ...duel, status: 'cancelled', turnUid: null, closedBy: 'a' }), null);
  assert.equal(movementMessage({ ...duel, status: 'finished', turnUid: null }, { ...duel, status: 'finished', turnUid: null, remindedAt: 1 }), null);
}
// Duelo de Retos rápidos: te toca, mazo acabado, fin (a quien no hizo la última jugada aunque el turno vuelva al
// anfitrión) y rendición (a su rival, nunca a quien se rinde).
{
  const quickDuelMessage = (before, after) => { const list = quickDuelMessages(before, after); assert.ok(list.length <= 1); return list[0] || null; };
  const room = { config: { kind: 'duel' }, capacity: 2, names: ['Ana', 'Luis'], members: ['h', 'g'], host: 'h', actor: 'h', phase: 'turn' };
  assert.equal(quickDuelMessage(room, { ...room, actor: 'g' }).recipient, 'g');
  assert.match(quickDuelMessage(room, { ...room, actor: 'g', phase: 'round-end' }).body, /mazo/);
  assert.equal(quickDuelMessage(room, { ...room, phase: 'result' }), null);
  const lastByHost = quickDuelMessage({ ...room, phase: 'result' }, { ...room, phase: 'finished', actor: 'h' });
  assert.equal(lastByHost.recipient, 'g'); assert.equal(lastByHost.title, 'Duelo terminado');
  assert.equal(quickDuelMessage({ ...room, actor: 'g', phase: 'result' }, { ...room, phase: 'finished', actor: 'h' }).recipient, 'h');
  const hostGaveUp = quickDuelMessage({ ...room, actor: 'g' }, { ...room, phase: 'finished', actor: 'h', resigned: 'h' });
  assert.equal(hostGaveUp.recipient, 'g'); assert.equal(hostGaveUp.title, 'Tu rival se ha rendido');
  assert.equal(quickDuelMessage(room, { ...room, phase: 'finished', resigned: 'g' }).recipient, 'h');
  assert.equal(quickDuelMessage(room, { ...room, phase: 'finished', declined: 'g' }), null);
  assert.equal(quickDuelMessage({ ...room, phase: 'finished' }, { ...room, phase: 'finished', actor: 'g' }), null);
  assert.equal(quickDuelMessage(room, { ...room, actor: 'g', config: { kind: 'race' } }), null);
  // Reto dirigido: avisa a quien se reta cuando empieza el duelo (no al abrir la sala), una sola vez.
  const lobby = { ...room, config: null, phase: 'lobby', members: ['h'], names: ['Ana'], invitedUid: 'g' };
  const sent = { ...lobby, config: room.config, phase: 'turn' };
  const challenge = quickDuelMessage(lobby, sent);
  assert.equal(challenge.recipient, 'g'); assert.equal(challenge.invite, true); assert.match(challenge.body, /^Ana te reta/);
  assert.equal(quickDuelMessage(sent, { ...sent, phase: 'result' }), null, 'las jugadas de quien reta no repiten el aviso');
  assert.equal(quickDuelMessage({ ...lobby, invitedUid: undefined }, { ...sent, invitedUid: undefined }), null, 'por enlace no hay a quién avisar');
  // Lo aceptan: a quien retó, y se le dice si le toca.
  const accepted = quickDuelMessage(sent, { ...room, invitedUid: 'g', actor: 'g' });
  assert.equal(accepted.recipient, 'h'); assert.match(accepted.body, /^Luis/); assert.doesNotMatch(accepted.body, /Te toca/);
  assert.match(quickDuelMessage(sent, { ...room, invitedUid: 'g' }).body, /Te toca/);
  // En grupo: te toca, final a todos los demás y, con plazas libres, sin decirle «te toca» a quien creó la sala.
  const group = { ...room, capacity: 3, members: ['h', 'g', 'i'], names: ['Ana', 'Luis', 'Eva'] };
  assert.equal(quickDuelMessage({ ...group, actor: 'g' }, { ...group, actor: 'i' }).recipient, 'i');
  assert.deepEqual(quickDuelMessages({ ...group, actor: 'g', phase: 'result' }, { ...group, phase: 'finished' }).map(m => m.recipient), ['h', 'i']);
  const free = { ...group, members: ['h', 'g'], names: ['Ana', 'Luis'] };
  assert.doesNotMatch(quickDuelMessage({ ...free, actor: 'g' }, free).title, /Te toca/);
  assert.deepEqual(quickDuelMessages(room, { ...room, actor: 'g', matchmaking: 'public' }), []);
}

// Repaso horario (functions/duel-maintenance.js) con una base en memoria: solo los duelos abiertos con un día o más
// sin jugar, del más antiguo al más reciente, leyendo solo lo que necesita lifecycle, varios a la vez, parando a tiempo
// y siguiendo en la ejecución siguiente. Sin el índice compuesto, recorre todos los abiertos.
const { maintainOpenDuels, FIELDS, PAGE } = require('../functions/duel-maintenance');
const ts = ms => ({ toMillis: () => ms, valueOf: () => ms });
function fakeDb(duels, { indexMissing = false, collection = 'turnDuels' } = {}) {
  const store = new Map(Object.entries(duels)), log = { selects: [], queries: 0 };
  const query = (state = { filters: [], order: null, fields: null, max: Infinity, after: null }) => {
    const next = change => query({ ...state, ...change });
    return {
      where: (field, op, value) => next({ filters: [...state.filters, { field, op, value }] }),
      orderBy: field => next({ order: field }),
      select: (...fields) => { log.selects.push(fields); return next({ fields }); },
      limit: max => next({ max }),
      startAfter: snap => next({ after: snap._key }),
      get: async () => {
        log.queries++;
        if (indexMissing && state.order === 'updatedAt' && state.filters.some(f => f.op === 'in')) throw Object.assign(new Error('9 FAILED_PRECONDITION: The query requires an index.'), { code: 9 });
        const key = id => [state.order ? +store.get(id)[state.order] : 0, id];
        const before = (a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0);
        let ids = [...store.keys()].filter(id => state.filters.every(({ field, op, value }) => op === 'in' ? value.includes(store.get(id)[field]) : op === '>' ? store.get(id)[field] > value : store.get(id)[field] <= value));
        ids.sort((a, b) => before(key(a), key(b)));
        if (state.after) ids = ids.filter(id => before(key(id), state.after) > 0);
        ids = ids.slice(0, state.max);
        const pick = d => Object.fromEntries(state.fields.filter(f => f in d).map(f => [f, d[f]]));
        return { size: ids.length, docs: ids.map(id => ({ id, ref: { id }, _key: key(id), data: () => pick(store.get(id)) })) };
      },
    };
  };
  return { store, log, collection: name => { assert.equal(name, collection); return query(); } };
}
const wrap = (query, db) => new Proxy(query, { get: (target, key) => key === 'get' ? async () => { const page = await target.get(); return { ...page, docs: page.docs.map(d => ({ ...d, data: () => db.store.get(d.id) })) }; } : (...args) => wrap(target[key](...args), db) });
const duel = (status, daysAgo, extra = {}) => ({ status, turnUid: 'a', turnIndex: 1, updatedAt: ts(start - daysAgo * DAY), createdAt: ts(start - 20 * DAY), plays: Array(50).fill({ card: 'x' }), ...extra });
const sample = () => ({
  caduca: duel('playing', 8), avisar: duel('playing', 3), avisado: duel('playing', 3.5, { remindedTurn: 'playing:1#2' }),
  reciente: duel('playing', 0.5), terminado: duel('finished', 10), invitacion: duel('waiting', 2.5, { turnUid: null, invitedUid: 'b' }),
});
(async () => {
  // Lo que lee el repaso basta para decidir: con solo esos campos, lifecycle dice lo mismo que con el duelo entero.
  for (const game of Object.values(sample())) {
    const only = Object.fromEntries(FIELDS.filter(f => f in game).map(f => [f, game[f]]));
    assert.deepEqual(lifecycle(only, start), lifecycle(game, start));
  }
  {
    const db = fakeDb(sample()), handled = [];
    const result = await maintainOpenDuels(db, start, async ref => { handled.push(ref.id); });
    assert.deepEqual(handled, ['caduca', 'avisar', 'invitacion'], 'del más antiguo al más reciente, solo los que necesitan algo');
    assert.equal(result.checked, 4, 'ni los recientes ni los terminados llegan a leerse');
    assert.deepEqual([result.handled, result.failed, result.timedOut, result.indexed], [3, 0, false, true]);
    assert.ok(db.log.selects.every(fields => fields.join() === FIELDS.join()), 'solo los campos de lifecycle, no las jugadas');
  }
  // Muchos duelos: varios a la vez (con máximo), para a tiempo y la ejecución siguiente sigue por lo que quedó,
  // sin guardar nada: los ya caducados dejan de estar abiertos.
  {
    const many = {};
    for (let i = 0; i < 2 * PAGE + 200; i++) many[`d${String(i).padStart(5, '0')}`] = duel('playing', 8 + i / 1000);
    const db = fakeDb(many);
    let running = 0, peak = 0;
    const expire = async ref => { running++; peak = Math.max(peak, running); await new Promise(r => setImmediate(r)); db.store.get(ref.id).status = 'expired'; running--; };
    const realNow = Date.now;
    Date.now = () => realNow() + (db.log.queries >= 1 ? 10 * 60000 : 0);
    let first;
    try { first = await maintainOpenDuels(db, start, expire, { deadline: realNow() + 60000 }); }
    finally { Date.now = realNow; }
    assert.deepEqual([first.handled, first.timedOut], [PAGE, true], 'termina la página empezada y se para');
    assert.ok(db.store.get(`d${String(2 * PAGE + 199).padStart(5, '0')}`).status === 'expired', 'empieza por el más antiguo');
    assert.ok(peak > 1 && peak <= 20, `duelos a la vez: ${peak}`);
    const second = await maintainOpenDuels(db, start, expire);
    assert.deepEqual([second.handled, second.timedOut], [PAGE + 200, false], 'la siguiente hace el resto');
    assert.ok([...db.store.values()].every(game => game.status === 'expired'));
  }
  // Sin el índice compuesto (status, updatedAt), recorre todos los abiertos y decide igual.
  {
    const db = fakeDb(sample(), { indexMissing: true }), handled = [];
    const result = await maintainOpenDuels(db, start, async ref => { handled.push(ref.id); });
    assert.equal(result.indexed, false);
    assert.deepEqual(handled.sort(), ['avisar', 'caduca', 'invitacion']);
    assert.equal(result.checked, 5, 'lee todos los abiertos, también los recientes');
  }
  // Salas (`quickRooms`): solo las que acaban de cumplir un plazo, terminadas y salas en directo fuera, con y sin índice.
  for (const indexMissing of [false, true]) {
    const { remindQuickDuels, QUICK_FIELDS } = require('../functions/duel-maintenance');
    const room = (hours, extra = {}) => ({ config: { kind: 'duel' }, phase: 'turn', members: ['h', 'g'], names: ['Ana', 'Luis'], capacity: 2, actor: 'g', revision: 4, updatedAt: ts(start - hours * DAY / 24), ...extra });
    const db = fakeDb({ hoy: room(5), uno: room(25), entre: room(50), tres: room(80), viejo: room(200), fin: room(26, { phase: 'finished' }), directo: room(26, { config: { kind: 'network' } }) }, { indexMissing, collection: 'quickRooms' });
    const seen = [];
    const result = await remindQuickDuels({ collection: name => wrap(db.collection(name), db) }, start, async (id, message) => { seen.push(`${id}:${message.recipient}`); return true; });
    assert.deepEqual(seen, ['uno:g', 'tres:g']);
    assert.deepEqual([result.handled, result.failed, result.indexed], [2, 0, !indexMissing]);
    assert.ok(QUICK_FIELDS.includes('revision'));
  }
  // Un duelo que falla no para a los demás; cualquier otro error de la consulta sí se nota.
  {
    const db = fakeDb(sample()), handled = [];
    const result = await maintainOpenDuels(db, start, async ref => { if (ref.id === 'caduca') throw Object.assign(new Error('x'), { code: 'aborted' }); handled.push(ref.id); });
    assert.deepEqual([result.handled, result.failed, result.lastError], [2, 1, 'aborted']);
    const broken = { collection: () => ({ where: () => ({ where: () => ({ orderBy: () => ({ select: () => ({ limit: () => ({ get: async () => { throw Object.assign(new Error('caído'), { code: 14 }); } }) }) }) }) }) }) };
    await assert.rejects(() => maintainOpenDuels(broken, start, async () => {}), /caído/);
  }
  console.log('OK: reminders at 24h and 3 days, 7-day expiry, invitation and movement messages; hourly scan by age, resumable, without full documents.');
})().catch(error => { console.error(error); process.exit(1); });
