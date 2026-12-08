// Real browser layout regression; Firebase is replaced by deterministic snapshots.
// PLAYWRIGHT_MODULE can point to a locally installed Playwright entry point.
import assert from 'node:assert/strict';
import { chromium, servirJuego, opcionesLanzamiento } from './lib/navegador.mjs';
import { read } from './lib/comun.mjs';
const source = read('js/online/duelo-turnos.js').replace(/^import .*;\r?\n/gm, '');
const server = await servirJuego({ inicio: '<html><body></body></html>' });
const browser = await chromium.launch(opcionesLanzamiento());
try {
  for (const width of [320, 390, 430, 820, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width < 600, hasTouch: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    // Disable all application scripts: no network game or authentication is created.
    await page.route('**/*', route => route.request().url().startsWith(`http://127.0.0.1:${server.address().port}/`) ? route.continue() : route.abort());
    await page.setContent(`<meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/css/styles.css"><link rel="stylesheet" href="/css/edition.css"><link rel="stylesheet" href="/css/accounts.css"><main id="app"></main><div id="toast"></div>`);
    await page.evaluate(() => {
      const cards = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, title: `Acontecimiento histórico número ${i + 1}`, year: 1000 + i, detail: 'Explicación de la carta.' }));
      window.CONTINUUM = {
        escapeHtml: text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;'),
        axis: () => ({cifra:{pregunta:'¿En qué año fue?', unidad:'año', negativos:true}}), cards: () => cards, categoryBadge: () => '', animalArt: () => '', cardBack: () => '<span class="carta-reverso">✦</span>',
        eraForCard: () => ({ key: 'modern', symbol: '✦', name: 'Historia' }), formatValue: (_, c) => String(c.year), sortValue: (_, c) => c.year, mode: () => ({name:'Historia'}), placementHint: () => 'Debía ir después de la carta anterior.', slotLabel: (_, i) => `Hueco ${i}`,
        hiddenLabel: () => 'Fecha oculta', timelineTitle: () => 'Línea temporal', Accounts: { user: { uid: 'me' } },
        Storage: { getItem: k => localStorage.getItem(k), setItem: (k, v) => (localStorage.setItem(k, v), true), removeItem: k => localStorage.removeItem(k) },
        Links: { invitation: () => 'https://continuum.test/#turn-duel=layout' }, Avatares: { markup: () => '', forUser: () => '' }, timelineEnds: () => '', has: () => true,
        Duelo: { CARTAS: 10, reparto: () => cards.map(c => c.id), Cifras: { factorDe: () => 1, reparto: () => cards.map(c => c.id), regla: () => ({ pregunta: '¿En qué año fue?' }), campo: (_, id, { attrs = '', hintId = '' } = {}) => `<div class="field cifra-field"><label for="${id}">Tu respuesta</label><input id="${id}" type="text" inputmode="numeric" autocomplete="off" ${attrs}><p class="hint"${hintId ? ` id="${hintId}"` : ''}></p></div>` } }
      };
    });
    await page.addScriptTag({ url: '/js/interfaz/mapa.js' });
    // El estado de la lista de duelos sale del módulo real; el reparto sigue siendo el de la prueba.
    await page.evaluate(() => { window.__duelStub = CONTINUUM.Duelo; });
    await page.addScriptTag({ url: '/js/online/duelo.js' });
    await page.evaluate(() => { CONTINUUM.Duelo = { ...CONTINUUM.Duelo, ...window.__duelStub }; });
    await page.addScriptTag({ url: '/js/interfaz/starter-presentation.js' });
    await page.addScriptTag({ content: `const auth={currentUser:{uid:'me'}};\n${source}\nwindow.showDuel=(options={})=>{cachedGames=options.nextGames||[];current={id:'layout',mode:'history',kind:'orden',seed:'test',total:15,turnIndex:0,turnUid:'me',status:'playing',playersOrder:['me','them'],players:{me:{alias:'Explorador'},them:{alias:'Un rival con nombre largo'}},scores:{me:0,them:0},timeline:[1],...options};enteredAt=Date.now();pendingIndex=null;render();}; window.redrawDuel=()=>{render();};` });
    const fits = async label => {
      const sizes = await page.evaluate(() => ({ viewport: innerWidth, page: document.documentElement.scrollWidth, shell: document.querySelector('.turn-duel-shell').getBoundingClientRect().right }));
      assert.ok(sizes.page <= sizes.viewport + 1, `${width}px ${label}: page overflow ${JSON.stringify(sizes)}`);
      assert.ok(sizes.shell <= sizes.viewport + 1, `${width}px ${label}: shell outside viewport`);
    };
    await page.evaluate(() => showDuel());
    await fits('first card');
    // Elegir una carta de la mano la deja entera a la vista, aunque la fila se desplace.
    await page.locator('.turn-duel-hand .hand-card').nth(width < 600 ? 2 : 4).click();
    const visible = await page.evaluate(() => { const row = document.querySelector('.turn-duel-cards'), card = row.querySelector('.hand-card.selected'); const a = card.getBoundingClientRect(), b = row.getBoundingClientRect(); return a.left >= b.left - 1 && a.right <= b.right + 1; });
    assert.ok(visible, `${width}px: la carta elegida se ve entera`);
    // La vista previa del hueco lleva sus líneas separadas, como en la mesa.
    await page.locator('[data-turn-action="select-slot"]').last().click();
    assert.equal(await page.locator('.turn-duel-board .slot-confirm-card').evaluate(el => getComputedStyle(el).flexDirection), 'column');
    await page.locator('[data-turn-action="cancel-place"]').click();
    await page.evaluate(() => showDuel({ timeline: Array.from({length: 12}, (_, i) => i + 1), turnIndex: 12 }));
    await fits('long board');
    if (process.env.DUEL_SCREENSHOT && width === 390) await page.screenshot({ path: process.env.DUEL_SCREENSHOT, fullPage: true });
    const scrolled = await page.evaluate(() => { const wrap=document.querySelector('.timeline-wrap'); wrap.scrollLeft=350; return wrap.scrollLeft; });
    assert.ok(scrolled > 0, 'the board can scroll');
    await page.evaluate(() => redrawDuel());
    assert.equal(await page.locator('.timeline-wrap').evaluate(el => el.scrollLeft), scrolled, 'snapshot preserves board position');
    await page.locator('[data-turn-action="select-slot"]').last().click();
    await fits('confirmation');
    await page.locator('[data-turn-action="cancel-place"]').click();
    // Al entrar tras la jugada del rival, arriba, lo que ha hecho, con la carta destapada; «Seguir» lo quita.
    await page.evaluate(() => showDuel({ timeline: [1,2], turnIndex: 1, plays: [{uid:'them',cardId:2,correct:true}], scores:{me:0,them:1} }));
    assert.equal(await page.locator('.turn-duel-rival-move').count(), 1);
    assert.match(await page.locator('.turn-duel-rival-move').innerText(), /Lo que ha hecho Un rival con nombre largo/);
    await fits('rival move');
    if (process.env.DUEL_SCREENSHOT && width === 390) await page.screenshot({path:process.env.DUEL_SCREENSHOT.replace('.png','-rival.png'),fullPage:true});
    await page.locator('[data-turn-action="seen-rival"]').click();
    assert.equal(await page.locator('.turn-duel-rival-move').count(), 0);
    await page.evaluate(() => showDuel({ timeline: [1,2,3], turnUid: 'them', turnIndex: 3 }));
    await fits('opponent turn');
    assert.equal(await page.locator('.timeline-card').count(), 3, 'board stays visible while waiting');
    await page.evaluate(() => showDuel({ kind: 'cifras' }));
    await page.locator('#turn-cifra-input').fill('1492');
    await page.evaluate(() => redrawDuel());
    assert.equal(await page.locator('#turn-cifra-input').inputValue(), '1492', 'repintar conserva lo escrito');
    // Por turnos no hay reloj: la respuesta espera lo que haga falta.
    assert.equal(await page.locator('.turn-duel-clock, #turn-duel-seconds').count(), 0);
    await fits('cifras');
    // Ya hecha la primera jugada, se invita al rival con el enlace.
    await page.evaluate(() => showDuel({ status:'waiting', turnUid:null, playersOrder:['me'], turnIndex: 1, timeline: [1, 2] }));
    await fits('invitation');
    await page.locator('summary').click();
    await fits('invitation link');
    // Sin reloj ni cuenta atrás: al entrar en tu turno la carta ya está en la mano.
    await page.addScriptTag({ content: `window.previewTurn=()=>{preparingTurn=null;prepareTurn();render();return enteredAt;};window.reenterTurn=()=>{prepareTurn();render();return enteredAt;};` });
    await page.evaluate(() => showDuel());
    const entered = await page.evaluate(() => previewTurn());
    // La mano entera: las cartas de los turnos propios (8 de 15, empezando yo).
    assert.equal(await page.locator('.turn-duel-hand .hand-card').count(), 8);
    assert.equal(await page.locator('.turn-duel-hand .hand-card.selected').count(), 1, 'con la primera elegida');
    assert.equal(await page.locator('[data-turn-action="ready"]').count(), 0);
    assert.equal(await page.evaluate(() => reenterTurn()), entered, 'volver a entrar no reinicia la hora de entrada');
    await fits('turn without clock');
    await page.evaluate(() => showDuel({status:'cancelled',turnUid:null,resultText:'Duelo cerrado.'}));
    assert.equal(await page.locator('.hand-card').count(), 0);
    assert.equal(await page.locator('[data-turn-action="select-slot"]').count(), 0);
    await page.evaluate(() => showDuel({status:'waiting',turnUid:null,playersOrder:['them'],invitedUid:'me',invitedAlias:'Explorador'}));
    assert.equal(await page.locator('[data-turn-action="accept"]').count(), 1);
    assert.equal(await page.locator('.hand-card').count(), 0);
    await fits('direct invitation');
    await page.evaluate(() => showDuel({status:'expired',turnUid:null,plays:[{uid:'them',cardId:2,correct:true}],nextGames:[{id:'other',status:'playing',turnUid:'me'}]}));
    assert.equal(await page.locator('.turn-duel-last').count(), 1);
    assert.equal(await page.locator('.reveal .year').textContent(), '1001');
    assert.equal(await page.locator('[data-turn-action="rematch"]').count(), 1);
    assert.equal(await page.locator('[data-turn-action="next"]').count(), 1);
    assert.equal(await page.locator('.hand-card').count(), 0);
    await fits('last move and rematch');
    if (process.env.DUEL_SCREENSHOT && width === 390) { await page.locator('.turn-duel-solution').evaluate(el => el.open = true); await page.screenshot({path:process.env.DUEL_SCREENSHOT.replace('.png','-solution.png'),fullPage:true}); }
    const favorites = await page.evaluate(() => { const t=CONTINUUM.TurnDuel; t.favorite('them'); return t.rivals([{id:'past',mode:'history',kind:'orden',playersOrder:['me','them'],players:{them:{alias:'Rival'}}}]); });
    assert.equal(favorites[0].favorite, true);
    assert.equal(favorites[0].source, 'past');
    await page.evaluate(() => { document.getElementById('app').innerHTML = `<div class="shell">${CONTINUUM.TurnDuel.profileMarkup([{id:'old',status:'resigned',winnerUid:'me',kind:'orden',mode:'history',playersOrder:['me','them'],players:{me:{alias:'Yo'},them:{alias:'Rival con un nombre bastante largo'}},scores:{me:2,them:3}}])}</div>`; });
    await page.locator('details').evaluateAll(elements => elements.forEach(el => el.open = true));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'profile fits');
    if (process.env.DUEL_SCREENSHOT && width === 390) await page.screenshot({path:process.env.DUEL_SCREENSHOT.replace('.png','-profile.png'),fullPage:true});
    assert.equal(await page.locator('[data-action="archive-turn-duel"]').count(), 1);
    assert.equal(await page.locator('[data-action="block-duel-rival"]').count(), 1);
    assert.deepEqual(errors, []);
    console.log(`OK ${width}px: invitation, long board, confirmation, opponent turn, answer without clock`);
    await page.close();
  }
} finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
