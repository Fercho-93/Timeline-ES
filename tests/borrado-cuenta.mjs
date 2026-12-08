// Borrado de cuenta en el servidor (functions/account-purge.js), con una base de datos en memoria:
// se llevan todo lo de la cuenta —incluidas las filas de ranking de cada día y semana y las
// subcolecciones— y no tocan nada de las demás.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { purgeAccountData, deleteAccount, findUid, ACCOUNT_DOCS } = require('../functions/account-purge.js');

function fakeDb(initial) {
  const store = new Map(Object.entries(initial));
  // Cuántos borrados hay en marcha a la vez (cada uno tarda una vuelta del bucle de eventos).
  const load = { now: 0, peak: 0 };
  const slow = async () => { load.peak = Math.max(load.peak, ++load.now); await new Promise(resolve => setImmediate(resolve)); load.now--; };
  const ref = path => ({
    path, id: path.split('/').at(-1),
    get: async () => ({ exists: store.has(path), data: () => store.get(path) }),
    delete: async () => { await slow(); store.delete(path); },
    collection: name => collectionRef(`${path}/${name}`),
  });
  const collectionRef = path => ({
    doc: id => ref(`${path}/${id}`),
    listDocuments: async () => {
      const ids = new Set();
      for (const key of store.keys()) if (key.startsWith(`${path}/`)) ids.add(key.slice(path.length + 1).split('/')[0]);
      return [...ids].map(id => ref(`${path}/${id}`));
    },
  });
  return {
    store, load,
    doc: ref,
    collection: collectionRef,
    recursiveDelete: async target => { await slow(); for (const key of [...store.keys()]) if (key === target.path || key.startsWith(`${target.path}/`)) store.delete(key); },
  };
}
const seed = uid => Object.fromEntries([
  [`playerProfiles/${uid}`, { aliasKey: `alias-${uid}` }], [`playerProfiles/${uid}/pushTokens/t1`, { token: 'x' }],
  [`playerNames/alias-${uid}`, { uid }], [`playerAvatars/${uid}`, { avatar: 'leon' }], [`playerProgress/${uid}`, {}], [`socialRanking/${uid}`, {}], [`dailyRanking/${uid}`, {}],
  [`discoveryScores/${uid}`, {}], [`duelPreferences/${uid}`, {}], [`duelPreferences/${uid}/blocked/rival`, {}], [`creationQuota/${uid}`, {}],
  [`roomCreation/${uid}`, {}], [`reportQuota/${uid}`, {}], [`duelReminderBudgets/${uid}`, {}],
  [`dailyScores/2026-10-10/players/${uid}`, { score: 1 }], [`dailyScores/2026-10-11/players/${uid}`, { score: 2 }], [`weeklyScores/2026-10-05/players/${uid}`, { score: 3 }],
]);

const db = fakeDb({ ...seed('ana'), ...seed('luis') });
const before = db.store.size;
await purgeAccountData(db, 'ana');
assert.equal([...db.store.keys()].filter(key => key.includes('ana')).length, 0, 'no queda nada de la cuenta borrada');
assert.equal(db.store.size, before / 2, 'la otra cuenta queda intacta');
assert.ok(db.store.has('dailyScores/2026-10-10/players/luis') && db.store.has('playerNames/alias-luis'));
for (const name of ACCOUNT_DOCS) assert.ok(db.store.has(`${name}/luis`), `${name} de la otra cuenta sigue ahí`);

// El nombre solo se libera si es de esa cuenta.
const robbed = fakeDb({ 'playerProfiles/ana': { aliasKey: 'x' }, 'playerNames/x': { uid: 'otra' } });
await purgeAccountData(robbed, 'ana');
assert.ok(robbed.store.has('playerNames/x'), 'el nombre de otra persona no se borra');

// Si el borrado se corta a medias, el nombre ya está libre y el perfil sigue ahí para repetirlo: antes, con el perfil
// borrado y el nombre en pie, nadie podía liberar ese nombre nunca más.
const cut = fakeDb(seed('ana'));
const realRecursive = cut.recursiveDelete;
cut.recursiveDelete = async target => { if (target.path.startsWith('playerProfiles/')) throw new Error('corte'); return realRecursive(target); };
await assert.rejects(() => purgeAccountData(cut, 'ana'), /corte/);
assert.ok(!cut.store.has('playerNames/alias-ana'), 'el nombre ya se ha liberado');
assert.ok(cut.store.has('playerProfiles/ana'), 'el perfil sigue para poder repetir el borrado');
cut.recursiveDelete = realRecursive;
await purgeAccountData(cut, 'ana');
assert.equal([...cut.store.keys()].filter(key => key.includes('ana')).length, 0, 'repetir el borrado lo termina');

// Las filas del ranking (cerca de un centenar de tablas) y los documentos de la cuenta se borran a la vez, no uno
// detrás de otro: la limpieza de invitados caducados pasa por aquí miles de veces al día.
const busy = { ...seed('ana') };
for (let day = 1; day <= 90; day++) busy[`dailyScores/2026-${String(7 + Math.floor((day - 1) / 30)).padStart(2, '0')}-${String((day - 1) % 30 + 1).padStart(2, '0')}/players/ana`] = { score: day };
const parallel = fakeDb(busy);
await purgeAccountData(parallel, 'ana');
assert.equal(parallel.store.size, 0, 'no queda ninguna fila');
assert.ok(parallel.load.peak >= 90, `borrados a la vez: ${parallel.load.peak}`);

// Sin perfil ni datos no falla, y un uid raro se rechaza.
await purgeAccountData(fakeDb({}), 'nadie');
for (const bad of ['', 'a/b', undefined, 5]) await assert.rejects(() => purgeAccountData(fakeDb({}), bad), /uid/);

// Borra el usuario de acceso al final y repetir una petición cortada no falla.
const calls = [];
const auth = { deleteUser: async uid => { calls.push(uid); if (calls.length > 1) throw Object.assign(new Error('x'), { code: 'auth/user-not-found' }); } };
const db2 = fakeDb(seed('ana'));
await deleteAccount(db2, auth, 'ana');
await deleteAccount(db2, auth, 'ana');
assert.deepEqual(calls, ['ana', 'ana']);
await assert.rejects(() => deleteAccount(db2, { deleteUser: async () => { throw Object.assign(new Error('x'), { code: 'auth/internal-error' }); } }, 'ana'), /x/);
// Si el borrado de datos falla, el usuario no se toca (se puede reintentar).
let touched = false;
await assert.rejects(() => deleteAccount({ doc: () => { throw new Error('caído'); } }, { deleteUser: async () => { touched = true; } }, 'ana'), /caído/);
assert.equal(touched, false);
// El borrado manual encuentra a la persona por su uid o por su nombre (sin importar mayúsculas).
const names = fakeDb({ ...seed('ana'), 'playerNames/alias-ana': { uid: 'ana' }, 'playerNames/fer': { uid: 'u9' } });
assert.equal(await findUid(names, 'ana'), 'ana');
assert.equal(await findUid(names, 'FER'), 'u9');
assert.equal(await findUid(names, ' Fer '), 'u9');
assert.equal(await findUid(names, 'nadie'), null);
assert.equal(await findUid(names, 'a/b'), null);
assert.equal(await findUid(names, ''), null);
console.log('Borrado de cuenta en el servidor: OK');
