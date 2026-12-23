// Se lee antes del primer pintado. La preferencia pertenece al dispositivo, incluso
// antes de que haya cuenta. No viaja con una sala, un perfil ni una invitación.
(() => {
  'use strict';
  const key = 'continuum-language-v1';
  let current = 'es';
  try { if (localStorage.getItem(key) === 'en') current = 'en'; } catch { /* acceso privado */ }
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
