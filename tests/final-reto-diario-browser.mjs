// El reto diario termina en la misma pantalla los días de Grandes colecciones y los de Retos rápidos.
import { servirJuego, chromium, opcionesLanzamiento } from './lib/navegador.mjs';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const server = await servirJuego();
let browser;
try {
  browser = await chromium.launch(opcionesLanzamiento());
  await fs.mkdir('test-results/final-reto-diario', {recursive: true});
  const finales = {};
  for (const [familia, dia] of [['collections', '2026-09-28'], ['quick', '2026-09-27']]) {
    const page = await browser.newPage({viewport: {width: 390, height: 844}, isMobile: true, deviceScaleFactor: 2, reducedMotion: 'reduce'});
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => localStorage.setItem('continuum-splash-seen-v2', '1'));
    await page.clock.setFixedTime(new Date(`${dia}T10:00:00Z`));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.evaluate(() => window.CONTINUUM_SPLASH?.finish());
    assert.equal(await page.evaluate(d => window.CONTINUUM.RetoDiario.familia(d), dia), familia);
    if (await page.locator('[data-action="toggle-modes"][aria-expanded="false"]').count()) await page.locator('[data-action="toggle-modes"]').click();
    await page.locator('[data-action="daily-start"]:visible').first().click();
    await page.locator('[data-action="daily-play"]').click();
    if (familia === 'quick') await page.locator('[data-quick="ready"]').click();
    const pulsa = selector => page.evaluate(s => {const el = document.querySelector(s); if (!el) return false; el.click(); return true;}, selector);
    // Siempre la primera carta en el mismo hueco, con lo que alguna se falla seguro.
    const pasos = familia === 'quick'
      ? ['[data-quick-splash]', '[data-quick="ack"]', '[data-quick="confirm"]', '[data-quick="slot"]:not([disabled])', '[data-quick="select"]']
      : ['[data-action="solo-next"]', '[data-action="solo-confirm"]', '[data-action="confirm-place"]', '.slot:not([disabled])', '.hand-card'];
    for (let i = 0; i < 200 && await page.locator('#app').getAttribute('data-screen') !== 'solo-end'; i++) {
      for (const paso of pasos) if (await pulsa(paso)) break;
      await page.waitForTimeout(40);
    }
    assert.equal(await page.locator('#app').getAttribute('data-screen'), 'solo-end', `${familia}: llega al final (${(await page.locator('#app').innerText()).slice(0, 300)})`);
    await page.waitForTimeout(400);
    await page.screenshot({path: `test-results/final-reto-diario/${familia}.png`, fullPage: true});
    finales[familia] = await page.evaluate(() => ({
      titulo: document.querySelector('.final-title').textContent,
      rotulo: document.querySelector('.final-composition .eyebrow').textContent,
      cifras: [...document.querySelectorAll('.final-metrics small')].map(el => el.textContent),
      abanico: document.querySelectorAll('.atlas-final-fan .timeline-card').length,
      frase: document.querySelector('.final-lead').textContent.replace(/\d+/, 'N'),
      botones: [...document.querySelectorAll('.final-actions .btn')].map(el => el.textContent.replace(/\d+/, 'N')),
      barra: !!document.querySelector('.home-nav')
    }));
    const falladas = Number((await page.locator('[data-action="review-solo"]').innerText()).match(/\d+/)[0]);
    await page.locator('[data-action="review-solo"]').click();
    assert.equal(await page.locator('.review-grid .timeline-card').count(), falladas, `${familia}: el repaso enseña las falladas`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await page.screenshot({path: `test-results/final-reto-diario/${familia}-repaso.png`});
    await page.locator('.atlas-back').click();
    assert.equal(await page.locator('.final-composition').count(), 1, `${familia}: la flecha vuelve del repaso al resultado`);
    await page.locator('.final-actions [data-action="home"]').click();
    assert.equal(await page.locator('#app').getAttribute('data-screen'), 'home');
    assert.deepEqual(errors, []);
    await page.close();
  }
  assert.ok(finales.quick.abanico > 0);
  assert.deepEqual(finales.quick, finales.collections);
  console.log('El reto diario termina igual en Grandes colecciones y en Retos rápidos: OK');
} finally {await browser?.close(); await new Promise(resolve => server.close(resolve));}
