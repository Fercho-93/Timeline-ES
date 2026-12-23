# Comprobaciones

Las versiones de las dependencias están fijadas en `package-lock.json`, así que se instalan
siempre las mismas. `node_modules` no se guarda en el repositorio.

```sh
npm ci

# Juego, guardado, mazos, cuentas, service worker, accesibilidad y build, más la comprobación
# de recursos y la auditoría de contenido. En serie: se para en el primer fallo.
npm test

# Lo mismo en paralelo, contando todos los fallos de una vez; admite filtros por texto:
# npm run test:rapido -- duelo cuentas
npm run test:rapido

# Reglas de Firestore contra el emulador oficial (necesita Java).
npm run test:reglas

# Las dos cosas.
npm run test:todo

# Pruebas con navegador de verdad (Playwright).
npm run test:navegador

# Muchos jugadores online a la vez: bots contra el emulador de Firestore (necesita Java).
npm run test:carga

# «Jugar online» de extremo a extremo, en Chromium contra los emuladores de Auth y Firestore.
npm run test:online-e2e
```

La lista de suites está en un solo sitio, [`suites.mjs`](suites.mjs), repartida en grupos
(`juego`, `reglas`, `carga`, `navegador`, `e2e` y `functions`); todas las órdenes de arriba y los
workflows la recorren con `scripts/run-tests.mjs`. Una suite nueva se añade a su grupo y a la
tabla de abajo: `readme-pruebas.mjs` falla si falta en cualquiera de los dos.

Dónde se ejecutan solas:

- `.github/workflows/pruebas.yml`, en cada propuesta de cambio y cada subida a `main`, sobre un
  clon limpio: `npm test`, `npm run test:reglas` y `npm run test:carga`, el build móvil con
  `npx cap sync` y la compilación de Android y de iPhone sin firma.
- `.github/workflows/reglas-firestore.yml`: `npm run test:reglas` antes de publicar las reglas.
- `.github/workflows/zoom-visual.yml`: el grupo `navegador` (Chromium y WebKit) cuando cambian
  los archivos de interfaz, y `test:online-e2e`.
- `.github/workflows/functions.yml`: el grupo `functions` (plazos de conservación, limpieza,
  borrado de cuenta y recordatorios de duelo) y la sintaxis de `functions/*.js` antes de
  publicar las Cloud Functions.

Cada suite se puede lanzar por separado con `node tests/<archivo>`. Las de navegador necesitan
Playwright y aceptan `PLAYWRIGHT_MODULE`, `CHROME_PATH` y `ENGINES=chromium` (para no exigir
WebKit).

## Qué comprueba cada archivo

Columna «Dónde»: **test** = `npm test`; **reglas** = `npm run test:reglas` (emulador);
**`test:carga`** = `npm run test:carga` (emulador);
**navegador** = Playwright, en `zoom-visual.yml` o con `npm run test:navegador`

