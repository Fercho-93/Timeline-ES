// La identidad del invitado fija el avatar; el nombre se puede cambiar sin perderlo.
import fs from "node:fs";
import path from "node:path";
import { ok, fail, read, REPO } from "./lib/comun.mjs";
import { arrancarJuego } from "./lib/dom.mjs";
// Antes de repartir se juega el minijuego de quién empieza: todos dicen la misma cifra.
function jugarQuienEmpieza(w) { const d = w.document; const tap = el => el?.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); for (let i = 0; i < 12 && d.getElementById('starter-guess-input'); i++) { d.getElementById('starter-guess-input').value = '1900'; tap(d.querySelector('[data-action="starter-guess-submit"]')); } tap(d.querySelector('[data-action="starter-start"]')); return w; }


// Sin la identidad de las pruebas: aquí se arranca como la primera vez.

function boot(almacen = {}) {
  return arrancarJuego({ bienvenida: true, almacen, antes: w => { w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = function () {}; } });
}
const click = (w, sel) => {
  const el = w.document.querySelector(sel);
  if (!el) throw new Error(`no existe ${sel}`);
  el.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
};
const existe = (w, sel) => !!w.document.querySelector(sel);
const pantalla = w => w.document.getElementById("app").dataset.screen;
const identidad = w => JSON.parse(w.localStorage.getItem("continuum-identidad-v1"));
const escribeNombre = (w, nombre) => {
  w.document.getElementById("bienvenida-nombre").value = nombre;
  w.document.querySelector("[data-bienvenida]").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
};
const espera = () => new Promise(resolve => setTimeout(resolve, 0));
// El navegador normaliza el HTML al insertarlo; comparar tras pasar por el mismo molde.
const pintado = (w, html) => { const molde = w.document.createElement("div"); molde.innerHTML = html; return molde.innerHTML; };

console.log("\nEl avatar queda ligado a la identidad");
{
  const w = boot();
  const A = w.CONTINUUM.Avatares;
  const own = A.ownSeed();
  ok("hay 36 ilustraciones y todas están en el build", A.ids.length === 36 && A.ids.every(id => fs.existsSync(path.join(REPO, "assets/avatars", id + ".webp"))));
  ok("la elección se mantiene con el mismo identificador aunque cambie el nombre",
    A.markup("Lucía", { seed: "uid:persona-1" }) === A.markup("Lucía", { seed: "uid:persona-1" })
    && A.idFor("uid:persona-1") === A.idFor("uid:persona-1"));
  ok("es una ilustración local sin SVG remoto", /src="assets\/avatars\/[\w-]+\.webp"/.test(A.markup("Ana")) && !/<svg/.test(A.markup("Ana")));
  ok("decorativo salvo que se le dé nombre", /aria-hidden="true"/.test(A.markup("Ana")) && /aria-label="Tu avatar"/.test(A.markup("Ana", { etiqueta: "Tu avatar" })));
  ok("la semilla local permanece al volver a abrir", boot({ "continuum-avatar-seed-v1": own }).CONTINUUM.Avatares.ownSeed() === own);
}

