// En continuumjuego.es el juego ya no se juega: la web es solo el escaparate de la app de la App Store.
// Se ejecuta en <head>, tras leer el idioma. No actúa dentro de la app, en localhost ni en las
// pruebas, y deja pasar los enlaces de invitación (boot.js los lleva a invitation.html).
(function () {
  'use strict';
  const host = location.hostname;
  if (host !== 'continuumjuego.es' && host !== 'www.continuumjuego.es') return;
  if (window.Capacitor?.isNativePlatform?.()) return;
  if (location.hash.length > 1 || (location.search.length > 1 && location.search !== '?lang=en')) return;
  location.replace(window.ContinuumLanguage?.current === 'en' ? 'descargar.en.html' : 'descargar.html');
})();
