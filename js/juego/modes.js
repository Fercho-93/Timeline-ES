// Todo lo que define una modalidad vive aquí. Los dos motores del juego leen de este
// archivo — `app.js` para uno o varios jugadores en el mismo móvil y `online.js` para
// varios móviles — así que una modalidad se declara una sola vez y ninguno de los dos
// puede quedarse atrás.
//
// Se carga como los mazos, con una etiqueta <script> normal y antes que `app.js`, para
// que funcione igual en el script clásico y en el módulo que se descarga al entrar en
// el modo compartido.
(function () {
  "use strict";

  // Un número entero largo no dice nada: 1.476.625.576 no se lee, se mira. A partir del
  // millón se expresa en millones con tres cifras significativas. Redondear no puede
  // estropear el orden de las superficies y poblaciones seleccionadas. Los ejes de
  // animales tienen su propio formato; pueden existir empates reales.
  // En «es-ES», toLocaleString no agrupa los números de cuatro cifras: «1051 km» salía junto a
  // «10.702 km» en el mismo mazo. Aquí se agrupan todos desde el millar.
  function cifra(value, opciones = {}) {
    return value.toLocaleString("es-ES", { useGrouping: "always", ...opciones });
  }

  function compact(value) {
    if (value < 1e6) {
      if (value < 10) return cifra(value, { maximumFractionDigits: 2 });
      return cifra(Math.round(value));
    }
    const millions = value >= 1e9 ? Number((value / 1e6).toPrecision(3)) : value / 1e6;
    const decimals = millions >= 100 ? 0 : millions >= 10 ? 1 : 2;
    const texto = cifra(millions, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    // «1,00 millones» no lo dice nadie; justo por encima del millón se dice «1 millón».
    return Math.round(millions * 100) === 100 ? "1 millón" : `${texto} millones`;
  }

  // Además del dato completo, cada eje sabe decirlo en corto. Es lo que cabe en el mapa
  // de la línea, donde solo hay sitio para cuatro o cinco caracteres por carta.
  function shortMillions(value) {
    if (value >= 1e6) {
      const millones = value / 1e6;
      const numero = millones >= 100 ? Math.round(millones) : Number(millones.toPrecision(3));
      return `${cifra(numero)} M`;
    }
    // «402 mil» se lee de un vistazo; «402.329», en un hueco de cuarenta píxeles, no.
    if (value >= 10000) return `${cifra(Math.round(value / 1000))} mil`;
    return compact(value);
  }

  function compactMass(value) {
    if (value < 0.001) return `${cifra(Math.round(value * 1e6))} mg`;
    if (value < 1) return `${cifra(Math.round(value * 1000))} g`;
    if (value < 1000) return `${cifra(value, { maximumFractionDigits: 1 })} kg`;
    const tonnes = value / 1000;
    const decimals = tonnes >= 100 ? 0 : tonnes >= 10 ? 0 : 1;
    return `${cifra(tonnes, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })} t`;
  }

  function compactDistance(value) {
    return `${cifra(Math.round(value))} km`;
  }

  // Los hablantes se publican en millones con un decimal y ese decimal hace falta: entre
  // el turco y el télugu hay dos décimas de millón, y `compact()` los redondearía a la
  // misma cifra por encima de los cien millones. Por debajo del millón manda `compact()`,
  // que ahí ya da la cifra exacta.
  function compactSpeakers(value) {
    if (value < 1e6) return `${compact(value)} hablantes`;
    const millones = cifra(value / 1e6, { maximumFractionDigits: 1 });
    return `${millones} millones`;
  }

  function compactLifespan(value) {
    const dias = value * 365;
    // Hay vidas adultas que se miden en minutos. Redondearlas a días las enseñaba como
    // «0 días», así que la escala baja hasta donde llega el dato en vez de aplastarlo.
    if (dias < 1) {
      const horas = dias * 24;
      if (horas < 1) return `${Math.round(horas * 60)} min`;
      return `${cifra(horas, { maximumFractionDigits: 1 })} h`;
    }
    // Hasta unos tres meses se cuenta en días, o en semanas si el dato es un número exacto de
    // ellas: redondeadas a meses, las «seis semanas» de la abeja salían como «1 mes» y los
    // «80 días» de la mosca de la fruta como «3 meses», distintos de lo que dice su carta.
    if (dias < 100) {
      const enteros = Math.round(dias);
      if (enteros >= 14 && enteros % 7 === 0) return `${enteros / 7} semanas`;
      return `${enteros} ${enteros === 1 ? "día" : "días"}`;
    }
    if (value < 1) {
      const meses = Math.round(value * 12);
      return `${meses} ${meses === 1 ? "mes" : "meses"}`;
    }
    // Como los meses y los días: «1 año», no «1 años».
    return `${cifra(value, { maximumFractionDigits: 1 })} ${value === 1 ? "año" : "años"}`;
  }

  function compactSpeed(value) {
    // Hay animales que se miden en centímetros por minuto. En km/h el redondeo los
    // enseñaba como «0», así que por debajo de 0,01 la escala baja a metros por hora.
    if (value < 0.01) {
      const metros = value * 1000;
      return `${cifra(metros, { maximumFractionDigits: metros < 1 ? 2 : 1 })} m/h`;
    }
    const decimals = value < 1 ? 3 : 2;
    return `${cifra(value, { maximumFractionDigits: decimals })} km/h`;
  }

  // Un eje dice cómo se ordenan las cartas, cómo se muestra el dato una vez revelado y
  // cómo se llama mientras está oculto. Es lo que permite que la línea no sea siempre
  // temporal: la de países ordena por tamaño con el mismo motor.
  const AXES = {
    time: {
      orderLabel: "Tiempo",
      sortValue: card => card.year,
      format: card => card.label || (card.year < 0 ? `${Math.abs(card.year)} a. C.` : String(card.year)),
      shortValue: card => card.year < 0 ? `${Math.abs(card.year)} a.C.` : String(card.year),
      hiddenLabel: "Fecha oculta",
      timelineTitle: "Línea temporal",
      ends: ["Más antiguo", "Más reciente"],
      question: "¿Antes o después?",
      // El duelo de cifras no ordena: pide el número. Cada eje dice cómo se pregunta, en
      // qué unidad se responde y con cuánta precisión. Las fechas se apartan de los demás
      // en dos cosas: admiten negativos —los años antes de Cristo— y se puntúan por años
      // de diferencia y no por porcentaje, porque errar un siglo es errar un siglo tanto
      // en el año 200 como en el 1900.
      cifra: { pregunta: "¿En qué año fue?", unidad: "año", decimales: 0, anos: true, negativos: true,
        unidades: [["d. C.", 1]], ejemplo: "1492",
        pista: "El año. Para los anteriores a Cristo, toca «a. C.»" },
      bands: [
        { limit: 711, key: "antigua", name: "Hispania antigua", symbol: "Ⅻ" },
        { limit: 1492, key: "medieval", name: "Edad Media", symbol: "♜" },
        { limit: 1700, key: "imperio", name: "Monarquía Hispánica", symbol: "✦" },
        { limit: 1808, key: "ilustracion", name: "Ilustración", symbol: "☼" },
        { limit: 1931, key: "moderna", name: "Liberalismo y Restauración", symbol: "⌁" },
        { limit: 1975, key: "sigloxx", name: "República y franquismo", symbol: "◈" },
        { limit: Infinity, key: "democracia", name: "Democracia", symbol: "◎" }
      ]
    },
    population: {
      orderLabel: "Población",
      sortValue: card => card.value,
      // Con la cifra en millones el «hab.» sobra y no cabe; abajo sí aclara.
      format: card => card.value >= 1e6 ? compact(card.value) : `${compact(card.value)} hab.`,
      shortValue: card => shortMillions(card.value),
      hiddenLabel: "Población oculta",
      timelineTitle: "De menos a más",
      ends: ["Menos habitantes", "Más habitantes"],
      question: "¿Menos o más gente?",
      cifra: { pregunta: "¿Cuántos habitantes tiene?", unidad: "habitantes", decimales: 0,
        unidades: [["habitantes", 1], ["mil", 1e3], ["millones", 1e6], ["millón", 1e6], ["M", 1e6]], ejemplo: "47 millones",
        pista: "Sin unidad se entiende en habitantes. Toca «mil» o «millones»: «47 millones»" },
      bands: [
        { limit: 100000, key: "minusculo", name: "Minúsculo", symbol: "·" },
        { limit: 2000000, key: "muypequeno", name: "Muy pequeño", symbol: "▪" },
        { limit: 12000000, key: "pequeno", name: "Pequeño", symbol: "◈" },
        { limit: 50000000, key: "medio", name: "Medio", symbol: "◆" },
        { limit: 150000000, key: "grande", name: "Grande", symbol: "★" },
        { limit: Infinity, key: "gigante", name: "Gigante", symbol: "⬢" }
      ]
    },
    speakers: {
      orderLabel: "Hablantes",
      sortValue: card => card.value,
      format: card => compactSpeakers(card.value),
      shortValue: card => shortMillions(card.value),
      hiddenLabel: "Hablantes ocultos",
      timelineTitle: "De menos a más hablado",
      ends: ["Menos hablantes", "Más hablantes"],
      question: "¿Menos o más hablantes?",
      cifra: { pregunta: "¿Cuántos hablantes tiene?", unidad: "hablantes", decimales: 0,
        unidades: [["hablantes", 1], ["mil", 1e3], ["millones", 1e6], ["millón", 1e6], ["M", 1e6]], ejemplo: "93 millones",
        pista: "Sin unidad se entiende en hablantes. Toca «mil» o «millones»: «93 millones»" },
      // Los cortes están puestos sobre el rango real del mazo, que va del aragonés (25.000)
      // al chino mandarín (929 millones). Con estos siete tramos caen 5, 6, 10, 7, 13, 5 y
      // 4 cartas, sin ninguna banda vacía.
      bands: [
        { limit: 1000000, key: "minoritario", name: "Minoritario", symbol: "·" },
        { limit: 10000000, key: "pequeno", name: "Pequeño", symbol: "▪" },
        { limit: 35000000, key: "medio", name: "Medio", symbol: "◈" },
        { limit: 60000000, key: "grande", name: "Grande", symbol: "◆" },
        { limit: 90000000, key: "muygrande", name: "Muy grande", symbol: "★" },
        { limit: 250000000, key: "gigante", name: "Gigante", symbol: "⬢" },
        { limit: Infinity, key: "colosal", name: "Colosal", symbol: "◉" }
      ]
    },
    area: {
      orderLabel: "Superficie",
      sortValue: card => card.value,
      // «de km²» solo cuando la cifra va en millones: «17,1 millones de km²».
      format: card => card.value >= 1e6 ? `${compact(card.value)} de km²` : `${compact(card.value)} km²`,
      shortValue: card => shortMillions(card.value),
      hiddenLabel: "Superficie oculta",
      timelineTitle: "De menor a mayor",
      ends: ["Más pequeño", "Más grande"],
      question: "¿Más pequeño o más grande?",
      cifra: { pregunta: "¿Cuántos kilómetros cuadrados tiene?", unidad: "km²", decimales: 0,
        unidades: [["km²", 1], ["millones de km²", 1e6], ["ha", 0.01], ["m²", 1e-6]], ejemplo: "505.000 km²",
        pista: "Sin unidad se entiende en km². Toca «millones de km²» para los enormes" },
      bands: [
        { limit: 1000, key: "diminuto", name: "Diminuto", symbol: "·" },
        { limit: 50000, key: "pequeno", name: "Pequeño", symbol: "▪" },
        { limit: 300000, key: "mediano", name: "Mediano", symbol: "◈" },
        { limit: 1000000, key: "grande", name: "Grande", symbol: "◆" },
        { limit: 5000000, key: "enorme", name: "Enorme", symbol: "★" },
        { limit: Infinity, key: "gigante", name: "Gigante", symbol: "⬢" }
      ]
    },
    mass: {
      orderLabel: "Peso",
      sortValue: card => card.value,
      format: card => compactMass(card.value),
      shortValue: card => compactMass(card.value),
      hiddenLabel: "Peso oculto",
      timelineTitle: "De más ligero a más pesado",
      ends: ["Más ligero", "Más pesado"],
      question: "¿Más ligero o más pesado?",
      cifra: { pregunta: "¿Cuánto pesa?", unidad: "kg", decimales: 6,
        unidades: [["kg", 1], ["g", 1e-3], ["mg", 1e-6], ["t", 1e3], ["toneladas", 1e3]], ejemplo: "2,5 t",
        pista: "Sin unidad se entiende en kg. Toca otra unidad: «40 g», «2,5 t»" },
      bands: [
        { limit: 0.01, key: "microscopico", name: "Minúsculo", symbol: "·" },
        { limit: 1, key: "pequenisimo", name: "Muy pequeño", symbol: "▪" },
        { limit: 10, key: "ligero", name: "Ligero", symbol: "◈" },
        { limit: 100, key: "medianoanimal", name: "Mediano", symbol: "◆" },
        { limit: 1000, key: "grananimal", name: "Grande", symbol: "★" },
        { limit: 10000, key: "giganteanimal", name: "Gigante", symbol: "⬢" },
        { limit: Infinity, key: "colosal", name: "Colosal", symbol: "◉" }
      ]
    },
    lifespan: {
      orderLabel: "Longevidad",
      sortValue: card => card.value,
      format: card => compactLifespan(card.value),
      shortValue: card => compactLifespan(card.value),
      hiddenLabel: "Vida oculta",
      timelineTitle: "De menos a más longevos",
      ends: ["Vida más corta", "Vida más larga"],
      question: "¿Vive menos o más?",
      cifra: { pregunta: "¿Cuántos años vive?", unidad: "años", decimales: 6,
        unidades: [["años", 1], ["meses", 1 / 12], ["semanas", 7 / 365], ["días", 1 / 365], ["horas", 1 / 8760], ["minutos", 1 / 525600]], ejemplo: "18 meses",
        pista: "Sin unidad se entiende en años. Toca otra unidad: «3 días», «18 meses»" },
      bands: [
        { limit: 1, key: "fugaz", name: "Fugaz", symbol: "·" },
        { limit: 10, key: "breve", name: "Breve", symbol: "▪" },
        { limit: 50, key: "duradero", name: "Duradero", symbol: "◈" },
        { limit: 100, key: "veterano", name: "Veterano", symbol: "◆" },
        { limit: 300, key: "centenario", name: "Centenario", symbol: "★" },
        { limit: Infinity, key: "milenario", name: "Milenario", symbol: "◉" }
      ]
    },
    speed: {
      orderLabel: "Velocidad",
      sortValue: card => card.value,
      format: card => compactSpeed(card.value),
      shortValue: card => compactSpeed(card.value),
      hiddenLabel: "Velocidad oculta",
      timelineTitle: "De más lento a más rápido",
      ends: ["Más lento", "Más rápido"],
      question: "¿Más lento o más rápido?",
      cifra: { pregunta: "¿A qué velocidad llega?", unidad: "km/h", decimales: 6,
        unidades: [["km/h", 1], ["m/s", 3.6], ["m/h", 1e-3], ["cm/s", 0.036], ["mm/s", 0.0036]], ejemplo: "30 m/s",
        pista: "Sin unidad se entiende en km/h. Toca otra unidad: «30 m/s», «5 cm/s»" },
      bands: [
        { limit: 1, key: "pausado", name: "Pausado", symbol: "·" },
        { limit: 20, key: "tranquilo", name: "Tranquilo", symbol: "▪" },
        { limit: 70, key: "veloz", name: "Veloz", symbol: "◈" },
        { limit: 130, key: "rapido", name: "Rápido", symbol: "◆" },
        { limit: 200, key: "fulgurante", name: "Fulgurante", symbol: "★" },
        { limit: Infinity, key: "vertiginoso", name: "Vertiginoso", symbol: "◉" }
      ]
    },
    distance: {
      orderLabel: "Distancia",
      sortValue: card => card.value,
      format: card => compactDistance(card.value),
      shortValue: card => compactDistance(card.value),
      hiddenLabel: "Distancia oculta",
      timelineTitle: "De más cerca a más lejos",
      ends: ["Más cerca", "Más lejos"],
      question: "¿Más cerca o más lejos?",
      cifra: { pregunta: "¿A cuántos kilómetros está?", unidad: "km", decimales: 3,
        unidades: [["km", 1], ["m", 1e-3]], ejemplo: "1.800 km",
        pista: "Sin unidad se entiende en km: 1800. Toca «m» si son distancias cortas" },
      bands: [
        { limit: 100, key: "cercana", name: "Cercana", symbol: "·" },
        { limit: 500, key: "regional", name: "Regional", symbol: "▪" },
        { limit: 2000, key: "nacional", name: "Media distancia", symbol: "◈" },
        { limit: 6000, key: "continental", name: "Larga distancia", symbol: "◆" },
        { limit: 12000, key: "oceanica", name: "Muy larga distancia", symbol: "★" },
        { limit: Infinity, key: "antipoda", name: "Casi antípoda", symbol: "⬢" }
      ]
    }
  };

  // Las bandas de Historia mundial, aparte: son la periodización más general de las
  // modalidades por fecha, así que «Gran mezcla» las reutiliza en vez de llevar su
  // propia copia que podría quedarse desactualizada si estas cambiaran alguna vez.
  const WORLD_BANDS = [
    { limit: 476, key: "antigua", name: "Antigüedad", symbol: "⚱" },
    { limit: 1453, key: "medieval", name: "Edad Media", symbol: "♜" },
    { limit: 1789, key: "edadmoderna", name: "Edad Moderna", symbol: "⚜" },
    { limit: 1914, key: "revoluciones", name: "Siglo de las revoluciones", symbol: "⚑" },
    { limit: 1945, key: "guerras", name: "Guerras mundiales", symbol: "✚" },
    { limit: 1991, key: "friaguerra", name: "Guerra Fría", symbol: "☢" },
    { limit: Infinity, key: "global", name: "Mundo global", symbol: "◍" }
  ];

  // El mazo de Inventos ya no duplica hitos de los mazos de Astronomía o Medicina.
  // Se conserva la constante para mantener estable la interfaz de CONTINUUM.
  const MIXED_DUPLICATE_INVENTION_IDS = new Set();
  // Historia de España e Historia mundial comparten tres hitos con el mismo año (Colón, la
  // primera vuelta al mundo y la guerra de los Treinta Años). Cada mazo conserva el suyo; en
  // la Gran mezcla solo queda el de España, para no dar dos cartas casi iguales.
  const MIXED_DUPLICATE_WORLD_IDS = new Set([5047, 5050, 5053]);

  // Una modalidad hereda las bandas de su eje salvo que declare las suyas, como el cine:
  // comparte el eje del tiempo con la historia, pero no las mismas épocas.
  const MODES = {
    // Todos los mazos cronológicos comparten el eje del tiempo
    // del tiempo aunque estén en bloques distintos, así que mezclarlas es concatenar sus
    // mazos: ninguna carta cambia y `eraForCard` sigue funcionando igual porque las
    // bandas de esta modalidad son las mismas que las de Historia mundial (`WORLD_BANDS`),
    // el mazo con la periodización más general de los cuatro.
    mixed: {
      key: "mixed", name: "Gran mezcla temporal",
      cardLabel: "hitos", blurb: "Historia, cine, música y ciencia en una misma línea. ¿Qué ocurrió antes?",
      // Cada carta se etiqueta con la modalidad de la que viene (`sourceMode`): al
      // mezclar ocho mazos distintos, el título y el año solos no bastan para ubicarse
      // —«Se estrena tal película» y «Cae tal ciudad» pueden caer en el mismo siglo—, así
      // que la carta lleva consigo de qué tema es. Se copian los objetos en vez de
      // reutilizar los del mazo original para no contaminar `history.cards` y compañía,
      // que no llevan `sourceMode` porque en su propio mazo ya se sabe de sobra el tema.
      cards: [
        ["history", window.HISTORY_CARDS], ["world", window.WORLD_CARDS], ["inventions", window.INVENTION_CARDS],
        ["movies", window.MOVIE_CARDS], ["music", window.MUSIC_CARDS], ["videogames", window.VIDEOGAME_CARDS],
        ["astronomy", window.ASTRONOMY_CARDS], ["medicine", window.MEDICINE_CARDS]
      ]
        // Inventos conserva los hitos tecnológicos propios; los descubrimientos
        // médicos y astronómicos duplicados viven en sus mazos específicos.
        .flatMap(([sourceMode, deck]) => deck
          .filter(card => sourceMode !== "inventions" || !MIXED_DUPLICATE_INVENTION_IDS.has(card.id))
          .filter(card => sourceMode !== "world" || !MIXED_DUPLICATE_WORLD_IDS.has(card.id))
          .map(card => ({ ...card, sourceMode }))),
      axis: "time",
      bands: WORLD_BANDS
    },
    history: {
      key: "history", name: "Historia de España", tag: "España",
      cardLabel: "hechos", blurb: "Ordena los acontecimientos de España, de la Antigüedad a la actualidad.", cards: window.HISTORY_CARDS,
      axis: "time"
    },
    movies: {
      key: "movies", name: "Estrenos de cine", tag: "Cine",
      cardLabel: "películas", blurb: "Ordena las películas por su año de estreno.", cards: window.MOVIE_CARDS,
      axis: "time",
      bands: [
        { limit: 1930, key: "pioneros", name: "Cine pionero", symbol: "▥" },
        { limit: 1960, key: "clasico", name: "Cine clásico", symbol: "★" },
        { limit: 1980, key: "nuevocine", name: "Nuevo cine", symbol: "◉" },
        { limit: 2000, key: "blockbuster", name: "Era blockbuster", symbol: "◆" },
        { limit: 2010, key: "milenio", name: "Nuevo milenio", symbol: "✦" },
        { limit: Infinity, key: "actual", name: "Cine actual", symbol: "▷" }
      ]
    },
    music: {
      key: "music", name: "Hitos de la música", tag: "Música",
      cardLabel: "hitos", blurb: "Ordena los grandes momentos de la historia de la música.", cards: window.MUSIC_CARDS,
      axis: "time",
      bands: [
        { limit: 1750, key: "barroco", name: "Barroco", symbol: "♫" },
        { limit: 1820, key: "clasica", name: "Clasicismo", symbol: "♩" },
        { limit: 1900, key: "romantica", name: "Romanticismo y grabación", symbol: "♪" },
        { limit: 1950, key: "electrica", name: "Radio y sonido eléctrico", symbol: "ϟ" },
        { limit: 1980, key: "popular", name: "Música popular", symbol: "★" },
        { limit: 2000, key: "videoclip", name: "Era del videoclip", symbol: "▶" },
        { limit: Infinity, key: "streaming", name: "Era digital", symbol: "⌁" }
      ]
    },
    videogames: {
      key: "videogames", name: "Historia de los videojuegos", tag: "Videojuegos",
      cardLabel: "juegos", blurb: "Recorre la historia del videojuego ordenando sus hitos.", cards: window.VIDEOGAME_CARDS,
      axis: "time",
      bands: [
        { limit: 1972, key: "laboratorio", name: "Pioneros", symbol: "⌨" },
        { limit: 1983, key: "arcade", name: "Era arcade", symbol: "●" },
        { limit: 1990, key: "ochobits", name: "Consolas de 8 y 16 bits", symbol: "◆" },
        { limit: 2000, key: "tresd", name: "Años noventa", symbol: "△" },
        { limit: 2010, key: "online", name: "Juego conectado", symbol: "◎" },
        { limit: Infinity, key: "actual", name: "Juego actual", symbol: "✦" }
      ]
    },
    inventions: {
      key: "inventions", name: "Inventos y descubrimientos", tag: "Inventos",
      cardLabel: "hitos", blurb: "¿Qué llegó antes? Ordena inventos y descubrimientos que cambiaron el mundo.", cards: window.INVENTION_CARDS,
      axis: "time",
      bands: [
        { limit: 500, key: "antigua", name: "Mundo antiguo", symbol: "☉" },
        { limit: 1400, key: "medieval", name: "Edad Media", symbol: "♜" },
        { limit: 1700, key: "cientifica", name: "Revolución científica", symbol: "✧" },
        { limit: 1830, key: "industrial", name: "Revolución industrial", symbol: "⚙" },
        { limit: 1900, key: "electrica", name: "Era eléctrica", symbol: "ϟ" },
        { limit: 1970, key: "atomica", name: "Siglo de los átomos", symbol: "⚛" },
        { limit: Infinity, key: "digital", name: "Era digital", symbol: "⌘" }
      ]
    },
    world: {
      key: "world", name: "Historia mundial", tag: "Mundo",
      cardLabel: "hechos", blurb: "Sitúa los grandes acontecimientos del mundo en su momento.", cards: window.WORLD_CARDS,
      axis: "time",
      bands: WORLD_BANDS
    },
    astronomy: {
      key: "astronomy", name: "Astronomía y espacio", tag: "Astronomía",
      cardLabel: "hitos", blurb: "Ordena los descubrimientos y misiones que ampliaron nuestro universo.", cards: window.ASTRONOMY_CARDS,
      axis: "time",
      bands: [
        { limit: 1700, key: "revolucion", name: "Revolución astronómica", symbol: "☉" },
        { limit: 1900, key: "telescopio", name: "Universo telescópico", symbol: "◉" },
        { limit: 1957, key: "cosmologia", name: "Nueva física", symbol: "∞" },
        { limit: 1970, key: "carreraespacial", name: "Carrera espacial", symbol: "▲" },
        { limit: 1990, key: "sondas", name: "Sondas y estaciones", symbol: "✦" },
        { limit: 2010, key: "observatorios", name: "Nuevos observatorios", symbol: "✧" },
        { limit: Infinity, key: "espacioactual", name: "Exploración actual", symbol: "◍" }
      ]
    },
    medicine: {
      key: "medicine", name: "Historia de la medicina", tag: "Medicina",
      cardLabel: "hitos", blurb: "Ordena los avances que transformaron la medicina.", cards: window.MEDICINE_CARDS,
      axis: "time",
      bands: [
        { limit: 1500, key: "medicinaantigua", name: "Medicina antigua", symbol: "⚕" },
        { limit: 1800, key: "anatomia", name: "Anatomía y observación", symbol: "◉" },
        { limit: 1900, key: "microbios", name: "Cirugía y microbios", symbol: "✚" },
        { limit: 1950, key: "terapias", name: "Primeras terapias modernas", symbol: "⚗" },
        { limit: 1980, key: "tecnologia", name: "Medicina tecnológica", symbol: "◆" },
        { limit: 2000, key: "molecular", name: "Medicina molecular", symbol: "⌬" },
        { limit: Infinity, key: "genomica", name: "Era genómica", symbol: "∞" }
      ]
    },
    animals: {
      key: "animals", name: "Peso de animales",
      cardLabel: "animales", blurb: "Del más ligero al más pesado: encuentra el lugar de cada animal.", cards: window.ANIMAL_WEIGHT_CARDS,
      axis: "mass"
    },
    lifespan: {
      key: "lifespan", name: "Longevidad de animales",
      cardLabel: "animales", blurb: "¿Quién vive más? Ordena los animales por su longevidad.", cards: window.ANIMAL_LIFESPAN_CARDS,
      axis: "lifespan"
    },
    speed: {
      key: "speed", name: "Velocidad de animales",
      cardLabel: "animales", blurb: "Del más lento al más rápido: compara sus velocidades.", cards: window.ANIMAL_SPEED_CARDS,
      axis: "speed"
    },
    countries: {
      key: "countries", name: "Superficie de países",
      cardLabel: "países", blurb: "Ordena los países de menor a mayor superficie.", cards: window.COUNTRY_CARDS,
      axis: "area"
    },
    population: {
      key: "population", name: "Población de países",
      cardLabel: "países", blurb: "Ordena los países de menos a más habitantes. Proyección ONU de 2026.", cards: window.POPULATION_CARDS,
      axis: "population"
    },
    languages: {
      key: "languages", name: "Idiomas por hablantes nativos",
      cardLabel: "idiomas", blurb: "Compara cuántas personas tienen cada idioma como lengua materna.", cards: window.LANGUAGE_CARDS,
      axis: "speakers"
    },
    distances: {
      key: "distances", name: "Distancias entre ciudades",
      cardLabel: "pares", blurb: "Ordena distancias en línea recta, de la más corta a la más larga.", cards: window.CITY_DISTANCE_CARDS,
      axis: "distance"
    }
  };

  // Los juegos se agrupan en bloques. La portada enseña el bloque y no el juego, así que
  // añadir uno nuevo es declararlo aquí y sumarlo a `games`.
  //
  // «Gran mezcla» es un bloque más, pero no temático: agrupa por eje del tiempo en vez de
  // por tema, con todos los mazos cronológicos a la vez dentro.
  //
  // La clave de cada juego viaja en el documento de la sala compartida, así que cambiar
  // una rompe las partidas en curso de ese juego. Añadir juegos, en cambio, ya no obliga
  // a tocar `firestore.rules`: dejaron de llevar dentro la lista.
  const BLOCKS = {
    historia: { key: "historia", name: "Historia", icon: "🏛️", art: "history", tagline: "Recorre grandes acontecimientos.", games: ["history", "world", "inventions"] },
    cine: { key: "cine", name: "Entretenimiento", icon: "🎭", art: "entertainment", tagline: "Ordena la cultura popular.", games: ["movies", "music", "videogames"] },
    ciencia: { key: "ciencia", name: "Ciencia", icon: "🔬", art: "science", tagline: "Ordena los descubrimientos.", games: ["astronomy", "medicine"] },
    naturaleza: { key: "naturaleza", name: "Naturaleza", icon: "🦋", art: "nature", tagline: "Ordena la vida.", games: ["animals", "lifespan", "speed"] },
    geografia: { key: "geografia", name: "Geografía", icon: "🌍", art: "globe", tagline: "Ordena el mundo.", games: ["countries", "population", "languages", "distances"] },
    mezcla: { key: "mezcla", name: "Gran mezcla temporal", icon: "⏳", art: "mixed", tagline: "Ocho mazos cronológicos en una misma línea.", games: ["mixed"] }
  };

  const DEFAULT_MODE = "history";
  const DEFAULT_BLOCK = "historia";

  // Las colecciones publicadas. Para el lanzamiento solo salen Historia, Naturaleza y
  // Geografía (decisión del titular, 15 de noviembre de 2026); Entretenimiento, Ciencia y
  // Gran mezcla temporal se guardan para una segunda fase, según cómo se reciba el juego.
  // Publicar una es añadir aquí su clave: sus mazos siguen en el juego, con sus cartas y
  // su arte, y aparecen solos en la portada, el Atlas, la competición, el reto diario, las
  // mesas y los duelos, que solo ofrecen lo publicado (`published`, `CT.BLOCKS`,
  // `CT.Cartera.tiene`). Los Retos rápidos no dependen de esta lista.
  // `CONTINUUM_PUBLICAR_TODO` solo lo ponen las pruebas, para seguir probando las colecciones
  // guardadas y tenerlas listas el día que se publiquen.
  const PUBLISHED_BLOCKS = window.CONTINUUM_PUBLICAR_TODO === true ? Object.keys(BLOCKS) : ["historia", "naturaleza", "geografia"];
  const VISIBLE_BLOCKS = Object.fromEntries(Object.entries(BLOCKS).filter(([key]) => PUBLISHED_BLOCKS.includes(key)));
  const PUBLISHED_MODES = Object.values(VISIBLE_BLOCKS).flatMap(item => item.games);

  function has(modeKey) { return Object.prototype.hasOwnProperty.call(MODES, modeKey); }

  // ¿Está publicado este mazo? Uno sin publicar existe (sus cartas, su arte y las partidas
  // guardadas se leen igual), pero ninguna pantalla lo ofrece.
  function published(modeKey) { return PUBLISHED_MODES.includes(modeKey); }

  function hasBlock(blockKey) { return Object.prototype.hasOwnProperty.call(VISIBLE_BLOCKS, blockKey); }

  function block(blockKey) { return hasBlock(blockKey) ? VISIBLE_BLOCKS[blockKey] : VISIBLE_BLOCKS[DEFAULT_BLOCK]; }

  // De un juego a su bloque, para saber qué carátula toca desde una partida guardada. Mira
  // también las colecciones sin publicar: una partida guardada conserva su lámina.
  function blockOf(modeKey) {
    return Object.values(BLOCKS).find(item => item.games.includes(modeKey)) || BLOCKS[DEFAULT_BLOCK];
  }

  function blockGames(blockKey) { return block(blockKey).games.map(mode); }

  // Una modalidad desconocida cae en la de historia: llega de `localStorage` o del
  // documento de una sala, y ninguno de los dos es de fiar.
  function mode(modeKey) { return has(modeKey) ? MODES[modeKey] : MODES[DEFAULT_MODE]; }

  function axis(modeKey) { return AXES[mode(modeKey).axis]; }

  function cards(modeKey) { return mode(modeKey).cards; }

  // Las láminas de los mazos de animales. Un id por carta y no una tabla por mazo: los
  // tres comparten ilustraciones —el mismo león pesa, vive y corre— y así no hace falta
  // repetir la lámina en cada uno. En la mano no se enseñan: ahí va el reverso de la
  // colección, y el porqué está junto a `cardBack`, más abajo.
  //
  // Se comparte entre los dos motores —`app.js` para un móvil, `online.js` para varios—
  // para que una lámina se vea igual en los dos y una carta nueva solo se dé de alta aquí.
  const ANIMAL_ART_MODES = ["animals", "lifespan", "speed"];
  const ANIMAL_ART_BY_ID = {
    10001: "bee", 10002: "monarch-butterfly", 10003: "mantis", 10004: "green-tree-frog",
    10005: "house-mouse", 10007: "rock-pigeon", 10008: "guinea-pig", 10009: "european-hare",
    10010: "cat", 10011: "fox", 10012: "european-beaver", 10013: "iberian-lynx",
    10014: "great-dane", 10015: "gray-wolf", 10016: "capybara", 10017: "chimpanzee",
    10018: "giant-panda", 10019: "american-black-bear", 10020: "lion", 10021: "bengal-tiger",
    10022: "grevys-zebra", 10023: "domestic-horse", 10024: "alaska-moose", 10025: "american-bison",
    10026: "giraffe", 10027: "common-hippopotamus", 10028: "white-rhinoceros",
    10029: "southern-elephant-seal", 10030: "elephant", 10031: "whale-shark", 10032: "orca",
    10034: "humpback-whale", 10035: "sperm-whale", 10038: "blue-whale", 10039: "octopus",
    10040: "flamingo", 10041: "penguin", 10042: "kangaroo", 10043: "nile-crocodile",
    10044: "polar-bear", 10045: "dromedary-camel",
    12001: "dolania-mayfly", 12002: "domestic-horse", 12003: "common-mosquito",
    12004: "fruit-fly", 12005: "bee", 12006: "monarch-butterfly", 12007: "house-mouse",
    12008: "brown-rat", 12009: "domestic-hamster", 12010: "domestic-gerbil",
    12011: "guinea-pig", 12012: "european-rabbit", 12013: "european-hedgehog",
    12014: "red-squirrel", 12015: "fox", 12016: "domestic-dog", 12017: "cat",
    12018: "iberian-lynx", 12019: "komodo-dragon", 12020: "harpy-eagle",
    12021: "american-bison", 12022: "common-hippopotamus", 12023: "elephant",
    12024: "blue-whale", 12025: "galapagos-giant-tortoise", 12026: "scarlet-macaw",
    12027: "japanese-koi", 12028: "bowhead-whale", 12029: "greenland-shark",
    12030: "ocean-quahog", 12031: "black-coral", 12032: "red-sea-urchin",
    12033: "jonathan-tortoise", 12034: "freshwater-pearl-mussel",
    12035: "cookie-cockatoo", 12036: "gold-coral", 12037: "monorhaphis-chuni",
    12038: "giant-barrel-sponge",
    12039: "antelope", 12040: "giant-armadillo", 12041: "andean-bear",
    12042: "african-penguin", 12043: "axolotl", 12044: "bald-eagle",
    12045: "bonobo", 12046: "dromedary-camel", 12047: "caracal",
    12048: "capybara", 12049: "coquerels-sifaka", 12050: "emu",
    12051: "flamingo", 12052: "giant-panda", 12053: "koala",
    12054: "leopard-shark", 12055: "eurasian-lynx", 12056: "african-clawless-otter",
    12057: "bornean-orangutan", 12058: "eurasian-eagle-owl", 12059: "great-white-pelican",
    12060: "polar-bear", 12061: "north-american-porcupine", 12062: "raccoon",
    12063: "red-panda", 12064: "reindeer", 12065: "spotted-hyena", 12066: "takin",
    13001: "tiger-beetle", 13002: "ghost-crab", 13003: "sunflower-sea-star",
    13004: "galapagos-giant-tortoise", 13005: "three-toed-sloth", 13006: "dwarf-seahorse",
    13007: "koala", 13008: "black-mamba", 13009: "gentoo-penguin", 13010: "florida-manatee",
    13011: "hermit-crab", 13012: "solifuge", 13013: "australian-dragonfly", 13014: "polar-bear",
    13015: "common-hippopotamus", 13016: "elephant", 13017: "giraffe", 13018: "emu",
    13019: "spiny-tailed-iguana", 13020: "ostrich", 13021: "reindeer", 13022: "blue-wildebeest",
    13023: "american-pronghorn", 13024: "cheetah", 13025: "henslow-swimming-crab",
    13026: "brazilian-free-tailed-bat", 13027: "golden-eagle", 13028: "gyrfalcon",
    13029: "common-swift", 13030: "peregrine-falcon", 13031: "saharan-silver-ant",
    13032: "common-limpet", 13033: "california-sea-lion", 13034: "grevys-zebra",
    13035: "moroccan-flic-flac-spider", 13036: "european-mole",
    13037: "american-cockroach", 13038: "bee",
    10046: "toco-toucan",
    10047: "ring-tailed-lemur",
    10048: "west-indian-manatee",
    10049: "pygmy-slow-loris",
    10050: "red-deer",
    10051: "komodo-dragon",
    10052: "bennet-wallaby",
    10053: "emu",
    10054: "black-tailed-prairie-dog",
    10055: "giant-anteater",
    10056: "striped-skunk",
    10057: "african-wild-ass",
    10058: "meerkat",
    10059: "vietnamese-pot-bellied-pig",
    10060: "bactrian-camel",
    10061: "giant-grouper",
    10062: "blue-yellow-macaw",
    10063: "eurasian-eagle-owl",
    10064: "griffon-vulture",
    10065: "bornean-orangutan",
    12067: "gorilla",
    12068: "jaguar",
    12069: "leopard",
    12070: "great-white-shark",
    12071: "domestic-cow",
    12072: "domestic-goat",
    12073: "domestic-sheep",
    12074: "domestic-pig",
    12075: "domestic-chicken",
    12076: "domestic-duck",
    12077: "veiled-chameleon",
    12078: "marine-iguana",
    12079: "emperor-scorpion",
    12080: "atlantic-bluefin-tuna",
    12081: "atlantic-salmon",
    12082: "harbor-seal",
    12083: "walrus",
    12084: "african-buffalo",
    12085: "olive-baboon",
    13039: "alpine-swift",
    13040: "pacific-sailfish",
    13041: "brown-pelican",
    13042: "amur-tiger",
    13043: "carolina-squirrel",
    13044: "red-kangaroo",
    13045: "bald-eagle",
    13046: "thomsons-gazelle",
    13047: "white-rhinoceros",
    13048: "coyote",
    13049: "recreational-runner",
    13050: "bottlenose-dolphin",
    10066: "gorilla",
    13051: "gorilla",
    10067: "jaguar",
    13052: "jaguar",
    10068: "leopard",
    13053: "leopard",
    10069: "great-white-shark",
    13054: "great-white-shark",
    10070: "domestic-cow",
    13055: "domestic-cow",
    10071: "domestic-goat",
    13056: "domestic-goat",
    10072: "domestic-sheep",
    13057: "domestic-sheep",
    10073: "domestic-pig",
    13058: "domestic-pig",
    10074: "domestic-chicken",
    13059: "domestic-chicken",
    10075: "domestic-duck",
    13060: "domestic-duck",
    10076: "veiled-chameleon",
    13061: "veiled-chameleon",
    10077: "marine-iguana",
    13062: "marine-iguana",
    10078: "emperor-scorpion",
    13063: "emperor-scorpion",
    10079: "atlantic-bluefin-tuna",
    13064: "atlantic-bluefin-tuna",
    10080: "atlantic-salmon",
    13065: "atlantic-salmon",
    10081: "harbor-seal",
    13066: "harbor-seal",
    10082: "walrus",
    13067: "walrus",
    10083: "african-buffalo",
    13068: "african-buffalo",
    10084: "olive-baboon",
    13069: "olive-baboon"
  };

  // Láminas del mazo de Astronomía y espacio, enlazadas por el ID de cada carta.
  const ASTRONOMY_ART_BY_ID = {
    4006: "4006-eratostenes-mide-la-tierra", 4010: "4010-el-almagesto-de-ptolomeo",
    4011: "4011-el-astrolabio-en-el-mundo-islamico-siglo-viii-fecha-aproximada", 4014: "4014-el-reloj-astronomico-de-su-song",
    4020: "4020-lippershey-solicita-una-patente-para-el-telescopio", 4026: "4026-romer-mide-la-velocidad-de-la-luz",
    8001: "copernicus-heliocentric", 8002: "tycho-supernova", 8003: "galileo-telescope", 8004: "jupiter-moons",
    8005: "kepler-third-law", 8006: "titan-discovery", 8007: "greenwich-observatory", 8008: "newton-principia",
    8009: "halley-comet", 8010: "uranus-discovery", 8011: "ceres-discovery", 8012: "stellar-parallax",
    8013: "neptune-discovery", 8014: "helium-sun", 8015: "special-relativity", 8016: "general-relativity",
    8017: "andromeda-galaxy", 8018: "expanding-universe", 8019: "pluto-discovery", 8020: "dark-matter",
    8021: "first-earth-photo", 8022: "sputnik", 8023: "luna-2",
    8024: "8024_yuri-gagarin", 8025: "8025-valentina-tereshkova", 8026: "8026-first-spacewalk",
    8027: "8027-apollo-8", 8028: "8028-apollo-11", 8029: "8029-salyut-1", 8030: "8030-pioneer-10",
    8031: "8031-viking-1", 8032: "8032-voyager", 8033: "8033-space-shuttle", 8034: "8034-giotto-halley",
    8035: "8035-hubble", 8036: "8036-first-exoplanets", 8037: "8037-sunlike-exoplanet",
    8038: "8038-sojourner", 8039: "8039-cassini", 8040: "8040-pluto-dwarf-planet",
    8041: "8041-curiosity", 8042: "8042-philae", 8043: "8043-new-horizons",
    8044: "8044-gravitational-waves", 8045: "8045-black-hole", 8046: "8046-james-webb-launch",
    8047: "8047-james-webb-first-images", 8048: "8048-osiris-rex-bennu", 8049: "8049-change-6"
  };
  // Láminas del mazo de cine, enlazadas por el ID de cada estreno.
  const MOVIE_ART_BY_ID = {
    1001: "1001-moon", 1002: "1002-caligari", 1003: "1003-potemkin", 1004: "1004-metropolis",
    1005: "1005-city-lights", 1006: "1006-king-kong", 1007: "1007-modern-times", 1008: "1008-snow-white",
    1009: "1009-gone-with-the-wind", 1010: "1010-great-dictator", 1011: "1011-citizen-kane", 1012: "1012-casablanca",
    1013: "1013-its-a-wonderful-life", 1014: "1014-bicycle-thieves", 1015: "1015-cinderella", 1016: "1016-singing-in-rain",
    1017: "1017-welcome-mr-marshall", 1018: "1018-rear-window", 1019: "1019-rebel", 1020: "1020-ten-commandments",
    1021: "1021-twelve-angry-men", 1022: "1022-vertigo", 1023: "1023-some-like-it-hot", 1024: "1024-psycho",
    1025: "1025-viridiana", 1026: "1026-lawrence-arabia", 1027: "1027-executioner", 1028: "1028-mary-poppins",
    1029: "1029-sound-of-music", 1030: "1030-western-cemetery", 1031: "1031-jungle-book", 1032: "1032-2001",
    1033: "1033-tristana", 1034: "1034-clockwork-orange", 1035: "1035-godfather", 1036: "1036-exorcist",
    1037: "1037-godfather-part-two", 1038: "1038-jaws", 1039: "1039-rocky", 1040: "1040-star-wars",
    1041: "1041-grease", 1042: "1042-alien", 1043: "1043-shining", 1044: "1044-raiders",
    1045: "1045-et", 1046: "1046-return-jedi", 1047: "1047-innocent-saints", 1048: "1048-back-to-future",
    1049: "1049-top-gun", 1050: "1050-dirty-dancing", 1051: "1051-women-on-verge", 1052: "1052-little-mermaid",
    1053: "1053-home-alone", 1054: "1054-silence-lambs", 1055: "1055-aladdin", 1056: "1056-jurassic-park",
    1057: "1057-lion-king", 1058: "1058-toy-story", 1059: "1059-independence-day", 1060: "1060-titanic",
    1061: "1061-saving-private-ryan", 1062: "1062-matrix", 1063: "1063-gladiator", 1064: "1064-fellowship",
    1065: "1065-spider-man", 1066: "1066-finding-nemo", 1067: "1067-mar-adentro", 1068: "1068-batman-begins",
    1069: "1069-pan-labyrinth", 1070: "1070-orphanage", 1071: "1071-dark-knight", 1072: "1072-avatar",
    1073: "1073-inception", 1074: "1074-harry-potter", 1075: "1075-avengers", 1076: "1076-frozen",
    1077: "1077-basque-comedy", 1078: "1078-inside-out", 1079: "1079-la-la-land", 1080: "1080-coco",
    1081: "1081-champions", 1082: "1082-parasites", 1083: "1083-soul", 1084: "1084-good-boss",
    1085: "1085-as-bestas", 1086: "1086-barbie", 1087: "1087-inside-out-2",
    1088: "1088-dune-part-two", 1089: "1089-the-odyssey", 1090: "1090-society-of-the-snow",
    1091: "1091-argentina-1985", 1092: "1092-oppenheimer", 1093: "1093-perfect-days",
    1094: "1094-los-domingos", 1095: "1095-all-quiet-western-front", 1096: "1096-forrest-gump",
    1097: "1097-intouchables", 1098: "1098-full-metal-jacket", 1099: "1099-paths-of-glory",
    1100: "1100-midnight-in-paris", 1101: "1101-vicky-cristina-barcelona", 1102: "1102-match-point",
    1103: "1103-last-crusade", 1105: "1105-reservoir-dogs", 1106: "1106-django-unchained",
    1107: "1107-inglourious-basterds", 1108: "1108-hateful-eight", 1109: "1109-life-is-beautiful",
    1110: "1110-tiger-and-snow", 1111: "1111-pianist", 1112: "1112-gran-torino",
    1113: "1113-lives-of-others", 1114: "1114-spirited-away", 1115: "1115-princess-mononoke",
    1116: "1116-howls-moving-castle", 1117: "1117-my-neighbor-totoro", 1118: "1118-klaus",
    1119: "1119-interstellar", 1120: "1120-memento", 1121: "1121-whiplash"
  };
  // Láminas disponibles del mazo de Historia de España, enlazadas por ID.
  const HISTORY_ART_BY_ID = {
    1: "1", 2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9", 10: "10",
    11: "11", 12: "12", 13: "13", 14: "14", 15: "15", 16: "16", 17: "17", 18: "18", 19: "19", 20: "20",
    21: "21", 22: "22", 23: "23", 24: "24", 25: "25"
  };
  // Todos los IDs del mazo tienen una lámina con el mismo nombre de archivo.
  Object.assign(HISTORY_ART_BY_ID, Object.fromEntries(window.HISTORY_CARDS.map(card => [card.id, String(card.id)])));
  const INVENTION_ART_BY_ID = {
    4001: "4001-la-escritura-cuneiforme-fecha-aproximada", 4002: "4002-la-rueda-de-alfarero-fecha-aproximada",
    4003: "4003-el-papiro-egipcio-fecha-aproximada", 4004: "4004-el-codigo-de-hammurabi",
    4005: "4005-las-primeras-monedas-acunadas-fecha-aproximada", 4006: "4006-eratostenes-mide-la-tierra",
    4008: "4008-julio-cesar-decreta-la-reforma-del-calendario",
    4009: "4009-el-papel-en-china", 4010: "4010-el-almagesto-de-ptolomeo",
    4011: "4011-el-astrolabio-en-el-mundo-islamico-siglo-viii-fecha-aproximada",
    4012: "4012-el-tratado-de-algebra-de-al-juarismi-fecha-aproximada", 4013: "4013-la-primera-formula-escrita-de-la-polvora",
    4014: "4014-el-reloj-astronomico-de-su-song", 4015: "4015-las-primeras-gafas-fecha-aproximada",
    4016: "4016-la-imprenta-de-tipos-moviles-de-gutenberg",
    4018: "4018-el-calendario-gregoriano", 4019: "4019-gilbert-explica-el-iman",
    4020: "4020-lippershey-solicita-una-patente-para-el-telescopio",
    4023: "4023-la-calculadora-de-pascal", 4024: "4024-el-reloj-de-pendulo",
    4026: "4026-romer-mide-la-velocidad-de-la-luz",
    4028: "4028-la-primera-maquina-de-vapor-comercial", 4029: "4029-la-maquina-atmosferica-de-newcomen",
    4030: "4030-el-termometro-de-mercurio", 4031: "4031-linneo-publica-la-primera-edicion-de-systema-naturae",
    4032: "4032-el-pararrayos-de-franklin", 4033: "4033-watt-patenta-el-condensador-separado",
    4034: "4034-el-descubrimiento-del-oxigeno", 4035: "4035-el-globo-de-los-hermanos-montgolfier",
    4037: "4037-la-pila-de-volta", 4038: "4038-la-primera-locomotora-de-vapor",
    4040: "4040-el-primer-motor-electrico",
    4041: "4041-la-primera-fotografia-conservada-fecha-aproximada", 4042: "4042-la-induccion-electromagnetica",
    4043: "4043-morse-desarrolla-su-telegrafo-electrico", 4044: "4044-el-daguerrotipo",
    4045: "4045-la-vulcanizacion-del-caucho",
    4047: "4047-otis-vende-sus-primeros-ascensores-de-seguridad", 4048: "4048-el-convertidor-bessemer",
    4049: "4049-el-origen-de-las-especies", 4050: "4050-la-primera-fotografia-en-color",
    4051: "4051-mendel-presenta-sus-experimentos-sobre-la-herencia", 4052: "4052-la-dinamita",
    4053: "4053-la-tabla-periodica", 4054: "4054-la-patente-del-telefono",
    4055: "4055-la-lampara-incandescente-duradera", 4056: "4056-la-patente-del-automovil",
    4057: "4057-el-neumatico-hinchable",
    4059: "4059-se-descubren-el-polonio-y-el-radio", 4060: "4060-la-primera-senal-de-radio-transatlantica",
    4061: "4061-el-primer-vuelo-de-los-hermanos-wright",
    4063: "4063-la-baquelita-el-primer-plastico-sintetico", 4064: "4064-el-proceso-haber-para-el-amoniaco",
    4065: "4065-rutherford-propone-el-modelo-nuclear-del-atomo", 4066: "4066-la-cadena-de-montaje-de-ford",
    4069: "4069-la-primera-demostracion-de-la-television",
    4071: "4071-la-patente-del-motor-a-reaccion", 4072: "4072-el-radar",
    4073: "4073-la-fision-nuclear", 4074: "4074-las-medias-de-nailon-salen-a-la-venta-en-todo-estados-unidos",
    4075: "4075-la-primera-reaccion-nuclear-en-cadena", 4076: "4076-el-eniac",
    4077: "4077-el-transistor",
    4081: "4081-el-circuito-integrado", 4082: "4082-el-laser",
    4086: "4086-el-primer-microprocesador",
    4087: "4087-la-primera-llamada-desde-un-movil",
    4089: "4089-el-walkman", 4090: "4090-el-ibm-pc",
    4091: "4091-el-protocolo-tcp-ip", 4092: "4092-la-huella-genetica",
    4093: "4093-la-propuesta-de-la-world-wide-web", 4096: "4096-deep-blue-gana-a-kasparov",
    4097: "4097-el-primer-borrador-del-genoma-humano", 4098: "4098-el-iphone",
    4104: "4104-nace-coca-cola", 4105: "4105-el-primer-cajero-automatico",
    4106: "4106-el-primer-correo-electronico", 4107: "4107-la-primera-tarjeta-de-credito"
  };
  // Láminas del mazo de videojuegos, enlazadas por el ID de cada carta.
  const VIDEOGAME_ART_BY_ID = {
    7001: "oxo", 7002: "tennis-for-two", 7003: "spacewar", 7004: "computer-space",
    7005: "pong", 7006: "atari-2600", 7007: "space-invaders", 7008: "pac-man",
    7009: "donkey-kong", 7010: "commodore-64", 7011: "famicom", 7012: "tetris",
    7013: "super-mario-bros", 7014: "legend-of-zelda", 7015: "final-fantasy",
    7016: "mega-drive", 7017: "game-boy", 7018: "secret-of-monkey-island",
    7019: "sonic-the-hedgehog", 7020: "mortal-kombat", 7021: "doom", 7022: "playstation",
    7023: "chrono-trigger", 7024: "pokemon-red-green", 7025: "final-fantasy-vii",
    7026: "half-life", 7027: "dreamcast", 7028: "the-sims", 7029: "halo",
    7030: "gta-vice-city", 7031: "steam", 7032: "world-of-warcraft",
    7033: "shadow-of-the-colossus", 7034: "nintendo-wii", 7035: "bioshock",
    7036: "gta-iv", 7037: "minecraft", 7038: "red-dead-redemption", 7039: "skyrim",
    7040: "candy-crush-saga", 7041: "gta-v", 7042: "hearthstone", 7043: "the-witcher-3",
    7044: "pokemon-go", 7045: "nintendo-switch", 7046: "god-of-war", 7047: "disco-elysium",
    7048: "animal-crossing-new-horizons", 7049: "elden-ring", 7050: "zelda-tears-of-the-kingdom",
    7051: "balatro", 7052: "the-last-of-us", 7053: "the-last-of-us-part-ii",
    7054: "red-dead-redemption-ii", 7055: "hollow-knight", 7056: "metal-gear-solid-v-the-phantom-pain",
    7057: "god-of-war-iii", 7058: "bloodborne", 7059: "resident-evil-2", 7060: "half-life-2",
    7061: "tekken-3", 7062: "gta-san-andreas", 7063: "civilization-iv", 7064: "rust",
    7065: "metal-gear-solid", 7066: "gran-turismo-2", 7067: "final-fantasy-ix", 7068: "syphon-filter",
    7069: "final-fantasy-viii", 7070: "medal-of-honor", 7071: "oddworld-abes-oddysee", 7072: "driver",
    7073: "medievil-2", 7074: "crash-team-racing", 7075: "fifa", 7076: "silent-hill-2",
    7077: "pro-evolution-soccer-3", 7078: "prince-of-persia-the-sands-of-time", 7079: "guitar-hero",
    7080: "need-for-speed-underground", 7081: "kingdom-hearts", 7082: "call-of-duty",
    7083: "playstation-2", 7084: "playstation-3", 7085: "playstation-4", 7086: "playstation-5",
    7087: "xbox", 7088: "xbox-360", 7089: "xbox-one", 7090: "xbox-series-x-s"
  };
  const COUNTRY_ART_IDS = new Set([2001, 2002, 2003, 2004, 2005, 2006, 2007, 2008, 2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035, 2036, 2037, 2038, 2039, 2040, 2041, 2042, 2043, 2044, 2045, 2046, 2047, 2048, 2049, 2050, 2051, 2052, 2053, 2054, 2055, 2056, 2057, 2058, 2059, 2060, 2061, 2062, 2063, 2064, 2065, 2066, 2067, 2068, 2069, 2070, 2071]);
  const POPULATION_ART_BY_ID = Object.fromEntries((window.POPULATION_CARDS || []).map(card => [card.id, String(card.id)]));
  const LANGUAGE_ART_BY_ID = Object.fromEntries((window.LANGUAGE_CARDS || []).map(card => [card.id, String(card.id)]));
  const DISTANCE_ART_BY_ID = {
    11001: "11001-paris-versailles", 11002: "11002-berlin-potsdam", 11003: "11003-madrid-alcala-de-henares",
    11004: "11004-amsterdam-utrecht", 11005: "11005-madrid-toledo", 11006: "11006-londres-brighton",
    11007: "11007-barcelona-girona", 11008: "11008-paris-ruan", 11009: "11009-paris-reims",
    11010: "11010-roma-napoles", 11011: "11011-paris-lille", 11012: "11012-madrid-zaragoza",
    11013: "11013-madrid-valencia", 11014: "11014-paris-londres", 11015: "11015-madrid-sevilla",
    11016: "11016-roma-milan", 11017: "11017-paris-barcelona", 11018: "11018-madrid-paris",
    11019: "11019-nueva-york-chicago", 11020: "11020-madrid-londres", 11021: "11021-madrid-berlin",
    11022: "11022-madrid-atenas", 11023: "11023-madrid-reikiavik", 11024: "11024-madrid-el-cairo",
    11025: "11025-madrid-teheran", 11026: "11026-singapur-tokio", 11027: "11027-paris-nueva-york",
    11028: "11028-roma-zurich", 11029: "11029-londres-bombay", 11030: "11030-estambul-nueva-york",
    11031: "11031-londres-edimburgo", 11032: "11032-madrid-los-angeles", 11033: "11033-madrid-santiago",
    11034: "11034-johannesburgo-pekin", 11035: "11035-madrid-honolulu", 11036: "11036-madrid-perth",
    11037: "11037-madrid-sidney", 11038: "11038-madrid-auckland", 11039: "11039-san-francisco-los-angeles",
    11040: "11040-rio-sao-paulo", 11041: "11041-buenos-aires-montevideo", 11042: "11042-el-cairo-jerusalen",
    11043: "11043-nairobi-kampala", 11044: "11044-delhi-bombay", 11045: "11045-pekin-shanghai",
    11046: "11046-tokio-seul", 11047: "11047-sidney-melbourne", 11048: "11048-auckland-wellington",
    11049: "11049-ciudad-de-mexico-guadalajara", 11050: "11050-toronto-montreal",
    11051: "11051-el-cairo-tokio", 11052: "11052-lima-moscu", 11053: "11053-roma-atenas",
    11054: "11054-teheran-kabul", 11055: "11055-viena-baku", 11056: "11056-doha-copenhague",
    11057: "11057-tallin-los-angeles", 11058: "11058-gibraltar-paris", 11059: "11059-dublin-reikiavik",
    11060: "11060-berlin-roma", 11061: "11061-hamburgo-oslo", 11062: "11062-seul-quito",
    11063: "11063-la-habana-caracas", 11064: "11064-lisboa-varsovia", 11065: "11065-praga-san-petersburgo",
    11066: "11066-estocolmo-ankara", 11067: "11067-montevideo-santiago", 11068: "11068-sofia-sarajevo",
    11069: "11069-brasilia-pekin", 11070: "11070-bogota-medellin"
  };

  // El contexto de una carta en «Gran mezcla»: de qué tema viene, con el icono de su
  // bloque para reconocerlo de un vistazo. En cualquier otra modalidad no hace falta —ya
  // se sabe qué se está jugando— así que devuelve `null` y quien pinte la carta no añade
  // nada.
  //
  // Va el nombre corto (`tag`) y no el del mazo: el sello se pinta también en las cartas
  // de la línea, que miden 130 px en un móvil estrecho, y ahí «Inventos y
  // descubrimientos» no cabe de ninguna manera. «Inventos» sí, y dice lo mismo.
  function categoryFor(modeKey, card) {
    if (modeKey !== "mixed" || !card.sourceMode || !has(card.sourceMode)) return null;
    const source = MODES[card.sourceMode];
    return { icon: blockOf(card.sourceMode).icon, name: source.tag || source.name };
  }

  function categoryBadge(modeKey, card) {
    const category = categoryFor(modeKey, card);
    if (!category) return "";
    return `<span class="card-category"><span aria-hidden="true">${category.icon}</span>${escapeHtml(category.name)}</span>`;
  }

  // Láminas del mazo de Historia de la medicina, enlazadas por el ID de cada hito.
  const MEDICINE_ART_BY_ID = {
    4015: "4015-las-primeras-gafas-fecha-aproximada", 4030: "4030-el-termometro-de-mercurio",
    4034: "4034-el-descubrimiento-del-oxigeno", 4051: "4051-mendel-presenta-sus-experimentos-sobre-la-herencia",
    4092: "4092-la-huella-genetica", 4097: "4097-el-primer-borrador-del-genoma-humano",
    9001: "9001-hippocratic-corpus", 9002: "9002-avicenna-canon", 9003: "9003-ibn-al-nafis-pulmonary-circulation",
    9004: "9004-vesalius-fabrica", 9005: "9005-harvey-circulation", 9006: "9006-hooke-micrographia",
    9007: "9007-leeuwenhoek-microorganisms", 9008: "9008-variolization", 9009: "9009-lind-scurvy",
    9010: "9010-morgagni-pathology", 9011: "9011-jenner-vaccine", 9012: "9012-laennec-stethoscope",
    9013: "9013-ether-anesthesia", 9014: "9014-semmelweis-handwashing", 9015: "9015-snow-cholera",
    9016: "9016-lister-antisepsis", 9017: "9017-koch-tuberculosis", 9018: "9018-pasteur-rabies",
    9019: "9019-rontgen-x-rays", 9020: "9020-landsteiner-blood-groups", 9021: "9021-insulin",
    9022: "9022-fleming-penicillin", 9023: "9023-prontosil", 9024: "9024-blood-bank",
    9025: "9025-kolff-artificial-kidney", 9026: "9026-penicillin-mass-production", 9027: "9027-dna-double-helix",
    9028: "9028-kidney-transplant", 9029: "9029-salk-polio", 9030: "9030-pacemaker",
    9031: "9031-oral-contraceptive", 9032: "9032-heart-transplant", 9033: "9033-ct-scanner",
    9034: "9034-ivf", 9035: "9035-smallpox-eradication", 9036: "9036-hiv-virus",
    9037: "9037-azt", 9038: "9038-human-genome-project-begins", 9039: "9039-dolly",
    9040: "9040-herceptin", 9041: "9041-human-genome-project-complete", 9042: "9042-hpv-vaccine",
    9043: "9043-synthetic-genome-cell", 9044: "9044-crispr-cas9", 9045: "9045-mrna-vaccine",
    9046: "9046-pig-heart-transplant", 9047: "9047-crispr-therapy", 9048: "9048-pig-kidney-transplant"
  };

  // Láminas del mazo de Hitos de la música, enlazadas por el ID de cada carta.
  const MUSIC_ART_BY_ID = {
    6001: "monteverdi-orfeo", 6002: "bach-brandenburg", 6003: "goldberg-variations",
    6004: "mozart-don-giovanni", 6005: "beethoven-heroica", 6006: "beethoven-ninth",
    6007: "berlioz-symphonie-fantastique", 6008: "wagner-tristan-isolde",
    6009: "edison-phonograph", 6010: "crystal-palace-recording", 6011: "dvorak-new-world",
    6012: "caruso-milan-recording", 6013: "rite-of-spring", 6014: "commercial-radio",
    6015: "electrical-recording", 6016: "rickenbacker-frying-pan", 6017: "magnetophon",
    6018: "long-playing-record", 6019: "rock-around-the-clock", 6020: "elvis-debut",
    6021: "kind-of-blue", 6022: "love-me-do", 6023: "like-a-rolling-stone",
    6024: "sgt-peppers", 6025: "woodstock", 6026: "whats-going-on",
    6027: "dark-side-moon", 6028: "bohemian-rhapsody", 6029: "rumours",
    6030: "rappers-delight", 6031: "mtv-starts", 6032: "thriller",
    6033: "purple-rain", 6034: "graceland", 6035: "joshua-tree",
    6036: "like-a-prayer", 6037: "nevermind", 6038: "automatic-people",
    6039: "definitely-maybe", 6040: "ok-computer", 6041: "napster",
    6042: "ipod", 6043: "itunes-store", 6044: "youtube-music-video",
    6045: "in-rainbows", 6046: "spotify", 6047: "21-album",
    6048: "gangnam-style", 6049: "despacito", 6050: "last-tour-world",
    6051: "eras-tour",
    6052: "thats-all-right", 6053: "i-want-to-hold-your-hand", 6054: "respect",
    6055: "your-song", 6056: "close-to-you", 6057: "imagine", 6058: "jealous-guy",
    6059: "libre", 6060: "dancing-queen", 6061: "heroes", 6062: "me-olvide-de-vivir",
    6063: "highway-to-hell", 6064: "another-brick-in-the-wall", 6065: "como-una-ola",
    6066: "billie-jean", 6067: "every-breath-you-take", 6068: "lets-dance",
    6069: "dancing-in-the-dark", 6070: "hallelujah", 6071: "whats-love-got-to-do-with-it",
    6072: "take-on-me", 6073: "a-quien-le-importa", 6074: "rayando-el-sol",
    6075: "enjoy-the-silence", 6076: "losing-my-religion", 6077: "enter-sandman",
    6078: "20-de-abril", 6079: "smells-like-teen-spirit", 6080: "i-will-always-love-you",
    6081: "basket-case", 6082: "baby-one-more-time", 6083: "la-raja-de-tu-falda",
    6084: "yellow", 6085: "in-the-end", 6086: "sin-ti-no-soy-nada", 6087: "lose-yourself",
    6088: "crazy-in-love", 6089: "i-kissed-a-girl", 6090: "baby", 6091: "firework",
    6092: "the-a-team", 6093: "payphone", 6094: "let-her-go", 6095: "riptide",
    6096: "say-you-wont-let-go", 6097: "havana", 6098: "levitating", 6099: "as-it-was"
  };

  // Láminas del mazo de Historia mundial, enlazadas por el ID de cada acontecimiento.
  const WORLD_ART_BY_ID = {
    5001: "5001-egypt-unification", 5002: "5002-great-pyramid-giza", 5003: "5003-battle-kadesh", 5004: "5004-bronze-age-collapse",
    5005: "5005-foundation-rome", 5006: "5006-first-temple-destruction", 5007: "5007-cyrus-conquers-babylon", 5008: "5008-roman-republic",
    5009: "5009-battle-marathon", 5010: "5010-thermopylae-salamis", 5011: "5011-peloponnesian-war", 5012: "5012-socrates-trial",
    5013: "5013-battle-gaugamela", 5014: "5014-alexander-final-illness", 5015: "5015-first-punic-war", 5016: "5016-battle-cannae",
    5017: "5017-destruction-carthage", 5018: "5018-assassination-julius-caesar", 5019: "5019-battle-actium", 5020: "5020-augustus-first-emperor",
    5021: "5021-great-fire-rome", 5022: "5022-vesuvius-eruption", 5023: "5023-roman-empire-maximum", 5024: "5024-edict-milan",
    5025: "5025-council-nicaea", 5026: "5026-constantinople-new-rome", 5027: "5027-division-roman-empire", 5028: "5028-sack-rome-visigoths",
    5029: "5029-fall-western-rome", 5030: "5030-code-justinian", 5031: "5031-hejira", 5032: "5032-battle-poitiers",
    5033: "5033-charlemagne-emperor", 5034: "5034-treaty-verdun", 5035: "5035-east-west-schism", 5036: "5036-battle-hastings",
    5037: "5037-urban-preaches-crusade", 5038: "5038-crusaders-take-jerusalem", 5039: "5039-genghis-kan-unifies", 5040: "5040-magna-carta",
    5041: "5041-mongols-sack-baghdad", 5042: "5042-fall-acre", 5043: "5043-hundred-years-war", 5044: "5044-black-death-europe",
    5045: "5045-joan-of-arc-rouen", 5046: "5046-fall-constantinople", 5047: "5047-columbus-caribbean", 5048: "5048-luther-theses",
    5049: "5049-fall-tenochtitlan", 5050: "5050-first-circumnavigation", 5051: "5051-atahualpa-captured", 5052: "5052-peace-augsburg",
    5053: "5053-thirty-years-war", 5054: "5054-peace-westphalia", 5055: "5055-english-bill-rights", 5056: "5056-act-union",
    5057: "5057-peter-great-emperor", 5058: "5058-seven-years-war", 5059: "5059-us-declaration-independence", 5060: "5060-storm-bastille",
    5061: "5061-execution-louis-xvi", 5062: "5062-haiti-independence", 5063: "5063-battle-austerlitz", 5064: "5064-latin-american-independence",
    5065: "5065-battle-waterloo", 5066: "5066-mexico-independence", 5067: "5067-july-revolution-france", 5068: "5068-abolition-slavery-britain",
    5069: "5069-first-opium-war", 5070: "5070-springtime-peoples", 5071: "5071-perry-japan", 5072: "5072-sepoy-rebellion",
    5073: "5073-american-civil-war", 5074: "5074-assassination-lincoln", 5075: "5075-suez-canal-opens", 5076: "5076-german-empire-proclaimed",
    5077: "5077-berlin-conference", 5078: "5078-dreyfus-affair", 5079: "5079-boxer-rebellion", 5080: "5080-bloody-sunday-russia",
    5081: "5081-mexican-revolution", 5082: "5082-titanic-sinking", 5083: "5083-first-world-war", 5084: "5084-october-revolution",
    5085: "5085-treaty-versailles", 5086: "5086-march-rome", 5087: "5087-crash-1929", 5088: "5088-new-chancellor-1933",
    5089: "5089-european-war-begins-1939", 5090: "5090-pearl-harbor", 5091: "5091-normandy-landing", 5092: "5092-hiroshima-nagasaki",
    5093: "5093-india-partition", 5094: "5094-israel-founded", 5095: "5095-peoples-china", 5096: "5096-korean-armistice",
    5097: "5097-rosa-parks", 5098: "5098-suez-crisis", 5099: "5099-cuban-revolution", 5100: "5100-africa-independence",
    5101: "5101-cuban-missile-crisis", 5102: "5102-kennedy-dallas", 5103: "5103-prague-spring", 5104: "5104-chile-coup",
    5105: "5105-saigon-fall", 5106: "5106-iranian-revolution", 5107: "5107-gorbachev-perestroika", 5108: "5108-berlin-wall-fall",
    5109: "5109-mandela-president", 5110: "5110-hong-kong-handover", 5111: "5111-september-eleven", 5112: "5112-iraq-invasion",
    5113: "5113-lehman-collapse", 5114: "5114-arab-spring", 5115: "5115-brexit-referendum", 5116: "5116-pandemic-declared",
    5117: "5117-ukraine-invasion"
  };

  // Todos los mazos se ven ya con lámina (el nombre viene de cuando solo la tenían los de
  // animales). Una carta sin la suya deja el hueco de la ilustración vacío: `animalArt`
  // devuelve una cadena vacía, sin referencias rotas.
  function usesAnimalArt(modeKey) { return has(modeKey); }

  function cardArt(modeKey, card) { const sourceMode = modeKey === "mixed" && card.sourceMode ? card.sourceMode : modeKey;
    if (sourceMode === "astronomy") return ASTRONOMY_ART_BY_ID[card.id] || null;
    if (sourceMode === "medicine") return MEDICINE_ART_BY_ID[card.id] || null;
    if (sourceMode === "countries") return COUNTRY_ART_IDS.has(card.id) ? String(card.id) : null;
    if (sourceMode === "population") return POPULATION_ART_BY_ID[card.id] || null;
    if (sourceMode === "languages") return LANGUAGE_ART_BY_ID[card.id] || null;
    if (sourceMode === "distances") return DISTANCE_ART_BY_ID[card.id] || null;
    if (sourceMode === "history") return HISTORY_ART_BY_ID[card.id] || null;
    if (sourceMode === "inventions") return INVENTION_ART_BY_ID[card.id] || null;
    if (sourceMode === "movies") return MOVIE_ART_BY_ID[card.id] || null;
    if (sourceMode === "music") return MUSIC_ART_BY_ID[card.id] || null;
    if (sourceMode === "world") return WORLD_ART_BY_ID[card.id] || null;
    if (sourceMode === "videogames") return VIDEOGAME_ART_BY_ID[card.id] || null;
    return ANIMAL_ART_MODES.includes(sourceMode) ? ANIMAL_ART_BY_ID[card.id] || null : null;
  }

  function animalArt(modeKey, card) { const sourceMode = modeKey === "mixed" && card.sourceMode ? card.sourceMode : modeKey;
    const plate = cardArt(modeKey, card);
    if (!plate) return "";
    const folder = sourceMode === "astronomy" ? "astronomy-cards" : sourceMode === "medicine" ? "medicine-cards" : sourceMode === "countries" ? "country-cards" : sourceMode === "population" ? "population-cards" : sourceMode === "languages" ? "language-cards" : sourceMode === "distances" ? "distance-cards" : sourceMode === "history" ? "history-cards" : sourceMode === "movies" ? "movie-cards" : sourceMode === "music" ? "music-cards" : sourceMode === "inventions" ? "invention-cards" : sourceMode === "world" ? "world-cards" : sourceMode === "videogames" ? "videogame-cards" : "animal-cards";
    return `<img class="animal-card-art" src="assets/${folder}/${plate}.webp" alt="" width="512" height="768" decoding="async" loading="lazy">`;
  }

  // El emblema común identifica una carta por jugar sin revelar su lámina ni su valor.
  function cardBack(modeKey) {
    return `<span class="carta-reverso" aria-hidden="true"><img class="reverso-emblema" src="assets/continuum-emblem-800.webp" alt="" width="800" height="533" decoding="async"></span>`;
  }

  // El Pulso en una frase: se enseña al elegir a quién retar, en cualquier mesa.
  const PULSE_RULES = "Los dos colocáis la misma carta a ciegas. Si acertáis los dos, no cambia ninguna mano. Si solo acierta quien reta, pasa una carta suya al defensor. Si solo acierta quien defiende, quien reta roba una carta. Si falláis los dos, la carta se descarta y quien reta roba una. Si no quedan cartas en el mazo ni en el descarte, no hay robo. Una vez por persona.";

  // La huella detecta versiones distintas del contenido; no es una validación del
  // servidor ni una protección contra trampas. Permite detectar que dos móviles no llevan el
  // mismo mazo. Cuenta el orden, no solo el conjunto: el reparto depende de en qué
  // posición está cada identificador, así que dos mazos con las mismas cartas
  // recolocadas no son el mismo. La usan el duelo por enlace —para no comparar dos
  // partidas que no son la misma— y las salas compartidas —para no repartir ni empezar
  // con un móvil que lleva una versión distinta del juego.
  // FNV-1a de 32 bits sobre las unidades UTF-16 del texto. La huella de los mazos y las semillas
  // de las barajas dependen de que dé siempre lo mismo: cambiarlo rompería salas y retos.
  function fnv1a(text) {
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }
  function deckFingerprint(modeKey, deck = cards(modeKey)) {
    // Incluye el eje, el protocolo, el orden y los datos que se ven y se comparan.
    // Una corrección conservando el ID también debe cambiar la huella.
    const content = JSON.stringify([3, modeKey, mode(modeKey).axis, deck.map(card =>
      [card.id, sortValue(modeKey, card), card.title, card.detail, card.source || "", card.sourceMode || ""])]);
    return `v3.${deck.length}.${fnv1a(content).toString(36)}`;
  }

  function formatValue(modeKey, card) { return axis(modeKey).format(card); }

  // El dato en corto, para el mapa de la línea.
  function shortValue(modeKey, card) { return axis(modeKey).shortValue(card); }

  function sortValue(modeKey, card) { return axis(modeKey).sortValue(card); }

  function hiddenLabel(modeKey) { return axis(modeKey).hiddenLabel; }

  function timelineTitle(modeKey) { return axis(modeKey).timelineTitle; }

  // Qué significa cada extremo de la línea, según la naturaleza del mazo.
  function timelineEnds(modeKey) {
    const [left, right] = axis(modeKey).ends || ["Antes", "Después"];
    return `<div class="timeline-ends" aria-hidden="true"><span>← ${left}</span><span>${right} →</span></div>`;
  }

  function question(modeKey) { return axis(modeKey).question; }

  function eraForCard(modeKey, card) {
    const bands = mode(modeKey).bands || axis(modeKey).bands;
    const value = sortValue(modeKey, card);
    return bands.find(band => value < band.limit) || bands[bands.length - 1];
  }

  // Dónde iba de verdad una carta fallada: el hueco más a la izquierda de todos los que
  // habrían sido válidos. Con empates —dos cartas con el mismo valor— hay más de un
  // hueco correcto, y `placeCard` los acepta todos; este es solo el que se señala.
  function correctIndex(modeKey, timelineCards, card) {
    const value = sortValue(modeKey, card);
    const index = timelineCards.findIndex(other => sortValue(modeKey, other) > value);
    return index === -1 ? timelineCards.length : index;
  }

  // La frase que explica dónde iba, para el aviso de fallo: quien juega con lector de
  // pantalla no puede simplemente «ver» el hueco resaltado en la línea.
  function placementHint(modeKey, timelineCards, card) {
    return placementHintAt(timelineCards, correctIndex(modeKey, timelineCards, card));
  }
  // La misma frase a partir del hueco: Retos rápidos ya sabe en qué hueco iba la carta.
  function placementHintAt(timelineCards, index) {
    const before = timelineCards[index - 1];
    const after = timelineCards[index];
    if (!before && !after) return "Era la única carta de la línea.";
    if (!before) return `Iba al principio, antes de «${escapeHtml(after.title)}».`;
    if (!after) return `Iba al final, después de «${escapeHtml(before.title)}».`;
    return `Iba entre «${escapeHtml(before.title)}» y «${escapeHtml(after.title)}».`;
  }

  // Lo que lee un lector de pantalla en cada hueco de la línea: entre qué cartas cae,
  // igual en todas las mesas. Texto plano: quien lo pone en un atributo lo escapa.
  function slotLabel(timelineCards, index) {
    const before = timelineCards[index - 1], after = timelineCards[index];
    if (!before && !after) return "Colocar en la línea";
    if (!before) return `Colocar antes de «${after.title}»`;
    if (!after) return `Colocar después de «${before.title}»`;
    return `Colocar entre «${before.title}» y «${after.title}»`;
  }

  function guideCard(icono, titulo, estado, texto) {
    return `<div class="guide-card"><i aria-hidden="true">${icono}</i><span class="gc-body"><b>${titulo}</b>${estado ? `<em>${estado}</em>` : ""}<small>${texto}</small></span></div>`;
  }

  function guideDrawing(kind) {
    const paths = {
      line: '<rect x="12" y="20" width="44" height="62" rx="5"/><rect x="78" y="10" width="44" height="62" rx="5"/><rect x="144" y="20" width="44" height="62" rx="5"/><path d="M18 96h164m-8-6 8 6-8 6M64 48h8m-4-4v8m58-4h10m-5-5v10"/>',
      result: '<rect x="24" y="16" width="56" height="76" rx="6"/><path d="m38 52 10 10 20-25M122 37l34 34m0-34-34 34"/><circle cx="139" cy="54" r="33"/>',
      modes: '<rect x="18" y="14" width="50" height="82" rx="8"/><path d="M36 86h14"/><circle cx="128" cy="36" r="14"/><circle cx="168" cy="43" r="11"/><path d="M101 89v-9a27 27 0 0 1 54 0v9m2-27q24 0 24 27"/>',
      powers: '<path d="M38 82V44a26 26 0 0 1 52 0v38l-13-9-13 9-13-9-13 9m18-41v7m16-7v7M143 14l-26 44h23l-7 35 39-53h-26l8-26Z"/>',
      chapters: '<path d="M24 55h152"/><circle cx="30" cy="55" r="17"/><circle cx="100" cy="55" r="17"/><circle cx="170" cy="55" r="17"/><path d="m21 55 6 6 12-13M95 48l10 7-10 7m-83 23h36m34 0h36m34 0h36"/>',
      atlas: '<path d="M100 26Q59 8 20 22v70q39-14 80 4 41-18 80-4V22q-39-14-80 4v70M36 38h44m-44 14h44m-44 14h30"/><rect x="118" y="38" width="44" height="34" rx="3"/><path d="m124 66 12-15 10 10 8-7"/>',
      daily: '<rect x="58" y="18" width="84" height="80" rx="6"/><path d="M58 38h84M80 12v12m40-12v12"/><circle cx="100" cy="68" r="10"/><path d="M100 49v6m0 26v6M81 68h6m26 0h6M87 55l4 4m22-4-4 4M87 81l4-4m22 4-4-4"/>',
      words: '<rect x="28" y="14" width="96" height="82" rx="6"/><path d="M42 34h30M42 46h66M42 58h54M42 74h30M42 86h48"/><circle cx="146" cy="58" r="20"/><path d="m160 72 20 20"/>'
    };
    return '<svg class="guide-drawing" viewBox="0 0 200 110" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[kind]+'</svg>';
  }
  function guideChapter(key, title, caption, drawing, content) {
    return '<details class="guide-chapter" data-guide-chapter="'+key+'"><summary><span class="guide-chapter-number" aria-hidden="true">'+key+'</span><span><b>'+title+'</b><small>'+caption+'</small></span><i aria-hidden="true">+</i></summary><div class="guide-chapter-body">'+guideDrawing(drawing)+content+'</div></details>';
  }
  // Un capítulo abierto cada vez; navegación nativa con teclado y lector de pantalla.
  if (typeof document !== 'undefined') document.addEventListener('toggle', event => {
    const chapter = event.target;
    if (!chapter.matches?.('[data-guide-chapter]') || !chapter.open) return;
    chapter.closest('.guide-handbook')?.querySelectorAll('[data-guide-chapter]').forEach(other => {
      if (other !== chapter) other.open = false;
    });
  }, true);

  // Qué se adivina en el minijuego de «quién empieza»: el año en los mazos de fechas y, en el resto, lo que
  // mide el mazo (peso, población…). Un mazo sin nombre propio queda en «el valor».
  const STARTER_NOUN = { animals: "el peso", lifespan: "la longevidad", speed: "la velocidad", countries: "la superficie", population: "la población", languages: "el número de hablantes", distances: "la distancia" };
  function starterNoun(modeKey) { return mode(modeKey).axis === "time" ? "el año" : STARTER_NOUN[modeKey] || "el valor"; }

  function guideMarkup(modeKey, context = "local", { pulse = false, ghost = true } = {}) {
    const selectedMode = mode(modeKey);
    const time = selectedMode.axis === "time";
    const order = time ? "de antes a después" : "de menor a mayor";
    const pending = cards(modeKey).some(card => card.reviewStatus === "pending");
    const shared = context === "local" || context === "online";
    const here = { competition: 'Competición en solitario', solo: 'Jugar solo', online: 'Cada uno en su móvil', local: 'Un solo móvil' }[context] || '';
    const poder = activo => shared ? (activo ? 'en juego' : 'opcional') : context === 'general' ? 'En grupo · opcional' : 'En grupo';
    const difficulty = '<div class="guide-levels">'+Object.values(window.CONTINUUM.Ghost?.LEVELS || {}).map(level => '<div><b>'+escapeHtml(level.name)+'</b><span>'+escapeHtml(level.description)+'</span></div>').join('')+'</div>';
    const result = '<div class="guide-cards">'+
      guideCard('✓','Si aciertas','','La carta enseña su valor y se queda en la línea, así que ya te sirve de pista para las siguientes. Jugando solo, sumas un acierto. En grupo con Grandes colecciones, te quitas una carta de la mano.')+
      guideCard('↺','Si fallas jugando solo','','La línea te enseña con «Aquí» dónde iba la carta. Pulsa «Siguiente carta» y la carta se coloca en su sitio, de modo que también te sirve de pista. En las rondas, la maratón y la competición en solitario pierdes una de tus tres vidas. El reto diario no tiene vidas: se juega siempre hasta el final.')+
      guideCard('↺','Si fallas en grupo','Grandes colecciones','La carta va al descarte y robas otra del mazo, así que tu mano se queda igual. Si el mazo se ha acabado, se baraja el descarte y se roba de ahí. Si tampoco hay descarte, te quedas con la carta que tenías. En los duelos por turnos funciona igual. La excepción es la competición por turnos: allí la carta fallada no se repone y cuenta como fallo. En grupo no hay vidas.')+
      guideCard('◷','Si se acaba el tiempo','','Solo pasa si la partida tiene tiempo por carta. En grupo con Grandes colecciones (un solo móvil, una sala, una mesa o un duelo por turnos) pierdes el turno: no colocas nada y tu mano no cambia. En los solitarios de Grandes colecciones y en la competición por turnos cuenta como fallo. En Retos rápidos el juego coloca una carta por ti y cuenta como fallo salvo que encaje en todos los huecos. Ojo: si juegas solo con tiempo y sales de la aplicación con una carta abierta sin pulsar «Guardar y salir», esa carta también cuenta como fallada.')+'</div>'+
      '<h4>Cómo se gana</h4><p>Jugando solo, se trata de acertar todo lo que puedas. En las rondas, además, ganas estrellas (capítulo 02).</p>'+
      '<p>En grupo con Grandes colecciones, también en los duelos por turnos, gana quien se quede sin cartas en la mano. La vuelta se termina siempre, para que todos hayáis jugado los mismos turnos. Si al acabarla hay varios sin cartas, se juega una final de desempate. Los poderes que no hayas usado no cuentan como cartas.</p>'+
      '<p>En Retos rápidos con más gente y en la competición por turnos gana quien más acierte; si acertáis lo mismo, es empate. La competición en grupo se puntúa tema a tema (capítulo 05).</p>'+
      '<h4>La final de desempate</h4><p>Sale una carta que aún no se ha visto en la partida: no está en la línea ni en el descarte, y no es la del minijuego de quién empieza. Cada finalista escribe en secreto la cifra que cree, igual que en ese minijuego, con los botones de unidad'+(time?' y, si es antes de Cristo, el botón «a. C.»':'')+'. Se enseñan todas a la vez y gana quien más se acerque, tanto si se pasa como si se queda corto. Si dos o más quedan a la misma distancia, solo ellos repiten con otra carta. En la final no hay poderes.</p>'+
      '<p>Al acabar la partida, en «Ver lo que se falló» puedes repasar tus errores.</p>'+
      '<p class="guide-note">Si dos cartas tienen el mismo valor, vale cualquiera de los dos órdenes.'+(time?' Las fechas antes de Cristo (a. C.) van antes que las de después (d. C.), y entre ellas, cuanto mayor es el número, más antigua es: el 500 a. C. va antes que el 100 a. C.':' Fíjate en la cifra y en su unidad, no en el tamaño de la ilustración.')+(pending?' Las cartas marcadas «en revisión» se juegan con el valor que muestran.':'')+'</p>';
    // Las reglas del reto de hoy, calculadas al abrir la guía (si la aplicación aún no las ofrece, se omiten).
    const hoy = window.CONTINUUM.dailyInfo?.();
    const dailyToday = hoy ? guideCard('◆','Hoy: '+escapeHtml(hoy.family),escapeHtml(hoy.title),escapeHtml(hoy.rules)+(hoy.done?' Hoy ya lo has jugado.':'')) : '';
    const daily = '<p>El reto diario está en Inicio y va aparte de las partidas de «Jugar solo».</p><div class="guide-cards">'+
      guideCard('☼','Reto diario','Un solo intento al día','Cada día hay 10 cartas, las mismas para todo el mundo. Un día toca un mazo de Grandes colecciones, en Fácil, y al siguiente uno de Retos rápidos, y así siempre. No hay vidas ni límite de tiempo: aunque falles, sigues hasta el final. Tu resultado (por ejemplo, 7 de 10) entra en el ranking del día y en el de la semana. Ninguna otra partida suma en ese ranking.')+
      dailyToday+'</div>';
    const formats = '<p>En Inicio, elige Jugar solo, Jugar con amigos o Mesas públicas. Hay dos tipos de mazos. En <b>Grandes colecciones</b> tienes mazos de historia, naturaleza y geografía. Los <b>Retos rápidos</b> son mazos más cortos, y cada uno tiene su propia regla para ordenar; te la enseñamos antes de empezar.</p>'+
      '<p class="guide-first-game"><b>Si es tu primera partida:</b> empieza por «Jugar solo», con un mazo de Grandes colecciones en Fácil. Cuando le pilles el truco, prueba «Un solo móvil» con alguien al lado.</p>'+
      '<h4>Jugar solo</h4><div class="guide-cards">'+
      guideCard('∞','Rondas de Grandes colecciones','10 cartas · 3 vidas','Eliges mazo y dificultad. Cada ronda trae 10 cartas, empezando por las que nunca has acertado. Las tienes todas en la mano y las colocas en el orden que quieras. Si llegas al final con alguna vida, superas la ronda y te llevas una estrella por cada vida que te quede.')+
      guideCard('∞','Maratón','El mazo entero · 3 vidas','Todas las cartas del mazo, hasta que se acaben o te quedes sin vidas. En la mano ves las diez siguientes. Las rondas y la maratón se pueden dejar a medias con «Guardar y salir»; para seguir, entra en «Jugar solo» y busca «Continuar».')+
      guideCard('⇅','Retos rápidos','Cuatro mazos al azar cada día','Cada día salen cuatro mazos al azar, los mismos para todos, y al día siguiente cambian. Elige uno y juegas hasta 10 de sus cartas, primero las que aún no tienes en tu colección. Cada carta bien puesta es un acierto, y fallar no te echa del reto. Lo que aciertas va a tu colección («Ver tu colección») y tu historial queda en el Atlas. Tienen su propia guía en el botón ? de su pantalla.')+
      guideCard('◈','Competición','Varios temas seguidos','Puedes entrar desde Jugar solo o Jugar con amigos. Te la explicamos en el capítulo 05.')+'</div>'+
      '<h4>Dificultad (Grandes colecciones y competición en solitario)</h4>'+difficulty+
      '<p>A partir de Normal, cada vez que aciertas, el juego mete una o dos cartas más en la línea, ya colocadas en su sitio. Los huecos se van estrechando y la siguiente carta cuesta más. Si fallas, no se añade ninguna, y esas cartas extra no cuentan como aciertos tuyos. Cuando la dificultad oculta el valor de las cartas (en los turnos Fantasma de Difícil y siempre en Experto), la ilustración sigue a la vista; el poder Fantasma de las partidas en grupo (capítulo 04) oculta también la ilustración. Tus marcas se guardan por nivel. Los duelos se juegan siempre en Fácil y las partidas en grupo no tienen niveles.</p>'+
      '<h4>Jugar con amigos</h4><div class="guide-cards">'+
      guideCard('♟','Un solo móvil','2–10 jugadores','Escribid los nombres y elegid cuántas cartas tiene cada uno (de 1 a 6), si jugáis con poderes y si hay tiempo por carta. Después, el minijuego decide quién empieza. Pasaos el móvil por turnos y no miréis las cartas de los demás. También sirve para la competición y para Retos rápidos, de 2 a 4 jugadores o equipos.')+
      guideCard('⌁','Cada uno en su móvil','Elige el ritmo','Quien crea la partida elige el mazo (o Retos rápidos, o una competición) y el ritmo: «En directo» o «Por turnos». Los demás entran con «Unirme a una partida», con el código, el enlace o el QR.')+
      guideCard('●','En directo','Todos a la vez · 2–10 jugadores','Jugáis todos a la vez en una sala. Quien crea la partida elige cómo os conectáis (por internet, o en la misma Wi-Fi sin internet), cuántos podéis entrar y el tiempo por carta: sin tiempo, 15, 20 o 30 segundos. En Grandes colecciones elige también cuántas cartas tiene cada uno y si hay poderes. En Retos rápidos la sala es de 2 a 4.')+
      guideCard('⌔','Sala sin internet','Misma red Wi-Fi','Un móvil crea la sala y enseña un QR de invitación. Cada uno lo escanea y le aparece un QR de respuesta, que el anfitrión escanea a su vez. En iPhone también podéis usar «Salas cercanas», con un código de cuatro cifras. Se juega con las mismas reglas que por internet, poderes incluidos. Si alguien se desconecta, no pierde su sitio ni sus cartas: vuelve escaneando una invitación nueva. Si el anfitrión se va, la sala se cierra para todos.')+
      guideCard('⇄','Por turnos','De 2 a 10 en colecciones · de 2 a 4 en Retos rápidos · cuando cada uno pueda','Es el duelo: cada uno juega desde su móvil y a su ritmo, una carta cada vez, sobre la misma línea. Quien lo crea elige cuántos jugáis y es quien empieza: juega su primera carta y luego manda el enlace por WhatsApp, por correo o como prefiera. Quien lo abre entra directamente en la partida. Si hay tiempo por carta, el reloj arranca cuando abres tu carta. Si te quedas sin conexión, tu jugada se guarda y se envía sola cuando vuelvas. '+
        '<b>En Grandes colecciones</b> se juega como en grupo (capítulo 01): cada uno tiene su mano, con las cartas que eligió quien creó el duelo. Si fallas, robas otra; si se te acaba el tiempo, pierdes el turno. Gana quien se quede sin cartas al cerrar la vuelta, y si son varios hay final de desempate. '+
        '<b>En Retos rápidos</b> se juegan 1, 3 o 5 mazos, y quien crea el duelo decide qué pasa al fallar (mira «Retos rápidos en grupo»). Gana quien más acierte; con los mismos aciertos, es empate. '+
        'También hay <b>competición por turnos</b>, entre dos y de 3 o 5 temas: gana quien más acierte en total (capítulo 05). '+(window.CONTINUUM.Deployment?.pushDisponible?.() === true ? 'En cualquier duelo por turnos, si pasan 24 horas sin jugar llega un recordatorio a quien le toca, y otro a los 3 días. ' : '')+'Si pasan 7 días sin jugar, la competición por turnos caduca. '+'Los demás duelos se borran tras 30 días sin actividad.')+
      guideCard('⇅','Retos rápidos en grupo','1, 3 o 5 mazos · más en un solo móvil','Vale para un solo móvil, en directo y por turnos. Quien crea la partida elige cuántos mazos (en un solo móvil hay también partidas más largas) y qué pasa al fallar. Con «Arriesgar o plantarse», cada acierto es provisional hasta que te plantas; si fallas antes, pierdes los provisionales de ese mazo y te quedas fuera hasta el siguiente. Con «Seguir hasta el final», un fallo simplemente no suma: se juega hasta acabar las cartas del mazo y gana quien más acierte. Una carta abre la línea. Se reparten hasta nueve más en vueltas completas para que todos tengan los mismos turnos si nadie se retira. En cada mazo empieza una persona distinta.')+
      guideCard('☰','Tus duelos','Los que tienes pendientes','Lo abres desde «Cada uno en su móvil», desde el Atlas o, si tienes alguno pendiente, desde el aviso de Inicio. Ahí están tus duelos por turnos, de Grandes colecciones y de Retos rápidos: a quién le toca, las invitaciones que has recibido y enviado, y el historial. Puedes aceptar o rechazar una invitación (si la rechazas, se cancela), rendirte, reenviar o cancelar una invitación tuya, pedir la revancha o volver a retar a alguien. En el Atlas ves además tu marcador de duelos.')+'</div>'+
      '<h4>Mesas públicas</h4><div class="guide-cards">'+
      guideCard('◎','Mesas públicas','Con desconocidos · 2–4 jugadores','En «Mesas públicas» puedes hacer tres cosas. Crear una mesa: eliges el juego, cuántos jugadores y el tiempo por carta; en Grandes colecciones, también el mazo (o uno al azar) y las cartas por persona; en Retos rápidos, 1, 3 o 5 mazos y qué pasa al fallar. Sentarte en una mesa abierta. O pedir una partida rápida: de Grandes colecciones, marcando hasta tres temas o ninguno, o de Retos rápidos, con tres mazos sorpresa y arriesgando o plantándote. La partida empieza cuando se llena la mesa o, si ya hay al menos dos personas, cuando pasan 30 segundos sin que entre nadie más. En las mesas públicas no hay poderes.')+'</div>'+
      '<h4>Quién empieza</h4><p>En grupo con Grandes colecciones, antes de repartir sale una carta y cada uno escribe '+escapeHtml(starterNoun(modeKey))+' que cree que le corresponde. Empieza quien más se acerque, y los demás van detrás por orden de cercanía. Esa carta ya no vuelve a salir en la partida. En la competición, este orden se decide en el primer tema, y en los siguientes va rotando quién empieza. En Retos rápidos se juega el mismo minijuego y luego, en cada mazo, empieza otra persona. En los duelos por turnos empieza quien crea el duelo. En la revancha de un duelo entre dos empieza quien no empezó la vez anterior; en la de un duelo en grupo, quien la crea.</p>';
    const powers = '<p>Los poderes son opcionales y solo existen en las partidas en grupo de Grandes colecciones, en un solo móvil o en una sala. No hay poderes en la competición, en los duelos, en las mesas públicas ni en Retos rápidos. Se activan al preparar la partida; en una sala, lo decide quien la crea. Algunas cartas del mazo llevan un poder: si te toca una al repartir o al robar, el poder es tuyo. No todo el mundo tendrá uno, y nadie puede tener dos del mismo tipo. Cada poder se usa una sola vez y no ocupa sitio en la mano.</p><div class="guide-cards">'+
      guideCard('◌','Fantasma',poder(ghost),'Lo puedes usar si te queda alguna carta en la mano y la línea tiene al menos cinco. Durante una vuelta entera, empezando por tu turno, las cartas esconden su valor y su ilustración: solo se ve el título. Activarlo no te gasta el turno, pero ese turno ya no puedes usar el Pulso. Mientras dura, nadie puede lanzar otro Fantasma, y la vuelta siguiente se juega con todo a la vista.')+
      guideCard('ϟ','Pulso',poder(pulse),'Lo puedes usar si tienes al menos dos cartas en la mano, y te gasta el turno. Eliges a un rival y una carta de tu mano: la que le darás si ganas el pulso. Luego sale una carta del mazo. Los dos colocáis esa carta a ciegas: primero tú y después tu rival, sin ver dónde la ha puesto el otro.')+'</div>'+
      '<table class="guide-pulse-table"><caption>Resultado del Pulso</caption><thead><tr><th scope="col">Quién acierta</th><th scope="col">Qué pasa</th></tr></thead><tbody><tr><td>Los dos</td><td>La carta del pulso entra en la línea. Nadie cambia de mano.</td></tr><tr><td>Solo quien reta</td><td>La carta entra en la línea y quien reta le da a su rival la carta que eligió.</td></tr><tr><td>Solo el rival</td><td>La carta entra en la línea y quien reta roba una.</td></tr><tr><td>Ninguno</td><td>La carta va al descarte y quien reta roba una.</td></tr></tbody></table><p>Si hay que robar y el mazo se ha acabado, se baraja el descarte; si tampoco hay descarte, no se roba. Quien recibe una carta por un Pulso queda protegido: nadie puede volver a retarle en esa vuelta.</p>';
    const chapters = '<p>Una competición encadena varios temas. Eliges cuántos (desde 2 en solitario, 3 o 5 por turnos, 3, 5 o todos en las demás modalidades) y, en grupo, cuántas cartas tiene cada uno en cada tema, de 1 a 6. Cada tema es un mazo al azar que no ha salido antes, y se presenta antes de empezar.</p><div class="guide-cards">'+
      guideCard('1','En solitario','','Diez cartas por tema, como en una ronda. Eliges la dificultad (se recuerda para la próxima vez) y empiezas cada tema con tres vidas. Si las pierdes, ese tema se acaba y pasas al siguiente con tres vidas nuevas. Al final se suman los aciertos de todos los temas.')+
      guideCard('2','En grupo','','En un solo móvil o en una sala. En cada tema se reparte de nuevo. Quien gana el tema se lleva un punto; si varios se quedan sin cartas, lo decide la final de desempate, y quien la pierde se queda en cero. A quien le quedan cartas se le resta una menos de las que tiene: con una carta, 0; con dos, −1; con tres, −2. En un solo móvil puedes activar «Limitar pérdidas» para perder como máximo un punto por tema. Al final gana la puntuación más alta, y puede haber empate. No hay vidas ni poderes. Para pasar de tema se pulsa «Siguiente tema»; en una sala lo hace quien la creó.')+
      guideCard('3','Por turnos','Entre dos · 3 o 5 temas','Cada uno en su móvil y cuando pueda. Os vais turnando carta a carta sobre la misma línea, y en cada tema cada uno juega las cartas por persona que se eligieron (con 3 temas, como mucho 5; con 5 temas, como mucho 3). Una carta fallada, o que no juegas a tiempo, no entra en la línea ni se repone. Gana quien más acierte en total; si acertáis lo mismo, es empate.')+'</div><p>La competición no cuenta para el ranking del reto diario, pero sí para tu Atlas: láminas, recorrido y logros.</p>';
    const controls = '<div class="guide-cards">'+
      guideCard('↔','Recorre la línea','','Desliza a los lados para moverte por ella; los huecos de los extremos también valen. Para arrastrar una carta, déjala pulsada un momento: si deslizas sin esperar, mueves la línea y no la carta. Si llevas la carta hacia un borde, la línea avanza sola.')+
      guideCard('＋','Tamaño de las cartas','80 % · 100 % · 120 %','Está en el menú ⋯ de la partida, en «Zoom de las cartas». Donde no hay menú, usa la lupa que hay junto a la línea. Al cambiar de pantalla vuelve al 100 %.')+
      guideCard('⋯','Menú y salida','','En el menú ⋯ tienes la guía, los ajustes y el zoom. Al salir de una partida eliges entre «Guardar y salir», para seguir más tarde (si juegas solo, desde «Jugar solo»; en grupo, desde Inicio), y «Salir sin guardar», que descarta los aciertos y logros pendientes. En solitario conservas las láminas descubiertas. En la competición, los temas que ya terminaste sí quedan en tu Atlas.')+
      guideCard('⌂','Salir de una sala','','Si te vas, la partida sigue para los demás, y lo que ya acertaste cuenta. Quien creó la sala puede saltar el turno de alguien, echar a un participante o cerrar la sala para todos.')+
      guideCard('←','Volver','La flecha o deslizar','Toca la flecha de arriba a la izquierda. En el móvil también puedes deslizar el dedo de izquierda a derecha, fuera de la línea: la pantalla se aparta con el dedo y, al soltar, vuelves atrás. Si sueltas antes de tiempo, se queda como estaba.'+(window.Capacitor?.isNativePlatform?.() && window.Capacitor.getPlatform?.() === 'ios' ? '' : ' En Android también vale el botón Atrás.')+' Durante la partida el gesto no hace nada: la flecha y el menú ⋯ te preguntan antes si quieres guardar.')+'</div>';
    // Apple solo se ofrece en la app de iPhone (ver `prepareApple` en accounts.js).
    const appleSignIn = window.Capacitor?.isNativePlatform?.() && window.Capacitor.getPlatform?.() === 'ios';
    const progress = '<div class="guide-cards">'+
      guideCard('▤','Atlas','','Lo abres desde «Atlas», en la barra de abajo. Lleva tu nombre y tu avatar, y tiene seis apartados: las láminas, el reto diario (racha y calendario), tus duelos, tu recorrido (estadísticas e historial de Retos rápidos), los logros, y tu cuenta y tus datos.')+
      guideCard('◧','Láminas','','La ilustración de una carta de Grandes colecciones se desbloquea la primera vez que la colocas bien, juegues como juegues. En un solo móvil solo cuentan los aciertos de quien juega con tu nombre de perfil. En «Explorar las cartas» tienes la enciclopedia: puedes buscar cartas y filtrarlas por mazo o por láminas descubiertas y por descubrir.')+
      guideCard('★','Logros','','Premian la constancia, la puntería y todo lo que llevas jugado: días seguidos de reto diario, aciertos seguidos, terminar una competición o ganar un duelo o una sala, entre otros. Cuando consigues uno, te avisamos.')+
      guideCard('☆','Ranking','Por días · por semanas · cartas','Lo abres desde Inicio. «Por días» ordena los aciertos del reto diario y, si hay empate, va delante quien tardó menos. «Por semanas» suma los de lunes a domingo; si hay empate, decide el tiempo total, y cada lunes empieza de cero. Con las flechas ‹ › ves días y semanas anteriores. «Cartas» cuenta cuántas cartas distintas has acertado, juegues como juegues, y nunca se reinicia. Salir en el ranking es opcional: te lo preguntamos al elegir tu nombre, y puedes cambiarlo en Ajustes o en el Atlas. Para verlo necesitas conexión.')+
      guideCard('☼','Ajustes','','Tema claro u oscuro y tamaño del texto, que puedes probar antes de aplicar; sonidos y vibración, cada uno por separado (la vibración depende del móvil). Desde aquí también puedes enviarnos comentarios. Si tienes el movimiento reducido activado en el sistema, el juego lo respeta.')+'</div>'+
      '<p>'+(appleSignIn
        ? 'Si no inicias sesión, juegas como invitado y no te pedimos correo, pero si borras la aplicación o cambias de móvil, lo normal es que pierdas el progreso. Para conservarlo, inicia sesión con Apple en el Atlas, en «Tu cuenta y tus datos».'
        : 'Juegas como invitado y no te pedimos correo. Si borras la aplicación o cambias de móvil, lo normal es que pierdas el progreso.')+
      ' En el Atlas, «Tu cuenta y tus datos» te dice dónde se guarda tu progreso y te deja borrarlo.</p>';
    const words = '<dl class="guide-glossary">'+[
      ['Línea','La fila de cartas ya descubiertas, ordenadas '+order+'.'],
      ['Hueco','Cada espacio de la línea donde puedes poner tu carta. Van marcados con «+», y el primero de todos con «−».'],
      ['Carta de referencia','La carta descubierta con la que empieza la línea. Jugando solo, las cartas que fallas también acaban en la línea y te sirven de referencia.'],
      ['Mano','Las cartas que te quedan por colocar. En grupo, cada uno tiene la suya y nadie más la ve. Jugando solo, son las que te quedan de la ronda; en la maratón, las diez siguientes.'],
      ['Vuelta','Un turno de cada jugador.'],
      ['Mazo','Todas las cartas de un tema. En Retos rápidos, cada mazo es un reto.'],
      ['Descarte','El montón donde van las cartas falladas en las partidas en grupo de Grandes colecciones.'],
      ['Lámina','La ilustración de una carta, cuando ya la has desbloqueado en tu Atlas.']
    ].map(([term, text]) => '<dt>'+term+'</dt><dd>'+text+'</dd>').join('')+'</dl>';
    // La guía empieza por el vídeo (tutorial.js); debajo queda el manual de consulta.
    return '<div class="guide-handbook"><header class="guide-masthead atlas-page-heading illustrated-heading"><img class="illustrated-heading-art" src="assets/guide-notebook-v1.webp" alt="" aria-hidden="true" decoding="async"><div class="eyebrow">Cómo se juega</div><h1>Guía</h1></header>'+
      (window.CONTINUUM.Tutorial?.markup(modeKey) || '')+
      '<div class="atlas-section-heading guide-manual"><h2>Reglas, por temas</h2><p class="guide-index-hint">'+(here ? here+' · ' : '')+'Toca un tema para abrirlo.</p></div>'+
      guideChapter('01','Aciertos, fallos y cómo se gana','Qué pasa al colocar una carta y quién gana','result',result)+
      guideChapter('02','Formas de jugar','Solo, con amigos u online','modes',formats)+
      guideChapter('03','Reto diario','Uno al día, desde Inicio','daily',daily)+
      guideChapter('04','Poderes: Fantasma y Pulso','Solo en partidas en grupo','powers',powers)+
      guideChapter('05','Competición','Varios temas seguidos','chapters',chapters)+
      guideChapter('06','Moverte por la partida','Gestos, zoom, menú y salida','line',controls)+
      guideChapter('07','Tu Atlas y tu progreso','Láminas, logros, ranking, ajustes y cuenta','atlas',progress)+
      guideChapter('08','Glosario','Qué significa cada palabra','words',words)+'</div>';
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
  }

  // Un mazo sin valores repetidos: de cada grupo de cartas con el mismo valor (dos hechos del
  // mismo año, dos animales con el mismo peso) se deja UNA, elegida al azar. Colocar una
  // carta antes o después de otra igual es correcto, pero en una partida es más limpio no
  // repartir dos que no se pueden distinguir. `random` permite que el reto diario y el
  // duelo —que barajan con semilla— excluyan siempre las mismas en todos los móviles.
  function uniqueValueIds(modeKey, ids, random = Math.random) {
    const groups = new Map(), byId = new Map(cards(modeKey).map(card => [card.id, card]));
    for (const id of ids) {
      const card = byId.get(id);
      const value = card ? sortValue(modeKey, card) : id;
      (groups.get(value) || groups.set(value, []).get(value)).push(id);
    }
    const kept = new Set();
    for (const group of groups.values()) kept.add(group.length === 1 ? group[0] : group[Math.floor(random() * group.length)]);
    // Las secuelas numeradas (PlayStation 2, 3, 4…) se ordenan solas por el nombre: como los
    // empates, de cada serie queda una carta al azar en cada reparto.
    const series = new Map();
    for (const id of ids) {
      const serie = kept.has(id) && byId.get(id)?.serie;
      if (serie) (series.get(serie) || series.set(serie, []).get(serie)).push(id);
    }
    for (const group of series.values()) {
      if (group.length < 2) continue;
      const queda = group[Math.floor(random() * group.length)];
      for (const id of group) if (id !== queda) kept.delete(id);
    }
    return ids.filter(id => kept.has(id));
  }

  function shuffle(items) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // Barajar con semilla: dos móviles que parten del mismo texto reciben exactamente las
  // mismas cartas en el mismo orden, sin hablar entre ellos y sin servidor. Es lo que
  // sostiene el reto diario —la semilla es la fecha— y el duelo por enlace, donde la
  // semilla viaja dentro del propio enlace.
  function seedFrom(text) {
    return fnv1a(text);
  }

  function seededRandom(seed) {
    let state = seed;
    return () => {
      state |= 0;
      state = (state + 0x6d2b79f5) | 0;
      let value = Math.imul(state ^ (state >>> 15), 1 | state);
      value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleWith(items, random) {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  window.CONTINUUM = {
    MODES, BLOCKS: VISIBLE_BLOCKS, ALL_BLOCKS: BLOCKS, PUBLISHED_BLOCKS, PUBLISHED_MODES,
    DEFAULT_MODE, DEFAULT_BLOCK, MIXED_DUPLICATE_INVENTION_IDS, MIXED_DUPLICATE_WORLD_IDS,
    has, published, mode, axis, cards,
    pulseRules: PULSE_RULES,
    usesAnimalArt, cardArt, animalArt, cardBack, deckFingerprint, categoryFor, categoryBadge,
    hasBlock, block, blockOf, blockGames,
    formatValue, shortValue, sortValue, hiddenLabel, starterNoun, timelineTitle, timelineEnds, uniqueValueIds, question, eraForCard,
    correctIndex, placementHint, placementHintAt, slotLabel, guideMarkup,
    escapeHtml, shuffle, seedFrom, seededRandom, shuffleWith
  };
})();
