# Duelos por turnos

Un duelo por turnos se juega entre dos cuentas, cada una cuando puede. Se crea desde
**Jugar con amigos → Cada uno en su móvil → Crear partida**, eligiendo el ritmo **Por turnos**, y
se sigue en **Tus duelos**. El código está en `js/online/duelo-turnos.js` (Grandes colecciones,
colección `turnDuels`) y en `js/retos/quick-challenges.js` / `js/retos/quick-online.js` para los duelos de Retos
rápidos (salas de dos en `quickRooms`). Los dos ejes del juego siguen igual: ordenar o cifras.

Las cartas se alternan una a una, así que el total es siempre par y los dos juegan las mismas:
10 al ordenar (5 cada uno) y 10 en cifras (5 cada uno). En la competición por turnos se eligen
las cartas de cada persona en cada tema, y cada tema reparte el doble; con el tope de 30 cartas
que admiten las reglas, con 5 temas son como mucho 3 por persona. Hasta la v816 un duelo de
ordenar tenía 15 y quien lo creaba jugaba una más (y hasta la v846 tenía 16); los que ya estaban empezados terminan con
el total que guardaron.

## Qué avisos hay

Acordado con el titular el 22 de diciembre de 2026, para los duelos de Grandes colecciones, de Retos rápidos y la
competición por turnos. **No se cambia sin que lo pida.** `tests/duelos-acuerdo.mjs` juega partidas enteras y falla si algo
deja de cumplirse; `tests/duelos-e2e.mjs` lo comprueba con dos móviles.

| Qué pasa | A quién se avisa | Cuándo |
| --- | --- | --- |
| Te retan (por tu nombre, no por enlace) | A quien se reta | Al momento |
| Aceptan tu reto o entran por tu enlace | A quien creó el duelo | Al momento |
| Te toca | A quien pasa a tener el turno | Al momento |
| Termina el duelo | A todos menos a quien hizo la última jugada | Al momento |
| Tu rival se rinde | A su rival | Al momento |
| Llevas un turno o un reto sin contestar | A quien se espera | A las 24 horas y a los 3 días |

- Recordatorios: solo de 10:00 a 22:00 (hora de Madrid), como mucho uno al día por persona aunque tenga varios duelos, y
  ninguno pasada una semana. Wordfeud da 72 horas por turno y avisa al acercarse el límite; Scrabble GO cierra a los 7 días.
- Rechazar un reto no avisa: a quien retó le sale «Cancelado» en su lista.
- Con el juego abierto, la lista y el inicio se actualizan solos con cada uno de esos cambios.
- El turno pasa al rival a los 4 segundos de jugar, o al momento si se sale, se cambia de app o se cierra.
- La app y el servidor se publican por separado: `beta-firmada.yml` no compila una versión de iPhone si faltan por
  publicar cambios de `functions/` (`scripts/functions-al-dia.mjs`).
- Los plazos y los textos están en `functions/duel-policy.js`, el envío en `functions/index.js` y la parte del móvil en `js/nube/push.js`.

## Organización

- Revancha desde el historial o al terminar: mismo rival, mazo y modalidad, nueva semilla. El
  rival debe aceptar.
- Siguiente turno pendiente: abre la partida más antigua que espera tu jugada. No permite saltar
  desde una carta que ya está en juego.
- Rivales recientes y favoritos. Retar utiliza la última partida compartida. Los favoritos son
  locales al dispositivo y a la cuenta.
- Última jugada: quién jugó, el resultado y el marcador, sin enseñar la siguiente carta.
- La cabecera es la de las demás mesas: volver, el nombre de la partida («Duelo · mazo», o el tema
  de la competición) y una franja con la carta que va («2 de 10») y una píldora por jugador con sus
  aciertos; la de quien tiene el turno, resaltada. Empezar, invitar o terminar se cuentan en una nota
  debajo.
- En `turnDuels`, caducidad a los 7 días sin actividad, conservando el historial.

Una invitación directa es privada entre emisor y destinatario; no necesita enlace. Pulsar varias
veces reutiliza la invitación pendiente. Al terminar, cancelar o caducar se permite otro reto.
Crear por enlace también reutiliza una invitación abierta del mismo mazo y modalidad; reenviar
comparte el mismo enlace sin crear documentos nuevos. La lista y el aviso del inicio se ponen al
día solos mientras el juego está abierto (`watch` en `duelo-turnos.js` escucha las dos colecciones): un
reto nuevo, una jugada del rival, una rendición.

En los duelos de `quickRooms`, colocar la carta y pasar el turno son dos comandos (`place` y `ack`). El
turno pasa solo a los 4 segundos, o al momento si se sale, se cambia de app o se cierra el juego
(`passTurn` en `quick-challenges.js`): si no, quien cerraba con el resultado en pantalla dejaba al rival
esperando y sin aviso. El resultado sigue a la vista hasta pulsar «Siguiente turno». La caducidad a los
7 días es solo de `turnDuels`.

## Tiempo, resultados y conexión

El tiempo por carta se elige al crear el duelo: **sin tiempo, 15, 20 o 30 segundos** (`js/juego/tiempo.js`,
los mismos valores que admiten las reglas). Con plazo, al abrir el duelo en tu turno se ve primero
qué carta toca y cuánto tiempo hay; el reloj empieza al pulsar «Ver la carta» (en la primera carta
de quien crea el duelo, ahí mismo se puede cancelar). La hora de empezar se guarda en el
dispositivo, así que volver a entrar no lo reinicia. Si se agota, la jugada cuenta como fallo por
tiempo. Sin plazo no hay esa pantalla y lo que se tarda queda solo como dato.

