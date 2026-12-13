// Cuándo se manda un recordatorio de duelo, cuándo caduca un duelo y qué texto lleva cada aviso.
const DAY = 86400000;
const millis = value => value?.toMillis?.() || (value?.seconds || 0) * 1000;
function lifecycle(game, now) {
  if (!['waiting', 'playing'].includes(game.status)) return null;
  const last = millis(game.updatedAt || game.createdAt);
  if (!last) return null;
  if (now - last >= 7 * DAY) return { type: 'expire' };
  const recipient = game.status === 'playing' ? game.turnUid : game.invitedUid;
  const turnKey = `${game.status}:${game.turnIndex}`;
  if (recipient && now - last >= 2 * DAY && game.remindedTurn !== turnKey) return { type: 'remind', recipient, turnKey };
  return null;
}
const rival = (game, uid) => (game.playersOrder || []).find(player => player && player !== uid) || null;
// Qué aviso lleva un cambio en un duelo por turnos: te toca, ha terminado (a quien no hizo la última jugada, con el
// resultado) o tu rival se ha rendido (a quien no se rindió).
function movementMessage(before, after) {
  if (before.status === 'playing' && after.status === 'finished') {
    const recipient = rival(after, before.turnUid);
    if (!recipient || !before.turnUid) return null;
    const mine = Number(after.scores?.[recipient]) || 0, theirs = Number(after.scores?.[before.turnUid]) || 0;
    const result = mine > theirs ? '¡Has ganado!' : mine < theirs ? 'Esta vez gana tu rival.' : 'Habéis empatado.';
    return { recipient, title: 'Duelo terminado', body: `Tu rival ha hecho su última jugada. ${result}` };
  }
  if (before.status === 'playing' && after.status === 'resigned') {
    const recipient = rival(after, after.closedBy);
    return recipient && after.closedBy ? { recipient, title: 'Tu rival se ha rendido', body: 'Has ganado el duelo en Continuum.' } : null;
  }
  if (before.turnUid === after.turnUid || !after.turnUid || after.status !== 'playing') return null;
  return { recipient: after.turnUid, title: 'Tu turno en Continuum', body: before.status === 'waiting' ? 'Tu rival ha aceptado el duelo. Puedes empezar.' : 'Tu rival ha terminado su jugada. Te toca.' };
}
// Duelo de Retos rápidos (sala de dos). Te toca o se acabó un mazo: a quien pasa a actuar. Al terminar, a quien no
// hizo la última jugada (al acabar, el turno vuelve siempre a quien creó la sala, aunque fuera él quien terminó). Si
// alguien se rinde, a su rival.
function quickDuelMessage(before, after) {
  if (!before || !after || after.config?.kind !== 'duel' || after.members?.length !== 2 || before.members?.length !== 2) return null;
  const other = uid => after.members.find(member => member !== uid) || null;
  if (after.phase === 'finished' && before.phase !== 'finished') {
    if (after.resigned) {
      const recipient = after.resigned !== before.resigned ? other(after.resigned) : null;
      return recipient ? { recipient, title: 'Tu rival se ha rendido', body: 'Tu amigo se ha rendido en el duelo de Retos rápidos. Ganas tú.' } : null;
    }
    if (after.declined) return null;
    const recipient = before.actor && after.members.includes(before.actor) ? other(before.actor) : null;
    return recipient ? { recipient, title: 'Duelo terminado', body: 'Tu amigo ha terminado el duelo de Retos rápidos. Mira quién ha ganado.' } : null;
  }
  if (after.actor === before.actor || !after.members.includes(after.actor) || after.phase === 'finished') return null;
  return after.phase === 'round-end'
    ? { recipient: after.actor, title: 'Te toca en Continuum', body: 'Se ha acabado un mazo del duelo de Retos rápidos. Pasa al siguiente.' }
    : { recipient: after.actor, title: 'Te toca en Continuum', body: 'Tu amigo ha hecho su jugada en el duelo de Retos rápidos. Es tu turno.' };
}
module.exports = { DAY, millis, lifecycle, movementMessage, quickDuelMessage };
