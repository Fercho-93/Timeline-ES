// Los textos se eligen al presentar la carta. El reparto, el guardado y el duelo
// deben seguir usando el catálogo original, incluso al cambiar de idioma en vivo.
import assert from 'node:assert/strict';
import { arrancarJuego } from './lib/dom.mjs';

const w = arrancarJuego({ todas: true, almacen: { 'continuum-language-v1': 'en' } });
const { CONTINUUM: CT, ContinuumEnglish: en, ContinuumLanguage: idioma } = w;
const modos = Object.keys(CT.MODES);
const retos = CT.QuickCatalog.challenges;
const claves = (tabla, ids, nombre) =>
  assert.deepEqual(Object.keys(tabla).sort(), Array.from(ids, String).sort(), nombre);
const textos = (id, ...valores) =>
  assert.ok(valores.every(s => typeof s === 'string' && s.trim()), `Falta texto en ${id}`);
const tituloConPunto = titulo => /[.!?…]$/.test(titulo) ? titulo : titulo + '.';

function comprobarCarta(carta, titulo, detalle, etiqueta) {
  const vista = idioma.cardView(carta);
  textos(carta.id, titulo, detalle);
  assert.equal(vista.source, carta);
  assert.equal(vista.title, titulo);
  assert.equal(idioma.t(carta.title).trim(), titulo, String(carta.id));
  assert.equal(idioma.t('Colocar antes de «' + carta.title + '»'), 'Place before ‘' + titulo + '’', String(carta.id));
  assert.equal(idioma.t(carta.title + '. Toca para ver la explicación.'),
    tituloConPunto(titulo) + ' Tap to see the explanation.', String(carta.id));
  // En la mano, el lector recibe los nodos de título y artista concatenados.
  const nombre = titulo + (carta.artist ? ' · ' + idioma.t(carta.artist) : '');
  assert.equal(idioma.t(carta.title + (carta.artist || '') + '. 2 de 5'),
    tituloConPunto(nombre) + ' 2 of 5', String(carta.id));
  assert.equal(vista.detail, detalle);
  assert.notEqual(detalle, carta.detail);
  assert.equal(idioma.t(carta.detail).trim(), detalle, String(carta.id));
  if (carta.label) {
    textos(carta.id, etiqueta);
    assert.equal(vista.label, etiqueta);
    assert.equal(idioma.t(carta.label), etiqueta, String(carta.id));
  }
  return vista;
}

