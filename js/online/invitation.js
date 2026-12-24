// Página de invitación: cuando alguien abre un enlace de duelo o de sala, la pasa a la app instalada
// sin crear cuentas ni cargar Firebase.
(function () {
  'use strict';
  // Esta página no carga Firebase ni crea usuarios: solo entrega la invitación a la app.
  const links = window.CONTINUUM.Links;
  // Solo normalizamos la ruta para el lector de enlaces. La dirección original (incluidos
  // consulta y fragmento) no cambia ni se vuelve a enviar al servidor al cambiar de idioma.
  const url = new URL(location.href);
  url.pathname = url.pathname.replace(/\/invitation\.en\.html$/, '/invitation.html');
  const target = links.parse(url.href);
  const button = document.getElementById('open-app');
  const status = document.getElementById('status');
  let language;
  try { language = localStorage.getItem('continuum-language-v1'); } catch { /* navegación privada */ }
  if (language !== 'es' && language !== 'en') {
    language = document.documentElement.lang === 'en' || /^en(?:-|$)/i.test(navigator.language) ? 'en' : 'es';
  }
  const en = language === 'en';
  if (document.documentElement.lang !== language) {
    document.documentElement.lang = language;
    document.title = en ? 'Your invitation · Continuum' : 'Tu invitación · Continuum';
    document.querySelector('h1').textContent = en ? 'You’re invited to play' : 'Te han invitado a jugar';
    document.querySelector('main > p').textContent = en
      ? 'Open the duel or room in Continuum to play using your own account and keep your progress.'
      : 'Abre el duelo o la sala en Continuum para jugar con tu usuario y conservar tu progreso.';
    button.textContent = en ? 'Open in Continuum' : 'Abrir en Continuum';
    document.getElementById('get-app').textContent = en ? 'Download on the App Store' : 'Descargar en la App Store';
    document.getElementById('install-help').textContent = en
      ? 'You need the latest version of Continuum installed. If you don’t have it, download it from the App Store on your iPhone, then open this link again.'
      : 'Necesitas tener Continuum instalado y actualizado. Si no lo tienes, descárgalo en la App Store (iPhone) y, después, vuelve a abrir este enlace.';
  }
  if (!target) {
    status.textContent = en
      ? 'This invitation is invalid. Ask your friend to send you the link again.'
      : 'Esta invitación no es válida. Pide a tu amigo que te vuelva a enviar el enlace.';
    return;
  }
  button.href = links.nativeUrl(target);
  button.hidden = false;
  button.addEventListener('click', () => {
    status.textContent = en
      ? 'If Continuum doesn’t open, make sure you have the latest version installed. If WhatsApp won’t open the app, copy the link and open it in Safari or Chrome.'
      : 'Si no se abre Continuum, comprueba que tienes Continuum instalado y actualizado. Puedes copiar el enlace y abrirlo en Safari o Chrome si WhatsApp no permite abrir la app.';
  });
})();