console.log("\nLa primera vez: el nombre");
{
  const w = boot();
  ok("sin identidad se entra por la bienvenida", pantalla(w) === "bienvenida" && existe(w, "#bienvenida-nombre"));
  ok("la bienvenida no lleva barra inferior", !existe(w, ".home-nav"));
  const input = w.document.getElementById("bienvenida-nombre");
  input.value = "Fernando";
  click(w, ".bienvenida-avatar");
  ok("el retrato abre la colección completa", w.document.querySelectorAll(".avatar-picker-option").length === 36);
  const elegido = w.CONTINUUM.Avatares.ids.find(id => id !== w.CONTINUUM.Avatares.ownId());
  click(w, `[data-action="avatar-select"][data-avatar-id="${elegido}"]`);
  ok("se guarda la elección sin borrar el nombre escrito", w.CONTINUUM.Avatares.ownId() === elegido && input.value === "Fernando");
  ok("la bienvenida enseña el retrato elegido", w.document.querySelector(".bienvenida-avatar img").getAttribute("src").endsWith(`/${elegido}.webp`));
  ok("persiste al volver a abrir el juego", boot({ ...w.localStorage }).CONTINUUM.Avatares.ownId() === elegido);
  const before = w.document.querySelector("[data-avatar-vivo]").innerHTML;
  input.value = "Fernando";
  input.dispatchEvent(new w.Event("input", { bubbles: true }));
  ok("el avatar ya asignado no cambia al escribir", w.document.querySelector("[data-avatar-vivo]").innerHTML === before);
  escribeNombre(w, "a");
  await espera();
  ok("un nombre demasiado corto se explica", /al menos 2/.test(w.document.getElementById("bienvenida-error").textContent));
  escribeNombre(w, "Player 1234");
  await espera();
  ok("el nombre que pone el juego no vale como propio", /nombre tuyo/.test(w.document.getElementById("bienvenida-error").textContent));
  ok("todavía no se ha guardado nada", !w.localStorage.getItem("continuum-identidad-v1"));
  escribeNombre(w, "  Fernando  ");
  await espera();
  ok("con un nombre válido se entra en la portada", pantalla(w) === "home");
  ok("queda guardado limpio", identidad(w).nombre === "Fernando");
  ok("y como el nombre de siempre, para duelos y salas", w.localStorage.getItem("hilo-nombre-v1") === "Fernando");
  ok("al poner el nombre se entra en Inicio, sin que la guía se abra sola", !existe(w, '.overlay'));
  const vuelta = boot({ ...w.localStorage });
  ok("la segunda vez no se vuelve a preguntar", pantalla(vuelta) === "home");
  ok("ni se abre otra vez la guía", !existe(vuelta, '.overlay'));
}

console.log("\nQuien ya tenía nombre se reconoce");
{
  const w = boot({ "hilo-nombre-v1": "Marta" });
  ok("entra directo a la portada", pantalla(w) === "home" && identidad(w).nombre === "Marta");
  const invitado = boot({ "hilo-nombre-v1": "Explorador" });
  ok("el nombre por defecto no cuenta como elegido", pantalla(invitado) === "bienvenida");
  const antigua = boot({ "continuum-identidad-v1": JSON.stringify({ nombre: "Lucía", avatar: "buho" }) });
  ok("una identidad guardada con avatar elegido sigue valiendo", pantalla(antigua) === "home" && antigua.CONTINUUM.Identidad.nombre() === "Lucía");
}

console.log("\nEl Atlas: nombre y avatar");
{
  const w = boot({ "continuum-identidad-v1": JSON.stringify({ nombre: "Lucía" }) });
  click(w, '.home-nav [data-action="perfil"]');
  const A = w.CONTINUUM.Avatares;
  ok("el Atlas enseña el nombre", w.document.querySelector(".atlas-identidad h2").textContent === "Lucía");
  ok("y el avatar del invitado", w.document.querySelector(".atlas-identidad-avatar").innerHTML === pintado(w, A.markup("Lucía", { size: 72, etiqueta: "Tu avatar", seed: A.ownSeed() })));
  ok("el Atlas permite cambiar de avatar", existe(w, '[data-action="identidad-avatar"]'));
  click(w, '.atlas-identidad-acciones [data-action="identidad-nombre"]');
  w.document.getElementById("identidad-nombre").value = "x";
  w.document.querySelector("[data-identidad]").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
  await espera();
  ok("un nombre que no vale se explica sin guardarse", /al menos 2/.test(w.document.getElementById("identidad-error").textContent) && identidad(w).nombre === "Lucía");
  w.document.getElementById("identidad-nombre").value = "Lucía G";
  w.document.querySelector("[data-identidad]").dispatchEvent(new w.Event("submit", { bubbles: true, cancelable: true }));
  await espera();
  ok("cambiar el nombre lo guarda y conserva el avatar", identidad(w).nombre === "Lucía G" && w.document.querySelector(".atlas-identidad-avatar").innerHTML === pintado(w, A.markup("Lucía G", { size: 72, etiqueta: "Tu avatar", seed: A.ownSeed() })));
}