Abrir el enlace de un duelo ajeno no sienta a nadie: antes se ve quién reta, con qué mazo, cuántas
cartas y qué plazo, y se elige «Aceptar y jugar» o «Rechazar».

La solución usa los mismos formatos de valor, explicación, posición correcta y valoración de
cifras del resto del juego. Solo se muestra una carta ya resuelta, nunca la pendiente.

La jugada se guarda en local antes de enviarse, con un identificador único y el tiempo de
respuesta congelado. La pantalla distingue envío pendiente y confirmado. Una transacción detecta si
ya se aplicó la misma jugada, aunque se perdiera su confirmación. Se reintenta al recuperar
conexión, al abrir la lista o el duelo, a mano o cada 15 segundos mientras la página sigue viva.
Una partida ya cerrada o un turno resuelto desde otro dispositivo no se reescriben.

Crear un duelo (o una competición por turnos) sí necesita conexión: sin internet, el formulario lo
avisa encima del botón, propone jugar en directo por la Wi-Fi o con «Mismas cartas», y al pulsar no
lo intenta.

La cola pertenece a la cuenta y al dispositivo: no borrar el almacenamiento con envíos
pendientes. Sin espacio se avisa y no se envía una respuesta sin protección local. No hay envío en
segundo plano con la app cerrada: continúa al volver. No es una garantía antitrampas: la
adjudicación y el temporizador están en el cliente.

## Cancelar, rendirse, archivar y bloquear

- Una invitación pendiente se cancela o rechaza sin victoria ni derrota.
- Rendirse en una partida aceptada da la victoria al rival, sin alterar las jugadas anteriores.
  Hay confirmación previa. Si la invitación se aceptó mientras se intentaba cancelar, se pide
  revisarla; nunca se convierte ese toque en una rendición.
- Archivar solo oculta una partida terminada de tu lista. Se restaura desde Archivados y no afecta
  al otro jugador. Se sincroniza por cuenta.
- El cara a cara cuenta victorias, derrotas y empates por separado en ordenar y cifras. Incluye
  rendiciones y archivadas; excluye cancelaciones y caducidades.
- Bloquear impide crear o aceptar nuevas invitaciones entre esas cuentas, directas o por enlace, y
  suprime sus avisos. No interrumpe partidas ya aceptadas ni impide volver con otra cuenta. Se
  puede desbloquear cuando se quiera.

Las preferencias de archivo y bloqueo viven en `duelPreferences/{uid}/archived` y `.../blocked`;
el rival no puede leerlas ni modificarlas.

## Servidor

Las Cloud Functions que intervienen (todas en `functions/index.js`):

- `notifyTurnDuel`: avisa a quien le toca cuando cambia el turno de un duelo.
- `notifyQuickDuel`: en los duelos guardados en `quickRooms`, avisa del reto (salvo bloqueo), de que lo aceptan, del turno y del final.
- `notifyDuelInvitation`: avisa de un reto nuevo, salvo bloqueo.
- `maintainTurnDuels`: cada hora, recordatorios de todos los duelos y caducidad a los 7 días de `turnDuels`. Los avisos y la
  caducidad del servidor pueden demorarse hasta esa revisión; el cliente muestra la caducidad y
  las reglas rechazan jugadas desde los siete días.
- `purgeExpiredData`: cada día borra los duelos y salas de Retos rápidos con 30 días sin
  actividad y los registros técnicos de avisos.

Se publican a mano con el workflow «Publicar Cloud Functions» y las reglas se publican solas
desde `main`: ver [CONFIGURAR_MULTIJUGADOR.md](CONFIGURAR_MULTIJUGADOR.md#despliegue).

`duelNotificationEvents` (eventos ya procesados, para no repetir avisos; sin tokens) y
`duelReminderBudgets` (último recordatorio por destinatario) solo son accesibles por el
servidor.

**Avisos del móvil:** las Functions envían por Firebase Cloud Messaging a los tokens guardados en
`playerProfiles/{uid}/pushTokens`. La app (`js/nube/push.js`) pide permiso al crear o aceptar un duelo, y al
abrirse solo renueva el registro si ya se dio; en iPhone el token de Apple se cambia por el de FCM en
`AppDelegate.swift`. Tocar el aviso abre el duelo. Encendido en iPhone y apagado en Android (`nativePush` en
`js/nube/deployment.js`) hasta completar la configuración de Apple y Firebase (ver ROADMAP). Mientras tanto, el navegador puede mostrar
un aviso local cuando te toca y no tienes la pestaña a la vista. Los fallos de entrega no se
reintentan, para evitar duplicados.

## Verificación

```sh
node tests/duelo-policy.cjs
node tests/duelo-state.mjs
node tests/quick-duelo.mjs
npm run test:reglas   # incluye duelo-turnos-reglas.mjs
npm run build
```

`tests/duelo-layout.mjs` y `tests/turn-duel-layout-browser.mjs` verifican la maquetación en
navegador con Playwright. Nada de esto sustituye una prueba entre dos móviles reales.
