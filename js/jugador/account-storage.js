// Espacio nuevo: ningún dato de la beta anónima se importa ni se borra del servidor.
(function () {
  const CT = window.CONTINUUM;
  const base = CT.Storage;
  const SEASON = 'launch-2';
  let uid = null;
  const listeners = new Set();
  // Del dispositivo, no de la cuenta: los ajustes, la edad declarada (edad.js), cómo se eligió entrar (la pantalla de
  // entrada, app.js) y «Proteger con Face ID» (bloqueo.js, que se lee al abrir, antes de saber qué cuenta hay).
  const deviceKeys = new Set(['hilo-ajustes-v1', 'continuum-edad-v1', 'continuum-entrada-elegida-v1', 'continuum-faceid-v1']);
  const scoped = key => !deviceKeys.has(key) && /^(hilo-|continuum-)/.test(key);
  const physical = key => scoped(key) ? `continuum-account:${SEASON}:${uid || 'locked'}:${key}` : key;
  CT.AccountStorage = {
    season: SEASON,
    use(id) { if (!id || /[:/]/.test(id)) throw Error('Identidad inválida'); uid = id; },
    get uid() { return uid; },
    ownsKey(key) { return !!uid && key.startsWith(`continuum-account:${SEASON}:${uid}:`); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    clear() {
      const prefix = `continuum-account:${SEASON}:${uid}:`;
      for (const key of Object.keys(localStorage)) if (key.startsWith(prefix)) base.removeItem(key);
    }
  };
  CT.Storage = {
    ...base,
    getItem: key => base.getItem(physical(key)),
    setItem(key, value) {
      const ok = base.setItem(physical(key), value);
      for (const fn of listeners) fn(key);
      return ok;
    },
    removeItem(key) {
      const ok = base.removeItem(physical(key));
      for (const fn of listeners) fn(key);
      return ok;
    }
  };
})();
