// El álbum deja explorar las explicaciones sin mostrar los valores de juego.
// Las ilustraciones se desbloquean exclusivamente con aciertos propios. Es solo lectura y
// solo lógica pura de filtrado — la pantalla que la usa vive en app.js, igual que
// `ghost.js` da la aritmética de los poderes y deja la pantalla a quien la pide.
(function () {
  "use strict";

  const CT = window.CONTINUUM;

  // Los retos conservan sus identificadores de texto y los mazos de colecciones sus
  // números. Se combinan solo al leer el álbum, sin migrar ni alterar ningún guardado.
  const quickDecks = new Map((CT.QuickCatalog?.challenges || []).map(deck => ["quick:" + deck.id, deck]));
  const quickDeck = key => quickDecks.get(key);
  const deckName = key => quickDeck(key)?.title || CT.mode(key).name;
  const deckCards = key => quickDeck(key)?.cards || CT.cards(key);
  const hasArt = (key, card) => !!(quickDeck(key) ? card.image : CT.cardArt(key, card));
  const artwork = (key, card) => quickDeck(key)
    ? `<img class="animal-card-art" src="${CT.escapeHtml(card.image)}" alt="" width="512" height="768" decoding="async" loading="lazy">`
    : CT.animalArt(key, card);

  function albumBlocks(family = "all") {
    const blocks = family === "quick" ? [] : Object.values(CT.BLOCKS).map(block => ({
      ...block, games: block.games.filter(key => key !== "mixed" && CT.Cartera.tiene(key))
    })).filter(block => block.games.length);
    if (family !== "collections" && quickDecks.size) {
      blocks.push({ key: "quick", name: "Retos rápidos", games: [...quickDecks.keys()] });
    }
    return blocks;
  }

  // Los denominadores son siempre los del catálogo disponible, sin filtrar ni
  // volver a ordenar las cartas en cada pulsación del buscador.
  function albumProgress(family = "all", discovered = seen()) {
    const blocks = albumBlocks(family);
    const out = { seen: 0, total: 0, cards: 0, decks: 0, topics: blocks.length };
    for (const block of blocks) for (const key of block.games) {
      const current = seenProgress(key, discovered);
      out.seen += current.seen;
      out.total += current.total;
      out.cards += deckCards(key).length;
      out.decks++;
    }
    return out;
  }

  // Comparación sin tildes ni mayúsculas: quien busca «cordoba» debe encontrar «Córdoba».
  function normalize(text) {
    return String(text).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  // Las bandas de una modalidad son las suyas propias si las declara, o si no las de su
  // eje — el mismo criterio que ya usa `eraForCard` en modes.js.
  function bands(modeKey) {
    const mode = CT.mode(modeKey);
    return mode.bands || CT.axis(modeKey).bands;
  }

  function matches(modeKey, card, query, descubiertas) {
    if (!query) return true;
    const copy = window.ContinuumLanguage?.cardView?.(card);
    // Los retos pueden dar la respuesta en la curiosidad. Antes de descubrirla
    // solo se busca por el título, igual que en su cuaderno.
    const title = copy?.title || card.title;
    const quick = quickDeck(modeKey);
    if (quick && !descubiertas.has(card.id)) return normalize(title).includes(query);
    const detail = quick ? (copy?.detail || card.detail) : (copy?.hidden || description(card));
    return normalize(`${title} ${detail} ${card.source || ""}`).includes(query);
  }

  // `lock` reparte por lámina: «seen» son las desbloqueadas y «locked» las que faltan. Una
  // carta sin ilustración no es ni una cosa ni la otra, así que solo sale en «all»; los
  // mazos que no tienen ninguna tampoco enseñan el filtro, y no hay dónde perderse.
  function filterCards(modeKey, { query = "", band = "all", lock = "all", descubiertas = null } = {}) {
    const q = normalize(query.trim());
    const vistas = descubiertas || (lock !== "all" || (q && quickDeck(modeKey)) ? seen() : null);
    return deckCards(modeKey)
      .filter(card => band === "all" || CT.eraForCard(modeKey, card).key === band)
      .filter(card => lock === "all" || (hasArt(modeKey, card) && vistas.has(card.id) === (lock === "seen")))
      .filter(card => matches(modeKey, card, q, vistas))
      .slice()
      .sort((a, b) => {
        const lang = window.ContinuumLanguage;
        return lang?.current === 'en'
          ? (lang.cardView(a)?.title || a.title).localeCompare(lang.cardView(b)?.title || b.title, 'en')
          : a.title.localeCompare(b.title, "es");
      });
  }

  // Qué cartas tienen la lámina a la vista. Se pide una vez por pantalla y se pasa a cada
  // tarjeta, en vez de consultarlo carta a carta: la enciclopedia pinta cientos de golpe.
  function seen(profile = CT.Progreso?.read?.()) {
    return new Set([...(profile?.mastered || []), ...(profile?.quickMastered || [])]);
  }

  // El candado del sello. Va dibujado y no como emoji: se ve igual en los dos temas, toma
  // el color de la tinta y no depende de la fuente de cada móvil.
  // Cuántas cartas se pintan de golpe en el catálogo antes de dejar los mazos plegados.
  const MAX_ABIERTAS = 120;

  const CANDADO = `<svg class="enc-candado" viewBox="0 0 24 24" width="46" height="46" aria-hidden="true" focusable="false">
    <path d="M7.4 10.5V7.6a4.6 4.6 0 0 1 9.2 0v2.9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>
    <rect x="4.3" y="10.3" width="15.4" height="11.2" rx="2.4" fill="currentColor"/>
    <circle cx="12" cy="15" r="1.6" fill="var(--enc-sello-hueco)"/>
    <path d="M12 15.9v2.4" stroke="var(--enc-sello-hueco)" stroke-width="1.7" stroke-linecap="round"/>
  </svg>`;

  // Conserva la explicación, pero oculta cifras también cuando están dentro del texto.
  function description(card) {
    return String(card.detail || "")
      .replace(/[-−]?\d+(?:[.,]\d+)*(?:\s*[–—-]\s*\d+(?:[.,]\d+)*)?/g, "…")
      .replace(/\b(?:un[oa]?|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce|trece|catorce|quince|dieciséis|diecisiete|dieciocho|diecinueve|veinte|treinta|cuarenta|cincuenta|sesenta|setenta|ochenta|noventa|cien|ciento|mil)(?:\s+y\s+\w+)?\s+(?=años?\b|meses?\b|semanas?\b|días?\b|horas?\b|minutos?\b|segundos?\b|millones?\b|kilómetros?\b|metros?\b|kilogramos?\b|gramos?\b|toneladas?\b)/gi, "… ");
  }

  function cardMarkup(modeKey, card, { highlight = false, descubiertas = null, interactive = true } = {}) {
    const quick = quickDeck(modeKey);
    // `cardArt` solo dice si hay lámina; el `<img>` se monta únicamente si se va a ver.
    // Una carta bloqueada no descarga su ilustración ni la difumina: un mazo entero por
    // descubrir son cuarenta imágenes que el móvil se ahorra bajar y componer, que es
    // justo lo que dejaba la enciclopedia pesada al abrirla.
    const tieneLamina = hasArt(modeKey, card);
    const velada = tieneLamina && !(descubiertas || seen()).has(card.id);
    // Solo el candado: en una tarjeta estrecha, el rótulo se partía en dos líneas y el
    // sello acababa pareciendo un aviso de error. Lo que dice el candado sin decirlo va
    // igualmente para quien no lo ve, en el texto que solo leen los lectores de pantalla.
    const visual = velada
      ? `<span class="enc-sello">${CANDADO}<span class="solo-lectores">Lámina por descubrir (bloqueada). Acierta esta carta para verla.</span></span>`
      : tieneLamina ? artwork(modeKey, card) : `<span aria-hidden="true">✦</span>`;
    // La carta de la enciclopedia ya se abre en un formato grande. No anidamos
    // una segunda acción de zoom dentro de ella: así la ilustración aparece una
    // sola vez y la explicación queda inmediatamente debajo/al lado.
    const visualFinal = visual;
    const art = tieneLamina;
    const fuente = card.source && (!quick || !velada)
      ? `<p class="enc-source"><a href="${CT.escapeHtml(card.source)}" target="_blank" rel="noopener noreferrer">Fuente <span aria-hidden="true">↗</span><span class="solo-lectores"> (se abre en una pestaña nueva)</span></a></p>`
      : "";
    const body = quick
      ? (velada ? quick.rule : card.detail)
      : description(card);
    const action = interactive ? ` data-action="enc-card" data-mode="${modeKey}" data-id="${card.id}" tabindex="0" role="button" aria-label="Abrir carta ${CT.escapeHtml(card.title)}"` : "";
    return `<article class="timeline-card enc-card${art ? " enc-card-illustrated" : ""}${velada ? " enc-card-velada" : ""}${highlight ? " enc-card-highlight" : ""}" data-enc-card="${card.id}"${action}><div class="card-visual">${visualFinal}</div><div class="card-content">${quick ? "" : CT.categoryBadge(modeKey, card)}<h3>${CT.escapeHtml(card.title)}</h3><p>${CT.escapeHtml(body)}</p>${fuente}</div></article>`;
  }

  // En el catálogo, cada mazo desplegado es una cuadrícula de láminas pequeñas: solo el
  // dibujo (o el candado). El título y la explicación salen al tocarla, en la carta grande.
  function tileMarkup(modeKey, card, descubiertas) {
    const tieneLamina = hasArt(modeKey, card);
    const velada = tieneLamina && !descubiertas.has(card.id);
    const estado = velada ? " (lámina por descubrir)" : "";
    // Una carta sin lámina no tiene dibujo que enseñar: lleva su título para no ser un hueco.
    const visual = velada ? `<span class="enc-sello">${CANDADO}</span>`
      : tieneLamina ? artwork(modeKey, card) : `<b class="enc-tile-title">${CT.escapeHtml(card.title)}</b>`;
    return `<button type="button" data-enc-card="${card.id}" class="enc-tile${velada ? " enc-tile-velada" : ""}${tieneLamina ? "" : " enc-tile-text"}" data-action="enc-card" data-mode="${modeKey}" data-id="${card.id}" aria-label="Abrir carta ${CT.escapeHtml(card.title)}${estado}">${visual}</button>`;
  }

  function resultsMarkup(modeKey, cards, { highlight = null, descubiertas = null, compact = false } = {}) {
    if (!cards.length) return `<p class="enc-empty">Ninguna carta coincide con la búsqueda.</p>`;
    const name = deckName(modeKey);
    descubiertas = descubiertas || seen();
    if (compact) return `${playMarkup(modeKey)}<div class="enc-tiles" role="group" aria-label="Cartas de ${CT.escapeHtml(name)}">${cards.map(card => tileMarkup(modeKey, card, descubiertas)).join("")}</div>`;
    return `<div class="review-grid enc-grid" role="group" aria-label="Cartas de ${CT.escapeHtml(name)}">${cards.map(card => cardMarkup(modeKey, card, { highlight: highlight === card.id, descubiertas })).join("")}</div>`;
  }

  // Cuántas cartas de un mazo están ya descubiertas. Solo cuentan las que tienen lámina:
  // las demás no esconden nada, y meterlas en el recuento haría creer que faltan cartas
  // por descubrir en un mazo que ya está entero a la vista.
  function seenProgress(modeKey, descubiertas = seen()) {
    // Se cuentan con `cardArt`, que devuelve el nombre de la lámina: `animalArt` montaría
    // el `<img>` entero de cada carta solo para contarla, y el catálogo son casi mil.
    if (!quickDeck(modeKey) && !CT.has(modeKey)) return { total: 0, seen: 0 };
    const conLamina = deckCards(modeKey).filter(card => hasArt(modeKey, card));
    return { total: conLamina.length, seen: conLamina.filter(card => descubiertas.has(card.id)).length };
  }

  // «· 12 de 40 láminas», o nada en un mazo sin ilustraciones.
  function laminaResumen(modeKey, descubiertas) {
    const { total, seen: vistas } = seenProgress(modeKey, descubiertas);
    return total ? ` · ${vistas} de ${total} láminas` : "";
  }

  // Gran mezcla reutiliza cartas de otros mazos: el catálogo las muestra una sola
  // vez, dentro de su temática original.
  function catalogGroups(query = "", { lock = "all", descubiertas = null, family = "all" } = {}) {
    // Las ya colocadas en su temática, para no repetirlas cuando otra las reutilice.
    const puestas = new Set();
    // Y una sola lectura de las descubiertas para todo el catálogo.
    const vistas = descubiertas || (lock !== "all" || query.trim() ? seen() : null);
    // Un mazo cerrado no enseña sus cartas: las cartas son justo lo que se vendería, y
    // un álbum que las enseña todas gratis deja la compra sin sentido. Que exista ya se
    // ve en la portada, con su candado. Esto no toca el progreso de nadie: lo que se
    // descubrió sigue descubierto, solo deja de poder consultarse.
    return albumBlocks(family).map(block => ({
      ...block,
      decks: block.games.map(key => ({
        key, name: deckName(key),
        cards: filterCards(key, { query, lock, descubiertas: vistas }).filter(card => {
          if (puestas.has(card.id)) return false;
          puestas.add(card.id);
          return true;
        })
      })).filter(deck => deck.cards.length)
    })).filter(block => block.decks.length);
  }

  // Los perfiles antiguos guardan el orden dentro de cada familia, pero no una
  // fecha compartida. Los últimos descubrimientos se muestran por separado.
  function recentDiscoveries(limit = 6, family = "collections", discovered = seen()) {
    const origin = new Map();
    for (const block of albumBlocks(family)) for (const modeKey of block.games) {
      for (const card of deckCards(modeKey)) {
        if (discovered.has(card.id) && hasArt(modeKey, card)) origin.set(card.id, { modeKey, card });
      }
    }
    return [...discovered].reverse().map(id => origin.get(id)).filter(Boolean).slice(0, limit);
  }

  function recentMarkup(limit = 6, family = "all") {
    const discovered = seen();
    const rows = [["collections", "Grandes colecciones"], ["quick", "Retos rápidos"]]
      .filter(([key]) => family === "all" || key === family)
      .map(([key, name]) => ({ name, latest: recentDiscoveries(limit, key, discovered) }))
      .filter(row => row.latest.length);
    const n = rows.reduce((count, row) => count + row.latest.length, 0);
    return `<section class="enc-recent" aria-labelledby="enc-recent-title"><div class="enc-album-heading"><div><span>Recién incorporadas</span><h2 id="enc-recent-title">Últimos descubrimientos</h2></div><small>${n ? `${n} ${n === 1 ? "lámina" : "láminas"}` : "Todavía ninguna"}</small></div>${n
      ? rows.map(({ name, latest }) => `<h3 class="enc-family-title">${name}</h3><div class="enc-recent-strip">${latest.map(({modeKey, card}) => `<article class="enc-recent-card" data-action="enc-card" data-mode="${modeKey}" data-id="${card.id}" tabindex="0" role="button" aria-label="Abrir carta ${CT.escapeHtml(card.title)}"><div class="enc-recent-art">${artwork(modeKey, card)}</div><div><small>${CT.escapeHtml(deckName(modeKey))}</small><b>${CT.escapeHtml(card.title)}</b></div></article>`).join("")}</div>`).join("")
      : `<div class="enc-recent-empty"><span aria-hidden="true">✦</span><p>Acierta una carta con ilustración para colocar tu primera lámina.</p></div>`}</section>`;
  }

  function playMarkup(key) {
    const quick = quickDeck(key);
    if (quick) {
      const n = CT.Quick?.daysUntil?.(quick.id);
      if (n !== 0) {
        return `<p class="hint enc-next-day">${n === 1 ? "Vuelve mañana" : n ? `Vuelve en ${n} días` : "Fuera de la rotación de hoy."}</p>`;
      }
    }
    return `<button type="button" class="btn btn-secondary btn-block enc-play" data-action="enc-play" data-mode="${key}">Jugar este mazo</button>`;
  }

  // El sello de cada cuaderno lleva su número en romanos, grabado como en un libro antiguo.
  const ROMANOS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
  const COVER = { history:"hero-history", entertainment:"hero-entertainment", science:"hero-science", nature:"hero-nature", globe:"hero-geography", mixed:"hero-mixed" };
  // Cada mazo con su propia portada: la lámina de su primera carta ilustrada, la misma que
  // lo representa en la lista de colecciones. Solo un mazo sin láminas toma la portada de
  // su colección, con un encuadre distinto para no repetir la de al lado.
  function deckCover(block, deck, index) {
    const ilustrada = deckCards(deck.key).find(card => hasArt(deck.key, card));
    if (ilustrada) return `<span class="enc-deck-cover" aria-hidden="true">${artwork(deck.key, ilustrada)}</span>`;
    const file = COVER[block.art] || COVER.history;
    return `<span class="enc-deck-cover" style="--cover-position:${18 + (index % 4) * 21}%" aria-hidden="true"><img src="assets/${file}-400.webp" alt="" width="400" height="560" loading="lazy" decoding="async"></span>`;
  }

  function catalogMarkup(query = "", { lock = "all", family = "all", groups = null } = {}) {
    // Una sola lectura de las descubiertas para todo el catálogo.
    const descubiertas = seen();
    groups ||= catalogGroups(query, { lock, family, descubiertas });
    if (!groups.length) {
      return `<p class="enc-empty">${query.trim() ? "Ninguna carta coincide con la búsqueda." : lock === "locked" ? "No queda ninguna lámina por descubrir." : lock === "seen" ? "Todavía no has descubierto ninguna lámina." : "Ninguna carta coincide con la búsqueda."}</p>`;
    }
    // Con una búsqueda o un filtro puesto, los mazos se abren solos: si no, lo único que
    // se vería es una lista de nombres. Pero solo mientras quepan: «bloqueadas» sobre el
    // catálogo entero son casi mil cartas, y pintarlas de una vez cuesta más de un
    // segundo en un móvil modesto. Pasado el tope se enseñan los mazos con su recuento,
    // que es la misma respuesta —cuántas faltan y dónde— sin la espera.
    const encontradas = groups.reduce((suma, block) => suma + block.decks.reduce((n, deck) => n + deck.cards.length, 0), 0);
    const searching = (!!query.trim() || lock !== "all") && encontradas <= MAX_ABIERTAS;
    const plegados = !searching && (query.trim() || lock !== "all")
      ? `<p class="hint">${encontradas} cartas: son muchas para abrirlas de golpe. Despliega el mazo que quieras ver.</p>`
      : "";
    return plegados + groups.map((block, blockIndex) => `<section class="enc-topic" aria-labelledby="enc-topic-${block.key}">
      <div class="enc-topic-divider"><span class="enc-topic-seal" aria-hidden="true">${ROMANOS[blockIndex] || blockIndex + 1}</span><div class="enc-topic-copy"><span class="enc-topic-eyebrow">Cuaderno ${String(blockIndex + 1).padStart(2, "0")}</span><h2 id="enc-topic-${block.key}">${CT.escapeHtml(block.name)}</h2></div></div>
      ${block.decks.map((deck, deckIndex) => `<details class="enc-deck" data-enc-deck="${deck.key}"${searching ? ' open data-loaded="true"' : ''}>
        <summary>${deckCover(block, deck, deckIndex)}<span class="enc-deck-copy"><b>${CT.escapeHtml(deck.name)}</b><small>${deck.cards.length} ${deck.cards.length === 1 ? "carta" : "cartas"}${laminaResumen(deck.key, descubiertas)}</small></span><i class="enc-deck-chevron" aria-hidden="true">⌄</i></summary>
        <div class="enc-deck-cards">${searching ? resultsMarkup(deck.key, deck.cards, { descubiertas, compact: true }) : ''}</div>
      </details>`).join('')}
    </section>`).join('');
  }

  CT.Enciclopedia = { seen, quickDeck, deckCards, deckName, albumBlocks, albumProgress, playMarkup, bands, filterCards, cardMarkup, resultsMarkup, catalogGroups, catalogMarkup, seenProgress, recentDiscoveries, recentMarkup, description };
})();