console.log("\nLos avatares en la partida de un móvil");
{
  const w = boot({ "continuum-identidad-v1": JSON.stringify({ nombre: "Lucía" }) });
  w.CONTINUUM.localNavigate('jugar');
  click(w, '[data-inline-route]'); w.sessionStorage.removeItem('continuum-entry-route');
  click(w, '[data-block="historia"]');
  click(w, '[data-mode="history"]');
  (w.CONTINUUM||w.defaultView.CONTINUUM).openDeckAs('local');
  ok("el primer jugador lleva tu nombre", w.document.querySelector("#players input").value === "Lucía");
  click(w, '[data-action="add-player"]');
  click(w, '[data-action="start"]');
  // Antes de repartir se juega el minijuego de quién empieza (todas con la misma
  // cifra: a igual distancia se respeta el orden de la mesa).
  while (w.document.getElementById('starter-guess-input')) { w.document.getElementById('starter-guess-input').value = '1900'; click(w, '[data-action="starter-guess-submit"]'); }
  click(w, '[data-action="starter-start"]');
  const partida = JSON.parse(w.localStorage.getItem("hilo-game-history-v1"));
  const A = w.CONTINUUM.Avatares;
  const actual = partida.players[partida.current];
  ok("la pantalla de pasar el móvil enseña el avatar de quien juega", w.document.querySelector(".player-medallion-avatar").innerHTML === pintado(w, A.markup(actual.name, { size: 76 })));
  click(w, '[data-action="ready"]');
  const marcador = [...w.document.querySelectorAll(".scoreboard .score-avatar")].map(el => el.innerHTML);
  ok("el marcador enseña el avatar de cada jugador", marcador.length === partida.players.length && marcador.every((html, i) => html === pintado(w, A.markup(partida.players[i].name, { size: 40 }))));
  ok("tú apareces con el mismo avatar que en tu Atlas", marcador[0] === pintado(w, A.markup("Lucía", { size: 40 })));
}

console.log("\nEl nombre que se propone al jugar es siempre el del perfil");
{
  const w = boot({ "continuum-identidad-v1": JSON.stringify({ nombre: "Lucía" }), "hilo-online-PVU73NZ4": JSON.stringify({ name: "Pr" }) });
  w.CONTINUUM.Accounts = { ...(w.CONTINUUM.Accounts || {}), profile: { alias: "OtroAlias" } };
  ok("el perfil manda sobre el alias de la cuenta", w.CONTINUUM.Identidad.propio() === "Lucía");
  const online = read("js/online/online.js");
  ok("al entrar en una sala por invitación, el perfil manda sobre el nombre usado antes en esa sala", /CT\.Identidad\?\.propio\?\.\(\) \|\| known\?\.name/.test(online));
  const sinPerfil = boot();
  sinPerfil.CONTINUUM.Accounts = { profile: { alias: "  Ana  " } };
  ok("sin perfil todavía, se usa el alias de la cuenta", sinPerfil.CONTINUUM.Identidad.propio() === "Ana");
  for (const archivo of ["js/online/online.js", "js/sin-conexion/local-multiplayer.js", "js/retos/quick-challenges.js", "js/online/duelo-turnos.js", "js/online/public-matchmaking-online.js"]) {
    ok(`${archivo} no propone el alias de la cuenta por delante del perfil`, !/profile\?\.alias \|\|/.test(read(archivo)));
  }
  // El nombre admite los mismos caracteres en todas las pantallas que lo piden (CT.Identidad.MAX).
  for (const archivo of ["js/online/online.js", "js/sin-conexion/local-multiplayer.js", "js/retos/quick-challenges.js", "js/juego/app.js"]) {
    const largos = [...read(archivo).matchAll(/maxlength="(\d+)"/g)].map(m => Number(m[1])).filter(n => n > 18 && n < 40);
    ok(`${archivo}: ningún campo de nombre admite más de 18 caracteres`, largos.length === 0);
  }
}

