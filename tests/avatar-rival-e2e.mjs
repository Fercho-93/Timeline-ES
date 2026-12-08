// El avatar que alguien elige es el que ven los demás, aunque no esté en el ranking público: se publica en
// playerAvatars y los demás lo leen de ahí (js/nube/accounts.js). Antes, sin fila en el ranking, el rival veía otra
// ilustración, calculada a partir de su cuenta. Dos personas en Chromium contra los emuladores. Uso:
//   npm run test:online-e2e
import assert from 'node:assert/strict';
import { startHarness } from './online-e2e-harness.mjs';
const h = await startHarness();
try {
  const [a, b] = [await h.player('A'), await h.player('B')];
  const sfx = Math.random().toString(36).slice(2, 6);
  await a.enter('Alba' + sfx); await b.enter('Berta' + sfx);
  const chosen = await b.page.evaluate(async () => {
    const CT = window.CONTINUUM, uid = CT.Accounts.user.uid;
    const computed = CT.Avatares.idFor('uid:' + uid), pick = CT.Avatares.ids.find(id => id !== computed && id !== CT.Avatares.ownId());
    CT.Avatares.choose(pick); await CT.Accounts.sincronizaAvatar();
    return { uid, pick, ranking: CT.Accounts.rankingPublico };
  });
  assert.notEqual(chosen.ranking, true, 'quien elige no está en el ranking público');
  const seen = await a.page.evaluate(async uid => {
    const CT = window.CONTINUUM; await CT.Accounts.cargaAvatares([uid]);
    return /avatars\/([a-z0-9-]+)\.webp/.exec(CT.Avatares.forUser('Berta', uid))?.[1];
  }, chosen.uid);
  assert.equal(seen, chosen.pick, 'el rival ve el avatar elegido');
  const errors = a.log.concat(b.log).filter(l => /pageerror|PERMISSION|permission-denied/i.test(l));
  assert.deepEqual(errors, [], 'sin errores en la consola');
  console.log('Avatar del rival: se ve el elegido, aunque no esté en el ranking: OK');
} finally {
  await h.close();
}