| Archivo | Dónde | Qué comprueba |
| --- | --- | --- |
| `accesibilidad.mjs` | test | Foco tras repintar, capas como diálogos, región viva, contraste de bandas y de los temas Claro y Oscuro. |
| `actualizar.mjs` | test | La página «Actualizar Continuum» descarta el service worker y su caché sin borrar el perfil ni las partidas. |
| `apple-auth-rules.mjs` | reglas | Una cuenta de Apple se trata como un invitado y `appleBetaTesters` está cerrada. |
| `apple-auth.mjs` | test | Iniciar sesión con Apple: vinculación, reentrada, cierre de sesión y borrado con revocación. |
| `arte-catalogo.mjs` | test | Cada mazo de la página real tiene sus ilustraciones, sin mazos repetidos ni identificadores duplicados. |
| `atlas-aciertos.mjs` | test | Solo los aciertos propios desbloquean láminas del Atlas, también desde Gran mezcla y duelos. |
| `auditoria-correcciones.mjs` | test | Datos que la pasada de verificación del 20 de octubre de 2026 encontró equivocados, fijados para que no vuelvan por una edición descuidada. |
| `avatar-propio.mjs` | test | El avatar elegido en el Atlas es el que aparece en las partidas. |
| `avatares-duelos.mjs` | test | Un mismo UID conserva su avatar entre partidas, tamaños y cambios de alias. |
| `aviso-tienda.mjs` | test | El aviso de versión nueva en la App Store: compara versiones, enlaza a la ficha, se calla con «Ahora no» y solo actúa en la app de iPhone. |
| `board-fit-browser.mjs` | navegador | La mesa cabe al 100 % en móviles de distintos tamaños en todos los formatos. |
| `bloqueo-faceid.mjs` | test | «Proteger con Face ID»: solo en iPhone, capa al abrir y al volver tras un minuto, activarlo o quitarlo pide la cara, se retira solo si el iPhone ya no puede autenticar, y el plugin nativo con su permiso. |
| `borrado-cuenta.mjs` | test | El borrado de cuenta del servidor (`functions/account-purge.js`) con una base en memoria: borra todo lo de la cuenta, incluidas las filas de ranking y subcolecciones, sin tocar otras cuentas, y a la vez (no fila a fila). |
| `build-movil.mjs` | test | `npm run build` deja un `dist/` completo y sincronizado con `capacitor.config.json`. |
| `camera-permissions.mjs` | test | Las declaraciones de cámara de iOS y Android que necesita leer un QR. |
| `card-text.mjs` | test | El texto de las cartas se ajusta sin partir palabras y recupera su tamaño. |
| `carga-online.mjs` | `test:carga` | Muchos jugadores online a la vez con los bots de `scripts/carga.mjs`: 60 personas buscan partida a la vez y todas se sientan, sin errores, sin mesas de una persona ni por encima de su capacidad y a tiempo; con 60 o 150 mesas abiertas, el tablón no lee más de 50 por consulta. |
| `cartera.mjs` | test | La cartera: un mazo cerrado a mano se respeta en todos los rincones del juego. |
| `colecciones-publicadas.mjs` | test | El catálogo de la tienda: de Grandes colecciones solo Historia, Naturaleza y Geografía; Entretenimiento, Ciencia y Gran mezcla no aparecen en ninguna pantalla, ni con candado ni a la venta, y vuelven al publicarlas. |
| `cifras.mjs` | test | Duelo de cifras: puntos por cercanía y rapidez, carga útil recalculada y reloj que no se para. |
| `compartir-local.mjs` | test | La señal de la sala Wi-Fi viaja por «compartir» del sistema o por el portapapeles. |
| `compatibilidad-version-anterior.mjs` | reglas | Las reglas nuevas aceptan las salas y escrituras de la versión anterior de la app. |
| `competicion-turnos.mjs` | test | Competición de varios temas dentro de un duelo por turnos. |
| `competicion-enlace.mjs` | test | Competición con las mismas cartas por enlace: formulario, formato del enlace, partida de las dos partes, guardado aparte y reloj. |
| `competicion-wifi.mjs` | test | Competición por rondas en la sala Wi-Fi, con las mismas reglas que la sala online. |
| `conexion-nativa.mjs` | test | Entrada en salas desde enlaces nativos y antiguos, y fallos de red o del servidor. |
| `config-remota-reglas.mjs` | reglas | `appConfig/current`: lectura con sesión, ninguna escritura ni listado desde clientes. |
| `config-remota.mjs` | test | El cartel remoto: pide actualizar, pausa el online, levanta la pausa y no hace nada si no puede leerse. |
| `confirmacion-extremos.mjs` | test | El botón de confirmar se ve y recibe el foco en los dos extremos de la línea. |
| `cuentas-reglas.mjs` | reglas | Invitados, aislamiento, nombres, revisiones, privacidad del ranking y borrado. |
| `cuentas.mjs` | test | Alta automática, reentrada, fallo de red, cambio de nombre, ranking, aislamiento y conflictos. |
| `despliegue.mjs` | test | `js/nube/deployment.js`: qué plataformas tienen App Check; pasar `audience` a «public» no cierra las salas del iPhone. |
| `diagnostico.mjs` | test | Un error sin capturar enseña un aviso con versión, pantalla y mazo en vez de una pantalla en blanco. |
| `duelo-layout.mjs` | navegador | Maquetación de los duelos por turnos en móvil y escritorio, sin desbordamiento. |
| `duelo-policy.cjs` | test (y `functions.yml`) | Recordatorios a las 24 h y a los 3 días, caducidad a los 7 días y textos de los avisos; el repaso horario (`functions/duel-maintenance.js`) lee solo los campos necesarios, va del más antiguo al más reciente, para a tiempo, sigue en la ejecución siguiente y funciona sin el índice compuesto. |
| `duelo-state.mjs` | test | Duelo por turnos sin pantalla de listo: envío pendiente, reintento e idempotencia. |
| `duelo-turnos-reglas.mjs` | reglas | Reglas de los duelos por turnos: cuota, tiempo por carta, turnos, bloqueo y archivo. |
| `duelo.mjs` | test | Duelo por enlace: mismas cartas en dos móviles, carga útil y enlaces manipulados o de otra versión. |
| `duelos-amigos-browser.mjs` | navegador | La lista de duelos a 360 y 393 px, sin desbordamiento ni texto cortado. |
| `jugada-rival-browser.mjs` | navegador | Al entrar en un duelo de Retos rápidos sale lo que ha hecho el rival, con el reloj parado hasta «Seguir», y no se repite. |
| `duelos-acuerdo.mjs` | test (y `functions.yml`) | El acuerdo sobre los avisos de los duelos: partidas enteras en los dos juegos con el aviso justo en cada paso, recordatorios, plazos y la tabla de `docs/DUELOS-ASINCRONOS.md`. |
| `duelos-amigos-regresion.mjs` | test | Compatibilidad de los duelos de Retos rápidos con la huella del catálogo. |
| `edad.mjs` | test | La pregunta de edad (14 años, permiso de los padres), el modo sin conexión de un menor sin permiso y el cambio desde Ajustes. |
| `edicion.mjs` | test | Temas Claro y Oscuro, migración de preferencias antiguas y la portada animada. |
| `efectos.mjs` | test | Sonidos, vibración y efectos opcionales, fallos de audio y foco al ampliar. |
| `enciclopedia.mjs` | test | Búsqueda y filtros de la enciclopedia, láminas selladas hasta jugar la carta y que no aparezca en partida. |
| `enlaces-legales.mjs` | test | Las páginas legales se abren por su dirección pública en la app de iPhone, donde un enlace relativo no abre nada. |
| `entrada-multijugador.mjs` | test | La entrada a una sala prioriza unirse con invitación y los avisos son coherentes. |
| `entrada-por-enlace.mjs` | reglas | La primera instantánea al entrar por enlace llega de la caché y no se confunde con una expulsión. |
| `entry-board-browser.mjs` | navegador | Recorre las puertas del inicio hasta la mesa jugable o la sala de espera. |
| `estabilizacion.mjs` | test | Competición guardada, versiones de guardado, almacenamiento lleno y actualizaciones en partida. |
| `fantasma-online.mjs` | reglas | `js/online/online.js` real con dos clientes: Fantasma y Pulso contra las reglas, y escrituras tramposas rechazadas. |
| `fantasma.mjs` | test | 90.000 repartos deterministas del Fantasma, su uso, duración y dificultades del solitario. |
| `final-helper.mjs` | (auxiliar) | Ayuda compartida para terminar una final numérica local en otras pruebas. |
| `final-reto-diario-browser.mjs` | navegador | El reto diario termina en la misma pantalla en Grandes colecciones y en Retos rápidos, con su repaso de cartas falladas. |
| `final-reglas.mjs` | reglas | Final privada: respuestas secretas, recibos atómicos, inmutabilidad y nueve finalistas. |
| `final.mjs` | test | La cifra correcta de la final se comprueba contra la carta. |
| `firebase-local.mjs` | test | El SDK de Firebase va dentro de la app (`vendor/firebase/`), coincide con el instalado y viaja en el paquete móvil y en la caché. |
| `game-fixture.mjs` | (auxiliar) | Prepara `index.html` para arrancar las pruebas después del acceso y la bienvenida. |
| `guia-modos.mjs` | test | La lámina al entrar en Jugar solo, con amigos y online: la tira de cómo se juega, la tabla Grandes colecciones \| Retos rápidos fila a fila (pictogramas con su regla en `aria-label` y rótulos de ≤4 palabras) y el bloque final en grupo; lo que cuenta, contra las reglas. Se retira con un toque, se va con su pantalla y «No volver a mostrar» la apaga. |
| `identidad-fixture.js` | (auxiliar) | Identidad de prueba ya elegida para las suites que no prueban la bienvenida. |
| `identidad.mjs` | test | La bienvenida: el avatar del invitado y el nombre editable sin perderlo. |
| `idiomas-cartas.mjs` | test | Catálogos en inglés, Atlas y equivalencia de barajas, guardados y enlaces de duelo. |
| `idiomas.mjs` | test | Cambio de idioma en directo, cifras, nombres, enlaces, formularios y ampliación de cartas. |
| `imagenes-retos-rapidos.mjs` | test | Cada carta de Retos rápidos usa una ilustración propia que existe y coincide con su posición. |
| `imagenes-unicas.mjs` | test | Ninguna ilustración de carta repite exactamente los píxeles de otra. |
| `integridad-reglas.mjs` | reglas | Conservación de cartas, victoria, salidas, desempates y cuota de altas en las salas. |
| `interfaz-atlas.mjs` | test | Barra inferior, Atlas y títulos legibles. |
| `intro-directa.mjs` | test | El acceso inicial no depende del antiguo cofre, de su vídeo ni del almacenamiento. |
| `invitaciones-app.mjs` | test | «Unirme» acepta el enlace entero, su parte final o el código suelto. |
| `jugadores-recientes.mjs` | test | Un solo móvil recuerda los nombres de los jugadores recientes. |
| `legal.mjs` | test | Condiciones de uso, aviso legal, soporte y página de borrado: enlaces y anclas, caché, app móvil, coherencia con la política y lista de huecos `[PENDIENTE: …]` por rellenar. |
| `limpieza-tope.mjs` | test | La limpieza del servidor (`functions/purge.js`) tiene plazo mínimo de un día y tope de borrados por ejecución; lee solo fechas, borra en bloque (las salas con sus subcolecciones), para antes del corte y reanuda en la ejecución siguiente; ranking e invitados (con cursor) incluidos. |
| `mano-carrusel-browser.mjs` | navegador | La mano en abanico gira como un carrusel con gestos táctiles reales y siempre deja una carta elegida en el centro. |
| `mapa-proyecto.mjs` | test | `MAPA_DEL_PROYECTO.md` explica cada script de `js/` y cada hoja de `css/`, cada uno en la tabla de su carpeta, y no cita ninguno que ya no exista. |
| `marca.mjs` | test | Nombre Continuum en la web, iOS, manifiesto, paquete, documentación y pantallas, sin la marca antigua. |
| `mazos.mjs` | test | Integridad de todos los mazos: repeticiones, huecos, espaciado y cifras que el redondeo no confunda. |
| `lanzamiento-reglas.mjs` | reglas | Lo cerrado antes de las tiendas: retos solo a quien ya jugó contigo, nombres que no se hacen pasar por el juego, documentos que no se inflan, mesas públicas sin secuestro ni expulsiones de quien sigue jugando, cuota de denuncias y turnos de Retos rápidos que se fuerzan si alguien no responde. |
| `moderacion-reglas.mjs` | reglas | Nombres reservados, el nombre se libera al borrar el perfil, denuncias de solo escritura y topes de tamaño. |
| `moderacion.mjs` | test | El filtro de nombres (ofensivos y reservados bloqueados, nombres normales intactos) y el botón de denuncia. |
| `partida-en-curso.mjs` | test | La partida online en curso se apunta, se ofrece con «Volver a la partida», se borra al terminarla y caduca en un día. |
| `motor-enlaces.mjs` | test | Los enlaces del dominio propio y de GitHub se aceptan, con y sin `www`; otras rutas no. |
| `motor-invariantes.mjs` | test | Motor puro: inmutabilidad, conservación de cartas, Pulso e índices inválidos. |
| `movimiento.mjs` | test | Navegación, arrastre con el dedo, deslizar para volver, foco y movimiento reducido. |
| `multijugador-cercano.mjs` | test | Salas cercanas entre iPhones con un sistema simulado, incluido el código de 4 cifras. |
| `multijugador-local.mjs` | test | La sala Wi-Fi sobre el DOM real: crear, vestíbulo y partida entera con transporte simulado. |
| `navegacion-volver-browser.mjs` | navegador | En cada pantalla se ve la flecha de volver y lleva a la anterior. |
| `navegacion-volver.mjs` | test | La flecha de volver lleva a la pantalla inmediatamente anterior, también en Retos rápidos. |
| `nombres-salas.mjs` | test | Los nombres escritos al crear o unirse a una sala pasan por el mismo filtro de nombres que el perfil. |
| `online-e2e-harness.mjs` | (auxiliar) | Arnés de `online-e2e.mjs`: la app real en Chromium contra los emuladores. |
| `online-e2e.mjs` | `test:online-e2e` | «Jugar online» con varias personas a la vez: mesas, sala de espera, salida y relevo. |
| `avatar-rival-e2e.mjs` | `test:online-e2e` | El avatar que alguien elige es el que ven los demás, aunque no esté en el ranking público (`playerAvatars`). |
| `duelos-e2e.mjs` | `test:online-e2e` | Los duelos por turnos entre dos móviles, en Retos rápidos y Grandes colecciones: mandar, aceptar, ver en directo lo que juega el otro, que la lista y el inicio digan solos a quién le toca, y no dejar al rival esperando al cerrar el juego. |
| `volver-partida-e2e.mjs` | `test:online-e2e` | Salir de una mesa online (o cerrar el juego) y volver con «Volver a la partida»: la mesa sigue al día y se sigue jugando. |
| `orden-salida-online.mjs` | reglas | Minijuego de quién empieza y relevo del anfitrión en mesas públicas, con `js/online/online.js` real. |
| `partida-local.mjs` | test | Partidas completas de un solo móvil sobre el DOM real. |
| `partidas-al-azar.mjs` | test | Partidas reproducibles en cuatro mazos: sin bloqueos y sin cartas creadas ni perdidas. |
| `presencia-reglas.mjs` | reglas | Presencia privada, reloj del servidor y relevo tras inactividad. |
| `preview.html` | (`npm run dev`) | Página para revisar la interfaz a 360, 390, 430, 768 y 1080 px. |
| `progreso.mjs` | test | Estadísticas, logros y la pantalla del perfil con almacenamiento vacío, dañado o antiguo. |
| `public-matchmaking-rules.mjs` | reglas | Colas y mesas públicas: carreras, capacidad, versiones y cuota. |
| `public-matchmaking.mjs` | test | Claves de cola, capacidad de 2 a 4 y compatibilidad de mesas. |
| `pulso.mjs` | test | El Pulso: cuándo se ofrece, aciertos y fallos, escudo de ronda y cartas que no se pierden. |
| `push-apagado.mjs` | test | Avisos push del móvil: interruptor por plataforma (`deployment.nativePush`, que exige `aps-environment` o `google-services.json` para encenderse); al abrir la app no se pide permiso, se pide al crear o aceptar un duelo. |
| `qr-local.mjs` | test | El QR de invitación se genera y se decodifica de verdad con `jsQR`. |
| `quick-challenges-browser.mjs` | navegador | Retos rápidos en un solo móvil, en Chromium. |
| `quick-challenges.mjs` | test | Catálogo de Retos rápidos: curiosidades, fuentes trazables y motor. |
| `retos-un-movil.mjs` | test | Retos rápidos en un solo móvil: el reto diario a medias se guarda aparte (empezar otra partida no lo borra), el reloj no corre mientras se pasa el móvil y «Guardar y salir» lo congela. |
| `quick-coleccion.mjs` | test | Retos rápidos en solitario: cuatro mazos al azar cada día (rotación por el catálogo), tarjeta de partida a medias y colección agrupada en empezados, nuevos y completos; cada acierto propio entra en la colección y suma en el ranking de descubrimientos. |
| `quick-duelo.mjs` | test | Duelo de Retos rápidos por enlace con los mismos mazos. |
| `quick-formats-browser.mjs` | navegador | Formatos de Retos rápidos con varios móviles, cada uno con su nombre. |
| `quick-online-rules.mjs` | reglas | Salas de Retos rápidos: cuota, comandos firmados, turnos y salida. |
| `quick-permissions.mjs` | test | Aviso de permisos en español y conservación de la jugada pendiente. |
| `quick-room.mjs` | test | Sala de Retos rápidos: capacidad, identidad, turnos, revisiones y quién empieza. |
| `ranking-inicio.mjs` | test | El marcador del inicio y lo que suma cada reto diario al ranking. |
| `readme-pruebas.mjs` | test | Cada archivo de `tests/` tiene su fila en este README y ninguna fila apunta a un archivo que ya no existe. |
| `recarga.mjs` | test | Recargar vuelve al Inicio; la partida en solitario guardada se sigue sin repartir otra carta. |
| `referencias-animales.mjs` | test | Empates reales y cifras próximas de los mazos de animales sobre el DOM. |
| `referencias-idiomas.mjs` | test | Las 50 cartas de idiomas tienen su lámina WebP vertical, ligera y bien enlazada. |
| `referencias-paises.mjs` | test | Huellas de las láminas de países revisadas a mano. |
| `referencias-poblacion.mjs` | test | Referencias y láminas del mazo de población. |
| `reglas-firestore.mjs` | reglas | Quién puede escribir en una sala y qué: entrar, empezar, colocar, saltar, expulsar y trampas. |
| `reglas-superficie.mjs` | test | Lee `firestore.rules` sin emulador: nada público, ningún `write` abierto, ninguna escritura sin sesión y la lista exacta de borrados que un cliente puede hacer. |
| `rendimiento-browser.mjs` | navegador | Con la CPU 4× más lenta (Chromium): el Inicio sale a tiempo, cada toque de una partida se ve en el fotograma siguiente sin pasar de su límite, apenas se pierden fotogramas, una mesa de 10 jugadores no cuesta mucho más que una de 2 y la memoria y los nodos no crecen al encadenar partidas. Guarda sus cifras en `test-results/rendimiento/`. |
| `result-preview.mjs` | test | La pantalla de resultado: acierto, corrección del fallo, foco y movimiento reducido. |
| `reto-diario.mjs` | test | La marca del reto diario compartida por colecciones y Retos rápidos: racha, día repetido, saltos de día, recorte a 60 días y cruce de medianoche. |
| `retencion.mjs` | test | Los plazos de `functions/retention.js` coinciden con la política, y `PRIVACIDAD.md` y `privacidad.html` tienen las mismas secciones. |
| `revancha-local.mjs` | test | La revancha en un solo móvil recupera la mesa anterior. |
| `reverso-mano.mjs` | test | La mano enseña el reverso de la colección en todos los modos. |
| `ritmo.mjs` | test | Los poderes se eligen con sus interruptores en la configuración. |
| `sala-local.mjs` | test | El reductor puro de la sala Wi-Fi: una partida entera en Node. |
| `scroll-estable.mjs` | test | La entrada animada de una colección (`unrollCollection`) libera sus capas al terminar o al interrumpirse y, con movimiento reducido, no anima ni oculta el contenido. |
| `service-worker.mjs` | test | Qué versión ve el móvil: caché por versión, refresco y precarga de todo lo que pide `index.html`. |
| `sesion-local.mjs` | test | La sesión que une sala y transporte Wi-Fi, sin WebRTC real. |
| `sintaxis.mjs` | test | Que todos los archivos del juego parsean, `js/online/online.js` incluido (ese lo ejecutan entero `fantasma-online.mjs` y `orden-salida-online.mjs` contra el emulador, y `online-e2e.mjs` en Chromium). |
| `solitario.mjs` | test | Solitario, reto diario, confirmación al colocar y llegada animada de las cartas automáticas. |
| `sorteo-online-reglas.mjs` | reglas | El sorteo de quién empieza en las salas online contra las reglas. |
| `tablet-browser.mjs` | navegador | Tabletas en un navegador real: dos columnas con medidas reales en horizontal, mesa a escala en vertical y en móvil. |
| `tablet.mjs` | test | `css/tablet.css` y cuándo la mesa deja de escalarse como un iPhone (móvil, tableta vertical y tableta horizontal). |
| `tiempo.mjs` | test | Tiempo por carta (sin tiempo, 15, 20 o 30 s) en todas las configuraciones; al agotarse, fallo. El plazo no corre mientras el tablero coloca cartas (Experto), mientras sube la mano en un solo móvil ni bajo la portada del siguiente reto rápido. |
| `tournament.mjs` | test | Competición por rondas desde un solo móvil y sus ajustes. |
| `transitions-browser.mjs` | navegador | Transiciones en Chromium móvil, con y sin movimiento reducido. |
| `transporte-local.mjs` | test | Señal WebRTC compacta para el QR y mensajes del canal. |
| `turn-duel-layout-browser.mjs` | navegador | Maquetación de un turno activo de duelo. |
| `valores-repetidos.mjs` | test | Un reparto no lleva dos cartas con el mismo valor, y con semilla es reproducible. |
| `version-cache.mjs` | test | La versión de caché coincide en el service worker, `js/arranque/updates.js` y los `?v=` de `index.html` (`npm run version:bump` los sube a la vez). |
| `wow.mjs` | test | Pantalla final del Atlas: abanico, logros nuevos y movimiento reducido. |
| `zoom-browser.mjs` | navegador | El zoom de la mesa en un navegador real: las imágenes no se encogen. |
| `zoom.mjs` | test | Zoom simulado: escala, desplazamiento, límites y conservación del DOM. |

