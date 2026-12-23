// Los duelos por turnos entre dos móviles, de verdad: crear, aceptar por el enlace, ver en directo lo que juega el otro,
// enterarse de que te toca desde «Tus duelos» y desde el inicio sin tocar nada, y no dejar al rival esperando por cerrar
// el juego con el resultado en pantalla. En Retos rápidos y en Grandes colecciones, en Chromium contra los emuladores
// (ver online-e2e-harness.mjs). Uso: npm run test:online-e2e
import { startHarness } from './online-e2e-harness.mjs';
const h = await startHarness();
let fail = 0;
const ok = (label, cond) => { if (!cond) fail++; console.log(`  ${cond ? 'ok  ' : 'FALLA'} ${label}`); };
const flat = t => t.replace(/\s+/g, ' ');
const sfx = Math.random().toString(36).slice(2, 6);
const until = async (check, ms = 12000) => { const end = Date.now() + ms; do { if (await check()) return true; await new Promise(r => setTimeout(r, 250)); } while (Date.now() < end); return false; };
// La sala tal como está en el servidor, vista desde la cuenta de `p`.
const room = (p, code) => p.page.evaluate(async code => {
  const x = (await window.CONTINUUM.QuickNetwork.mine()).find(x => x.code === code);
  return x && { mine: x.room.actor === x.uid, phase: x.room.phase, plays: x.room.commands.filter(c => c.type === 'place').length, members: x.room.members.length };
}, code);
const visible = (p, sel) => p.page.locator(sel).filter({ visible: true });
const list = async p => { await p.page.evaluate(() => dispatchEvent(new CustomEvent('continuum:duels-list'))); await p.page.locator('.turn-duel-entry').first().waitFor({ state: 'attached', timeout: 15000 }); };
const openDuel = async (p, code) => { await list(p); await p.click(`[data-action="open-quick-duel"][data-quick-code="${code}"]`, { wait: 1200 }); };
// La portada de cada mazo se quita tocándola.
const splash = async p => { for (let i = 0; i < 20 && await p.page.locator('[data-quick-splash]').count(); i++) { await p.page.evaluate(() => document.querySelector('[data-quick-splash]')?.click()); await p.page.waitForTimeout(150); } };
// Coloca una carta y deja el resultado en pantalla, sin pulsar nada más.
async function place(p) {
  await splash(p);
  const seen = visible(p, '[data-quick="seen-rival"]');
  if (await seen.count()) { await seen.first().click(); await p.page.waitForTimeout(300); }
  await p.click('[data-quick="slot"]:not([disabled])');
  await p.click('[data-quick="confirm"]');
  await visible(p, '[data-quick="ack"]').first().waitFor({ timeout: 10000 });
}
// Juega hasta que el turno es del otro (en Retos rápidos acertar puede repetir turno).
async function playOut(p, code) {
  for (let i = 0; i < 12; i++) {
    await splash(p);
    const next = visible(p, '[data-quick="next"]');
    if (await next.count()) await p.click('[data-quick="next"]', { wait: 1200 });
    else { await place(p); await p.click('[data-quick="ack"]', { wait: 1200 }); }
    const now = await room(p, code);
    if (!now.mine || now.phase === 'finished' || now.members < 2) return;
  }
}
const createQuick = async p => {
  await p.page.evaluate(() => { window.CONTINUUM.Storage.setItem('continuum-quick-duel-pace-v1', 'turnos'); window.CONTINUUM.ModeHubs.open('hub-friends-online'); });
  if (!await visible(p, '[data-friend-quick="online"]').count()) await p.click('[data-action="create-room-toggle"]', { wait: 600 });
  await p.click('[data-friend-quick="online"]', { wait: 600 });
  await p.click('[data-quick="create-room"]', { wait: 1500 });
};
const createCollection = async p => {
  await p.page.evaluate(() => { const CT = window.CONTINUUM; void CT.Quick.openCollectionDuel((m, playing) => CT.paint(document.getElementById('app'), m, playing ? 'quick-game' : 'quick-challenges'), { deck: Object.keys(CT.MODES).find(k => CT.published(k)), name: CT.Identidad.propio(), length: 1, players: 2, hand: 4, back: () => dispatchEvent(new CustomEvent('continuum:duels-list')) }); });
  await p.page.waitForTimeout(1500);
};

