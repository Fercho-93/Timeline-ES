// Cambio en vivo en la interfaz real, incluidos los datos que la interfaz devuelve al juego.
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { arrancarJuego } from './lib/dom.mjs';
import { read } from './lib/comun.mjs';

const w = arrancarJuego();
const { document: d, CONTINUUM: CT, ContinuumLanguage: language } = w;
const cifras = CT.Duelo.Cifras;
const next = () => new Promise(resolve => setImmediate(resolve));
const el = selector => {
  const node = d.querySelector(selector);
  assert.ok(node, selector);
  return node;
};
const click = selector => el(selector).click();
const switchTo = key => click('[data-language="' + key + '"]');
const pairs = [
  ['distances', '1.800 km', '1,800 km'], ['distances', '1,800 km', '1.800 km'],
  ['countries', '1,2 millones de km²', '1.2 million km²'],
  ['animals', '0,001 kg', '0.001 kg'], ['animals', '2,5 toneladas', '2.5 tonnes'],
  ['lifespan', '18 meses', '18 months'], ['lifespan', '3 días', '3 days'],
  ['languages', '93 millones', '93 million'], ['population', '47 mil', '47 thousand'],
  ['speed', '30 m/s', '30 m/s'], ['history', '-44', '-44'], ['history', '1492', '1492']
];

