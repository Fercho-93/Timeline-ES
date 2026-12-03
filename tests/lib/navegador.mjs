// Lo común de las pruebas con navegador de verdad (Playwright): importarlo, lanzarlo y servir el juego.
//   PLAYWRIGHT_MODULE  ruta al index.mjs de un Playwright instalado aparte (si no, el del proyecto).
//   CHROME_PATH        Chromium concreto (también se admiten CHROMIUM_PATH y BROWSER_EXECUTABLE).
//   ENGINES=chromium   limita las pruebas de dos motores a Chromium donde no hay WebKit.
import { createServer } from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { REPO, read } from "./comun.mjs";
import { gameHtml } from "../game-fixture.mjs";

export const playwright = await import(process.env.PLAYWRIGHT_MODULE ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href : "playwright");

// La portada «Vas a jugar a…» (CT.UI.gameSplash) tapa la mesa hasta que se toca, y la lámina de cada forma de jugar
// (Jugar solo, con amigos, online) tapa su pantalla. Las pruebas no las miran, así que se retiran solas en cuanto
// aparecen (como haría quien juega); la de Retos rápidos cada prueba la quita a su manera. La lámina de las formas
// de jugar la mira tests/guia-modos.mjs.
export const QUITA_PORTADAS = () => {
  setInterval(() => document.querySelector('[data-game-splash]:not([data-closed]), [data-mode-guide]:not([data-closed])')?.click(), 50);
};
const sinPortadas = motor => new Proxy(motor, { get(destino, clave) {
  if (clave !== "launch") return destino[clave];
  return async (...args) => {
    const navegador = await destino.launch(...args);
    const nuevoContexto = navegador.newContext.bind(navegador);
    navegador.newContext = async (...opciones) => { const contexto = await nuevoContexto(...opciones); await contexto.addInitScript(QUITA_PORTADAS); return contexto; };
    navegador.newPage = async (...opciones) => { const contexto = await navegador.newContext(...opciones); const pagina = await contexto.newPage(); pagina.on("close", () => contexto.close().catch(() => {})); return pagina; };
    return navegador;
  };
} });
export const chromium = sinPortadas(playwright.chromium), webkit = sinPortadas(playwright.webkit);

// [nombre, motor] de los motores que toca probar (WebKit y Chromium salvo que ENGINES diga otra cosa).
export const motores = () => [["webkit", webkit], ["chromium", chromium]]
  .filter(([nombre]) => (process.env.ENGINES || "webkit,chromium").split(",").includes(nombre));

// Opciones de `launch`: el Chromium indicado por el entorno (solo vale para Chromium) y los `args` que pida la prueba.
export function opcionesLanzamiento(motor = "chromium", extra = {}) {
  const ruta = process.env.CHROME_PATH || process.env.CHROMIUM_PATH || process.env.BROWSER_EXECUTABLE;
  return { ...(motor === "chromium" && ruta ? { executablePath: ruta } : {}), ...extra };
}

const TIPOS = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json" };

// Sirve el repositorio en un puerto libre de 127.0.0.1 (ya escuchando): `/` es el HTML del juego tras la
// frontera de acceso (o `inicio`, si la prueba quiere otra página) y lo demás, los archivos de la raíz.
// Se cierra con `await new Promise(r => servidor.close(r))`; el puerto, en `servidor.address().port`.
export async function servirJuego({ inicio = gameHtml(read("index.html")) } = {}) {
  const servidor = createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
      const archivo = path.resolve(REPO, "." + pathname);
      if (!archivo.startsWith(REPO + path.sep) && pathname !== "/") throw Error("path");
      const cuerpo = pathname === "/" ? inicio : await fs.readFile(archivo);
      res.writeHead(200, { "Content-Type": TIPOS[path.extname(archivo)] || "text/html" });
      res.end(cuerpo);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => servidor.listen(0, "127.0.0.1", resolve));
  return servidor;
}

// Espera a que una imagen esté decodificada. `img.decode()` rechaza con «Aborted by source change» si
// la pantalla se repinta y cambia el `src` mientras decodifica: se reintenta con el nuevo, y si la
// imagen ya está cargada se da por buena. Es una función en texto para pasarla a `evaluate`.
export const DECODIFICAR = `async img => {
  // WebKit no siempre empieza a cargar una imagen que lleva loading="lazy" dentro de un recuadro recién pintado: se
  // fuerza la carga y se espera hasta 5 s a que esté lista antes de decodificar (antes la prueba medía en vacío).
  img.loading = "eager";
  // Cambiar a «eager» no siempre arranca una carga diferida que el motor ya había aparcado (WebKit en la CI, y a
  // veces Chromium con la lámina pintada a mano): la imagen se quedaba sin pedir (currentSrc vacío) aunque el
  // archivo esté bien. Volver a poner el mismo src fuerza la petición. En un iPhone real la ilustración sí se
  // ve (comprobado por el titular el 3 de diciembre de 2026 en todas las láminas de «quién empieza»).
  for (let espera = 0; espera < 50 && !(img.complete && img.naturalWidth > 0); espera++) {
    if (espera % 10 === 5 && !img.currentSrc) { const origen = img.getAttribute("src"); img.removeAttribute("src"); img.setAttribute("src", origen); }
    await new Promise(resolver => setTimeout(resolver, 100));
  }
  for (let intento = 0; intento < 5; intento++) {
    try { await img.decode(); return; } catch (error) {
      if (img.complete && img.naturalWidth > 0 && error?.name !== "EncodingError") return;
      await new Promise(resolver => setTimeout(resolver, 100));
    }
  }
  await img.decode();
}`;

// `locator.evaluate(DECODIFICAR)` no ejecuta la función: con un texto, Playwright evalúa la expresión y devuelve la
// función sin llamarla, así que la espera no ocurría. Esta versión sí recibe el elemento: `locator.evaluate(decodificar)`.
export const decodificar = new Function("img", `return (${DECODIFICAR})(img);`);