Además, `npm test` ejecuta `scripts/check-assets.mjs` (dimensiones, decodificación y presupuesto
de peso de las imágenes) y `scripts/audit-content.mjs` (inventario de fuentes; ver
`docs/CONTENIDO_Y_DERECHOS.md`).

## Módulos comunes: `tests/lib/`

Lo que se repetía en muchas suites vive en tres módulos (no son suites ni auxiliares de la lista de
arriba, así que no llevan fila):

- `lib/comun.mjs`: `REPO`, `read(archivo)` y el contador `ok` / `fail` (`fail` se lee al final con
  `process.exit(fail ? 1 : 0)`).
- `lib/dom.mjs`: `arrancarJuego({ url, bienvenida, almacen, sesion, antes, transformar })` abre `index.html` en jsdom
  (sin la bienvenida, salvo `bienvenida: true`) y ejecuta sus scripts en orden; `guiones()` da esa lista.
- `lib/navegador.mjs`: Playwright (`PLAYWRIGHT_MODULE`, `CHROME_PATH`, `ENGINES`) y `servirJuego()`, el servidor
  estático de las suites con navegador.

Las suites no migradas siguen con sus propios ayudantes; las que necesiten algo de esto, que lo importen de aquí.
`game-fixture.mjs`, `final-helper.mjs`, `identidad-fixture.js` y `online-e2e-harness.mjs` se quedan en `tests/`
(`game-fixture.mjs` inyecta la ruta `tests/identidad-fixture.js` en el HTML).

