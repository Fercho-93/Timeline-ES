// Cuándo se manda un recordatorio de duelo, cuándo caduca un duelo y qué texto lleva cada aviso.
// Las horas y el orden de los avisos son un acuerdo con el titular: la tabla está en docs/DUELOS-ASINCRONOS.md («Qué avisos
// hay») y tests/duelos-acuerdo.mjs falla si el código y la tabla dejan de coincidir.
const DAY = 86400000, HOUR = 3600000;
// Recordatorios de un turno (o de un reto sin aceptar) que nadie ha jugado: al día y a los tres días.
const REMIND_AFTER = [DAY, 3 * DAY];
// Como mucho uno al día por persona, tenga los duelos que tenga (20 h y no 24 para que la hora no se vaya retrasando).
const REMINDER_GAP = 20 * HOUR;
// Y nunca de noche: solo de 10:00 a 22:00, hora de Madrid. Los que tocan de noche salen por la mañana.
const AWAKE = [10, 22];
const EXPIRE_AFTER = 7 * DAY;
const madridHour = now => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', hour: '2-digit', hourCycle: 'h23' }).format(now));
const awake = now => { const hour = madridHour(now); return hour >= AWAKE[0] && hour < AWAKE[1]; };
// Qué recordatorio corresponde a ese tiempo sin jugar: 0 (ninguno todavía), 1 o 2.
const stageOf = idle => REMIND_AFTER.filter(after => idle >= after).length;
const millis = value => value?.toMillis?.() || (value?.seconds || 0) * 1000;
function lifecycle(game, now) {
  if (!['waiting', 'playing'].includes(game.status)) return null;
  const last = millis(game.updatedAt || game.createdAt);
  if (!last) return null;
  if (now - last >= EXPIRE_AFTER) return { type: 'expire' };
  const recipient = game.status === 'playing' ? game.turnUid : game.invitedUid;
  // El primero de un turno se apunta como «playing:2» y el segundo como «playing:2#2».
  const turn = `${game.status}:${game.turnIndex}`, stage = stageOf(now - last), turnKey = stage > 1 ? `${turn}#${stage}` : turn;
  if (recipient && stage && game.remindedTurn !== turnKey) return { type: 'remind', recipient, turnKey };
  return null;
}
// El destinatario y la acción son comunes a los dos textos. El idioma se escoge más tarde, por móvil.
const nameEn = name => name === 'Explorador' ? 'Explorer' : String(name || '').replace(/^Jugador (\d+)$/, 'Player $1');
function invitationMessage(game) {
  const alias = game.players?.[game.playersOrder[0]]?.alias;
  return {
    recipient: game.invitedUid, title: 'Nuevo reto en Continuum', body: `${alias || 'Un rival'} te invita a un duelo. Acéptalo desde tu perfil.`,
    en: { title: 'New challenge in Continuum', body: `${nameEn(alias) || 'Someone'} has invited you to a duel. Accept it in “Your duels”.` }
  };
}
function reminderMessage({ recipient, waiting }) {
  return {
    recipient, title: '¿Seguimos jugando?', body: waiting ? 'Tienes una invitación pendiente en Continuum.' : 'Tienes un turno pendiente en Continuum. Tu rival te espera.',
    en: { title: 'Ready to play?', body: waiting ? 'You have a pending invitation in Continuum.' : 'It’s your turn in Continuum. Your opponent is waiting.' }
  };
}
// El recordatorio de un duelo de `quickRooms` (Retos rápidos y Grandes colecciones): a quien le toca o a quien aún no ha
// aceptado el reto. En la sala no se apunta nada: sus reglas rechazarían la jugada siguiente si llevara un campo nuevo; se
// apunta aparte con `key`.
function quickReminder(room, now) {
  if (!room || room.config?.kind !== 'duel' || room.matchmaking === 'public' || !['turn', 'result', 'round-end'].includes(room.phase)) return null;
  const members = room.members || [], names = room.names || [], idle = now - millis(room.updatedAt), stage = stageOf(idle);
  if (!stage || idle >= EXPIRE_AFTER) return null;
  const key = `${room.revision}:${stage}`;
  if (members.length === 1 && room.invitedUid) return {
    recipient: room.invitedUid, invite: true, key, title: 'Tienes un reto esperando', body: `${names[0] || 'Un amigo'} te ha retado a un duelo. Acéptalo en «Tus duelos».`,
    en: { title: 'A challenge is waiting for you', body: `${nameEn(names[0]) || 'A friend'} has challenged you to a duel. Accept it in “Your duels”.` }
  };
  // Con plazas libres, el turno de quien aún no ha entrado figura a nombre de quien creó la sala: no hay a quién insistir.
  if (!members.includes(room.actor) || (members.length < room.capacity && room.actor === members[0])) return null;
  const other = members.length === 2 && room.capacity === 2 ? names[1 - members.indexOf(room.actor)] : null;
  return {
    recipient: room.actor, key, title: '¿Seguimos jugando?', body: other ? `${other} espera tu jugada en el duelo.` : 'Te están esperando en un duelo. Es tu turno.',
    en: { title: 'Ready to play?', body: other ? `${nameEn(other)} is waiting for you to make your move in the duel.` : 'Someone is waiting for you to play. It’s your turn in the duel.' }
  };
}
const rival = (game, uid) => (game.playersOrder || []).find(player => player && player !== uid) || null;
// Qué aviso lleva un cambio en un duelo por turnos: te toca, ha terminado (a quien no hizo la última jugada, con el
// resultado) o tu rival se ha rendido (a quien no se rindió).
function movementMessage(before, after) {
  if (before.status === 'playing' && after.status === 'finished') {
    const recipient = rival(after, before.turnUid);
    if (!recipient || !before.turnUid) return null;
    const mine = Number(after.scores?.[recipient]) || 0, theirs = Number(after.scores?.[before.turnUid]) || 0;
    const [result, resultEn] = mine > theirs ? ['¡Has ganado!', 'You won!']
      : mine < theirs ? ['Esta vez gana tu rival.', 'Your opponent won this time.'] : ['Habéis empatado.', 'It’s a draw.'];
    return {
      recipient, title: 'Duelo terminado', body: `Tu rival ha hecho su última jugada. ${result}`,
      en: { title: 'Duel over', body: `Your opponent has made their final move. ${resultEn}` }
    };
  }
  if (before.status === 'playing' && after.status === 'resigned') {
    const recipient = rival(after, after.closedBy);
    return recipient && after.closedBy ? {
      recipient, title: 'Tu rival se ha rendido', body: 'Has ganado el duelo en Continuum.',
      en: { title: 'Your opponent has resigned', body: 'You’ve won the duel in Continuum.' }
    } : null;
  }
  if (before.turnUid === after.turnUid || !after.turnUid || after.status !== 'playing') return null;
  // Lo acaban de aceptar: se avisa a quien lo creó, le toque o no (el turno suele ser de quien acepta, que ya está dentro).
  if (before.status === 'waiting') {
    const host = after.playersOrder?.[0];
    const mine = after.turnUid === host;
    return host ? {
      recipient: host, title: 'Han aceptado tu duelo', body: mine ? 'Tu rival ha aceptado el duelo. Te toca.' : 'Tu rival ha aceptado el duelo. Ahora le toca jugar.',
      en: { title: 'Challenge accepted', body: mine ? 'Your opponent has accepted the duel. It’s your turn.' : 'Your opponent has accepted the duel. It’s their turn.' }
    } : null;
  }
  return {
    recipient: after.turnUid, title: 'Tu turno en Continuum', body: 'Tu rival ha terminado su jugada. Te toca.',
    en: { title: 'Your turn in Continuum', body: 'Your opponent has made their move. It’s your turn.' }
  };
}
// Duelos por turnos guardados en `quickRooms` (Retos rápidos y Grandes colecciones, de 2 a 10 personas): la lista de
// avisos que lleva un cambio en la sala. Las salas en directo y las mesas públicas no avisan.
// - Reto dirigido: al empezar el duelo, a quien se reta (`invite`: index.js comprueba antes los bloqueos).
// - Alguien entra: a quien creó el duelo.
// - Te toca o se acabó un mazo: a quien pasa a actuar.
// - Fin: a todos menos a quien hizo la última jugada (al acabar, el turno vuelve siempre a quien creó la sala, aunque
//   fuera él quien terminó). Si alguien se rinde, a su rival.
function quickDuelMessages(before, after) {
  if (!before || !after || after.config?.kind !== 'duel' || after.matchmaking === 'public') return [];
  const members = after.members || [], previous = before.members || [], host = members[0];
  if (!before.config) {
    if (!after.invitedUid || members.includes(after.invitedUid) || after.phase === 'finished') return [];
    const name = after.names?.[0];
    return [{
      recipient: after.invitedUid, invite: true, title: 'Nuevo reto en Continuum', body: `${name || 'Un rival'} te reta a un duelo. Acéptalo en «Tus duelos».`,
      en: { title: 'New challenge in Continuum', body: `${nameEn(name) || 'Someone'} has challenged you to a duel. Accept it in “Your duels”.` }
    }];
  }
  if (after.phase === 'finished') {
    if (before.phase === 'finished' || after.declined) return [];
    const others = uid => members.filter(member => member !== uid);
    if (after.resigned) return others(after.resigned).map(recipient => ({
      recipient, title: 'Tu rival se ha rendido', body: 'Tu amigo se ha rendido en el duelo. Ganas tú.',
      en: { title: 'Your opponent has resigned', body: 'Your friend has resigned from the duel. You win!' }
    }));
    if (!members.includes(before.actor)) return [];
    return others(before.actor).map(recipient => ({
      recipient, title: 'Duelo terminado', body: 'Se ha jugado la última carta del duelo. Mira quién ha ganado.',
      en: { title: 'Duel over', body: 'The last card has been played. Check the final scores.' }
    }));
  }
  if (members.length > previous.length) {
    const name = after.names?.[members.length - 1], mine = after.actor === host && members.length === after.capacity;
    return [{
      recipient: host, title: 'Han aceptado tu duelo', body: `${name || 'Tu amigo'} ya está en el duelo.${mine ? ' Te toca.' : ''}`,
      en: { title: 'Challenge accepted', body: `${nameEn(name) || 'Your friend'} has joined the duel.${mine ? ' It’s your turn.' : ''}` }
    }];
  }
  if (after.actor === before.actor || !members.includes(after.actor)) return [];
  // Con plazas libres, el turno de quien aún no ha entrado figura a nombre de quien creó la sala: no se le dice «te toca».
  if (after.actor === host && members.length < after.capacity) return [{
    recipient: host, title: 'Novedades en tu duelo', body: 'Un amigo ha hecho su jugada. Entra a ver cómo va.',
    en: { title: 'Duel update', body: 'A friend has made a move. See how the duel is going.' }
  }];
  const roundEnd = after.phase === 'round-end';
  return [{
    recipient: after.actor, title: 'Te toca en Continuum', body: roundEnd ? 'Se ha acabado un mazo del duelo. Pasa al siguiente.' : 'Tu amigo ha hecho su jugada en el duelo. Es tu turno.',
    en: { title: 'Your turn in Continuum', body: roundEnd ? 'This deck is finished. Move on to the next one.' : 'Your friend has made a move in the duel. It’s your turn.' }
  }];
}
module.exports = { DAY, HOUR, REMIND_AFTER, REMINDER_GAP, AWAKE, EXPIRE_AFTER, awake, millis, lifecycle, invitationMessage, reminderMessage, movementMessage, quickDuelMessages, quickReminder };
