// Al cambiar cualquier archivo hay que subir este número: es lo que hace que el
// navegador reinstale el service worker y descarte la caché anterior.
const CACHE = "continuum-v943";
// Qué se precarga (lo comprueba tests/service-worker.mjs y lo cuenta asset-budget.json):
// todo lo que pide la página y sus hojas, los avatares, las texturas y las láminas enteras
// de Retos rápidos, Superficie, Población e Idiomas. Las del resto de mazos —animales,
// historia, cine…— no: quien nunca abre ese bloque no debería pagar esa descarga solo por
// instalar la aplicación. La ruta `fetch` de más abajo guarda en caché cualquier respuesta
// válida la primera vez que se pide, así que una carta ya vista funciona sin conexión.
const ASSETS = [
  "./privacidad.en.html", "./aviso-legal.en.html", "./terminos.en.html", "./soporte.en.html", "./borrar-cuenta.en.html", "./licencias.en.html",
  "./js/idiomas/language.js",
  "./js/idiomas/numbers.js",
  "./js/idiomas/en-history.js",
  "./js/idiomas/en-nature.js",
  "./js/idiomas/en-reserve.js",
  "./js/idiomas/en-quick-1.js",
  "./js/idiomas/en-quick-2.js",
  "./js/idiomas/en-modes.js",
  "./js/idiomas/en-interface.js",
  "./js/idiomas/en-player.js",
  "./js/idiomas/en-game.js",
  "./js/idiomas/en-online.js",
  "./js/idiomas/en-challenges.js",
  "./js/idiomas/en-common.js",
  "./js/idiomas/catalog.js",
  "./js/idiomas/localize.js",
  "./assets/navigation-filigree.svg", "./assets/navigation-divider.svg", "./assets/home-deco-left.webp", "./assets/home-deco-right.webp",
  "./assets/quick-cards/series-seasons-12.webp", "./assets/quick-cards/series-seasons-13.webp", "./assets/quick-cards/series-seasons-14.webp", "./assets/quick-cards/series-seasons-15.webp", "./assets/quick-cards/series-seasons-16.webp", "./assets/quick-cards/series-seasons-17.webp", "./assets/quick-cards/series-seasons-18.webp", "./assets/quick-cards/series-seasons-19.webp", "./assets/quick-cards/series-seasons-20.webp", "./assets/quick-cards/series-seasons-21.webp", "./assets/quick-cards/cities-north-south-10.webp", "./assets/quick-cards/cities-north-south-11.webp", "./assets/quick-cards/cities-north-south-12.webp", "./assets/quick-cards/cities-north-south-13.webp", "./assets/quick-cards/cities-north-south-14.webp", "./assets/quick-cards/cities-north-south-15.webp", "./assets/quick-cards/cities-north-south-16.webp", "./assets/quick-cards/cities-north-south-17.webp", "./assets/quick-cards/cities-north-south-18.webp", "./assets/quick-cards/cities-north-south-19.webp", "./assets/quick-cards/cities-east-west-11.webp", "./assets/quick-cards/cities-east-west-12.webp", "./assets/quick-cards/cities-east-west-13.webp", "./assets/quick-cards/cities-east-west-14.webp", "./assets/quick-cards/cities-east-west-15.webp", "./assets/quick-cards/cities-east-west-16.webp", "./assets/quick-cards/cities-east-west-17.webp", "./assets/quick-cards/cities-east-west-18.webp", "./assets/quick-cards/cities-east-west-19.webp", "./assets/quick-cards/cities-east-west-20.webp", "./assets/quick-cards/timezones-june-13.webp", "./assets/quick-cards/timezones-june-14.webp", "./assets/quick-cards/timezones-june-15.webp", "./assets/quick-cards/timezones-june-16.webp", "./assets/quick-cards/timezones-june-17.webp", "./assets/quick-cards/timezones-june-18.webp", "./assets/quick-cards/timezones-june-19.webp", "./assets/quick-cards/timezones-june-20.webp", "./assets/quick-cards/timezones-june-21.webp", "./assets/quick-cards/timezones-june-22.webp", "./assets/quick-cards/companies-founded-13.webp", "./assets/quick-cards/companies-founded-14.webp", "./assets/quick-cards/companies-founded-15.webp", "./assets/quick-cards/companies-founded-16.webp", "./assets/quick-cards/companies-founded-17.webp", "./assets/quick-cards/companies-founded-18.webp", "./assets/quick-cards/companies-founded-19.webp", "./assets/quick-cards/companies-founded-20.webp", "./assets/quick-cards/companies-founded-21.webp", "./assets/quick-cards/companies-founded-22.webp", "./assets/quick-cards/oscars-11.webp", "./assets/quick-cards/oscars-12.webp", "./assets/quick-cards/oscars-13.webp", "./assets/quick-cards/oscars-14.webp", "./assets/quick-cards/oscars-15.webp", "./assets/quick-cards/oscars-16.webp", "./assets/quick-cards/oscars-17.webp", "./assets/quick-cards/oscars-18.webp", "./assets/quick-cards/oscars-19.webp", "./assets/quick-cards/oscars-20.webp",
  "./assets/quick-cards/airports-8.webp", "./assets/quick-cards/airports-9.webp", "./assets/quick-cards/airports-10.webp", "./assets/quick-cards/airports-11.webp", "./assets/quick-cards/airports-12.webp", "./assets/quick-cards/airports-13.webp", "./assets/quick-cards/airports-14.webp", "./assets/quick-cards/airports-15.webp", "./assets/quick-cards/airports-16.webp", "./assets/quick-cards/airports-17.webp", "./assets/quick-cards/capitals-altitude-10.webp", "./assets/quick-cards/capitals-altitude-11.webp", "./assets/quick-cards/capitals-altitude-12.webp", "./assets/quick-cards/capitals-altitude-13.webp", "./assets/quick-cards/capitals-altitude-14.webp", "./assets/quick-cards/capitals-altitude-15.webp", "./assets/quick-cards/capitals-altitude-16.webp", "./assets/quick-cards/capitals-altitude-17.webp", "./assets/quick-cards/capitals-altitude-18.webp", "./assets/quick-cards/capitals-altitude-19.webp", "./assets/quick-cards/stadiums-11.webp", "./assets/quick-cards/stadiums-12.webp", "./assets/quick-cards/stadiums-13.webp", "./assets/quick-cards/stadiums-14.webp", "./assets/quick-cards/stadiums-15.webp", "./assets/quick-cards/stadiums-16.webp", "./assets/quick-cards/stadiums-17.webp", "./assets/quick-cards/stadiums-18.webp", "./assets/quick-cards/stadiums-19.webp", "./assets/quick-cards/stadiums-20.webp", "./assets/quick-cards/albums-sales-10.webp", "./assets/quick-cards/albums-sales-11.webp", "./assets/quick-cards/albums-sales-12.webp", "./assets/quick-cards/albums-sales-13.webp", "./assets/quick-cards/albums-sales-14.webp", "./assets/quick-cards/albums-sales-15.webp", "./assets/quick-cards/albums-sales-16.webp", "./assets/quick-cards/albums-sales-17.webp", "./assets/quick-cards/albums-sales-18.webp", "./assets/quick-cards/albums-sales-19.webp", "./assets/quick-cards/foods-kcal-15.webp", "./assets/quick-cards/foods-kcal-16.webp", "./assets/quick-cards/foods-kcal-17.webp", "./assets/quick-cards/foods-kcal-18.webp", "./assets/quick-cards/foods-kcal-19.webp", "./assets/quick-cards/foods-kcal-20.webp", "./assets/quick-cards/foods-kcal-21.webp", "./assets/quick-cards/foods-kcal-22.webp", "./assets/quick-cards/foods-kcal-23.webp", "./assets/quick-cards/foods-kcal-24.webp", "./assets/quick-cards/rivers-spain-11.webp", "./assets/quick-cards/rivers-spain-12.webp", "./assets/quick-cards/rivers-spain-13.webp", "./assets/quick-cards/rivers-spain-14.webp", "./assets/quick-cards/rivers-spain-15.webp", "./assets/quick-cards/rivers-spain-16.webp", "./assets/quick-cards/rivers-spain-17.webp", "./assets/quick-cards/rivers-spain-18.webp", "./assets/quick-cards/rivers-spain-19.webp", "./assets/quick-cards/rivers-spain-20.webp", "./assets/quick-cards/buildings-10.webp", "./assets/quick-cards/buildings-11.webp", "./assets/quick-cards/buildings-12.webp", "./assets/quick-cards/buildings-13.webp", "./assets/quick-cards/buildings-14.webp", "./assets/quick-cards/buildings-15.webp", "./assets/quick-cards/buildings-16.webp", "./assets/quick-cards/buildings-17.webp", "./assets/quick-cards/buildings-18.webp", "./assets/quick-cards/buildings-19.webp",
  "./assets/quick-cards/metros-10.webp", "./assets/quick-cards/metros-11.webp", "./assets/quick-cards/metros-12.webp", "./assets/quick-cards/metros-13.webp", "./assets/quick-cards/metros-14.webp", "./assets/quick-cards/metros-15.webp", "./assets/quick-cards/metros-16.webp", "./assets/quick-cards/metros-17.webp", "./assets/quick-cards/metros-18.webp", "./assets/quick-cards/metros-19.webp",
  "./assets/quick-cards/companies-revenue-9.webp", "./assets/quick-cards/companies-revenue-10.webp", "./assets/quick-cards/companies-revenue-11.webp", "./assets/quick-cards/companies-revenue-12.webp", "./assets/quick-cards/companies-revenue-13.webp", "./assets/quick-cards/companies-revenue-14.webp", "./assets/quick-cards/companies-revenue-15.webp", "./assets/quick-cards/companies-revenue-16.webp", "./assets/quick-cards/companies-revenue-17.webp", "./assets/quick-cards/companies-revenue-18.webp", "./assets/quick-cards/companies-revenue-19.webp", "./assets/quick-cards/companies-revenue-20.webp", "./assets/quick-cards/companies-revenue-21.webp", "./assets/quick-cards/companies-revenue-22.webp", "./assets/quick-cards/companies-revenue-23.webp", "./assets/quick-cards/companies-revenue-24.webp", "./assets/quick-cards/companies-revenue-25.webp", "./assets/quick-cards/companies-revenue-26.webp", "./assets/quick-cards/companies-revenue-27.webp", "./assets/quick-cards/companies-revenue-28.webp", "./assets/quick-cards/companies-revenue-29.webp", "./assets/quick-cards/companies-revenue-30.webp",
  "./assets/quick-cards/spanish-tv-10.webp", "./assets/quick-cards/spanish-tv-11.webp", "./assets/quick-cards/spanish-tv-12.webp", "./assets/quick-cards/spanish-tv-13.webp", "./assets/quick-cards/spanish-tv-14.webp", "./assets/quick-cards/spanish-tv-15.webp", "./assets/quick-cards/spanish-tv-16.webp", "./assets/quick-cards/spanish-tv-17.webp", "./assets/quick-cards/spanish-tv-18.webp", "./assets/quick-cards/spanish-tv-19.webp",
  "./assets/quick-cards/minimum-wages-11.webp", "./assets/quick-cards/minimum-wages-12.webp", "./assets/quick-cards/minimum-wages-13.webp", "./assets/quick-cards/minimum-wages-14.webp", "./assets/quick-cards/minimum-wages-15.webp", "./assets/quick-cards/minimum-wages-16.webp", "./assets/quick-cards/minimum-wages-17.webp", "./assets/quick-cards/minimum-wages-18.webp", "./assets/quick-cards/minimum-wages-19.webp", "./assets/quick-cards/minimum-wages-20.webp", "./assets/quick-cards/minimum-wages-21.webp", "./assets/quick-cards/minimum-wages-22.webp",
  "./assets/hero-quick-400.webp", "./assets/quick-cards/social-1.webp", "./assets/quick-cards/social-2.webp", "./assets/quick-cards/social-3.webp", "./assets/quick-cards/social-4.webp", "./assets/quick-cards/social-5.webp", "./assets/quick-cards/social-6.webp", "./assets/quick-cards/social-7.webp", "./assets/quick-cards/social-8.webp", "./assets/quick-cards/social-9.webp", "./assets/quick-cards/social-10.webp", "./assets/quick-cards/social-11.webp", "./assets/quick-cards/social-12.webp", "./assets/quick-cards/social-13.webp", "./assets/quick-cards/social-14.webp", "./assets/quick-cards/social-15.webp", "./assets/quick-cards/wwii-1.webp", "./assets/quick-cards/wwii-2.webp", "./assets/quick-cards/wwii-3.webp", "./assets/quick-cards/wwii-4.webp", "./assets/quick-cards/wwii-5.webp", "./assets/quick-cards/wwii-6.webp", "./assets/quick-cards/wwii-7.webp", "./assets/quick-cards/wwii-8.webp", "./assets/quick-cards/wwii-9.webp", "./assets/quick-cards/wwii-10.webp", "./assets/quick-cards/wwii-11.webp", "./assets/quick-cards/wwii-12.webp", "./assets/quick-cards/wwii-13.webp", "./assets/quick-cards/wwii-14.webp", "./assets/quick-cards/wwii-15.webp", "./assets/quick-cards/wwii-16.webp", "./assets/quick-cards/wwii-17.webp", "./assets/quick-cards/wwii-18.webp", "./assets/quick-cards/civil-war-1.webp", "./assets/quick-cards/civil-war-2.webp", "./assets/quick-cards/civil-war-3.webp", "./assets/quick-cards/civil-war-4.webp", "./assets/quick-cards/civil-war-5.webp", "./assets/quick-cards/civil-war-6.webp", "./assets/quick-cards/civil-war-7.webp", "./assets/quick-cards/civil-war-8.webp", "./assets/quick-cards/civil-war-9.webp", "./assets/quick-cards/civil-war-10.webp", "./assets/quick-cards/civil-war-11.webp", "./assets/quick-cards/civil-war-12.webp", "./assets/quick-cards/civil-war-13.webp", "./assets/quick-cards/civil-war-14.webp", "./assets/quick-cards/consoles-1.webp", "./assets/quick-cards/consoles-2.webp", "./assets/quick-cards/consoles-3.webp", "./assets/quick-cards/consoles-4.webp", "./assets/quick-cards/consoles-5.webp", "./assets/quick-cards/consoles-6.webp", "./assets/quick-cards/consoles-7.webp", "./assets/quick-cards/consoles-8.webp", "./assets/quick-cards/consoles-9.webp", "./assets/quick-cards/consoles-10.webp", "./assets/quick-cards/consoles-11.webp", "./assets/quick-cards/consoles-12.webp", "./assets/quick-cards/oscars-1.webp", "./assets/quick-cards/oscars-2.webp", "./assets/quick-cards/oscars-3.webp", "./assets/quick-cards/oscars-4.webp", "./assets/quick-cards/oscars-5.webp", "./assets/quick-cards/oscars-6.webp", "./assets/quick-cards/oscars-7.webp", "./assets/quick-cards/oscars-8.webp", "./assets/quick-cards/oscars-9.webp", "./assets/quick-cards/oscars-10.webp", "./assets/quick-cards/companies-founded-1.webp", "./assets/quick-cards/companies-founded-2.webp", "./assets/quick-cards/companies-founded-3.webp", "./assets/quick-cards/companies-founded-4.webp", "./assets/quick-cards/companies-founded-5.webp", "./assets/quick-cards/companies-founded-6.webp", "./assets/quick-cards/companies-founded-7.webp", "./assets/quick-cards/companies-founded-8.webp", "./assets/quick-cards/companies-founded-9.webp", "./assets/quick-cards/companies-founded-10.webp", "./assets/quick-cards/companies-founded-11.webp", "./assets/quick-cards/companies-founded-12.webp", "./assets/quick-cards/timezones-june-1.webp", "./assets/quick-cards/timezones-june-2.webp", "./assets/quick-cards/timezones-june-3.webp", "./assets/quick-cards/timezones-june-4.webp", "./assets/quick-cards/timezones-june-5.webp", "./assets/quick-cards/timezones-june-6.webp", "./assets/quick-cards/timezones-june-7.webp", "./assets/quick-cards/timezones-june-8.webp", "./assets/quick-cards/timezones-june-9.webp", "./assets/quick-cards/timezones-june-10.webp", "./assets/quick-cards/timezones-june-11.webp", "./assets/quick-cards/timezones-june-12.webp", "./assets/quick-cards/cities-east-west-1.webp", "./assets/quick-cards/cities-east-west-2.webp", "./assets/quick-cards/cities-east-west-3.webp", "./assets/quick-cards/cities-east-west-4.webp", "./assets/quick-cards/cities-east-west-5.webp", "./assets/quick-cards/cities-east-west-6.webp", "./assets/quick-cards/cities-east-west-7.webp", "./assets/quick-cards/cities-east-west-8.webp", "./assets/quick-cards/cities-east-west-9.webp", "./assets/quick-cards/cities-east-west-10.webp", "./assets/quick-cards/cities-north-south-1.webp", "./assets/quick-cards/cities-north-south-2.webp", "./assets/quick-cards/cities-north-south-3.webp", "./assets/quick-cards/cities-north-south-4.webp", "./assets/quick-cards/cities-north-south-5.webp", "./assets/quick-cards/cities-north-south-6.webp", "./assets/quick-cards/cities-north-south-7.webp", "./assets/quick-cards/cities-north-south-8.webp", "./assets/quick-cards/cities-north-south-9.webp", "./assets/quick-cards/body-1.webp", "./assets/quick-cards/body-2.webp", "./assets/quick-cards/body-3.webp", "./assets/quick-cards/body-4.webp", "./assets/quick-cards/body-5.webp", "./assets/quick-cards/body-6.webp", "./assets/quick-cards/body-7.webp", "./assets/quick-cards/body-8.webp", "./assets/quick-cards/body-9.webp", "./assets/quick-cards/body-10.webp", "./assets/quick-cards/series-seasons-1.webp", "./assets/quick-cards/series-seasons-2.webp", "./assets/quick-cards/series-seasons-3.webp", "./assets/quick-cards/series-seasons-4.webp", "./assets/quick-cards/series-seasons-5.webp", "./assets/quick-cards/series-seasons-6.webp", "./assets/quick-cards/series-seasons-7.webp", "./assets/quick-cards/series-seasons-8.webp", "./assets/quick-cards/series-seasons-9.webp", "./assets/quick-cards/series-seasons-10.webp", "./assets/quick-cards/series-seasons-11.webp", "./assets/quick-cards/buildings-1.webp", "./assets/quick-cards/buildings-2.webp", "./assets/quick-cards/buildings-3.webp", "./assets/quick-cards/buildings-4.webp", "./assets/quick-cards/buildings-5.webp", "./assets/quick-cards/buildings-6.webp", "./assets/quick-cards/buildings-7.webp", "./assets/quick-cards/buildings-8.webp", "./assets/quick-cards/buildings-9.webp", "./assets/quick-cards/rivers-spain-1.webp", "./assets/quick-cards/rivers-spain-2.webp", "./assets/quick-cards/rivers-spain-3.webp", "./assets/quick-cards/rivers-spain-4.webp", "./assets/quick-cards/rivers-spain-5.webp", "./assets/quick-cards/rivers-spain-6.webp", "./assets/quick-cards/rivers-spain-7.webp", "./assets/quick-cards/rivers-spain-8.webp", "./assets/quick-cards/rivers-spain-9.webp", "./assets/quick-cards/rivers-spain-10.webp", "./assets/quick-cards/foods-kcal-1.webp", "./assets/quick-cards/foods-kcal-2.webp", "./assets/quick-cards/foods-kcal-3.webp", "./assets/quick-cards/foods-kcal-4.webp", "./assets/quick-cards/foods-kcal-5.webp", "./assets/quick-cards/foods-kcal-6.webp", "./assets/quick-cards/foods-kcal-7.webp", "./assets/quick-cards/foods-kcal-8.webp", "./assets/quick-cards/foods-kcal-9.webp", "./assets/quick-cards/foods-kcal-10.webp", "./assets/quick-cards/foods-kcal-11.webp", "./assets/quick-cards/foods-kcal-12.webp", "./assets/quick-cards/foods-kcal-13.webp", "./assets/quick-cards/foods-kcal-14.webp", "./assets/quick-cards/albums-sales-1.webp", "./assets/quick-cards/albums-sales-2.webp", "./assets/quick-cards/albums-sales-3.webp", "./assets/quick-cards/albums-sales-4.webp", "./assets/quick-cards/albums-sales-5.webp", "./assets/quick-cards/albums-sales-6.webp", "./assets/quick-cards/albums-sales-7.webp", "./assets/quick-cards/albums-sales-8.webp", "./assets/quick-cards/albums-sales-9.webp", "./assets/quick-cards/stadiums-1.webp", "./assets/quick-cards/stadiums-2.webp", "./assets/quick-cards/stadiums-3.webp", "./assets/quick-cards/stadiums-4.webp", "./assets/quick-cards/stadiums-5.webp", "./assets/quick-cards/stadiums-6.webp", "./assets/quick-cards/stadiums-7.webp", "./assets/quick-cards/stadiums-8.webp", "./assets/quick-cards/stadiums-9.webp", "./assets/quick-cards/stadiums-10.webp", "./assets/quick-cards/capitals-altitude-1.webp", "./assets/quick-cards/capitals-altitude-2.webp", "./assets/quick-cards/capitals-altitude-3.webp", "./assets/quick-cards/capitals-altitude-4.webp", "./assets/quick-cards/capitals-altitude-5.webp", "./assets/quick-cards/capitals-altitude-6.webp", "./assets/quick-cards/capitals-altitude-7.webp", "./assets/quick-cards/capitals-altitude-8.webp", "./assets/quick-cards/capitals-altitude-9.webp", "./assets/quick-cards/eurovision-wins-1.webp", "./assets/quick-cards/eurovision-wins-2.webp", "./assets/quick-cards/eurovision-wins-3.webp", "./assets/quick-cards/eurovision-wins-4.webp", "./assets/quick-cards/eurovision-wins-5.webp", "./assets/quick-cards/eurovision-wins-6.webp", "./assets/quick-cards/eurovision-wins-7.webp", "./assets/quick-cards/eurovision-wins-8.webp", "./assets/quick-cards/eurovision-wins-9.webp", "./assets/quick-cards/eurovision-wins-10.webp", "./assets/quick-cards/eurovision-wins-11.webp", "./assets/quick-cards/eurovision-wins-12.webp", "./assets/quick-cards/storage-1.webp", "./assets/quick-cards/storage-2.webp", "./assets/quick-cards/storage-3.webp", "./assets/quick-cards/storage-4.webp", "./assets/quick-cards/storage-5.webp", "./assets/quick-cards/storage-6.webp", "./assets/quick-cards/storage-7.webp", "./assets/quick-cards/storage-8.webp", "./assets/quick-cards/storage-9.webp", "./assets/quick-cards/airports-1.webp", "./assets/quick-cards/airports-2.webp", "./assets/quick-cards/airports-3.webp", "./assets/quick-cards/airports-4.webp", "./assets/quick-cards/airports-5.webp", "./assets/quick-cards/airports-6.webp", "./assets/quick-cards/airports-7.webp", "./assets/quick-cards/metros-1.webp", "./assets/quick-cards/metros-2.webp", "./assets/quick-cards/metros-3.webp", "./assets/quick-cards/metros-4.webp", "./assets/quick-cards/metros-5.webp", "./assets/quick-cards/metros-6.webp", "./assets/quick-cards/metros-7.webp", "./assets/quick-cards/metros-8.webp", "./assets/quick-cards/metros-9.webp", "./assets/quick-cards/companies-revenue-1.webp", "./assets/quick-cards/companies-revenue-2.webp", "./assets/quick-cards/companies-revenue-3.webp", "./assets/quick-cards/companies-revenue-4.webp", "./assets/quick-cards/companies-revenue-5.webp", "./assets/quick-cards/companies-revenue-6.webp", "./assets/quick-cards/companies-revenue-7.webp", "./assets/quick-cards/companies-revenue-8.webp", "./assets/quick-cards/spanish-tv-1.webp", "./assets/quick-cards/spanish-tv-2.webp", "./assets/quick-cards/spanish-tv-3.webp", "./assets/quick-cards/spanish-tv-4.webp", "./assets/quick-cards/spanish-tv-5.webp", "./assets/quick-cards/spanish-tv-6.webp", "./assets/quick-cards/spanish-tv-7.webp", "./assets/quick-cards/spanish-tv-8.webp", "./assets/quick-cards/spanish-tv-9.webp", "./assets/quick-cards/minimum-wages-1.webp", "./assets/quick-cards/minimum-wages-2.webp", "./assets/quick-cards/minimum-wages-3.webp", "./assets/quick-cards/minimum-wages-4.webp", "./assets/quick-cards/minimum-wages-5.webp", "./assets/quick-cards/minimum-wages-6.webp", "./assets/quick-cards/minimum-wages-7.webp", "./assets/quick-cards/minimum-wages-8.webp", "./assets/quick-cards/minimum-wages-9.webp", "./assets/quick-cards/minimum-wages-10.webp", "./assets/quick-cards/sports-players-1.webp", "./assets/quick-cards/sports-players-2.webp", "./assets/quick-cards/sports-players-3.webp", "./assets/quick-cards/sports-players-4.webp", "./assets/quick-cards/sports-players-5.webp", "./assets/quick-cards/sports-players-6.webp", "./assets/quick-cards/sports-players-7.webp", "./assets/quick-cards/sports-players-8.webp", "./assets/quick-cards/sports-players-9.webp", "./assets/quick-cards/sports-players-10.webp", "./assets/quick-cards/sports-players-11.webp", "./assets/quick-cards/sports-players-12.webp", "./assets/quick-cards/sports-players-13.webp", "./assets/quick-cards/sports-players-14.webp", "./assets/quick-cards/sports-players-15.webp", "./assets/quick-cards/sports-players-16.webp", "./assets/quick-cards/sports-players-17.webp", "./assets/quick-cards/sports-players-18.webp", "./assets/quick-cards/sports-players-19.webp", "./assets/quick-cards/sports-players-20.webp", "./assets/quick-cards/sports-players-21.webp", "./assets/quick-cards/drinks-1.webp", "./assets/quick-cards/drinks-2.webp", "./assets/quick-cards/drinks-3.webp", "./assets/quick-cards/drinks-4.webp", "./assets/quick-cards/drinks-5.webp", "./assets/quick-cards/drinks-6.webp", "./assets/quick-cards/drinks-7.webp", "./assets/quick-cards/drinks-8.webp", "./assets/quick-cards/drinks-9.webp", "./assets/quick-cards/drinks-10.webp", "./assets/quick-cards/drinks-11.webp", "./assets/quick-cards/drinks-12.webp", "./assets/quick-cards/drinks-13.webp", "./assets/quick-cards/drinks-14.webp", "./assets/quick-cards/drinks-15.webp", "./assets/quick-cards/drinks-16.webp", "./assets/quick-cards/drinks-17.webp", "./assets/quick-cards/drinks-18.webp", "./assets/quick-cards/drinks-19.webp", "./assets/quick-cards/drinks-20.webp", "./assets/quick-cards/drinks-21.webp", "./assets/quick-cards/festivities-1.webp", "./assets/quick-cards/festivities-2.webp", "./assets/quick-cards/festivities-3.webp", "./assets/quick-cards/festivities-4.webp", "./assets/quick-cards/festivities-5.webp", "./assets/quick-cards/festivities-6.webp", "./assets/quick-cards/festivities-7.webp", "./assets/quick-cards/festivities-8.webp", "./assets/quick-cards/festivities-9.webp", "./assets/quick-cards/festivities-10.webp", "./assets/quick-cards/festivities-11.webp", "./assets/quick-cards/festivities-12.webp", "./assets/quick-cards/festivities-13.webp", "./assets/quick-cards/festivities-14.webp", "./assets/quick-cards/festivities-15.webp", "./assets/quick-cards/festivities-16.webp", "./assets/quick-cards/festivities-17.webp", "./assets/quick-cards/festivities-18.webp", "./assets/quick-cards/festivities-19.webp", "./assets/quick-cards/festivities-20.webp",
  "./assets/quick-cards/drinks-22.webp", "./assets/quick-cards/drinks-23.webp", "./assets/quick-cards/drinks-24.webp", "./assets/quick-cards/drinks-25.webp", "./assets/quick-cards/drinks-26.webp", "./assets/quick-cards/drinks-27.webp", "./assets/quick-cards/drinks-28.webp", "./assets/quick-cards/drinks-29.webp", "./assets/quick-cards/drinks-30.webp", "./assets/quick-cards/drinks-31.webp", "./assets/quick-cards/drinks-32.webp", "./assets/quick-cards/drinks-33.webp", "./assets/quick-cards/drinks-34.webp", "./assets/quick-cards/festivities-21.webp", "./assets/quick-cards/festivities-22.webp", "./assets/quick-cards/festivities-23.webp", "./assets/quick-cards/festivities-24.webp", "./assets/quick-cards/festivities-25.webp", "./assets/quick-cards/festivities-26.webp", "./assets/quick-cards/festivities-27.webp", "./assets/quick-cards/festivities-28.webp", "./assets/quick-cards/festivities-29.webp", "./assets/quick-cards/festivities-30.webp", "./assets/quick-cards/festivities-31.webp", "./assets/quick-cards/festivities-32.webp", "./assets/quick-cards/kings-1.webp", "./assets/quick-cards/kings-2.webp", "./assets/quick-cards/kings-3.webp", "./assets/quick-cards/kings-4.webp", "./assets/quick-cards/kings-5.webp", "./assets/quick-cards/kings-6.webp", "./assets/quick-cards/kings-7.webp", "./assets/quick-cards/kings-8.webp", "./assets/quick-cards/kings-9.webp", "./assets/quick-cards/kings-10.webp", "./assets/quick-cards/kings-11.webp", "./assets/quick-cards/kings-12.webp", "./assets/quick-cards/kings-13.webp", "./assets/quick-cards/kings-14.webp", "./assets/quick-cards/kings-15.webp", "./assets/quick-cards/kings-16.webp", "./assets/quick-cards/kings-17.webp", "./assets/quick-cards/kings-18.webp", "./assets/quick-cards/kings-19.webp", "./assets/quick-cards/kings-20.webp", "./assets/quick-cards/kings-21.webp", "./assets/quick-cards/kings-22.webp", "./assets/quick-cards/poker-1.webp", "./assets/quick-cards/poker-2.webp", "./assets/quick-cards/poker-3.webp", "./assets/quick-cards/poker-4.webp", "./assets/quick-cards/poker-5.webp", "./assets/quick-cards/poker-6.webp", "./assets/quick-cards/poker-7.webp", "./assets/quick-cards/poker-8.webp", "./assets/quick-cards/poker-9.webp", "./assets/quick-cards/social-16.webp", "./assets/quick-cards/social-17.webp", "./assets/quick-cards/social-18.webp", "./assets/quick-cards/social-19.webp", "./assets/quick-cards/social-20.webp", "./assets/quick-cards/social-21.webp", "./assets/quick-cards/social-22.webp",
  "./js/juego/tiempo.js", "./js/jugador/reto-diario.js", "./js/retos/quick-room.js", "./js/retos/quick-network.js", "./js/retos/quick-online.js", "./css/quick-challenges.css", "./mazos/quick-challenges-data.js", "./js/retos/quick-challenges-engine.js", "./js/retos/quick-challenges.js",
  "./assets/competition-engraving.webp", "./assets/camino-senda.svg", "./assets/texturas/lino.svg", "./assets/texturas/grano.svg",
  "./assets/avatars/alfonso-x.webp", "./assets/avatars/aretha-franklin.webp", "./assets/avatars/automata.webp", "./assets/avatars/aventurera.webp", "./assets/avatars/ballena-azul.webp", "./assets/avatars/beethoven.webp", "./assets/avatars/buho-real.webp", "./assets/avatars/caballera.webp", "./assets/avatars/carlos-iii.webp", "./assets/avatars/cervantes.webp", "./assets/avatars/chaplin.webp", "./assets/avatars/cleopatra.webp", "./assets/avatars/creador-puzles.webp", "./assets/avatars/david-bowie.webp", "./assets/avatars/el-cid.webp", "./assets/avatars/elefante.webp", "./assets/avatars/explorador.webp", "./assets/avatars/felipe-ii.webp", "./assets/avatars/flamenco.webp", "./assets/avatars/hechicera.webp", "./assets/avatars/ingrid-bergman.webp", "./assets/avatars/isabel-catolica.webp", "./assets/avatars/jirafa.webp", "./assets/avatars/juana-i.webp", "./assets/avatars/leon.webp", "./assets/avatars/lince.webp", "./assets/avatars/marie-curie.webp", "./assets/avatars/melies.webp", "./assets/avatars/ninja.webp", "./assets/avatars/panda.webp", "./assets/avatars/piloto-arcade.webp", "./assets/avatars/piloto-espacial.webp", "./assets/avatars/pinguino.webp", "./assets/avatars/pulpo.webp", "./assets/avatars/tigre.webp", "./assets/avatars/zorro.webp",
  "./assets/mode-walk-solo.webp", "./assets/mode-walk-multi.webp", "./assets/mode-walk-duel.webp",
  "./assets/menu-online.webp", "./assets/menu-local.webp", "./assets/menu-wifi.webp", "./assets/menu-private.webp",
  "./assets/voyage-collection-v1.webp", "./assets/voyage-daily-v1.webp", "./assets/voyage-duels-v1.webp", "./assets/voyage-journey-v1.webp", "./assets/voyage-account-v1.webp", "./assets/atlas-ocean-v1.webp", "./assets/ranking-trophy-v1.webp", "./assets/menu-quick.webp", "./assets/menu-daily.webp", "./assets/menu-collections.webp",
  "./js/nube/deployment.js", "./css/accounts.css", "./js/nube/firebase-client.js", "./js/jugador/account-storage.js", "./js/jugador/recent-players.js", "./js/nube/accounts.js", "./js/arranque/boot.js",
  "./privacidad.html", "./terminos.html", "./aviso-legal.html", "./soporte.html", "./borrar-cuenta.html", "./licencias.html",
  "./js/juego/engine.js", "./js/juego/final.js", "./js/juego/tournament.js", "./js/online/links.js", "./js/online/partida-en-curso.js",
  "./", "./index.html", "./js/interfaz/guia-modos.js", "./js/interfaz/home-modes-v1.js", "./css/home-modes-v1.css", "./css/guia-modos.css", "./css/splash.css", "./js/arranque/solo-app.js", "./js/arranque/splash.js", "./css/styles.css", "./css/edition.css", "./css/atlas-voyage.css", "./css/navigation-nautical.css", "./css/guide-journal.css", "./css/tutorial.css", "./js/interfaz/tutorial.js", "./assets/guide-notebook-v1.webp", "./assets/saved-journey-v1.webp", "./service-worker-258.js", "./mazos/cards.js", "./mazos/movies.js", "./mazos/music.js", "./mazos/videogames.js",
  "./mazos/animals.js", "./mazos/lifespan.js", "./mazos/speed.js", "./mazos/inventos.js", "./mazos/mundo.js", "./mazos/astronomy.js",
  "./mazos/medicine.js", "./mazos/countries.js", "./mazos/population.js", "./mazos/idiomas.js", "./mazos/distances.js", "./js/juego/modes.js", "./js/jugador/storage.js", "./js/jugador/saves.js", "./js/arranque/updates.js", "./js/arranque/aviso-tienda.js", "./js/juego/session.js", "./js/jugador/avatares.js", "./js/jugador/moderacion.js", "./js/jugador/edad.js", "./js/jugador/bloqueo.js", "./js/jugador/identidad.js", "./js/jugador/enciclopedia.js", "./js/jugador/progreso.js", "./js/jugador/cartera.js", "./js/online/duelo.js", "./js/interfaz/starter-presentation.js", "./js/online/duelo-turnos.js", "./js/nube/push.js", "./js/nube/app-config.js", "./js/online/public-matchmaking.js", "./js/online/public-matchmaking-online.js", "./js/online/public-tables.js", "./js/sin-conexion/local-transport.js", "./js/sin-conexion/local-peer.js", "./js/sin-conexion/local-room.js", "./js/sin-conexion/local-session.js", "./js/sin-conexion/local-share.js", "./vendor/qr/qrcode-generator.js", "./js/sin-conexion/qr-encode.js", "./js/sin-conexion/qr-scanner.js", "./js/sin-conexion/local-multiplayer.js", "./vendor/qr/jsqr.js",
  "./js/juego/ghost.js", "./js/interfaz/drag.js", "./js/interfaz/swipe.js", "./js/interfaz/a11y.js", "./js/interfaz/mapa.js", "./js/interfaz/settings.js", "./js/interfaz/effects.js", "./js/interfaz/sonidos.js", "./js/interfaz/mesa-escala.js", "./css/mesa-escala.css", "./css/tablet.css", "./vendor/firebase/firebase-app.js", "./vendor/firebase/firebase-auth.js", "./vendor/firebase/firebase-firestore.js", "./vendor/firebase/firebase-app-check.js", "./vendor/firebase/firebase-functions.js", "./js/interfaz/immersion.js", "./js/juego/app.js", "./js/online/online.js",
  "./manifest.webmanifest", "./manifest.en.webmanifest", "./icon.svg", "./assets/continuum-emblem-800.webp", "./assets/continuum-splash-blue-v5.webp",
  "./assets/splash-card-marathon.webp", "./assets/splash-card-hippocrates.webp", "./assets/splash-card-vesuvius.webp", "./assets/splash-clouds-mask.svg",
  "./assets/home-door-jugar.webp",
  "./assets/difficulty-easy-v1.webp", "./assets/difficulty-normal-v1.webp", "./assets/difficulty-hard-v1.webp", "./assets/difficulty-expert-v1.webp",
  "./assets/world-cards/5009-battle-marathon.webp", "./assets/medicine-cards/9001-hippocratic-corpus.webp", "./assets/astronomy-cards/first-earth-photo.webp",
  "./assets/world-cards/5022-vesuvius-eruption.webp", "./assets/world-cards/5002-great-pyramid-giza.webp",
  "./assets/hero-history-400.webp", "./assets/hero-history-700.webp",
  "./assets/hero-entertainment-400.webp", "./assets/hero-entertainment-700.webp", "./assets/hero-science-400.webp",
  "./assets/hero-science-700.webp", "./assets/hero-nature-400.webp", "./assets/hero-nature-700.webp",
  "./assets/hero-geography-400.webp", "./assets/hero-geography-700.webp", "./assets/hero-mixed-400.webp",
  "./assets/hero-mixed-700.webp",
  "./assets/country-cards/2001.webp",
  "./assets/country-cards/2002.webp",
  "./assets/country-cards/2003.webp",
  "./assets/country-cards/2004.webp",
  "./assets/country-cards/2005.webp",
  "./assets/country-cards/2006.webp",
  "./assets/country-cards/2007.webp",
  "./assets/country-cards/2008.webp",
  "./assets/country-cards/2009.webp",
  "./assets/country-cards/2010.webp",
  "./assets/country-cards/2011.webp",
  "./assets/country-cards/2012.webp",
  "./assets/country-cards/2013.webp",
  "./assets/country-cards/2014.webp",
  "./assets/country-cards/2015.webp",
  "./assets/country-cards/2016.webp",
  "./assets/country-cards/2017.webp",
  "./assets/country-cards/2018.webp",
  "./assets/country-cards/2019.webp",
  "./assets/country-cards/2020.webp",
  "./assets/country-cards/2021.webp",
  "./assets/country-cards/2022.webp",
  "./assets/country-cards/2023.webp",
  "./assets/country-cards/2024.webp",
  "./assets/country-cards/2025.webp",
  "./assets/country-cards/2026.webp",
  "./assets/country-cards/2027.webp",
  "./assets/country-cards/2028.webp",
  "./assets/country-cards/2029.webp",
  "./assets/country-cards/2030.webp",
  "./assets/country-cards/2031.webp",
  "./assets/country-cards/2032.webp",
  "./assets/country-cards/2033.webp",
  "./assets/country-cards/2034.webp",
  "./assets/country-cards/2035.webp",
  "./assets/country-cards/2036.webp",
  "./assets/country-cards/2037.webp",
  "./assets/country-cards/2038.webp",
  "./assets/country-cards/2039.webp",
  "./assets/country-cards/2040.webp",
  "./assets/country-cards/2041.webp",
  "./assets/country-cards/2042.webp",
  "./assets/country-cards/2043.webp",
  "./assets/country-cards/2044.webp",
  "./assets/country-cards/2045.webp",
  "./assets/country-cards/2046.webp",
  "./assets/country-cards/2047.webp",
  "./assets/country-cards/2048.webp",
  "./assets/country-cards/2049.webp",
  "./assets/country-cards/2050.webp",
  "./assets/country-cards/2051.webp",
  "./assets/country-cards/2060.webp",
  "./assets/country-cards/2061.webp",
  "./assets/country-cards/2062.webp",
  "./assets/country-cards/2063.webp",
  "./assets/country-cards/2064.webp",
  "./assets/country-cards/2065.webp",
  "./assets/country-cards/2066.webp",
  "./assets/country-cards/2067.webp",
  "./assets/country-cards/2068.webp",
  "./assets/country-cards/2069.webp",
  "./assets/country-cards/2070.webp",
  "./assets/country-cards/2071.webp",
  "./assets/country-cards/2052.webp",
  "./assets/country-cards/2053.webp",
  "./assets/country-cards/2054.webp",
  "./assets/country-cards/2055.webp",
  "./assets/country-cards/2056.webp",
  "./assets/country-cards/2057.webp",
  "./assets/country-cards/2058.webp",
  "./assets/country-cards/2059.webp",
  "./assets/population-cards/3001.webp",
  "./assets/population-cards/3002.webp",
  "./assets/population-cards/3003.webp",
  "./assets/population-cards/3004.webp",
  "./assets/population-cards/3005.webp",
  "./assets/population-cards/3006.webp",
  "./assets/population-cards/3007.webp",
  "./assets/population-cards/3008.webp",
  "./assets/population-cards/3009.webp",
  "./assets/population-cards/3010.webp",
  "./assets/population-cards/3011.webp",
  "./assets/population-cards/3012.webp",
  "./assets/population-cards/3013.webp",
  "./assets/population-cards/3014.webp",
  "./assets/population-cards/3015.webp",
  "./assets/population-cards/3016.webp",
  "./assets/population-cards/3017.webp",
  "./assets/population-cards/3018.webp",
  "./assets/population-cards/3019.webp",
  "./assets/population-cards/3020.webp",
  "./assets/population-cards/3021.webp",
  "./assets/population-cards/3022.webp",
  "./assets/population-cards/3023.webp",
  "./assets/population-cards/3024.webp",
  "./assets/population-cards/3025.webp",
  "./assets/population-cards/3026.webp",
  "./assets/population-cards/3027.webp",
  "./assets/population-cards/3028.webp",
  "./assets/population-cards/3029.webp",
  "./assets/population-cards/3030.webp",
  "./assets/population-cards/3031.webp",
  "./assets/population-cards/3032.webp",
  "./assets/population-cards/3033.webp",
  "./assets/population-cards/3034.webp",
  "./assets/population-cards/3035.webp",
  "./assets/population-cards/3036.webp",
  "./assets/population-cards/3037.webp",
  "./assets/population-cards/3038.webp",
  "./assets/population-cards/3039.webp",
  "./assets/population-cards/3040.webp",
  "./assets/population-cards/3041.webp",
  "./assets/population-cards/3042.webp",
  "./assets/population-cards/3043.webp",
  "./assets/population-cards/3044.webp",
  "./assets/population-cards/3045.webp",
  "./assets/population-cards/3046.webp",
  "./assets/population-cards/3047.webp",
  "./assets/population-cards/3048.webp",
  "./assets/population-cards/3049.webp",
  "./assets/population-cards/3050.webp",
  "./assets/population-cards/3051.webp",
  "./assets/population-cards/3052.webp",
  "./assets/population-cards/3053.webp",
  "./assets/population-cards/3054.webp",
  "./assets/population-cards/3055.webp",
  "./assets/population-cards/3056.webp",
  "./assets/population-cards/3057.webp",
  "./assets/population-cards/3058.webp",
  "./assets/population-cards/3059.webp",
  "./assets/population-cards/3060.webp",
  "./assets/population-cards/3061.webp",
  "./assets/population-cards/3062.webp",
  "./assets/population-cards/3063.webp",
  "./assets/population-cards/3064.webp",
  "./assets/population-cards/3065.webp",
  "./assets/population-cards/3066.webp",
  "./assets/population-cards/3067.webp",
  "./assets/population-cards/3068.webp",
  "./assets/population-cards/3069.webp",
  "./assets/population-cards/3070.webp",
  "./assets/population-cards/3071.webp",
  "./assets/population-cards/3072.webp",
  "./assets/population-cards/3073.webp",
  "./assets/population-cards/3074.webp",
  "./assets/population-cards/3075.webp",
  "./assets/population-cards/3076.webp",
  "./assets/population-cards/3077.webp",
  "./assets/language-cards/14001.webp",
  "./assets/language-cards/14002.webp",
  "./assets/language-cards/14003.webp",
  "./assets/language-cards/14004.webp",
  "./assets/language-cards/14005.webp",
  "./assets/language-cards/14006.webp",
  "./assets/language-cards/14007.webp",
  "./assets/language-cards/14008.webp",
  "./assets/language-cards/14009.webp",
  "./assets/language-cards/14010.webp",
  "./assets/language-cards/14011.webp",
  "./assets/language-cards/14012.webp",
  "./assets/language-cards/14013.webp",
  "./assets/language-cards/14014.webp",
  "./assets/language-cards/14015.webp",
  "./assets/language-cards/14016.webp",
  "./assets/language-cards/14017.webp",
  "./assets/language-cards/14018.webp",
  "./assets/language-cards/14019.webp",
  "./assets/language-cards/14020.webp",
  "./assets/language-cards/14021.webp",
  "./assets/language-cards/14022.webp",
  "./assets/language-cards/14023.webp",
  "./assets/language-cards/14024.webp",
  "./assets/language-cards/14025.webp",
  "./assets/language-cards/14026.webp",
  "./assets/language-cards/14027.webp",
  "./assets/language-cards/14028.webp",
  "./assets/language-cards/14029.webp",
  "./assets/language-cards/14030.webp",
  "./assets/language-cards/14031.webp",
  "./assets/language-cards/14032.webp",
  "./assets/language-cards/14033.webp",
  "./assets/language-cards/14034.webp",
  "./assets/language-cards/14035.webp",
  "./assets/language-cards/14036.webp",
  "./assets/language-cards/14037.webp",
  "./assets/language-cards/14038.webp",
  "./assets/language-cards/14039.webp",
  "./assets/language-cards/14040.webp",
  "./assets/language-cards/14041.webp",
  "./assets/language-cards/14042.webp",
  "./assets/language-cards/14043.webp",
  "./assets/language-cards/14044.webp",
  "./assets/language-cards/14045.webp",
  "./assets/language-cards/14046.webp",
  "./assets/language-cards/14047.webp",
  "./assets/language-cards/14048.webp",
  "./assets/language-cards/14049.webp",
  "./assets/language-cards/14050.webp"
];

