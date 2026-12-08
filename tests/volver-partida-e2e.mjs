// Volver a una partida online: quien sale de la mesa (o cierra el juego) encuentra «Volver a la partida» en el inicio y
// en «Jugar online», entra donde estaba y puede seguir jugando. En una mesa de Retos rápidos y en una sala de
// Grandes colecciones, con dos personas en Chromium contra los emuladores (ver online-e2e-harness.mjs). Uso:
//   npm run test:online-e2e
import { startHarness } from './online-e2e-harness.mjs';
const h = await startHarness();
let fail = 0;
const ok = (label, cond) => { if (!cond) fail++; console.log(`  ${cond ? 'ok  ' : 'FALLA'} ${label}`); };
const flat = t => t.replace(/\s+/g, ' ');
// Los nombres de perfil quedan reservados en el emulador: cada ejecución usa unos nuevos.
const sfx = Math.random().toString(36).slice(2, 6);
async function openHub(p) { await p.click('[data-action="toggle-modes"]', { wait: 600 }); await p.click('[data-action="online-hub"]'); }
async function reopen(p) {
  await p.page.reload();
  await p.page.locator('#splash-play').waitFor({ state: 'attached', timeout: 20000 });
  await p.page.evaluate(() => document.getElementById('splash-play').click());
  await p.waitScreen('home', 30000); await p.page.waitForTimeout(800);
}
const resume = p => p.page.locator('[data-action="resume-online"]');
const saveAndLeave = async p => { await p.page.locator('.overlay button', { hasText: /Guardar y salir/ }).first().click(); await p.page.waitForTimeout(1500); };

try {
  console.log('\nRetos rápidos: salir de la mesa y volver');
  const [q1, q2] = [await h.player('Q1'), await h.player('Q2')];
  await q1.enter('Quino' + sfx); await q2.enter('Queralt' + sfx);
  for (const p of [q1, q2]) await openHub(p);
  for (const p of [q1, q2]) { await p.page.selectOption('#mode-public-capacity', '2'); await p.click('[data-action="quick-public"]', { wait: 2500 }); }
  for (const p of [q1, q2]) { await p.page.locator('#quick-room-starter-input').waitFor({ timeout: 20000 }); await p.page.fill('#quick-room-starter-input', '1900'); await p.click('[data-quick="room-starter-guess"]', { wait: 800 }); }
  await Promise.all([q1, q2].map(p => p.waitScreen('quick-game', 60000)));
  await q1.page.waitForTimeout(2500);
  const splash = p => p.page.evaluate(() => document.querySelector('[data-quick-splash]')?.click());
  for (const p of [q1, q2]) await splash(p);
  const quickTurn = p => p.page.evaluate(() => !!document.querySelector('[data-quick="slot"]:not([disabled])'));
  // Lo que se ve de la mesa: el marcador y cuántas cartas quedan. Dos móviles al día enseñan lo mismo.
  const bar = p => p.page.evaluate(() => document.querySelector('.quick-bar')?.innerText.replace(/\s+/g, ' ').trim() || '');
  const same = async () => {
    for (const p of [q1, q2]) await splash(p);
    for (let i = 0; i < 30; i++) { const [x, y] = [await bar(q1), await bar(q2)]; if (x && x === y) return true; await q1.page.waitForTimeout(500); }
    console.log('    no coinciden:', await bar(q1), '|', await bar(q2));
    return false;
  };
  // Juega quien tenga el turno (o pasa al siguiente reto si este ha terminado): una jugada que el otro debe ver.
  const move = async () => {
    for (const p of [q1, q2]) await splash(p);
    for (const p of [q1, q2]) {
      const next = p.page.locator('[data-quick="next"]:not([disabled])').filter({ visible: true });
      if (await next.count()) { await next.first().click(); await p.page.waitForTimeout(1500); return; }
    }
    const p = (await quickTurn(q1)) ? q1 : q2;
    await p.page.locator('[data-quick="slot"]:not([disabled])').first().click(); await p.page.waitForTimeout(400);
    await p.page.locator('[data-quick="confirm"]').click(); await p.page.waitForTimeout(1500);
    const ack = p.page.locator('[data-quick="ack"]').filter({ visible: true });
    if (await ack.count()) { await ack.first().click(); await p.page.waitForTimeout(1500); }
  };
  const other = (await quickTurn(q1)) ? q2 : q1;
  await other.click('[data-quick="exit"]', { wait: 600 });
  await saveAndLeave(other);
  ok('quien sale de la mesa encuentra «Volver a la partida» en «Jugar online»', await resume(other).count() === 1);
  await move();
  await other.click('[data-action="resume-online"]', { wait: 2500 }); await splash(other);
  ok('vuelve a la mesa, al día con lo que se jugó mientras', await other.screen() === 'quick-game' && await same());
  await move(); await move();
  ok('y las jugadas siguen llegando a los dos', await same());
  // Cierra el juego quien no tiene el turno (si lo tuviera, nadie más podría mover hasta que venza su plazo).
  for (const p of [q1, q2]) await splash(p);
  const closer = (await quickTurn(q1)) ? q2 : q1;
  await reopen(closer);
  ok('tras cerrar el juego, el inicio ofrece «Volver a la partida»', await resume(closer).count() === 1);
  await closer.click('[data-action="resume-online"]', { wait: 2500 }); await splash(closer);
  ok('y se vuelve a la mesa al día', await closer.screen() === 'quick-game' && await same());
  await move(); await move();
  ok('donde se sigue jugando', await same());
  for (const p of [q1, q2]) { await p.ctx.close(); }

  console.log('\nGrandes colecciones: cerrar el juego y volver');
  const [a, b] = [await h.player('A'), await h.player('B')];
  await a.enter('Ana' + sfx); await b.enter('Bruno' + sfx);
  for (const p of [a, b]) {
    await openHub(p);
    await p.page.selectOption('#mode-public-capacity', '2');
    await p.click('[data-action="online-collections"]');
    await p.click('[data-action="public-match"][data-online-kind="collections-vote"]', { wait: 100 });
    await p.waitScreen('online-lobby', 20000); await p.page.waitForTimeout(800);
  }
  for (const [p, value] of [[a, 1900], [b, 1950]]) {
    await p.page.locator('#starter-guess-input').waitFor({ timeout: 15000 }); await p.page.fill('#starter-guess-input', String(value));
    await p.click('[data-online-action="starter-guess-submit"]', { wait: 600 });
  }
  await Promise.all([a, b].map(p => p.waitScreen('online-game', 40000)));
  await a.page.waitForTimeout(1500);
  const roomTurn = p => p.page.evaluate(() => !!document.querySelector('.slot:not([disabled])'));
  const away = (await roomTurn(a)) ? b : a;
  await away.click('.topbar button', { wait: 600 });
  await saveAndLeave(away);
  await reopen(away);
  ok('el inicio ofrece «Volver a la partida»', await resume(away).count() === 1);
  await away.click('[data-action="resume-online"]', { wait: 3000 });
  ok('y entra de nuevo en la sala', await away.screen() === 'online-game');

  for (const p of [a, b]) {
    const errors = p.log.filter(l => /pageerror|PERMISSION|permission-denied/i.test(l));
    ok(`${p.label}: sin errores en la consola`, !errors.length);
    if (errors.length) console.log(errors.join('\n'));
  }
} finally {
  await h.close();
}
console.log(`\n${fail} fallos`);
process.exit(fail ? 1 : 0);
