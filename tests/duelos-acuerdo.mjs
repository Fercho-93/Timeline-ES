// El acuerdo sobre los avisos de los duelos (docs/DUELOS-ASINCRONOS.md, «Qué avisos hay»). Si esta prueba falla, alguien ha
// cambiado cuándo avisa el juego: no se adapta la prueba al cambio salvo que el titular lo haya pedido.
// Juega duelos completos con el motor real y comprueba que cada paso avisa a quien debe, solo a él y una sola vez.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { gameHtml } from './game-fixture.mjs';
const read = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const P = createRequire(import.meta.url)('../functions/duel-policy.js');
const doc = read('docs/DUELOS-ASINCRONOS.md');

// 1. Los plazos, en el código y en la tabla.
assert.deepEqual(P.REMIND_AFTER, [24 * P.HOUR, 72 * P.HOUR], 'recordatorios a las 24 horas y a los 3 días');
assert.equal(P.EXPIRE_AFTER, 7 * P.DAY);
assert.deepEqual(P.AWAKE, [10, 22], 'nunca de noche');
assert.equal(P.REMINDER_GAP, 20 * P.HOUR, 'como mucho uno al día por persona');
const tabla = doc.slice(doc.indexOf('## Qué avisos hay'), doc.indexOf('\n## ', doc.indexOf('## Qué avisos hay') + 5));
for (const fila of ['Te retan', 'Aceptan tu reto', 'Te toca', 'Termina el duelo', 'Tu rival se rinde', '24 horas', '3 días', '10:00 a 22:00']) assert.ok(tabla.includes(fila), `la tabla del acuerdo cuenta «${fila}»`);
assert.equal(P.awake(Date.parse('2026-12-22T09:30:00Z')), true, '10:30 en Madrid');
assert.equal(P.awake(Date.parse('2026-12-22T08:30:00Z')), false, '9:30 en Madrid');
assert.equal(P.awake(Date.parse('2026-12-22T21:00:00Z')), false, '22:00 en Madrid');
assert.equal(P.awake(Date.parse('2026-07-22T08:30:00Z')), true, '10:30 en Madrid, en verano');