self.addEventListener("install", event => {
  // Una caché de aplicación nueva no basta si la caché HTTP aún considera frescos los
  // archivos antiguos. Cada instalación debe obtener realmente la versión publicada.
  event.waitUntil(caches.open(CACHE)
    // La versión va en la URL: la CDN de GitHub Pages puede tardar en soltar un archivo
    // viejo, y sin ella una versión nueva podía guardar código nuevo con estilos viejos.
    // La ruta `fetch` busca ignorando la consulta, así que cada archivo se sigue sirviendo
    // por su ruta de siempre.
    .then(cache => cache.addAll(ASSETS.map(url => new Request(`${url}${url.includes("?") ? "&" : "?"}v=${CACHE}`, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const obsolete = keys.filter(key => key !== CACHE && /^(continuum-|hilo-modos-)/.test(key));
    await Promise.all(obsolete.map(key => caches.delete(key)));
    await self.clients.claim();
    // Una actualización ya preparada debe sustituir la página que aún ejecuta los
    // archivos de la caché anterior. La partida está persistida antes de cada repintado,
    // así que recargar conserva el punto exacto y evita dejar Safari en una versión mixta.
    // Pero recargar en seco podía pillar a alguien escribiendo (el nombre en la
    // bienvenida): se le avisa a la página, que recarga cuando no se está escribiendo.
    // La página que no conteste —una versión anterior— se recarga como siempre.
    if (obsolete.length) {
      const clients = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))
        .filter(client => client.url.startsWith(self.registration.scope));
      const direct = [];
      for (const client of clients) {
        if (typeof client.postMessage === "function" && client.id) {
          client.postMessage({ type: "VERSION_READY", version: CACHE });
          setTimeout(() => { if (!acknowledged.has(client.id)) client.navigate(client.url).catch(() => null); }, ACK_WAIT);
        } else direct.push(client);
      }
      await Promise.all(direct.map(client => client.navigate(client.url).catch(() => null)));
    }
  })());
});

