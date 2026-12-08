// Al entrar en un duelo de Retos rápidos en el que el rival ya ha jugado, lo primero es lo que ha hecho
// (cada jugada, porque acertar repite turno), con el reloj parado hasta pulsar «Seguir». Visto una vez, no vuelve.
import { servirJuego, chromium, opcionesLanzamiento } from './lib/navegador.mjs';
import assert from 'node:assert/strict';
const server = await servirJuego();
let browser;
try {
  browser = await chromium.launch(opcionesLanzamiento());
  const page = await browser.newPage({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce' });
  await page.route('https://**/*', route => route.abort());
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const open = () => page.evaluate(async () => {
    window.CONTINUUM_SPLASH?.finish();
    const CT = window.CONTINUUM, R = CT.QuickRoom, E = CT.QuickEngine;
    const rounds = [{ id: 'albums-sales', order: E.challenge('albums-sales').cards.map(c => c.id) }];
    let room = R.reduce(R.create('them', 'Ana', 2), 'me', { type: 'join', name: 'Fer' });
    room = R.reduce(room, 'them', { type: 'start', rounds, kind: 'duel', keep: true, seconds: 15, first: 0 });
    // Ana juega hasta que le toca a Fer: la primera carta, primero en su sitio y luego en uno equivocado.
    let placed = 0;
    for (let guard = 0; guard < 20 && room.actor === 'them'; guard++) {
      const s = R.state(room);
      if (s.phase === 'result') { room = R.reduce(room, 'them', { type: 'ack' }); continue; }
      const cardId = s.players[s.current].hand?.[0] ?? s.remaining[0];
      let index = 0;
      for (let i = 0; i <= s.timeline.length; i++) if (E.step(s, { type: 'place', cardId, index: i }).result.correct === (placed === 0)) { index = i; break; }
      room = R.reduce(room, 'them', { type: 'place', cardId, index }); placed++;
    }
    CT.QuickNetwork.internet = async opts => { opts.onChange(room, 'me', 'RIVALJUG23'); return { kind: 'internet', code: 'RIVALJUG23', close() {}, act: async () => {} }; };
    await CT.Quick.openRoom((markup, playing) => CT.paint(document.getElementById('app'), markup, playing ? 'quick-game' : 'quick-challenges'), 'RIVALJUG23', () => {});
    return placed;
  });
  const placed = await open();
  assert.ok(placed >= 1, 'Ana ha jugado');
  await page.evaluate(() => document.querySelector('[data-quick-splash]')?.click());
  const panel = page.locator('.turn-duel-rival-move');
  await panel.waitFor({ timeout: 10000 });
  await page.screenshot({ path: 'test-results/jugada-rival.png' });
  assert.match(await panel.innerText(), /Lo que ha hecho tu rival/);
  assert.doesNotMatch(await panel.innerText(), /undefined|NaN/);
  assert.equal(await panel.locator('li').count(), placed, 'una línea por jugada');
  assert.match(await panel.locator('li').first().innerText(), /Ana acertó con «.+» \(.+\)\./);
  const clock = () => page.evaluate(() => Object.keys(localStorage).some(k => k.includes('continuum-quick-turn-v1')));
  assert.equal(await clock(), false, 'el reloj no arranca mientras se lee');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'sin desbordar en horizontal');
  await page.locator('[data-quick="seen-rival"]').click();
  assert.equal(await panel.count(), 0, '«Seguir» lo quita');
  assert.equal(await clock(), true, 'con «Seguir» empieza el turno');
  assert.equal(await page.locator('.turn-duel-last').count(), 1, 'queda la nota pequeña de la última jugada');
  await page.reload();
  await open();
  await page.evaluate(() => document.querySelector('[data-quick-splash]')?.click());
  await page.locator('.hand-card').first().waitFor();
  assert.equal(await page.locator('.turn-duel-rival-move').count(), 0, 'visto una vez, no vuelve a salir');
  console.log('OK: al entrar al duelo se ve cada jugada del rival, sin reloj, y «Seguir» la da por vista.');
} finally { await browser?.close(); server.close(); }
