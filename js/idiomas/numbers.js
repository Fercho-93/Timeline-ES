// La notación cambia sólo al entrar y al salir de la interfaz. Cifras, la final,
// los enlaces y los registros de partidas siguen utilizando sus mismos valores.
(() => {
  'use strict';
  const language = window.ContinuumLanguage;
  const units = {
    'años': 'years', 'meses': 'months', 'semanas': 'weeks', 'días': 'days',
    'horas': 'hours', 'minutos': 'minutes', 'mil': 'thousand', 'millones': 'million',
    'millones de km²': 'million km²', 'habitantes': 'people', 'hablantes': 'speakers',
    'toneladas': 'tonnes', 'a. C.': 'BC', 'd. C.': 'AD'
  };
  const names = new Map(Object.entries(units).map(([es, en]) => [en.toLowerCase(), es]));
  for (const [en, es] of Object.entries({
    year: 'años', month: 'meses', week: 'semanas', day: 'días', hour: 'horas',
    minute: 'minutos', speaker: 'hablantes', person: 'habitantes', inhabitants: 'habitantes',
    inhabitant: 'habitantes', 'million km2': 'millones de km²', tonne: 'toneladas',
    gram: 'g', grams: 'g', kilogram: 'kg', kilograms: 'kg', milligram: 'mg', milligrams: 'mg',
    kilometre: 'km', kilometres: 'km', kilometer: 'km', kilometers: 'km',
    metre: 'm', metres: 'm', meter: 'm', meters: 'm', hectares: 'ha', hectare: 'ha'
  })) names.set(en, es);

  function spanishUnit(value) {
    const name = String(value || '').trim().toLowerCase().replace(/\s+/g,' ');
    return names.get(name) || value;
  }
  const singular = { 'año': 'year', mes: 'month', semana: 'week', 'día': 'day', hora: 'hour', minuto: 'minute', 'millón': 'million', 'millón de km²': 'million km²', 'hab.': 'people' };
  const oneUnit = {
    'años': 'year', meses: 'month', semanas: 'week', 'días': 'day', horas: 'hour',
    minutos: 'minute', habitantes: 'person', hablantes: 'speaker', toneladas: 'tonne'
  };
  function englishUnit(value, amount = '') {
    if (Object.hasOwn(oneUnit, value) && /^0*1$/.test(amount.trim())) return oneUnit[value];
    if (Object.hasOwn(units, value)) return units[value];
    return Object.hasOwn(singular, value) ? singular[value] : value;
  }

  // La unidad puede elegirse antes de teclear. Ajustar sólo el sufijo que
  // insertó el juego y dejar de hacerlo si el jugador escribe otra unidad.
  const selectedUnits = new WeakMap();
  function fieldUnit(field, unit) {
    const label = englishUnit(unit, field.value.match(/^[\d.,\s]*/)[0]);
    if (Object.hasOwn(oneUnit, unit)) selectedUnits.set(field, {unit, label});
    else selectedUnits.delete(field);
    return label;
  }
  document.addEventListener('input', ({target}) => {
    const previous = selectedUnits.get(target);
    if (!previous || language.current !== 'en') return;
    const match = target.value.match(/^([\d.,\s]*\s)(\S+)$/);
    if (!match || match[2] !== previous.label) {
      selectedUnits.delete(target);
      return;
    }
    const label = englishUnit(previous.unit, match[1]);
    if (label !== previous.label) {
      target.setRangeText(label, match[1].length, target.value.length, 'preserve');
      previous.label = label;
    }
  });

  // El lector español admite también el punto decimal, salvo si el grupo de
  // detrás tiene tres dígitos. Normalizar «0.001» explícitamente evita leer 1.
  function answer(text) {
    if (language.current !== 'en') return text;
    const match = String(text ?? '').trim().replace(/[−–—]/g, '-').match(/^(-?[\d.,\s]*\d)\s*(.*)$/);
    if (!match) return '';
    let number = match[1].replace(/\s/g, '');
    const unit = match[2];
    if (/^-?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(number)) number = number.replaceAll(',', '');
    // Algunos teclados decimales sólo ofrecen la coma aunque el juego esté en inglés.
    else if (!/^-?\d*(?:[.,]\d+)?$/.test(number)) return '';
    const decimal = number.replace('.', ',');
    return (decimal + ' ' + spanishUnit(unit)).trim();
  }

  function number(text) { return text.replace(/[.,]/g, c => c === ',' ? '.' : ','); }
  function display(text) {
    const date = text.match(/^((?:c\. )?\d+) a\. ?C\.$/);
    if (date) return date[1] + ' BC';
    const match = text.match(/^(-?[\d.,]+) (años?|mes(?:es)?|semanas?|días?|horas?|minutos?|mill[oó]n(?:es)?(?: de km²)?|mil|hab\.|habitantes|hablantes|km²|m²|kg|mg|g|t|h|min|km|km\/h|m\/h|m\/s|M|m|ha)$/);
    if (!match) return text;
    return number(match[1]) + ' ' + englishUnit(match[2], match[1]);
  }

  // Si se cambia de idioma mientras se escribe, conservar el valor de la
  // respuesta y la selección. Los formularios no se cierran ni se reenvían.
  document.addEventListener('continuum:language', () => {
    for (const field of document.querySelectorAll('.cifra-field input')) {
      const match = field.value.match(/^([−–—-]?[\d\s.,]*)(.*)$/);
      if (!field.value || !match) continue;
      const start = field.selectionStart, end = field.selectionEnd;
      const suffix = language.current === 'en' ? fieldUnit(field, match[2]) : spanishUnit(match[2]);
      // Si el teclado ya empleó el separador decimal del nuevo idioma, se
      // respeta. Un grupo de tres dígitos puede ser un separador de miles.
      const raw = match[1].trim();
      const alreadyDecimal = language.current === 'en'
        ? /^-?\d*\.\d+$/.test(raw) && !/\.\d{3}$/.test(raw)
        : /^-?\d*,\d+$/.test(raw) && !/^-?\d{1,3},\d{3}$/.test(raw);
      const value = alreadyDecimal ? match[1] : number(match[1]);
      field.value = value + suffix;
      if (start !== null) field.setSelectionRange(start, end);
    }
  });
  language.numbers = { answer, spanishUnit, englishUnit, fieldUnit, display, number };
})();