// Páginas que ya han recibido el aviso y recargarán ellas mismas en un momento tranquilo.
const acknowledged = new Set();
const ACK_WAIT = 4000;

// Mantener la petición explícita por compatibilidad con clientes de versiones anteriores.
self.addEventListener("message", event => {
  if (event.data?.type === "VERSION_ACK") { if (event.source?.id) acknowledged.add(event.source.id); return; }
  if (event.data?.type !== "ACTIVATE_UPDATE") return;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(clients => {
    const own = clients.filter(client => client.url.startsWith(self.registration.scope));
    if (own.length > 1) event.source?.postMessage({ type: "UPDATE_BLOCKED" });
    else return self.skipWaiting();
  }));
});

// Cada versión sirve su propia copia estable; nunca mezcla código de dos despliegues.
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url, self.location.href);
  if (url.origin !== self.location.origin) return;
  // La página de descarga de la web no se guarda: siempre llega la última que se haya publicado.
  if (url.pathname.endsWith("/descargar.html") || url.pathname.endsWith("/descargar.en.html")) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = await cache.match(event.request, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const response = await fetch(event.request);
      if (response.ok && response.type === "basic") {
        try { await cache.put(event.request, response.clone()); } catch { /* La red sigue disponible aunque no quepa la imagen. */ }
      }
      return response;
    } catch {
      return event.request.mode === "navigate" ? (await cache.match("./index.html", { ignoreSearch: true })) || Response.error() : Response.error();
    }
  })());
});