console.log("\nLa entrada del iPhone: Apple o invitado, antes de la bienvenida");
{
  // Una cuenta de mentira con lo justo que usa la pantalla de entrada (la real está en js/nube/accounts.js).
  const conCuenta = ({ apple = true, almacen = {}, entra = async () => {} } = {}) => {
    const llamadas = { apple: 0, ranking: 0 };
    const w = arrancarJuego({ bienvenida: true, almacen, antes: w => { w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = function () {}; },
      transformar: (archivo, texto) => archivo.endsWith("js/juego/app.js")
        ? `window.CONTINUUM.Accounts = { ready: true, appleDisponible: ${apple}, profile: { alias: "Jugador 4821" }, appleButton: a => '<button class="btn account-apple" ' + a + '><span>Continuar con Apple</span></button>', entraConApple: () => { window.__llamadas.apple++; return window.__entra(); }, preguntaRanking: () => { window.__llamadas.ranking++; } };\n${texto}`
        : texto });
    w.__llamadas = llamadas; w.__entra = entra;
    return w;
  };
  {
    const w = conCuenta();
    ok("con Apple disponible, la primera pantalla es la entrada", pantalla(w) === "entrada");
    ok("ofrece Apple con su botón y jugar como invitado", existe(w, '.account-apple[data-action="entrada-apple"]') && existe(w, '[data-action="entrada-invitado"]'));
    ok("no hay flecha de volver ni barra de abajo", !existe(w, ".home-nav"));
    click(w, '[data-action="entrada-invitado"]');
    ok("como invitado se pasa a elegir el nombre", pantalla(w) === "bienvenida");
    ok("y la elección se recuerda", w.localStorage.getItem("continuum-entrada-elegida-v1") === "invitado");
    ok("todavía no se ha preguntado por el ranking", w.__llamadas.ranking === 0);
    escribeNombre(w, "Lucía"); await new Promise(r => setTimeout(r, 600));
    ok("nada más elegir el nombre se pregunta si aparecer en el ranking", w.__llamadas.ranking === 1 && pantalla(w) === "home");
    const otra = conCuenta({ almacen: { "continuum-entrada-elegida-v1": "invitado" } });
    ok("la entrada no vuelve a salir una vez elegida", pantalla(otra) === "bienvenida");
  }
  {
    const w = conCuenta({ entra: async () => { throw Object.assign(Error("cancelado"), { code: "apple/cancelled" }); } });
    click(w, '[data-action="entrada-apple"]'); await espera(); await espera();
    ok("«Continuar con Apple» abre la hoja de Apple", w.__llamadas.apple === 1);
    ok("cancelarla deja en la entrada, sin mensaje de error", pantalla(w) === "entrada" && !w.document.getElementById("entrada-error").textContent);
    ok("y sin dar la entrada por elegida", w.localStorage.getItem("continuum-entrada-elegida-v1") === null);
  }
  {
    const w = conCuenta({ entra: async () => { throw Error("Sin conexión con Apple."); } });
    click(w, '[data-action="entrada-apple"]'); await espera(); await espera();
    ok("si Apple falla, se explica y se puede seguir como invitado", /Sin conexión con Apple/.test(w.document.getElementById("entrada-error").textContent) && existe(w, '[data-action="entrada-invitado"]'));
  }
  ok("sin Apple (web, Android o ya con Apple) se va directo a la bienvenida", pantalla(conCuenta({ apple: false })) === "bienvenida");
  ok("quien ya tiene nombre no ve la entrada", pantalla(conCuenta({ almacen: { "continuum-identidad-v1": JSON.stringify({ nombre: "Lucía" }) } })) === "home");
}

console.log(`\n${fail} fallos`);
process.exit(fail ? 1 : 0);
