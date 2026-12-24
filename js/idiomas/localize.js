// Los motores local, Wi-Fi y online reemplazan secciones enteras y actualizan
// otras (reloj, avisos, tutorial) en el sitio. Sólo se localizan los nodos
// nuevos o modificados, antes del siguiente pintado. Se conservan los nodos,
// los listeners y los valores originales para volver al español sin recargar.
(() => {
  'use strict';
  const language = window.ContinuumLanguage;
  const originals = new WeakMap();
  const labels = ['aria-label', 'aria-description', 'aria-valuetext', 'title', 'alt', 'placeholder', 'label'];
  const skip = 'script,style,noscript,code,pre,[translate="no"],[contenteditable="true"]';
  const defaultName = /^(?:Jugador(?: \d+)?|Explorador|Rival por invitar|Rival pendiente|Tu rival|Tú|Sin nombre|tu amigo|tus amigos)$/;
  // En estos rótulos siempre se muestra el apodo. Si coincide con «Tú»
  // sigue siendo un nombre, no una referencia a quien usa el móvil.
  const profileName = [
    '.ranking-name', '.ranking-medallion > b', '#person-title', '.blocked-row > span', '.pulse-gift > b:first-of-type',
    '.starter-winner-banner h2', '.account-alias',
    '.public-seat:not(.is-empty) .public-seat-copy > b', '.quick-score[data-i18n-names] .quick-score-copy > b',
    '#starter-dialog-title strong', '.recent-player-name', '.pulse-target b', '.pulse-banner b',
    '.seat-name', '.manage-player b', '.manage-player-copy strong:not([data-i18n-pending])',
    '.turn-duel-rival b:not([data-i18n-names])', '.final-results tbody th', '.player-name', '.tournament-score > li > strong',
    '.pulse-duel-row b', '#local-name-host + p.hint b', '.duel-standings-who > b:not([data-i18n-names])',
    '.starter-result strong', '.turn-change-card p strong', '.table-seat.occupied:not(.is-you) > strong',
    'ul.quick-group-ranking li > b', '.pulse-outcome b:nth-of-type(-n+2)'
  ].join(',');
  const legal = /^(?:(?:https:\/\/continuumjuego\.es\/)|\.\/)?(privacidad|terminos|aviso-legal|soporte|borrar-cuenta|licencias)\.html(?=[#?]|$)/;

  // Una copia que se va a insertar otra vez (Atlas, detalle, animaciones)
  // debe partir del original. Así «1.800 km» sólo cambia de separador una vez.
  function originalText(node) {
    if (!node || language.current !== 'en') return node?.textContent;
    if (node.nodeType === 3) {
      const saved = originals.get(node)?.get('');
      return saved?.shown === node.data ? saved.original : node.data;
    }
    return Array.from(node.childNodes, originalText).join('');
  }
  function originalClone(node) {
    const copy = node.cloneNode(true);
    function restore(source, target) {
      for (const [attribute, { shown, original }] of originals.get(source) || []) {
        if (!attribute && source.data === shown) target.data = original;
        if (attribute && source.getAttribute(attribute) === shown) target.setAttribute(attribute, original);
      }
      let child = source.firstChild, cloned = target.firstChild;
      while (child && cloned) {
        restore(child, cloned);
        child = child.nextSibling;
        cloned = cloned.nextSibling;
      }
    }
    restore(node, copy);
    return copy;
  }
  Object.assign(language, { originalText, originalClone });

  // Los nombres automáticos se presentan en el idioma elegido, pero su valor
  // original identifica al mismo jugador y conserva su avatar y su historial.
  const defaults = new WeakMap();
  language.playerValue = input => {
    const saved = defaults.get(input);
    return saved?.shown === input.value ? saved.original : input.value;
  };
  function showPlayer(input) {
    const value = language.playerValue(input);
    if (!/^(?:Jugador \d+|Explorador)$/.test(value) || value !== input.defaultValue ||
        value === window.CONTINUUM.Identidad?.nombre()) return;
    const shown = language.playerName(value);
    if (shown !== value) defaults.set(input, { original: value, shown });
    else defaults.delete(input);
    if (input.value !== shown) input.value = shown;
  }

  function update(node, attribute = '') {
    const element = attribute ? node : node.parentElement;
    if (!element || element.closest(skip) || (!attribute && element.tagName === 'TEXTAREA')) return;
    const value = attribute ? node.getAttribute(attribute) : node.data;
    const saved = originals.get(node);
    if (!value) {
      saved?.delete(attribute);
      return;
    }
    const last = saved?.get(attribute);
    const original = last?.shown === value ? last.original : value;
    let shown = original;
    if (language.current === 'en') {
      if (last?.shown === value) return;
      if (attribute === 'href') {
        if (legal.test(original)) shown = original.replace('.html', '.en.html');
      } else if (!attribute && element.hasAttribute('data-i18n-player')) {
        shown = language.playerName(original);
      } else if (!attribute && element.tagName === 'B' && element.parentElement?.classList.contains('turn-duel-entry-copy')) {
        // Una lista puede mezclar plazas automáticas y apodos como «Francia».
        // No pasar la lista completa por el traductor de títulos de carta.
        const score = originalText(element.parentElement.querySelector('.turn-duel-entry-score'));
        const named = element.closest('.turn-duel-row-retado,.turn-duel-row-su-turno');
        shown = element.hasAttribute('data-i18n-pending') ? language.t('Tu amigo') :
          original.split(', ').map(name => named || score?.includes(' · ' + name + ' ')
          ? language.playerName(name)
          : name !== 'Tú' && defaultName.test(name.trim()) ? language.t(name) : name).join(', ');
      } else {
        if (!original.trim()) return;
        if (!attribute && element.matches('.duel-grid > div:first-child > b')) {
          shown = original === 'quien te retaba' ? 'Your challenger' : language.playerName(original);
        } else if (!attribute && element.tagName === 'P' && element.querySelector('[data-action="unblock-duel-rival"]')) {
          shown = original.replace(original.trim(), () => language.playerName(original.trim()));
        } else if (!attribute && element.id === 'person-title' && original === 'esta persona' && !element.hasAttribute('data-i18n-names')) shown = 'This player';
        else if (!attribute && element.matches('.duel-group-ranking li:not(.is-you) > b,ol.quick-group-ranking li:not(.is-you) > b')) shown = language.groupName(original);
        else if (!attribute && (element.matches(profileName) ||
            (element.matches('.score-copy > b,.starter-order-name') && !/ · (?:tú|desconectado)$/.test(original)) ||
            (element.matches('.pass-card h2') && node.previousSibling?.nodeName === 'BR') ||
            (element.matches('.public-answered > b') && !element.previousSibling && !original.endsWith(' (tú)')))) {
          shown = original.replace(original.trim(), () => language.playerName(original.trim()));
        }
        else if (!attribute && original === 'Tú' && element.matches('.turn-name')) shown = original;
        else if (!attribute && !defaultName.test(original.trim()) && (
            element.matches('.duel-grid > div > b,.quick-score-copy > b') ||
            (element.matches('.turn-name') && !/^(?:Tu turno|Turno de .+|\d+ aciertos?)$/.test(original)))) return;
        else shown = language.t(original, element);
      }
    }
    if (attribute === 'aria-label') node.toggleAttribute('data-back-link', language.current === 'en' && original.startsWith('Volver'));
    if (shown !== original) {
      if (!saved) originals.set(node, new Map());
      originals.get(node).set(attribute, { original, shown });
    } else saved?.delete(attribute);
    if (shown === value) return;
    if (attribute) node.setAttribute(attribute, shown);
    else node.data = shown;
  }

  function visit(node) {
    if (node.nodeType === 3) update(node);
    if (node.nodeType !== 1 || node.matches(skip)) return;
    if (node.matches('#players input,[data-quick-name],#duel-name[readonly],#quick-profile-name[readonly]')) showPlayer(node);
    for (const attr of labels) if (node.hasAttribute(attr)) update(node, attr);
    if (node.matches('a[href]')) update(node, 'href');
    for (let child = node.firstChild; child; child = child.nextSibling) visit(child);
  }

  const observer = new MutationObserver(records => {
    if (!window.document) return;
    for (const record of records) {
      if (record.type === 'childList') {
        for (const node of record.addedNodes) if (node.isConnected) visit(node);
      } else if (record.target.isConnected) update(record.target, record.attributeName || '');
    }
  });
  function apply() {
    observer.disconnect();
    const en = language.current === 'en';
    const meta = document.querySelector('meta[name="description"]');
    if (meta) meta.content = language.t('Juego de ordenar: historia, naturaleza y geografía');
    const manifest = document.querySelector('link[rel="manifest"]');
    if (manifest) manifest.href = en ? 'manifest.en.webmanifest' : 'manifest.webmanifest';
    visit(document.body);
    for (const button of document.querySelectorAll('[data-language]')) {
      button.setAttribute('aria-pressed', String(button.dataset.language === language.current));
    }
    if (en) observer.observe(document.body, {
      childList: true, subtree: true, characterData: true,
      attributes: true, attributeFilter: [...labels, 'href']
    });
  }

  language.picker = () => '<div class="language-picker" role="group" aria-label="Idioma / Language" translate="no">' +
    [['es','Español'], ['en','English']].map(([key, name]) =>
      '<button type="button" lang="' + key + '" data-language="' + key + '" aria-pressed="' +
      (language.current === key) + '">' + name + '</button>').join('') + '</div>';

  document.addEventListener('click', event => {
    const choice = event.target.closest?.('[data-language]');
    if (choice) language.set(choice.dataset.language);
  });
  document.addEventListener('continuum:language', apply);
  if (language.current === 'en') apply();
})();
