// Un mismo jugador puede tener móviles en idiomas distintos. Los tokens anteriores al selector
// siguen recibiendo el texto en español. Se conserva la referencia de cada token junto a su envío.
async function sendDuelPush(messaging, docs, { title, body, en }, data) {
  const spanish = [], english = [];
  for (const doc of docs) {
    const { token, language } = doc.data();
    if (typeof token !== 'string') continue;
    const devices = language === 'en' && en ? english : spanish;
    devices.push({ token, ref: doc.ref });
  }
  // Si falla un idioma, se termina de enviar el otro antes de devolver el error.
  const results = await Promise.allSettled([
    sendBatches(messaging, spanish, { title, body }, data),
    sendBatches(messaging, english, en, data)
  ]);
  const failed = results.find(result => result.status === 'rejected');
  if (failed) throw failed.reason;
}

async function sendBatches(messaging, devices, notification, data) {
  for (let start = 0; start < devices.length; start += 500) {
    const batch = devices.slice(start, start + 500);
    // Sin `sound`, el iPhone enseña el aviso en silencio: se pide el sonido de avisos del sistema.
    const result = await messaging.sendEachForMulticast({
      tokens: batch.map(d => d.token), notification, data, apns: { payload: { aps: { sound: 'default' } } }
    });
    await Promise.all(result.responses.map((response, i) => {
      const code = response.error?.code;
      if (['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(code)) return batch[i].ref.delete();
      if (code) console.warn('Duel push failed', code);
      return null;
    }));
  }
}

module.exports = { sendDuelPush };