try {
  assert.equal(idioma.current, 'en');
  claves(en.cards, modos.filter(m => m !== 'mixed'), 'Colecciones');
  for (const [modo, tabla] of Object.entries(en.cards)) {
    const cartas = CT.cards(modo);
    claves(tabla, cartas.map(c => c.id), modo);
    // El Atlas muestra la descripción sin pistas. El mismo texto en español
    // puede tener una traducción distinta en el Atlas y en la carta revelada.
    const atlas = w.document.createElement('section');
    atlas.innerHTML = cartas.map(c => CT.Enciclopedia.cardMarkup(modo, c)).join('');
    w.document.body.append(atlas);
    await new Promise(resolve => setImmediate(resolve));
    const fichas = new Map(Array.from(atlas.querySelectorAll('[data-enc-card]'), el => [el.dataset.encCard, el]));
    for (const carta of cartas) {
      const [titulo, detalle, fecha, oculta] = tabla[carta.id];
      const vista = comprobarCarta(carta, titulo, detalle, fecha);
      const pregunta = CT.axis(modo).cifra.pregunta;
      assert.equal(idioma.t('Carta 1 de 3. ' + pregunta + ' ' + carta.title + '.'),
        'Card 1 of 3. ' + tituloConPunto(titulo) + ' ' + idioma.t(pregunta), String(carta.id));
      textos(carta.id, vista.hidden);
      // El exponente de m² o km² es parte de la unidad.
      assert.doesNotMatch(vista.hidden.replaceAll('m²', 'm'), /\p{N}/u, `Cifra visible en el Atlas, carta ${carta.id}`);
      // Ocultar un número dentro de una sigla (MP3, U2, HER2) o un modelo
      // (F-14) no debe dejar un nombre a medias en la pista en inglés.
      assert.doesNotMatch(vista.hidden, /\b[A-Z]+…|…[A-Z]|…-bit\b|\b(?:Intel|Voyager|Maroon) …/, `Nombre cortado en el Atlas, carta ${carta.id}`);
      if (oculta != null) assert.equal(vista.hidden, oculta);
      const ficha = fichas.get(String(carta.id));
      assert.equal(ficha.querySelector('h3').textContent.trim(), titulo, String(carta.id));
      assert.equal(ficha.querySelector('.card-content p').textContent.trim(), vista.hidden, String(carta.id));
    }
    atlas.remove();
  }
  for (const carta of CT.cards('mixed')) {
    assert.equal(idioma.cardView(carta).title, en.cards[carta.sourceMode][carta.id][0]);
  }

  claves(en.quick, retos.map(r => r.id), 'Retos rápidos');
  for (const reto of retos) {
    const copia = en.quick[reto.id];
    claves(copia.cards, reto.cards.map(c => c.id), reto.id);
    textos(reto.id, copia.title, copia.rule, copia.context, copia.timelineTitle, ...copia.ends);
    assert.equal(copia.ends.length, 2);
    for (const campo of ['title', 'rule', 'context', 'asOf']) {
      if (reto[campo]) assert.equal(idioma.t(reto[campo]), copia[campo], reto.id + ' ' + campo);
    }
    if (reto.asOf) textos(reto.id, copia.asOf);
    else assert.equal(copia.asOf, null);
    // En «3 horas y media» la conjunción no separa los dos extremos del hueco.
    if (reto.id === 'timezones-june') {
      for (const a of reto.cards) for (const b of reto.cards) {
        assert.equal(idioma.t('Posición elegida: entre ' + a.label + ' y ' + b.label),
          'Selected position between ' + idioma.cardView(a).label + ' and ' + idioma.cardView(b).label);
      }
    }
    for (const carta of reto.cards) {
      const [titulo, etiqueta, curiosidad, nota] = copia.cards[carta.id];
      textos(carta.id, curiosidad, etiqueta);
      assert.notEqual(curiosidad, carta.curiosity);
      assert.equal(idioma.t(carta.curiosity).trim(), curiosidad, carta.id);
      const general = carta.curiosity + ' ' + reto.context + (reto.asOf ? ` Datos a ${reto.asOf}.` : '');
      if (carta.detail !== general) textos(carta.id, nota);
      const detalle = curiosidad + ' ' + (nota || copia.context) + (copia.asOf ? ` Data as of ${copia.asOf}.` : '');
      comprobarCarta(carta, titulo, detalle, etiqueta);
    }
  }

  // La duración de la abeja se expresa con palabras. También se oculta al buscar.
  const buscar = query => CT.Enciclopedia.filterCards('lifespan', { query });
  const abeja = buscar('worker honeybee').find(c => c.id === 12005);
  assert.ok(abeja && buscar('individual lifespans').includes(abeja));
  assert.match(idioma.cardView(abeja).detail, /six weeks/i);
  assert.ok(!buscar('six weeks').includes(abeja));
  w.document.body.insertAdjacentHTML('beforeend', CT.Enciclopedia.cardMarkup('lifespan', abeja));
  await new Promise(resolve => setImmediate(resolve)); // Dejar actuar al observador del DOM.
  const ficha = w.document.querySelector('[data-enc-card="12005"]');
  const comprobarFicha = (titulo, texto) => {
    assert.equal(ficha.querySelector('h3').textContent, titulo);
    assert.equal(ficha.querySelector('.card-content p').textContent, texto);
  };
  const [titulo, , , oculta] = en.cards.lifespan[abeja.id];
  comprobarFicha(titulo, oculta);

  const seed = 'idiomas';
  const reparto = () => modos.map(m => [m, CT.deckFingerprint(m), CT.Duelo.reparto(m, seed)]);
  const inicial = reparto();
  const rondas = CT.Quick.Duel.rounds(3, null, seed);
  const [primera, current, ...deck] = CT.Duelo.reparto('history', seed);
  const guardado = JSON.stringify(CT.Saves.prepare({ timeline: [primera], current, deck }, 'history'));
  const clave = 'hilo-solo-history-v1';
  CT.Storage.setItem(clave, guardado);
  const enlace = CT.Duelo.enlace(CT.Duelo.codificar({
    mode: 'history', seed, total: 3, hits: 2, sequence: [true, false, true], nombre: 'Ana'
  }));
  for (const idiomaNuevo of ['es', 'en']) {
    idioma.set(idiomaNuevo);
    if (idiomaNuevo === 'es') comprobarFicha(abeja.title, CT.Enciclopedia.description(abeja));
    else comprobarFicha(titulo, oculta);
    assert.deepEqual(reparto(), inicial);
    assert.deepEqual(CT.Quick.Duel.rounds(3, null, seed), rondas);
    assert.equal(CT.Storage.getItem(clave), guardado);
    const partida = CT.Saves.read(clave, 'history');
    assert.equal(JSON.stringify(partida), guardado);
    const carta = partida.savedDeck.find(c => c.id === partida.current);
    if (idiomaNuevo === 'es') assert.equal(idioma.cardView(carta), null);
    else {
      assert.equal(idioma.cardView(carta).title, en.cards.history[carta.id][0]);
      assert.equal(idioma.cardView({ ...carta, detail: 'Edición anterior' }), null);
    }
    const { ok, duelo } = CT.Duelo.descodificar(CT.Links.parse(enlace).duelo);
    assert.ok(ok && duelo.mode === 'history' && duelo.seed === seed && duelo.rival.hits === 2);
  }
  console.log('Cartas bilingües, Atlas, reparto, guardado y enlaces de duelo OK');
} finally {
  w.close();
}
