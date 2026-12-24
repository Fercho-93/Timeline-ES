# Idiomas de Continuum

La versión 942 incluye español e inglés británico. Se elige el idioma en la portada o en Ajustes. El español es la opción inicial. Cada dispositivo guarda su elección en `continuum-language-v1`, incluso antes de entrar con una cuenta. Si el almacenamiento está bloqueado, la elección dura hasta cerrar la sesión de la aplicación.

## Qué se conserva al cambiar de idioma

Los motores de juego siguen usando las cartas originales de `mazos/`, los mismos identificadores y la misma unidad en cada eje. Una persona puede ver «Madrid — Berlín» y escribir «1.800 km» mientras su rival ve «Madrid — Berlin» y escribe «1,800 km». El juego recibe 1800 en ambos casos. El signo, los límites, la tolerancia de acierto y el desempate se calculan con las reglas de siempre.

Los enlaces, las semillas, las huellas de mazo y los guardados siguen en su formato original. Los nombres, los comentarios escritos y las direcciones de las fuentes se conservan. Los títulos de obras usan su nombre conocido en inglés cuando procede. El Atlas busca y ordena por el texto visible y oculta las cifras también en inglés.

## Dónde mantener las traducciones

- [language.js](../js/idiomas/language.js) lee la preferencia antes del arranque. El evento `continuum:language` actualiza la pantalla abierta sin volver a iniciar el juego.
- [catalog.js](../js/idiomas/catalog.js) relaciona cada carta con su traducción. Las 1.271 cartas de colecciones, incluidas las de reserva, están en `en-history.js`, `en-nature.js` y `en-reserve.js`. Cada fila contiene título, explicación, fecha especial opcional y, si hace falta, una versión para el Atlas que también oculta números escritos en palabras. Gran mezcla reutiliza esas cartas.
- Los 29 retos rápidos tienen 567 cartas en `en-quick-1.js` y `en-quick-2.js`. Se traducen título, valor visible, curiosidad y nota específica si la hay. El criterio, la fecha de referencia y el contexto pertenecen al reto.
- Los demás archivos `en-*.js` en [js/idiomas](../js/idiomas/) contienen los mensajes de cada pantalla. Al editar un texto en español, actualiza su entrada inglesa. Las frases variables usan patrones completos. Si se combinan nombres y cartas, traduce sólo los fragmentos de carta. El orden de los archivos en [index.html](../index.html) determina la prioridad de las reglas.
- [localize.js](../js/idiomas/localize.js) conserva los textos originales de los nodos y sus etiquetas accesibles. Para copiar texto de una pantalla ya traducida usa `originalText` u `originalClone`. Así se evita volver a traducir una cifra o comparar dos secciones por su etiqueta en idiomas distintos. [numbers.js](../js/idiomas/numbers.js) adapta las respuestas antes de que las lea el juego.
- Las páginas públicas tienen una versión `.en.html`. Las dos páginas de licencias se generan con [licencias.mjs](../scripts/licencias.mjs). La lista de precarga del [service worker](../service-worker-258.js) también alimenta el paquete móvil.

## Comprobaciones

| Comando | Cobertura |
| --- | --- |
| `node tests/idiomas.mjs` | Coherencia de los textos compartidos, mensajes de sala, duelos, podio, portada, Ajustes, valores, cambio de idioma en directo, ampliación de carta, nombres y campos editables. |
| `node tests/idiomas-cartas.mjs` | Títulos dentro de instrucciones, fichas del Atlas sin pistas, etiquetas y datos de cada reto, reparto, guardados y enlaces de duelo. |
| `npm run test:rapido` | Pruebas de juego, incluidas ambas pruebas de idioma. |
| `npm run test:online-e2e` | Partidas con Firebase local y Chromium, incluidos dos rivales que juegan en idiomas distintos. |
| `npm run test:reglas` | Contratos de Firestore en el emulador. |
| `npm run lint` y `npm run build` | Análisis estático y empaquetado. |

## Publicación y avisos

Para los avisos remotos, publica primero las reglas de Firestore que admiten el idioma opcional en cada token. Después publica las funciones de avisos y distribuye el cliente. Los tokens antiguos siguen recibiendo avisos en español hasta renovarse. En `appConfig/current`, un aviso personalizado puede añadir `messageEn`. Si falta esa traducción se muestra el aviso original completo.

La entrega de notificaciones, los permisos del sistema y la autenticación biométrica requieren comprobación en dispositivos físicos. El sistema operativo elige el idioma de los permisos nativos.