// 2. Duelos enteros con el motor real, en los dos juegos y con dos o tres personas.
const html = gameHtml(read('index.html'));
const w = new JSDOM(html.replace(/<script src="[^"]*"><\/script>/g, ''), { runScripts: 'outside-only', url: 'https://continuum.test/' }).window;
w.scrollTo = () => {};
for (const m of html.matchAll(/<script src="([^"]+)"><\/script>/g)) w.eval(read(m[1]));
const CT = w.CONTINUUM, R = CT.QuickRoom, E = CT.QuickEngine;
const plain = value => JSON.parse(JSON.stringify(value));
const deck = Object.keys(CT.MODES).find(k => CT.published(k));
const catalog = CT.QuickCatalog.challenges;
const games = {
  'Retos rápidos': () => ({ rounds: catalog.slice(0, 3).map(c => ({ id: c.id, order: c.cards.map(x => x.id).slice(0, E.MULTI_CARDS) })), keep: true }),
  'Grandes colecciones': () => ({ rounds: [{ id: E.COLLECTION + deck, order: E.colDeck(deck) }], hand: 3 }),
};
for (const [name, config] of Object.entries(games)) for (const people of [2, 3]) {
  const ids = ['ana', 'luis', 'eva'].slice(0, people), names = { ana: 'Ana', luis: 'Luis', eva: 'Eva' };
  let room = plain(R.create('ana', 'Ana', people));
  if (people === 2) Object.assign(room, { invitedUid: 'luis', invitedName: 'Luis' });
  let turns = 0;
  const step = (who, action) => { const before = room; room = plain(R.reduce(room, who, action)); return P.quickDuelMessages(before, room); };
  const invited = step('ana', { type: 'start', kind: 'duel', ...config() });
  assert.deepEqual(invited.map(m => m.recipient), people === 2 ? ['luis'] : [], `${name}: el reto avisa a quien se reta`);
  for (const who of ids.slice(1)) {
    const joined = step(who, { type: 'join', name: names[who] });
    assert.deepEqual(joined.map(m => m.recipient), ['ana'], `${name}: al aceptar se entera quien lo creó`);
  }
  for (let guard = 0; room.phase !== 'finished' && guard < 280; guard++) {
    const before = room, s = R.state(room), who = room.actor;
    // Una acierta y las demás fallan: así hay turnos repetidos, turnos que pasan y un final.
    let action = { type: { result: 'ack', 'round-end': 'next' }[room.phase] };
    if (room.phase === 'turn' && s.final) action = { type: 'guess', value: guard };
    else if (room.phase === 'turn') {
      const cardId = s.players[s.current].hand?.[0] ?? s.remaining[0], want = who === 'ana';
      let index = 0; for (let i = 0; i <= s.timeline.length; i++) if (E.step(s, { type: 'place', cardId, index: i }).result.correct === want) { index = i; break; }
      action = { type: 'place', cardId, index };
    }
    const sent = step(who, action).map(m => m.recipient);
    if (room.phase === 'finished') assert.deepEqual(sent.sort(), ids.filter(id => id !== who).sort(), `${name}: el final avisa a todos menos a quien ha jugado`);
    else if (room.actor !== before.actor) { turns++; assert.deepEqual(sent, [room.actor], `${name}: cuando el turno pasa, se avisa a quien le toca`); }
    else assert.deepEqual(sent, [], `${name}: sin cambio de turno no hay aviso`);
  }
  assert.equal(room.phase, 'finished', `${name} con ${people}: la partida llega al final`);
  assert.ok(turns > 2, `${name} con ${people}: el turno ha pasado varias veces`);
}

// 3. Recordatorios de esos duelos: a quien le toca o a quien no ha aceptado, una vez por plazo.
{
  const now = Date.parse('2026-12-22T12:00:00Z'), ago = hours => ({ updatedAt: { seconds: (now - hours * P.HOUR) / 1000 } });
  const room = { config: { kind: 'duel' }, capacity: 2, members: ['ana', 'luis'], names: ['Ana', 'Luis'], actor: 'luis', phase: 'turn', revision: 9 };
  const at = (hours, extra = {}) => P.quickReminder({ ...room, ...ago(hours), ...extra }, now);
  assert.equal(at(23), null, 'antes de un día no se insiste');
  assert.equal(at(24).recipient, 'luis'); assert.match(at(24).body, /^Ana espera/);
  assert.equal(at(71).key, at(24).key, 'el mismo recordatorio no cambia de clave: no se repite');
  assert.notEqual(at(72).key, at(24).key, 'a los tres días va el segundo');
  assert.equal(at(7 * 24), null, 'a la semana ya no se insiste');
  assert.equal(at(30, { phase: 'finished' }), null); assert.equal(at(30, { config: { kind: 'network' } }), null); assert.equal(at(30, { matchmaking: 'public' }), null);
  const open = { members: ['ana'], names: ['Ana'], actor: 'ana' };
  assert.equal(at(30, open), null, 'sin rival todavía no hay a quién recordar');
  assert.deepEqual([at(30, { ...open, invitedUid: 'luis' }).recipient, at(30, { ...open, invitedUid: 'luis' }).invite], ['luis', true]);
}

// 4. Lo que hace que un aviso llegue y funcione: el móvil sabe abrir cada tipo, y el servidor no escribe en las salas (sus
// reglas rechazarían la jugada siguiente).
const server = read('functions/index.js'), push = read('js/nube/push.js'), quick = read('js/retos/quick-challenges.js'), app = read('js/juego/app.js');
for (const type of ['quick-invite', 'quick-duel', 'turn-duel']) assert.ok(server.includes(`'${type}'`), `el servidor manda «${type}»`);
for (const event of ['continuum:duels-list', 'continuum:quick-duel-open', 'continuum:turn-duel-open', 'continuum:duels-changed']) { assert.ok(push.includes(event), `push.js lanza ${event}`); assert.ok(app.includes(event), `app.js atiende ${event}`); }
assert.match(read('js/nube/deployment.js'), /nativePush: Object\.freeze\(\{ ios: true/, 'los avisos del iPhone están encendidos');
assert.doesNotMatch(server, /collection\('quickRooms'\)|doc\(`?'?quickRooms/, 'las Functions no escriben en quickRooms');
assert.match(quick, /const PASS_MS=4000;/, 'el turno pasa solo a los 4 segundos');
for (const [name, source, piece] of [['al cambiar de app', quick, "addEventListener('visibilitychange',leavingApp)"], ['al cerrar', quick, "addEventListener('pagehide'"], ['al salir', quick, 'function stopNetwork() {void passTurn(true)'], ['la lista en directo', app, 'CT.TurnDuel?.watch?.(duelsChanged)']]) assert.ok(source.includes(piece), `sigue funcionando ${name}`);
w.close();
console.log('OK: avisos de los duelos según lo acordado, con partidas enteras en los dos juegos, recordatorios a las 24 h y a los 3 días.');
