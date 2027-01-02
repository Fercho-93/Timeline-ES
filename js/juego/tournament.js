// El modo Competición: varios temas seguidos, cada uno con un mazo distinto.
(function () {
  'use strict';
  const CT = window.CONTINUUM;
  // Solo entran en la rotación los mazos a los que se tiene derecho: ver cartera.js.
  const modes = () => Object.keys(CT.MODES).filter(key => key !== 'mixed' && CT.Cartera.tiene(key));
  function create(rounds, cards) {
    const queue = CT.shuffle(modes()).slice(0, Math.max(1, Math.min(modes().length, Number(rounds) || modes().length)));
    return {queue, index:0, history:[], handSize:Math.max(1, Math.min(6, Number(cards) || 4))};
  }
  function handsOf(players) {
    const entries = Array.isArray(players) ? players.map(p=>[p.id,p.hand.length]) : Object.entries(players).map(([id,p])=>[id,p.hand.length]);
    return Object.fromEntries(entries);
  }
  // Ganar un tema suma un punto; quedarse con cartas resta su número menos uno. Quien acaba
  // sin cartas pero pierde la final numérica no suma ni resta: el tema lo gana otra persona.
  function roundDelta(handLength, won, capped) {
    if (won) return 1;
    if (capped && handLength >= 2) return -1;
    return handLength === 0 ? 0 : -(handLength - 1);
  }
  const ganaRonda = (round, id) => (round.winners || []).some(winner => String(winner) === String(id));
  function next(t, players, winners) {
    if (t.index + 1 >= t.queue.length) throw Error('La competición ha terminado.');
    return {...t, index:t.index+1, history:[...t.history,{mode:t.queue[t.index],winners:[...winners],hands:handsOf(players)}]};
  }
  // Los temas que aún no han llegado no dicen su mazo: cada uno se descubre en su cartel de
  // presentación, no antes.
  function journey(t) {
    return `<nav class="chapter-journey" aria-label="Recorrido de la competición"><ol>${t.queue.map((modeKey,index)=>{
      const state=index<t.index?' complete':index===t.index?' current':'';
      const label=index<t.index?'Completado':index===t.index?'Tema actual':'Pendiente';
      return `<li class="chapter-stop${state}"${index===t.index?' aria-current="step"':''}><span>${index<t.index?'✓':index+1}</span><small>Tema ${index+1}</small><b>${index>t.index?'Por descubrir':CT.escapeHtml(CT.mode(modeKey).name)}</b><i>${label}</i></li>`;
    }).join('')}</ol></nav>`;
  }
  // `terminada` marca el tema en curso como acabado aunque nadie la haya ganado.
  function board(t, players, winners = [], terminada = winners.length > 0) {
    const hands = terminada ? handsOf(players) : {};
    const history = [...t.history, ...(terminada ? [{winners,hands}] : [])];
    const rows = players.map(p=>({...p,points:history.reduce((sum,r)=>sum+(r.hands[p.id]!=null ? roundDelta(r.hands[p.id], ganaRonda(r, p.id), t.capped) : 0),0)})).sort((a,b)=>b.points-a.points);
    const finished = terminada && t.index+1 === t.queue.length;
    const leaders = rows.filter(p=>p.points === rows[0].points).map(p=>p.name);
    // «Sol y Mar» es un solo apodo. Conservar los límites si la lista es ambigua.
    const namesAttr = finished && leaders.length > 1 && leaders.some(name => /\sy\s/.test(name))
      ? ` data-i18n-names="${CT.escapeHtml(JSON.stringify(leaders))}"` : '';
    return `<section class="panel tournament-board">${journey(t)}<div class="tournament-score-head"><div><span>${finished?'Recorrido completado':`Tema ${t.index+1} de ${t.queue.length}`}</span><h2>${finished ? 'Resultado de la competición' : CT.escapeHtml(CT.mode(t.queue[t.index]).name)}</h2></div><small>${t.handSize} ${t.handSize===1?'carta':'cartas'} por persona</small></div><ol class="tournament-score">${rows.map((p,index)=>`<li><i>${index+1}</i><strong>${CT.escapeHtml(p.name)}</strong><span>${p.points} ${p.points===1?'punto':'puntos'}</span></li>`).join('')}</ol>${finished ? `<p class="tournament-verdict"><strong${namesAttr}>${leaders.map(CT.escapeHtml).join(' y ')} ${leaders.length===1?'gana':'empatan en'} la competición.</strong></p>` : `<p class="hint">${t.capped ? LIMITADOS : PUNTOS}</p>`}</section>`;
  }
  // Cómo se puntúa en grupo, con las mismas palabras en todas las pantallas que lo cuentan.
  const LIMITADOS = 'Ganar suma un punto. Con dos o más cartas en la mano pierdes un punto por tema como máximo.';
  const PUNTOS = 'Ganar un tema suma un punto. Quien lo acaba con cartas en la mano resta un punto por cada una, salvo la primera.';
  CT.Tournament = {modes,create,next,journey,board,PUNTOS,LIMITADOS};
})();
