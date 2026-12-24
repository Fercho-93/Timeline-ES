// Se lee antes del primer pintado. La preferencia pertenece al dispositivo, incluso
// antes de que haya cuenta. No viaja con una sala, un perfil ni una invitación.
(() => {
  'use strict';
  const key = 'continuum-language-v1';
  // Al volver de una página pública en inglés, el enlace solo decide si aún no hay preferencia.
  let current = location.search === '?lang=en' && !location.hash ? 'en' : 'es';
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'en' || saved === 'es') current = saved;
  } catch { /* acceso privado */ }
  document.documentElement.lang = current;

  function set(language) {
    if (!['es', 'en'].includes(language) || current === language) return;
    const previous = current;
    current = language;
    try { localStorage.setItem(key, current); } catch { /* se mantiene durante la sesión */ }
    document.documentElement.lang = current;
    document.dispatchEvent(new CustomEvent('continuum:language', { detail: { previous, current } }));
  }

  window.ContinuumLanguage = {
    get current() { return current; },
    set,
    t: text => text
  };
})();