try {
  for (const [kind, create] of [['Retos rápidos', createQuick], ['Grandes colecciones', createCollection]]) {
    console.log(`\n${kind}: crear el duelo y mandarlo`);
    const tag = kind[0] + sfx, [a, b] = [await h.player('A' + kind[0]), await h.player('B' + kind[0])];
    await a.enter('Ana' + tag); await b.enter('Bru' + tag);
    await create(a);
    await place(a); await a.click('[data-quick="ack"]', { wait: 1500 });
    for (let i = 0; i < 12 && !/Le toca a tu amigo/.test(flat(await a.text())); i++) { await place(a); await a.click('[data-quick="ack"]', { wait: 1200 }); }
    ok('tras jugar, a quien lo crea se le ofrece mandar el enlace', await visible(a, '[data-quick="share-room"]').count() === 1);
    const code = await a.page.evaluate(async () => (await window.CONTINUUM.QuickNetwork.mine())[0].code);
    await list(a);
    ok('y en su lista espera a que su amigo lo abra', /Esperando a que tu amigo abra el enlace/.test(flat(await a.text())));

    console.log(`${kind}: aceptarlo por el enlace`);
    await b.page.goto(`${h.url}?e2e=1#quick-room=${code}`);
    await b.page.evaluate(() => document.getElementById('splash-play')?.click());
    ok('quien abre el enlace entra y ve lo que ha jugado su rival', await until(async () => /Lo que ha hecho tu rival/.test(await b.text()), 25000));
    // Dos idiomas en la misma sala, incluido el turno que se entrega al otro dispositivo.
    await b.page.evaluate(() => window.ContinuumLanguage.set('en'));
    ok('quien recibe el enlace puede jugar en inglés', /Your opponent’s moves/.test(await b.text()));
    ok('a quien lo creó, sin tocar nada, la lista le dice que es el turno del otro', await until(async () => /Turno de Bru/.test(await a.text())));

    console.log(`${kind}: avisar en tiempo real`);
    await playOut(b, code);
    ok('en cuanto juega, la lista del rival pasa a «Te toca» sola', await until(async () => /Te toca/.test(await a.text())));
    await b.page.evaluate(() => { location.hash = ''; }); await list(b); await b.click('[data-action="home-top"], [data-action="home"], [data-action="back-menu"]', { wait: 1500 });
    if (await b.screen() !== 'home') await b.click('[data-action="home-top"]', { wait: 1200 });
    ok('el inicio de quien espera no dice que tenga duelos pendientes', await b.screen() === 'home' && !await visible(b, '.home-duels-banner').count());
    await openDuel(a, code); await playOut(a, code);
    ok('y cuando le vuelve a tocar, el inicio se lo dice solo', await until(async () => await visible(b, '.home-duels-banner').count() === 1));

    console.log(`${kind}: los dos dentro a la vez`);
    await openDuel(b, code);
    ok('el idioma de cada móvil es independiente', await a.page.locator('html').getAttribute('lang') === 'es' && await b.page.locator('html').getAttribute('lang') === 'en');
    ok('quien espera ve de quién es el turno', /Turno de Bru/.test(flat(await a.text())));
    const before = (await room(a, code)).plays;
    await place(b);
    ok('la jugada del rival se ve en directo', await until(async () => /Bien colocado|No encaja/.test(await a.text()), 4000) && (await room(a, code)).plays === before + 1);
    await b.click('[data-quick="ack"]', { wait: 1500 });
    if ((await room(b, code)).mine) await playOut(b, code);
    ok('y el turno le llega sin salir de la partida', await until(async () => (await visible(a, '[data-quick="seen-rival"], [data-quick="slot"]:not([disabled]), [data-quick="next"]').count()) > 0));

    console.log(`${kind}: cerrar el juego con el resultado en pantalla`);
    // Se juega hasta una carta tras la cual el turno sería del otro y se cierra sin pulsar «Siguiente turno».
    for (let i = 0; i < 12; i++) {
      const next = visible(a, '[data-quick="next"]');
      if (await next.count()) { await a.click('[data-quick="next"]', { wait: 1200 }); if (!(await room(a, code)).mine) { await playOut(b, code); await a.page.waitForTimeout(1000); } continue; }
      await place(a);
      const passes = await a.page.evaluate(async code => { const CT = window.CONTINUUM, x = (await CT.QuickNetwork.mine()).find(x => x.code === code); const r = CT.QuickRoom.reduce({ ...x.room, updatedAt: undefined }, x.uid, { type: 'ack' }); return r.actor !== x.uid && r.phase === 'turn'; }, code);
      if (passes) break;
      await a.click('[data-quick="ack"]', { wait: 1200 });
    }
    const kept = await a.page.locator('[data-quick-result] h2').innerText();
    ok('sin tocar nada, el turno pasa y al rival le toca', await until(async () => (await room(b, code)).mine, 9000));
    ok('y quien ha jugado sigue viendo su resultado', await a.page.locator('[data-quick-result] h2').innerText().catch(() => '') === kept);
    ok('al seguir, ve que es el turno del otro', await a.click('[data-quick="ack"]', { wait: 1200 }).then(async () => /Turno de Bru/.test(flat(await a.text()))));
    await playOut(b, code);
    if ((await room(a, code)).phase === 'turn') {
      await until(async () => (await visible(a, '[data-quick="seen-rival"], [data-quick="slot"]:not([disabled])').count()) > 0);
      let passes = false;
      for (let i = 0; i < 12 && !passes; i++) {
        if (await visible(a, '[data-quick="next"]').count()) { await a.click('[data-quick="next"]', { wait: 1200 }); if (!(await room(a, code)).mine) { await playOut(b, code); await a.page.waitForTimeout(1200); } continue; }
        await place(a);
        passes = await a.page.evaluate(async code => { const CT = window.CONTINUUM, x = (await CT.QuickNetwork.mine()).find(x => x.code === code); return CT.QuickRoom.reduce({ ...x.room, updatedAt: undefined }, x.uid, { type: 'ack' }).actor !== x.uid; }, code);
        if (!passes) await a.click('[data-quick="ack"]', { wait: 1200 });
      }
      await a.page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
      ok('si cambia de app nada más jugar, el turno pasa al momento', await until(async () => (await room(b, code)).mine, 2500));
    }
    for (const p of [a, b]) {
      const errors = p.log.filter(l => /pageerror|PERMISSION|permission-denied/i.test(l));
      ok(`${p.label}: sin errores en la consola`, !errors.length);
      if (errors.length) console.log(errors.slice(0, 5).join('\n'));
      await p.ctx.close();
    }
  }

  console.log('\nMismo nombre y duelos en grupo');
  const [c, d] = [await h.player('C'), await h.player('D')];
  await c.enter('Cira' + sfx); await d.enter('Dani' + sfx);
  await createQuick(c);
  const code = await c.page.evaluate(async () => (await window.CONTINUUM.QuickNetwork.mine())[0].code);
  await d.page.evaluate(async ({ code, name }) => { const x = await window.CONTINUUM.QuickNetwork.internet({ code, name, onChange() {}, onError() {} }); x.close(); }, { code, name: 'Cira' + sfx }).catch(() => {});
  ok('dos personas con el mismo nombre pueden jugar un duelo', (await room(c, code)).members === 2);
  await c.page.evaluate(() => window.CONTINUUM.Storage.setItem('continuum-quick-grupo-v1', '3'));
  await c.page.waitForTimeout(3500);
  await createQuick(c);
  // Entre una creación y la siguiente hay una espera (`creationSlot`): se aguarda a que salga la partida.
  let group;
  await until(async () => { group = await c.page.evaluate(async () => (await window.CONTINUUM.QuickNetwork.mine()).find(x => x.room.capacity === 3 && x.room.config)?.code); return !!group; }, 20000);
  await list(c);
  await c.click(`[data-action="close-quick-duel"][data-mode="cancel"][data-quick-code="${group}"]`, { wait: 1500 });
  ok('un duelo de tres que nadie ha abierto se puede cancelar', !await room(c, group));

  console.log('\nRendirse, revancha, aceptar y rechazar un reto');
  await list(c); await list(d);
  await d.click(`[data-action="close-quick-duel"][data-mode="resign"][data-quick-code="${code}"]`, { wait: 800 });
  ok('si el rival se rinde, la lista lo dice sola', await until(async () => /Ganaste: tu rival se rindió/.test(await c.page.locator('#turn-duels-list').textContent())));
  await d.click('[data-action="home-top"], [data-action="home"], [data-action="back-menu"]', { wait: 1200 });
  if (await d.screen() !== 'home') await d.click('[data-action="home-top"]', { wait: 1200 });
  const rematch = async () => {
    await list(c); await c.page.evaluate(() => document.querySelectorAll('#turn-duels-list details').forEach(x => { x.open = true; }));
    await c.click(`[data-action="rematch-quick-duel"][data-quick-code="${code}"]`, { wait: 500 });
    let made;
    await until(async () => { made = await c.page.evaluate(async () => (await window.CONTINUUM.QuickNetwork.mine()).find(x => x.room.invitedUid && x.room.config && x.room.phase !== 'finished')?.code); return !!made; }, 20000);
    return made;
  };
  const again = await rematch();
  ok('el reto le aparece solo en el inicio a quien se reta', !!again && await until(async () => /1 reto nuevo/.test(flat(await d.text()))));
  await list(d); await d.click(`[data-action="preview-quick-invite"][data-quick-code="${again}"]`, { wait: 600 });
  await d.click('[data-quick="accept-invite"]', { wait: 2500 });
  ok('aceptarlo le mete en la partida', (await room(d, again))?.members === 2 && await d.screen() === 'quick-game');

  console.log('\nJugar sin conexión y cerrar el juego');
  await splash(c); await splash(d);
  const [turn, other] = (await room(c, again)).mine ? [c, d] : [d, c];
  const plays = (await room(other, again)).plays;
  await turn.ctx.setOffline(true);
  await place(turn);
  await turn.page.evaluate(() => dispatchEvent(new CustomEvent('continuum:duels-list')));
  await turn.page.waitForTimeout(800);
  await turn.ctx.setOffline(false);
  ok('la jugada hecha sin conexión se envía sola al volver', await until(async () => (await room(other, again)).plays === plays + 1, 30000));

  await list(c); await list(d);
  await d.click(`[data-action="close-quick-duel"][data-mode="resign"][data-quick-code="${again}"]`, { wait: 1500 });
  const refused = await rematch();
  await list(d);
  await d.click(`[data-action="close-quick-duel"][data-mode="decline"][data-quick-code="${refused}"]`, { wait: 800 });
  await list(c);
  ok('y si lo rechaza, a quien retó le sale cancelado', await until(async () => /Cancelado: rechazó tu reto/.test(await c.page.locator('#turn-duels-list').textContent())));
  for (const p of [c, d]) {
    const errors = p.log.filter(l => /pageerror|PERMISSION|permission-denied/i.test(l));
    ok(`${p.label}: sin errores en la consola`, !errors.length);
    if (errors.length) console.log(errors.slice(0, 5).join('\n'));
  }
} catch (error) { fail++; console.log(error.stack.slice(0, 900)); }
finally { await h.close(); }
console.log(`\n${fail} fallos`);
process.exit(fail ? 1 : 0);
