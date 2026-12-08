// Configuración pública del juego (correo de contacto y claves públicas de App Check).
// Aquí nunca van contraseñas ni claves privadas.
(function () {
  // Configuración pública, nunca contraseñas ni claves privadas.
  const config = {
    audience: 'public',
    feedbackEmail: 'feedbackcontinuum@gmail.com',
    // Avisos «te toca» de los duelos en la app del móvil (js/nube/push.js), por plataforma. Se encienden cuando
    // la plataforma está lista: iPhone, con aps-environment en App.entitlements y la clave APNs subida a Firebase;
    // Android, con su google-services.json. Sin eso, registrar el dispositivo falla o cierra la app.
    nativePush: Object.freeze({ ios: false, android: false }),
    appCheckSiteKey: '6Lcp5eYtAAAAAFymbjtUg5q2ys6tJyhrBsBOe5Gm',
    // App Check en la app de iPhone (App Attest): datos públicos de la app iOS registrada en
    // Firebase («Continuum iPhone»), los mismos que lleva su GoogleService-Info.plist.
    iosAppCheck: { appId: '1:572227626442:ios:c4b437e879e17fcbd79b33', apiKey: 'AIzaSyBEL34uq5nTN00Xsq6tMbl9aO_zbVEGOVY' }
  };
  // ¿Tiene esta plataforma su prueba de que las peticiones salen de Continuum (App Check)? Web: reCAPTCHA;
  // iPhone: App Attest; Android aún no (Play Integrity exige que la app esté en Google Play). Una versión
  // `public` no abre salas donde no la tenga. Cambiar `audience` a `public` no debe cerrar las salas del iPhone.
  config.salasProtegidas = capacitor => {
    if (!capacitor?.isNativePlatform?.()) return !!config.appCheckSiteKey;
    return capacitor.getPlatform?.() === 'ios' && !!(config.iosAppCheck?.appId && config.iosAppCheck?.apiKey);
  };
  // ¿Llegan a este dispositivo los avisos push de los duelos? Solo en la app del móvil con su plataforma encendida.
  config.pushDisponible = (capacitor = window.Capacitor) => !!capacitor?.isNativePlatform?.()
    && config.nativePush[capacitor.getPlatform?.() === 'ios' ? 'ios' : 'android'] === true;
  window.CONTINUUM.Deployment = Object.freeze(config);
})();
