// Página de rescate «Actualizar»: borra la copia guardada del juego en el navegador y vuelve a abrirlo,
// para cuando un móvil se ha quedado con una versión vieja.
(async () => {
  const status = document.querySelector("#status");
  const continueLink = document.querySelector("#continue");
  const pageLanguage = document.documentElement?.lang || "es";
  let language = pageLanguage;
  try {
    const saved = localStorage.getItem("continuum-language-v1");
    if (saved === "en" || saved === "es") language = saved;
  } catch { /* La actualización también funciona sin acceso al almacenamiento. */ }
  const en = language === "en";
  if (language !== pageLanguage) {
    document.documentElement.lang = language;
    document.title = en ? "Update Continuum" : "Actualizar Continuum";
    document.querySelector("h1").textContent = en ? "Updating Continuum…" : "Actualizando Continuum…";
    status.textContent = en ? "Removing the old version from your device." : "Eliminando la versión antigua del dispositivo.";
    continueLink.textContent = en ? "Open the new version" : "Abrir la versión nueva";
  }

  try {
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    }

    if ("caches" in window) {
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)));
    }

    // Solo se descarta la versión instalada de la aplicación: el perfil, la racha del
    // reto diario y las partidas guardadas viven en localStorage y esta página no es
    // sitio para perderlos. Quien la abre solo quiere una versión nueva, no empezar de cero.

    status.textContent = en ? "Update complete. Opening the new version…" : "Actualización completada. Abriendo la versión nueva…";
    window.location.replace(`./?actualizado=${Date.now()}`);
  } catch (error) {
    status.textContent = en
      ? "The automatic update failed. Tap the button to continue."
      : "No se pudo completar automáticamente. Pulsa el botón para continuar.";
    continueLink.classList.add("visible");
  }
})();