try {
  assert.equal(language.current, 'es');
  const results = pairs.map(([key, text]) => cifras.leer(key, text));
  assert.ok(results.every(Number.isFinite));
  const gate = w.CONTINUUM_SPLASH.gate();
  assert.equal(el('#splash-play').textContent, 'Jugar');
  switchTo('en');
  assert.equal(d.documentElement.lang, 'en');
  assert.equal(el('#splash-play').textContent, 'Play');
  assert.equal(el('#splash-guide').textContent, 'How to play');
  assert.equal(el('link[rel=manifest]').getAttribute('href'), 'manifest.en.webmanifest');
  assert.equal(w.localStorage.getItem('continuum-language-v1'), 'en');
  assert.equal(el('[data-language=en]').getAttribute('aria-pressed'), 'true');
  // Los diccionarios comparten rótulos. Una entrada posterior no puede
  // sustituir silenciosamente una traducción por otra distinta.
  for (const [source, copy] of w.ContinuumEnglish.messages) {
    if (typeof source !== 'string' || source === 'Llevas') continue;
    assert.equal(language.t(source), copy, source);
  }
  const elapsed = d.createElement('p');
  assert.equal(language.t('Llevas', elapsed), 'You have');
  elapsed.innerHTML = '<b id="public-elapsed">0:15</b>';
  assert.equal(language.t('Llevas', elapsed), 'You’ve spent');
  click('#splash-play');
  await gate;
  assert.equal(d.querySelector('#app-splash [data-language]'), null);

  assert.deepEqual(pairs.map(([key, , text]) => cifras.leer(key, text)), results);
  assert.equal(cifras.leer('animals', '2,5 kg'), 2.5);
  for (const invalid of ['1,00,000 km', '3 years', '12 moons', '1.2.3', '-5 km']) {
    assert.equal(cifras.leer('distances', invalid), null, invalid);
  }
  const berlin = CT.cards('distances').find(c => c.id === 11021);
  assert.ok(cifras.acierto('distances', berlin, { respuesta: cifras.leer('distances', '1,800 km') }));
  assert.ok(!cifras.acierto('distances', berlin, { respuesta: cifras.leer('distances', '1.800 km') }));

  click('[data-settings-action=open]');
  await next();
  const note = el('#feedback-note');
  note.value = 'Historia, Francia, Jugar. 1.800 km';
  assert.match(note.placeholder, /What happened/);
  const link = el('a[href^="privacidad"]');
  assert.equal(link.getAttribute('href'), 'privacidad.en.html#arte');
  const spanish = el('[data-language=es]');
  spanish.focus();
  switchTo('es');
  assert.equal(d.activeElement, spanish);
  assert.equal(el('#feedback-note'), note);
  assert.equal(note.value, 'Historia, Francia, Jugar. 1.800 km');
  assert.equal(link.getAttribute('href'), 'privacidad.html#arte');
  assert.equal(el('link[rel=manifest]').getAttribute('href'), 'manifest.webmanifest');
  assert.equal(el('[data-overlay=settings] h1').textContent, 'Ajustes');
  switchTo('en');
  let prompt;
  w.confirm = text => { prompt = text; return false; };
  click('[data-settings-action=reset-preferences]');
  assert.match(prompt, /Reset appearance/);
  click('[data-settings-action=close]');

  const view = d.createElement('section');
  view.innerHTML = cifras.campo('lifespan', 'example') +
    '<p class="turn-name">0 aciertos</p><p class="score-copy"><b>Historia</b></p>' +
    '<p id="starter-dialog-title"><strong>Francia</strong></p>' +
    '<span class="turn-duel-entry-copy"><b>Jugador 2, Francia, Jugador 3</b><b>tus amigos</b></span>' +
    '<span class="seat-name">Explorador</span>' +
    '<div class="duel-grid"><div><b>Francia</b></div></div>' +
    '<div class="duel-grid" id="anonymous"><div><b>quien te retaba</b></div></div>' +
    '<div class="duel-grid" id="namesake"><div><b>Tú</b><div class="duel-row" aria-label="Tú: aciertos en 2 de 3"></div></div>' +
    '<div><b>Tú</b><div class="duel-row" aria-label="Tú: aciertos en 1 de 3"></div></div></div>' +
    '<p class="pulse-gift"><b>Francia</b> te ha pasado <b>España</b> con su Pulso.</p>' +
    '<input id="duel-name" readonly value="Explorador"><input id="quick-profile-name" readonly value="Jugador 1234">' +
    '<h2 id="person-title">esta persona</h2>' +
    '<p id="blocked-alias">Historia <button data-action="unblock-duel-rival">Desbloquear</button></p>' +
    '<span class="ranking-name">Tú</span>' +
    '<span class="quick-scores" data-n="2"><span class="quick-score" data-i18n-names="[&quot;Tú&quot;]" aria-label="Tú: 2 aciertos. Sigue jugando"><span class="quick-score-copy"><b>Tú</b></span></span></span>' +
    '<span class="quick-scores" data-n="1"><span class="quick-score-copy"><b>Tú</b></span></span>' +
    '<p id="players"><input value="Jugador 2"></p>' +
    '<div class="table-seat empty"><small>Libre</small></div>' +
    '<article class="ranking-medallion"><strong>1</strong><span>cartas</span></article>' +
    '<div class="ranking-personal"><span><b>1</b> cartas</span><span><b>2</b> cartas</span></div>' +
    '<p data-bloqueo-desbloquear>Desbloquear</p><button data-unblock>Desbloquear</button>' +
    '<details open><summary>Archivados (2)</summary></details>' +
    '<article class="timeline-card card-flippable animal-timeline-card" data-id="11021">' +
    '<div class="card-visual"><img class="animal-card-art"></div><div class="card-content">' +
    '<h3></h3><span class="year">1.869 km</span><p></p></div></article>';
  view.querySelector('h3').textContent = berlin.title;
  view.querySelector('.card-content p').textContent = berlin.detail;
  el('#app').append(view);
  await next();
  assert.equal(el('.score-copy b').textContent, 'Historia');
  assert.equal(el('#starter-dialog-title strong').textContent, 'Francia');
  assert.equal(el('.turn-duel-entry-copy b').textContent, 'Player 2, Francia, Player 3');
  assert.equal(el('.turn-duel-entry-copy b:last-child').textContent, 'your friends');
  assert.equal(el('.seat-name').textContent, 'Explorer');
  assert.equal(el('.duel-grid b').textContent, 'Francia');
  assert.equal(el('#anonymous b').textContent, 'Your challenger');
  assert.equal(el('#namesake b').textContent, 'Tú');
  assert.equal(el('#namesake .duel-row').getAttribute('aria-label'), 'Tú: 2 of 3 correct');
  assert.equal(el('#namesake > div:last-child b').textContent, 'You');
  assert.equal(el('#namesake > div:last-child .duel-row').getAttribute('aria-label'), 'You: 1 of 3 correct');
  assert.equal(el('.pulse-gift b').textContent, 'Francia');
  assert.equal(el('.pulse-gift b:last-child').textContent, 'Spain');
  assert.equal(el('#duel-name').value, 'Explorer');
  assert.equal(language.playerValue(el('#duel-name')), 'Explorador');
  assert.equal(el('#quick-profile-name').value, 'Player 1234');
  assert.equal(language.playerValue(el('#quick-profile-name')), 'Jugador 1234');
  assert.equal(el('#person-title').textContent, 'This player');
  assert.equal(el('#blocked-alias').textContent, 'Historia Unblock');
  assert.equal(el('.ranking-name').textContent, 'Tú');
  assert.equal(el('.quick-scores .quick-score').getAttribute('aria-label'), 'Tú · 2 correct answers. Still playing');
  assert.equal(el('.quick-scores[data-n="2"] b').textContent, 'Tú');
  assert.equal(el('.quick-scores[data-n="1"] b').textContent, 'You');
  assert.match(language.t('«Francia» ya lo usa otra persona: en el ranking apareces como Jugador 1234. Cámbialo en el Atlas.'),
    /“Francia”.*as Player 1234/);
  for (const alias of ['Tú', 'Jugador', 'tu amigo', 'tus amigos', 'Tu rival', 'tu rival', 'Rival pendiente', 'Francia']) {
    assert.equal(language.t(alias + ' te ha retado'), alias + ' has challenged you');
    assert.equal(language.t(alias + ' te reta'), alias + ' challenges you');
    assert.equal(language.t('la marca de ' + alias), alias + '’s score');
    assert.equal(language.t('Turno de ' + alias), alias + '’s turn');
    for (const [status, translated] of [['Te toca', 'Your turn'], ['Turno de ' + alias, alias + '’s turn']]) {
      assert.equal(language.t(`${alias}, Historia de España. ${status}. Carta 3 de 10. Tú 0 · ${alias} 1 aciertos`),
        `${alias}, History of Spain. ${translated}. Card 3 of 10. Correct answers · You: 0 · ${alias}: 1`);
    }
  }
  assert.equal(language.t('Le toca a tu amigo'), 'Your friend’s turn');
  assert.equal(language.t('Rival pendiente, Historia de España. Te toca. Carta 1 de 10 · empiezas tú.'),
    'Waiting for an opponent, History of Spain. Your turn. Card 1 of 10 · you go first.');
  assert.equal(language.t('Tu turno · Sala por internet'), 'Your turn · Online room');
  assert.equal(language.t('Turno de Tú · Sala por internet'), 'Tú’s turn · Online room');
  assert.equal(language.t('Turno de Tú · Misma Wi-Fi'), 'Tú’s turn · Same Wi-Fi network');
  assert.equal(language.t('Historia · Turno de Tú'), 'History · Tú’s turn');
  assert.equal(language.t('Le toca a Tú'), 'Tú’s turn');
  assert.equal(language.t('Tú ha activado Fantasma'), 'Tú has activated Ghost');
  assert.equal(language.t('Tú gana la final.'), 'Tú wins the final.');
  assert.equal(language.t('Gana Sol y Mar'), 'Sol y Mar wins');
  assert.equal(language.t('Gana Jugador'), 'Player wins');
  assert.equal(language.t('Jugador gana'), 'Jugador wins');
  assert.equal(language.t('Orden de juego: Jugador → Jugador 2'), 'Turn order: Jugador → Player 2');
  assert.equal(language.t('Continuar la competición contra Tu rival'), 'Resume tournament against Tu rival');
  assert.equal(language.t('Soy Luna gana'), 'Soy Luna wins');
  assert.equal(language.t('Gana te reta'), 'Gana challenges you');
  assert.equal(language.t('Gana respondió 1930 : sin acierto.'), 'Gana answered 1930 — incorrect.');
  assert.equal(language.t('Alguien te reta'), 'Someone challenges you');
  assert.equal(language.t('Bien colocada. Jugador lleva 1 acierto.'), 'Correctly placed. Jugador has 1 correct answer.');
  assert.equal(language.t('Lo que han hecho tus rivales'), 'Your opponents’ moves');
  assert.equal(language.t('partida terminada'), 'game completed');
  assert.equal(language.t('acierto acumulado'), 'correct answer in total');
  assert.equal(language.t('Empate: Jugador y Eva'), 'Tie between Player and Eva');
  assert.equal(language.t('15 cartas de Historia, una detrás de otra.'), '15 cards from History, one after another.');
  assert.equal(language.t('1 carta de Historia.'), '1 card from History.');
  assert.equal(language.t('Turno de Explorador, vuelta 1'), 'Explorer’s turn, round 1');
  assert.equal(el('.table-seat.empty small').textContent, 'Available');
  assert.equal(el('.ranking-medallion span').textContent, 'card');
  assert.equal(el('.ranking-personal span').textContent, '1 card');
  assert.equal(el('.ranking-personal span:last-child').textContent, '2 cards');
  assert.equal(language.t('Gana Historia'), 'Historia wins');
  assert.equal(language.t('Turno de Historia, vuelta 1'), 'Historia’s turn, round 1');
  // Las plantillas más generales (partida local) no deben ocultar las de
  // Wi-Fi, los retos rápidos ni los duelos. «Francia» aquí es un alias.
  assert.equal(language.t('Orden de juego: Jugador 2 → Francia'), 'Turn order: Player 2 → Francia');
  assert.equal(language.t('Ana (tú) y Luis ganan el tema'), 'Ana (you) and Luis win the topic');
  assert.equal(language.t('Solo juegan Ana, Luis: terminaron la misma vuelta sin cartas.'),
    'Only Ana and Luis will play. They finished the same round with no cards left.');
  assert.equal(language.t('¿Expulsar a Francia de la partida?'), 'Remove Francia from the game?');
  assert.equal(language.t('¿Expulsar a Jugador 2?'), 'Remove Player 2?');
  assert.equal(language.t('Saltar el turno de Jugador 2'), 'Skip Player 2’s turn');
  assert.equal(language.t('Jugador 2 ha activado Fantasma'), 'Player 2 has activated Ghost');
  assert.equal(language.t('Jugador 2 te ha retado'), 'Player 2 has challenged you');
  assert.equal(language.t('Tú · 5 aciertos.'), 'You · 5 correct answers.');
  assert.equal(language.t('Francia · 1 acierto.'), 'Francia · 1 correct answer.');
  assert.equal(language.t('Jugador 2 gana la final.'), 'Player 2 wins the final.');
  assert.equal(language.t('Jugador 2: 1 · Francia: 2'), 'Player 2: 1 · Francia: 2');
  assert.equal(language.t('Jugador 2: En la sala'), 'Player 2: In the room');
  assert.equal(language.t('Carta 2 de 5. Tienes 30 s para colocarla: el tiempo empieza al pulsar «Ver la carta».'),
    'Card 2 of 5. You have 30 seconds to place it. The timer starts when you tap “Show card”.');
  assert.equal(language.t('Colocar entre «Francia» y «España»'), 'Place between ‘France’ and ‘Spain’');
  assert.equal(language.t('Mesa de Francia · 3 retos · Sin tiempo'), 'Francia’s table · 3 challenges · No time limit');
  assert.equal(el('#players input').value, 'Player 2');
  assert.equal(language.playerValue(el('#players input')), 'Jugador 2');
  assert.equal(el('[data-bloqueo-desbloquear]').textContent, 'Unlock');
  assert.equal(el('[data-unblock]').textContent, 'Unblock');
  assert.equal(el('.turn-name').textContent, '0 correct');
  assert.equal(language.originalText(view.querySelector('summary')), 'Archivados (2)');
  assert.equal(el('.card-content .year').textContent, '1,869 km');
  click('.timeline-card');
  await next();
  assert.equal(el('.timeline-detail-value').textContent, '1,869 km');
  assert.equal(el('.timeline-detail-modal h2').textContent, language.cardView(berlin).title);
  click('[data-card-detail-close]');

  const input = el('#example');
  // La etiqueta insertada concuerda con la cifra, tanto al pulsar la unidad
  // al final como al seleccionarla antes de teclear.
  const field = d.createElement('section');
  d.body.append(field);
  for (const [mode, unit, one, many] of [
    ['lifespan', 'años', 'year', 'years'], ['lifespan', 'meses', 'month', 'months'],
    ['lifespan', 'semanas', 'week', 'weeks'], ['lifespan', 'días', 'day', 'days'],
    ['lifespan', 'horas', 'hour', 'hours'], ['lifespan', 'minutos', 'minute', 'minutes'],
    ['population', 'habitantes', 'person', 'people'], ['languages', 'hablantes', 'speaker', 'speakers']
  ]) {
    field.innerHTML = cifras.campo(mode, 'answer-unit');
    const answer = field.querySelector('input');
    const chip = field.querySelector('[data-cifra-unidad="' + unit + '"]');
    answer.value = '1';
    chip.click();
    assert.equal(answer.value, '1 ' + one);
    const result = cifras.leer(mode, answer.value);
    language.set('es');
    assert.equal(answer.value, '1 ' + unit);
    assert.equal(cifras.leer(mode, answer.value), result);
    language.set('en');
    assert.equal(answer.value, '1 ' + one);
    answer.value = '';
    chip.click();
    for (const [amount, expected] of [['1', one], ['2', many], ['0', many], ['1.5', many], ['1', one]]) {
      answer.setRangeText(amount, 0, answer.value.indexOf(' '), 'end');
      answer.dispatchEvent(new w.Event('input', {bubbles:true}));
      assert.equal(answer.value, amount + ' ' + expected);
      assert.equal(answer.selectionStart, amount.length);
      assert.equal(cifras.leer(mode, answer.value), Number(amount) * result);
    }
  }
  field.remove();
  input.value = '2';
  click('[data-cifra-unidad=meses]');
  input.setRangeText('', 7, 8, 'end');
  input.dispatchEvent(new w.Event('input', {bubbles:true}));
  assert.equal(input.value, '2 month');
  assert.deepEqual([input.selectionStart, input.selectionEnd], [7, 7]);
  language.set('es');
  input.value = '1 toneladas';
  language.set('en');
  assert.equal(input.value, '1 tonne');
  assert.equal(cifras.leer('animals', input.value), 1000);
  language.set('es');
  assert.equal(input.value, '1 toneladas');
  language.set('en');
  input.value = '1.5';
  click('[data-cifra-unidad=meses]');
  assert.equal(input.value, '1.5 months');
  input.setSelectionRange(1, 3);
  const before = cifras.leer('lifespan', input.value);
  language.set('es');
  assert.equal(cifras.leer('lifespan', input.value), before);
  assert.equal(input.value, '1,5 meses');
  assert.equal(el('#players input').value, 'Jugador 2');
  assert.equal(el('#duel-name').value, 'Explorador');
  assert.equal(el('#quick-profile-name').value, 'Jugador 1234');
  assert.equal(el('.turn-name').textContent, '0 aciertos');
  assert.equal(el('.card-content .year').textContent, '1.869 km');
  language.set('en');
  assert.equal(input.value, '1.5 months');
  assert.deepEqual([input.selectionStart, input.selectionEnd], [1, 3]);
  assert.equal(cifras.leer('lifespan', input.value), before);
  assert.equal(el('.card-content .year').textContent, '1,869 km');
  // El texto compartido nombra primero al ganador. La cuadrícula de cada
  // persona conserva sus jugadas y un alias que coincida con una carta.
  const score = hits => ({ hits, sequence: [true, hits === 2] });
  const match = { modeName: 'Historia', rival: { nombre: 'Francia', ...score(2) }, mio: score(1) };
  assert.equal(CT.Duelo.marcador(match), 'Continuum duel · History\nFrancia won 2–1\nFrancia 🟩🟩\nMe 🟩⬜');
  assert.match(CT.Duelo.Competicion.marcador({ ...match, temas: 1, porTema: 2 }), /Francia won 2–1/);
  assert.match(CT.Duelo.marcador({ ...match, mio: score(2) }), /We drew 2–2/);
  assert.match(CT.Duelo.marcador({ ...match, rival: score(1), mio: score(2) }), /I won 2–1/);
  assert.match(CT.Duelo.marcador({ ...match, rival: { ...score(2), nombre: 'Explorador' } }), /Explorer won 2–1\nExplorer /);
  const payload = CT.Duelo.codificar({
    mode: 'history', seed: 'idiomas', total: 3, hits: 2, sequence: [true, false, true], nombre: 'Jugador 1234'
  });
  const invitation = CT.Duelo.invitacion({ modeName: 'Historia', nombre: 'Jugador 1234', hits: 2, total: 3, payload });
  assert.match(invitation, /^Player 1234 challenges you/);
  assert.ok(invitation.endsWith(CT.Duelo.enlace(payload)));
  const tied = { aciertos: 1, jugadas: [{ respuesta: 1492, ms: 1000 }] };
  assert.match(cifras.marcador({ mode: 'history', modeName: 'Historia', seed: 'test', total: 1,
    rival: { ...tied, tiempo: 1000, nombre: 'Ana' }, mio: { ...tied, tiempo: 2000 } }),
  /Ana won with the faster time \(1–1\)/);

  // El mismo texto en español distingue en inglés años del calendario,
  // duraciones y diferencias. Volver a español recupera el original.
  const final = { players: ['a', 'b'], target: 1665, cardId: CT.cards('history')[0].id, round: 1 };
  const years = d.createElement('section');
  years.innerHTML = CT.Final.question('history', final) + CT.Final.form('history', 'data-test') +
    CT.Final.results('history', final, { a: 1664, b: -218 }, name => name) +
    CT.Final.results('lifespan', { ...final, target: 2000000 }, { a: 1000000, b: 3000000 }, name => name) +
    '<div data-final-year><p>Ganó la final con la cifra más cercana (valor real: -218 años).</p>' +
    '<li> · 0 cartas · 2 aciertos · final: 1665 años</li></div>';
  const original = years.textContent;
  d.body.append(years);
  await next();
  assert.equal(years.querySelector('.starter-question').textContent, 'What year was it?');
  assert.equal(years.querySelector('label').textContent, 'Your secret guess (year)');
  assert.equal(years.querySelector('.final-results h2').textContent, 'Actual year: 1665');
  assert.deepEqual([...years.querySelectorAll('.final-results td')].map(e => e.textContent),
    ['1664', '1 year', '218 BC', '1883 years', '1 year', '1 year', '3 years', '1 year']);
  assert.match(years.querySelector('div[data-final-year] p').textContent, /actual year was 218 BC\./);
  assert.match(years.querySelector('div[data-final-year] li').textContent, /tie-break guess 1665$/);
  language.set('es');
  assert.equal(years.textContent, original);
  years.remove();
  language.set('en');

  // El contexto distingue un apodo de una etiqueta del juego. Comprobar
  // el sorteo, el paso del móvil, la sala, el marcador y los empates.
  const people = d.createElement('section');
  const turns = read('js/online/duelo-turnos.js').replace(/^import .*;\r?\n/gm, '').split('function timelineCardMarkup')[0];
  const moves = w.eval("const auth = { currentUser: { uid: 'ana' } };\n" + turns + "\n({lastMove, rivalMove})");
  const game = {
    id: 'alias', mode: 'history', status: 'playing', playersOrder: ['host', 'ana'],
    players: { host: { alias: 'Tú' }, ana: { alias: 'Ana' } }, scores: { host: 1, ana: 0 },
    plays: [{ uid: 'host', cardId: 'sin-carta', correct: true }]
  };
  const players = ['Tú', 'Sol y Mar', 'Di, Ana'].map((name, id) => ({ id, name, hand: [] }));
  people.innerHTML = CT.StarterPresentation.heading('Tú', 0, 2) +
    CT.StarterPresentation.order([{ name: 'Tú', value: '1' }]) +
    '<div class="pass-card"><h2>El turno es de<br>Tú</h2></div>' +
    '<div class="table-seat occupied"><strong>Francia</strong></div>' +
    '<div class="table-seat occupied is-you"><strong>Ana · tú</strong></div>' +
    '<span class="manage-player-copy"><strong data-i18n-pending>Rival por invitar</strong><strong>Rival por invitar</strong></span>' +
    '<p class="public-answered"><b>Francia</b> acertó más cerca y empieza. La partida arranca en unos segundos.</p>' +
    '<p class="public-answered">Tu respuesta: <b>1.800 km</b></p>' +
    '<div class="score-copy"><b>Tú</b></div><div class="turn-name">Tú</div>' +
    '<ol class="duel-group-ranking"><li><b>Tú</b></li><li class="is-you"><b>Tú</b></li><li><b>Jugador</b></li></ol>' +
    '<p data-i18n-names="[&quot;Tú&quot;]">Tú · 4 aciertos.</p>' +
    '<p data-i18n-names="[&quot;Sol y Mar&quot;,&quot;Tú&quot;]">Gana Sol y Mar y Tú</p>' +
    CT.Tournament.board({queue: ['history'], history: [], index: 0, handSize: 1}, players, [0, 1, 2]) +
    CT.Final.results('history', final, { a: 1664, b: 1666 }, id => id === 'a' ? 'Di, Ana' : 'Tú') +
    moves.lastMove(game) + moves.rivalMove(game) + moves.rivalMove({...game, playersOrder: ['ana', 'host']});
  const peopleES = people.textContent;
  d.body.append(people);
  await next();
  const fields = selector => [...people.querySelectorAll(selector)].map(e => e.textContent);
  assert.deepEqual(fields('#starter-dialog-title strong,.starter-order-name,.score-copy b,.turn-name'), Array(4).fill('Tú'));
  assert.equal(people.querySelector('.pass-card h2').lastChild.data, 'Tú');
  assert.deepEqual(fields('.table-seat strong'), ['Francia', 'Ana · you']);
  assert.deepEqual(fields('.manage-player-copy strong'), ['Opponent yet to join', 'Rival por invitar']);
  assert.deepEqual(fields('.public-answered b'), ['Francia', '1,800 km']);
  assert.deepEqual(fields('.duel-group-ranking b'), ['Tú', 'You', 'Player']);
  assert.deepEqual(fields(':scope > [data-i18n-names]'), ['Tú · 4 correct answers.', 'Sol y Mar and Tú win']);
  assert.deepEqual(fields('.tournament-score strong'), players.map(p => p.name));
  assert.deepEqual(fields('.tournament-verdict strong'), ['Tú, Sol y Mar and Di, Ana tie for first place in the tournament.']);
  assert.deepEqual(fields('.final-results tbody th'), ['Di, Ana', 'Tú']);
  assert.deepEqual(fields('.final-results p'), ['It’s a tie. Di, Ana and Tú will guess the value of a new card.']);
  assert.deepEqual(fields('.turn-duel-last small'), ['Tú: 1 · Ana: 0']);
  assert.deepEqual(fields('.turn-duel-rival-score'), ['Tú: 1 · You: 0', 'You: 0 · Tú: 1']);
  language.set('es');
  assert.equal(people.textContent, peopleES);
  people.remove();
  language.set('en');

  // El mismo texto puede ser un apodo, una plaza vacía o parte de la frase.
  const examples = d.createElement('section');
  d.body.append(examples);
  examples.innerHTML = '<div class="turn-duel-shell"><h1>Turno de tu rival</h1></div>';
  await next();
  assert.equal(examples.querySelector('h1').textContent, 'Your opponent’s turn');
  for (const [names, es, en] of [
    [['Alguien'], 'Alguien te reta', 'Alguien challenges you'],
    [['Jugador'], 'Gana Jugador', 'Jugador wins'],
    [['Ana te reta'], 'Gana Ana te reta', 'Ana te reta wins'],
    [['Luna gana'], 'Soy Luna gana', 'I’m Luna gana'],
    [['tu amigo'], 'Esperando a tu amigo', 'Waiting for tu amigo'],
    [['tu amigo'], 'Le toca a tu amigo', 'tu amigo’s turn'],
    [['tu rival'], 'Lo que ha hecho tu rival', 'tu rival’s move'],
    [['Jugador'], 'Revancha: empieza Jugador', 'Rematch · Jugador goes first'],
    [['Ada', 'Sol, Mar'], 'Solo juegan Ada, Sol, Mar.', 'Only Ada and Sol, Mar will play.'],
    [[], 'Tu rival gana', 'Your opponent wins'],
    [['Tú'], '¡Bien colocado! · Tú', 'Spot on! · Tú'],
    [['Tú'], 'No encaja ahí · Tú', 'It doesn’t go there · Tú'],
    [['esta persona'], 'Denunciar a esta persona', 'Report esta persona'],
    [['esta persona'], 'Desbloquear a esta persona', 'Unblock esta persona']
  ]) {
    const node = d.createElement('p');
    node.dataset.i18nNames = JSON.stringify(names);
    node.textContent = es;
    examples.append(node);
    await next();
    assert.equal(node.textContent, en);
    assert.equal(language.originalText(node), es);
  }
  assert.equal(language.t('Esperando a tu amigo'), 'Waiting for your friend');
  assert.equal(language.t('Lo que ha hecho tu rival'), 'Your opponent’s moves');
  assert.equal(language.t('Lo que ha hecho Alguien'), 'Alguien’s move');
  assert.equal(language.t('Tú · Alguien'), 'You · Alguien');
  assert.equal(language.t('Favorito: Jugador'), 'Favourite: Jugador');
  assert.equal(language.t('Jugador acertó la posición: Francia.'), 'Jugador placed the card correctly: France.');
  for (const [targetName, shown] of [['Tu rival', 'Tu rival'], [undefined, 'your opponent']]) {
    CT.UI.pulseGiftDialog({ cards: [{ id: 33, title: 'Francia' }], targetName, onPick() {} });
    await next();
    assert.ok(el('[data-pulse-gift-dialog] .lead').textContent.includes('and ' + shown + ' gets it wrong'));
    click('[data-pulse-gift]');
  }
  for (const [alias, expected] of [['esta persona', 'esta persona'], [undefined, 'this player']]) {
    examples.innerHTML = CT.Moderacion.botonDenuncia('otro', alias, 'sala', true);
    await next();
    assert.equal(examples.querySelector('button').getAttribute('aria-label'), 'Report or block ' + expected);
    CT.UI.confirmDialog('Saldrá de la sala.', () => assert.fail('No debe expulsar al jugador'), {
      title: '¿Expulsar a esta persona?', titleName: alias
    });
    await next();
    assert.equal(el('[data-exit-dialog] h2').textContent, 'Remove ' + expected + '?');
    click('[data-ask-stay]');
  }
  for (const [alias, expected] of [['Alguien', 'Alguien'], [undefined, 'Someone']]) {
    CT.toast('Alguien ha vuelto a su plaza', undefined, alias);
    await next();
    assert.equal(el('#toast').textContent, expected + ' has returned to their seat');
  }
  for (const [isPlayer, shown] of [[false, 'Your friend'], [true, 'tu amigo']]) {
    const names = isPlayer ? '[&quot;tu amigo&quot;]' : '[]';
    const marker = isPlayer ? 'data-i18n-player' : 'data-i18n-pending';
    const score = 'Tú 4 cartas · tu amigo 4 cartas';
    const label = 'tu amigo, Grandes colecciones, Historia. Te toca. Vuelta 1 · te quedan 4 cartas. ' + score;
    examples.innerHTML = `<button data-i18n-names="${names}" aria-label="${label}"><span class="turn-duel-entry-copy"><b ${marker}>tu amigo</b><span class="turn-duel-entry-score" data-i18n-names="${names}">${score}</span></span></button>`;
    await next();
    const translated = 'You: 4 cards · ' + shown + ': 4 cards';
    assert.equal(examples.querySelector('b').textContent, shown);
    assert.equal(examples.querySelector('.turn-duel-entry-score').textContent, translated);
    assert.equal(examples.querySelector('button').getAttribute('aria-label'),
      shown + ', Collections, History. Your turn. Round 1 · 4 cards left. ' + translated);
    language.set('es');
    assert.equal(examples.querySelector('button').getAttribute('aria-label'), label);
    language.set('en');
  }
  examples.remove();

  // La página de descarga usa la preferencia del dispositivo, sin desviar
  // invitaciones, la app nativa ni los accesos con parámetros de prueba.
  const landing = (saved, params = {}, native = false) => {
    let target;
    const context = {
      localStorage: { getItem: () => saved }, document: { documentElement: {} },
      window: { Capacitor: { isNativePlatform: () => native } },
      location: { hostname: 'continuumjuego.es', hash: '', search: '', ...params, replace: path => { target = path; } }
    };
    for (const [, file] of read('index.html').matchAll(/<script src="(js\/(?:idiomas\/language|arranque\/solo-app)\.js)"/g)) {
      runInNewContext(read(file), context);
    }
    return target;
  };
  assert.equal(landing('en'), 'descargar.en.html');
  assert.equal(landing('es'), 'descargar.html');
  assert.equal(landing(null), 'descargar.html');
  assert.equal(landing('en', { hash: '#room=ABCDEFGH' }), undefined);
  assert.equal(landing('en', { search: '?v=123' }), undefined);
  assert.equal(landing('en', {}, true), undefined);

  // El manifiesto de instalación sólo cambia de idioma y descripción.
  const manifest = JSON.parse(read('manifest.webmanifest'));
  const english = JSON.parse(read('manifest.en.webmanifest'));
  assert.deepEqual(english, { ...manifest, lang: 'en-GB', description: english.description });
  assert.equal(english.description, d.querySelector('meta[name=description]').content + '.');

  const sw = read('service-worker-258.js');
  const pages = ['privacidad', 'terminos', 'aviso-legal', 'borrar-cuenta', 'soporte', 'licencias'];
  for (const page of [...pages, 'descargar', 'invitation', 'actualizar']) {
    const file = page + '.en.html';
    const html = read(file);
    assert.match(html, /<html lang="en"/, file);
    if (pages.includes(page)) assert.ok(sw.includes('"./' + file + '"'), file);
    for (const [, path, anchor] of html.matchAll(/href="([a-z.-]+\.html)(?:#([^"]+))?"/g)) {
      const target = read(path);
      if (anchor) assert.ok(target.includes('id="' + anchor + '"'), file + ' → ' + path + '#' + anchor);
    }
  }

  // Cambiar dos veces de idioma con una colocación pendiente no debe
  // reconstruir la mano ni perder el hueco, la jugada o sus manejadores.
  view.remove();
  CT.ModeHubs.open('hub-solo');
  click('[data-inline-route=collections]');
  click('[data-block=historia]');
  click('[data-mode=history]');
  click('[data-action=start-free]');
  await next();
  d.querySelector('[data-game-splash]')?.click();
  click('[data-action=solo-place]');
  await next();
  const place = el('[data-action=confirm-place]');
  const hand = el('.hand-card');
  const save = () => w.localStorage.getItem('hilo-solo-history-v1');
  const pending = save();
  assert.ok(pending);
  for (const key of ['es', 'en']) {
    language.set(key);
    await next();
    assert.equal(el('[data-action=confirm-place]'), place);
    assert.equal(el('.hand-card'), hand);
    assert.match(place.textContent, key === 'es' ? /Colocar carta/ : /Place card/);
    assert.equal(save(), pending);
  }
  place.click();
  await next();
  assert.notEqual(save(), pending);
  console.log('Portada, ajustes, alias, accesibilidad, ampliación de carta y cifras bilingües OK');
} finally {
  w.close();
}
