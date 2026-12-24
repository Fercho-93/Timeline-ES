// Las cartas en español son también el contrato de un duelo y forman parte de
// cada guardado. Este índice es de lectura y nunca se instala en CT.cards().
(() => {
  'use strict';
  const CT = window.CONTINUUM;
  const language = window.ContinuumLanguage;
  const clean = value => String(value).trim().replace(/\s+/g, ' ');
  const quote = value => value.replace(/[.*+?^\$\{\}()|[\]\\]/g, '\\$&');
  const translations = window.ContinuumEnglish;
  const cards = new Map(), phrases = new Map(), rules = [], prefixes = [], fragments = new Map();
  let fragmentPattern, ready = false;

  function setText(es, en, embed = false) {
    if (!es || !en) return;
    const source = clean(es);
    phrases.set(source, en);
    // También se conservan los títulos idénticos: «Juan Carlos I» tiene
    // prioridad sobre «Carlos I» al traducir una instrucción de colocación.
    if (embed && source.length >= 3) fragments.set(source, en);
  }

  function indexCard(card, title, detail, label, hidden) {
    const row = { source: card, title, detail, label, hidden };
    cards.set(String(card.id), row);
    setText(card.title, title, true);
    setText(card.detail, detail);
    if (card.label && label) {
      setText(card.label, label);
      setText(card.title + ' · ' + card.label, title + ' · ' + label);
    }
    if (hidden) {
      const masked = CT.Enciclopedia.description(card);
      if (masked !== card.detail) setText(masked, hidden);
    }
  }

  function prepare() {
    if (ready) return;
    ready = true;
    for (const [mode, deck] of Object.entries(translations.cards || {})) {
      for (const card of CT.cards(mode)) {
        const copy = deck[card.id];
        if (!copy) continue;
        const [title, detail, label, hidden] = copy;
        const masked = hidden || detail.replace(/[-−]?\d+(?:[.,]\d+)*(?:\s*[–—-]\s*\d+(?:[.,]\d+)*)?/g, '…');
        indexCard(card, title, detail, label, masked);
      }
    }
    for (const deck of CT.QuickCatalog.challenges) {
      const english = translations.quick?.[deck.id];
      if (!english) continue;
      for (const key of ['title','rule','context','asOf']) setText(deck[key], english[key], key !== 'asOf');
      setText(deck.rule + '.', english.rule + '.');
      for (const card of deck.cards) {
        const row = english.cards[card.id];
        if (!row) continue;
        const [title, label, curiosity, note] = row;
        const date = english.asOf ? ' Data as of ' + english.asOf + '.' : '';
        const detail = curiosity + ' ' + (note || english.context) + date;
        indexCard(card, title, detail, label);
        setText(card.curiosity, curiosity);
      }
    }
    for (const [key, value, context, priority] of translations.messages) {
      if (typeof key === 'string') setText(key, value);
      else if (priority === 'fallback') prefixes.push([key, value, context]);
      else rules.push([key, value, context]);
    }
    // «Gana te reta» es un reto de alguien llamado Gana. Sin apodos explícitos,
    // probar las frases completas antes de interpretar «Gana …» como resultado.
    rules.push(...prefixes);
    for (const {name} of [...Object.values(CT.MODES), ...Object.values(CT.ALL_BLOCKS)]) {
      if (phrases.has(name)) fragments.set(name, phrases.get(name));
    }
    // Los títulos pueden aparecer también dentro de una etiqueta para el lector
    // de pantalla. Se busca la frase más larga antes de aceptar un título corto.
    const options = [...fragments.keys()].sort((a,b) => b.length - a.length).map(quote);
    if (options.length) fragmentPattern = new RegExp('(^|[^\\p{L}\\p{N}])(' + options.join('|') + ')(?=$|[^\\p{L}\\p{N}])', 'gu');
  }

  // Los ID de las colecciones son únicos, incluso en Gran mezcla. Las cartas
  // rápidas llevan el nombre del reto en su ID. Los guardados antiguos sólo
  // pueden usar el texto actual si representan la misma revisión de la carta.
  function cardView(card) {
    if (language.current !== 'en' || !card) return null;
    prepare();
    const row = cards.get(String(card.id));
    if (!row) return null;
    const source = row.source;
    if (source !== card && (source.title !== card.title || source.detail !== card.detail ||
        (source.year ?? source.value) !== (card.year ?? card.value))) return null;
    return row;
  }

  const months = {enero:'January', febrero:'February', marzo:'March', abril:'April', mayo:'May', junio:'June', julio:'July', agosto:'August', septiembre:'September', octubre:'October', noviembre:'November', diciembre:'December'};
  const days = {lunes:'Monday', martes:'Tuesday', miércoles:'Wednesday', jueves:'Thursday', viernes:'Friday', sábado:'Saturday', domingo:'Sunday'};
  function dateText(s) {
    return s.replace(/\b(?:(lunes|martes|miércoles|jueves|viernes|sábado|domingo),? )?(\d{1,2}) de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)(?: de (\d{4}))?\b/gi,
      (_, day, date, month, year) => (day ? days[day.toLowerCase()] + ', ' : '') + date + ' ' + months[month.toLowerCase()] + (year ? ' ' + year : ''));
  }

  function embedded(s) {
    if (!fragmentPattern) return s;
    return s.replace(fragmentPattern, (_, sep, title) => sep + fragments.get(title));
  }
  function lookup(s, element) {
    const data = element?.dataset?.i18nNames;
    const aliases = data ? JSON.parse(data) : undefined;
    const fixed = phrases.get(s);
    // «Esperando a tu amigo» puede incluir un apodo idéntico al rótulo.
    // Sólo una plantilla de nombres explícitos puede sustituir una frase fija.
    if (fixed && !aliases?.length) return fixed;
    const number = language.numbers.display(s);
    if (number !== s) return number;
    if (/^\d+(?:[.,]\d+)*$/.test(s)) return language.numbers.number(s);
    if (/^[\d\s:./%+−–—-]+$/.test(s)) return s;
    if (aliases?.length) {
      const joined = clean(aliases.join(' y '));
      for (const [pattern, replacement] of prefixes) {
        if (s.match(pattern)?.[1] === joined) {
          return s.replace(pattern, replacement.bind(null, aliases));
        }
      }
    }
    for (const [pattern, replacement, context] of rules) {
      if (fixed && context !== 'names') continue;
      if (pattern.test(s)) {
        pattern.lastIndex = 0;
        // Los nombres pueden contener las mismas comas o conjunciones que
        // separan a dos jugadores. En esos casos la vista conserva la lista.
        if (context === 'names') {
          return s.replace(pattern, replacement.bind(null, aliases));
        }
        const translated = s.replace(pattern, replacement);
        // «Francia» puede ser una carta o el nombre de quien juega. Buscar títulos
        // o fechas sólo en las plantillas que los contienen. Si hay también un
        // nombre, la propia plantilla traduce sólo la parte del catálogo.
        // Una fecha puede formar parte del título (la canción «20 de abril»
        // o «Levantamiento del 2 de mayo»). Se traduce el título completo.
        if (context === 'catalog') return embedded(translated);
        if (context === 'date') return dateText(translated);
        return translated;
      }
    }
    if (fixed) return fixed;
    const parts = s.split(/( · | → | \| )/);
    if (parts.length > 1) return parts.map((part, i) => i % 2 ? part : lookup(part)).join('');
    const edge = s.match(/^(← |→ |✓ |✕ |✦ |↻ |[«“])?(.+?)( →| ←| ↗|[»”:])?$/);
    if (edge && (edge[1] || edge[3])) return (edge[1] || '') + lookup(edge[2]) + (edge[3] || '');
    return embedded(dateText(s));
  }

  // En las finales, «años» puede ser una fecha, una duración o una diferencia.
  // Sólo la fecha de la carta y las respuestas del eje temporal son años del calendario.
  function finalYear(s, element) {
    if (s === '¿Cuál es su cifra en años?') return 'What year was it?';
    if (s === 'Tu cifra secreta (años)') return 'Your secret guess (year)';
    const date = n => n.startsWith('-') ? n.slice(1) + ' BC' : n;
    const year = s.match(/^(Valor real: )?(-?[\d.]+) años$/);
    if (year && (year[1] || element.matches('.final-results td:first-of-type'))) {
      return (year[1] ? 'Actual year: ' : '') + date(year[2].replaceAll('.', ''));
    }
    // Los duelos de colección muestran la respuesta dentro del resumen.
    const result = s.match(/^Ganó la final con la cifra más cercana \(valor real: (-?[\d.]+) años\)\.$/);
    if (result) return 'The closest guess won the tie-break. The actual year was ' + date(result[1].replaceAll('.', '')) + '.';
    const guess = s.match(/^(· \d+ cartas? · \d+ aciertos?) · final: (-?[\d.]+) años$/);
    if (guess) return lookup(guess[1]) + ' · tie-break guess ' + date(guess[2].replaceAll('.', ''));
  }

  function t(value, element) {
    if (language.current !== 'en' || typeof value !== 'string' || !value.trim()) return value;
    prepare();
    const s = clean(value);
    let translated;
    if (element) {
      if (s.includes('años') && element.closest('[data-final-year]')) translated = finalYear(s, element);
      // Si hay apodo, la cabecera del duelo incluye «, contra …». Sólo sin
      // ese sufijo se utiliza aquí «tu rival» como rótulo de reserva.
      if (s === 'Turno de tu rival' && element.matches('.turn-duel-shell > h1')) translated = 'Your opponent’s turn';
      // La primera fila es siempre el rival, incluso si su apodo es «Tú».
      if (s.includes(': ') && element.matches('.duel-grid > div:first-child > .duel-row')) {
        const score = s.match(/^(.+): (aciertos en )?(\d+) de (\d+)$/);
        if (score) {
          const name = score[1] === 'quien te retaba' ? 'Your challenger' : playerName(score[1]);
          translated = name + ': ' + score[3] + ' of ' + score[4] + (score[2] ? ' correct' : '');
        }
      }
      // «Libre» también es el título de una canción de Nino Bravo.
      if (s === 'Libre' && element.matches('.table-seat.empty small')) translated = 'Available';
      if (s === 'Desbloquear' && element.matches('[data-bloqueo-desbloquear]')) translated = 'Unlock';
      if (s === 'Llevas') translated = element.querySelector('#public-elapsed') ? 'You’ve spent' : 'You have';
      if (element.parentElement?.classList.contains('cal-legend')) {
        if (s === 'Menos') translated = 'Fewer';
        if (s === 'Más aciertos') translated = 'More correct answers';
      }
      if (s === 'cartas' && (
        (element.matches('.score em small') && element.parentElement.querySelector('strong')?.textContent === '1') ||
        (element.matches('.ranking-medallion > strong + span') && element.previousElementSibling.textContent === '1') ||
        (element.matches('.ranking-personal span') && element.querySelector('b')?.textContent === '1')
      )) translated = 'card';
      if (/^vueltas$/i.test(s) && element.matches('.final-stat small') && element.parentElement.querySelector('b')?.textContent === '1') translated = s === 'Vueltas' ? 'Round' : 'round';
      if (element.parentElement?.classList.contains('cal-weekdays')) {
        translated = { D:'S', L:'M', M:'T', X:'W', J:'T', V:'F', S:'S' }[s];
      }
      const id = element.closest('[data-enc-card],[data-id],[data-result-card]')?.dataset;
      const row = id && cards.get(id.encCard || id.id || id.resultCard);
      if (row) {
        if (s === clean(row.source.title)) translated = row.title;
        else if (row.hidden && element.matches('.enc-card .card-content p:not(.enc-source)')) translated = row.hidden;
        else if (s === clean(row.source.detail)) translated = row.detail;
        else if (row.source.label && s === clean(row.source.label)) translated = row.label;
      }
    }
    translated ||= lookup(s, element);
    if (translated === s) return value;
    return value.slice(0, value.length - value.trimStart().length) + translated + value.slice(value.trimEnd().length);
  }

  // Los nombres de invitado se traducen también al compartir. Un apodo real
  // puede coincidir con una carta, un país o el título de un mazo.
  const playerName = name => /^(?:Explorador|Jugador \d+)$/.test(name) ? t(name) : name;
  // Los enlaces de grupo antiguos dan el nombre «Jugador» a la plaza anónima.
  const groupName = name => name === 'Jugador' ? t(name) : playerName(name);
  function playerList(aliases, display = playerName) {
    const names = aliases.map(display);
    return names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0];
  }
  Object.assign(language, { t, cardView, playerName, groupName, playerList });
})();
