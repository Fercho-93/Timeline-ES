// La partida online en curso (js/online/partida-en-curso.js): se apunta la mesa en la que se juega para ofrecer
// «Volver a la partida» tras salir o cerrar el juego; se borra al terminarla y caduca en un día. El recorrido
// completo, con dos personas y Firestore, está en tests/volver-partida-e2e.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const store = new Map();
const CT = {
  Storage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) },
  escapeHtml: s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
};
let now = Date.UTC(2026, 11, 8, 12);
const FakeDate = class extends Date { static now() { return now; } };
const context = vm.createContext({ window: { CONTINUUM: CT }, Date: FakeDate, JSON });
vm.runInContext(fs.readFileSync(new URL('../js/online/partida-en-curso.js', import.meta.url), 'utf8'), context);
const P = CT.PartidaEnCurso;

assert.equal(P.lee(), null, 'sin partida no hay nada que ofrecer');
assert.equal(P.boton(), '', 'ni botón');

P.guarda({ tipo: 'quick', code: 'abcdefghjk', titulo: 'Retos rápidos' });
assert.equal(P.lee()?.code, 'ABCDEFGHJK', 'una mesa de Retos rápidos se apunta (el código en mayúsculas)');
assert.match(P.boton(), /data-action="resume-online"/, 'y se ofrece «Volver a la partida»');
assert.match(P.boton(), /Retos rápidos/, 'con lo que se está jugando');

P.guarda({ tipo: 'sala', code: 'ABCD2345', mode: 'history', titulo: '<b>Historia</b>' });
assert.equal(P.lee()?.code, 'ABCD2345', 'la última partida empezada es la que se ofrece');
assert.equal(P.lee()?.mode, 'history', 'una sala recuerda su mazo para volver a abrirla');
assert.ok(!P.boton().includes('<b>'), 'el título se escapa');

P.borra('ZZZZ2345');
assert.equal(P.lee()?.code, 'ABCD2345', 'borrar otra mesa no borra la que está en curso');
P.borra('abcd2345');
assert.equal(P.lee(), null, 'terminar o abandonar la mesa deja de ofrecerla');

for (const malo of [{ tipo: 'duelo', code: 'ABCD2345' }, { tipo: 'quick', code: 'corto' }, { tipo: 'quick', code: 'ABCD2345"><x' }])
  { P.guarda(malo); assert.equal(P.lee(), null, `no se apunta una entrada no válida (${JSON.stringify(malo)})`); }

P.guarda({ tipo: 'quick', code: 'ABCDEFGHJK' });
now += 23 * 3600 * 1000;
assert.ok(P.lee(), 'al día siguiente por la mañana aún se ofrece');
now += 2 * 3600 * 1000;
assert.equal(P.lee(), null, 'pasado un día ya no (la mesa habrá terminado sin ti)');

store.set('continuum-partida-en-curso-v1', '{roto');
assert.equal(P.lee(), null, 'un valor estropeado se ignora');

console.log('Partida online en curso: se apunta, se ofrece, se borra al terminar y caduca: OK');
