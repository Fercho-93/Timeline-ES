// El acceso inicial ya no debe depender del antiguo cofre, de su vídeo ni del almacenamiento.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {JSDOM} from 'jsdom';
const source = fs.readFileSync(new URL('../js/arranque/splash.js', import.meta.url), 'utf8');
for (const returning of [false, true]) {
  const dom = new JSDOM('<div id="app-splash"></div><main id="app">Juego</main>', {url:'https://intro.test/', runScripts:'outside-only'});
  const w = dom.window, requests = [];
  if (returning) w.localStorage.setItem('continuum-caja-abierta-v1', '1');
  w.fetch = url => { requests.push(url); throw Error('La intro no necesita descargar un vídeo'); };
  w.eval(source);
  w.CONTINUUM_SPLASH.show();
  const gate = w.CONTINUUM_SPLASH.gate();
  assert.equal(w.document.querySelector('.splash-caja-escena, video'), null);
  assert.equal(w.document.documentElement.classList.contains('splash-caja'), false);
  assert.ok(w.document.getElementById('splash-play'));
  assert.ok(w.document.getElementById('splash-guide'));
  w.document.getElementById('splash-play').click();
  await gate;
  assert.deepEqual(requests, []);
  dom.window.close();
}
{
  // Recién vuelta de la hoja de Apple (accounts.js deja la marca antes de recargar), quien juega ya pulsó «Jugar»:
  // no se le vuelve a pedir, se entra directamente. Y solo esa vez: la marca se gasta.
  const dom = new JSDOM('<div id="app-splash"></div><main id="app">Juego</main>', {url:'https://intro.test/', runScripts:'outside-only'});
  const w = dom.window;
  w.sessionStorage.setItem('continuum-repinta', '1');
  w.eval(source);
  w.CONTINUUM_SPLASH.show();
  let entrado = false;
  w.CONTINUUM_SPLASH.gate().then(() => { entrado = true; });
  await new Promise(r => setTimeout(r, 0));
  assert.equal(entrado, true, 'tras entrar con Apple se pasa al juego sin pulsar «Jugar» otra vez');
  assert.equal(w.document.getElementById('splash-play'), null, 'y no aparece el botón');
  assert.equal(w.sessionStorage.getItem('continuum-repinta'), null, 'la marca se gasta: la próxima vez sí se espera a «Jugar»');
  dom.window.close();
}
console.log('Intro directa: primera visita y regreso, sin cofre ni vídeo previo, y sin repetir «Jugar» tras Apple: OK');