## Notas sobre algunas suites

`reglas-firestore.mjs` cubre entrar, empezar, colocar carta, cerrar turno, saltar turno,
expulsar, marcharse y una docena de intentos de trampa (vaciarse la mano, repartirse cartas,
declararse ganador con cartas, expulsar al anfitrión). Si alguna denegación se debe al límite de
1000 expresiones de Firestore en vez de a la propia regla, el emulador lo imprime: esa señal no
debe aparecer. Ninguna prueba de reglas toca Firebase de producción.

`entrada-por-enlace.mjs` fija el comportamiento del SDK del que depende `connectToRoom()`: al
entrar por una invitación, la primera instantánea de `onSnapshot` llega de la caché y todavía no
incluye a quien acaba de entrar. Comprueba el SDK y la condición, no `js/online/online.js`, que no se puede
importar desde Node porque carga el SDK de Firebase como módulo de navegador (`vendor/firebase/`).

`service-worker.mjs` ejecuta el archivo real con un entorno de service worker simulado. Cada
versión responde con su propia copia guardada y no vuelve a pedir al servidor lo que ya tiene,
para no mezclar código de dos despliegues: un archivo cambiado no llega a ningún móvil hasta que
sube el número de `CACHE` (de ahí la regla de `CLAUDE.md` y `version-cache.mjs`). La instalación
descarga todo de nuevo, saltándose la caché HTTP y con la versión en la URL; lo que no se
precarga se guarda la primera vez que se pide.

`movimiento.mjs` y las demás pruebas sobre DOM simulado son contratos: no miden fluidez ni
sustituyen la inspección en un navegador o un iPhone. Para revisar a mano, `npm run dev` sirve los
archivos con Vite (Node 20.19+ o 22.12+) y `/tests/preview.html` enseña la interfaz a varios
anchos; la web publicada sigue siendo estática.

Las pruebas de efectos y Fantasma usan relojes y azar deterministas; la comprobación
auditiva y la prueba en Safari de un iPhone físico siguen siendo necesarias.
