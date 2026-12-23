// La cámara web también necesita las declaraciones de la aplicación que la contiene.
// Sin la descripción de iOS, WKWebView puede ocultar getUserMedia y Sala Privada
// muestra «Este navegador no permite usar la cámara aquí» antes de pedir permiso.
import assert from "node:assert/strict";
import fs from "node:fs";

const read = name => fs.readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
const plist = read("ios/App/App/Info.plist");
assert.match(plist, /<key>NSCameraUsageDescription<\/key>\s*<string>[^<]*QR[^<]*<\/string>/,
  "iOS debe declarar para qué usa la cámara para exponerla al escáner web");
const proyecto = read("ios/App/App.xcodeproj/project.pbxproj");
assert.match(proyecto, /InfoPlist\.strings in Resources \*\//);
const permisos = Object.fromEntries([...plist.matchAll(/<key>(NS\w+UsageDescription)<\/key>\s*<string>([^<]+)<\/string>/g)].map(([, clave, texto]) => [clave, texto]));
for (const idioma of ["es", "en"]) {
  const ruta = `${idioma}.lproj/InfoPlist.strings`;
  assert.ok(proyecto.includes(`path = ${ruta};`));
  const textos = Object.fromEntries([...read(`ios/App/App/${ruta}`).matchAll(/^"(\w+)" = "(.+)";$/gm)].map(([, clave, texto]) => [clave, texto]));
  assert.deepEqual(Object.keys(textos).sort(), Object.keys(permisos).sort());
  if (idioma === "es") assert.deepEqual(textos, permisos, "se mantienen las explicaciones originales en español");
  else {
    assert.match(textos.NSCameraUsageDescription, /camera.*QR.*Wi-Fi/);
    assert.match(textos.NSPhotoLibraryAddUsageDescription, /save.*Photos/);
    assert.match(textos.NSFaceIDUsageDescription, /Face ID.*Settings/);
    assert.match(textos.NSLocalNetworkUsageDescription, /local Wi-Fi/);
  }
}
const manifest = read("android/app/src/main/AndroidManifest.xml");
assert.match(manifest, /<uses-permission\s+android:name="android.permission.CAMERA"\s*\/>/,
  "Android debe permitir que Capacitor solicite acceso a la cámara");
assert.match(manifest, /<uses-feature\s+android:name="android.hardware.camera"\s+android:required="false"\s*\/>/,
  "el juego también debe poder instalarse en dispositivos sin cámara");
// El iPhone no abre la cámara «por sorpresa» al crear una sala Wi-Fi: antes se explica para qué y se deja elegir.
const transport = read("js/sin-conexion/local-transport.js"), multiplayer = read("js/sin-conexion/local-multiplayer.js");
assert.ok(transport.indexOf("cameraConsent") > 0 && transport.indexOf("cameraConsent") < transport.indexOf("getUserMedia({"),
  "withCapture pregunta antes de pedir la cámara");
assert.match(multiplayer, /CT\.cameraConsent = \(\) => \{\s*if \(!enIPhone\(\)\) return Promise\.resolve\(true\);/, "solo la app de iPhone muestra el aviso previo");
assert.match(multiplayer, /¿Abrir la cámara unos segundos\?/);
assert.match(multiplayer, /Ahora no/);
console.log("Permisos del escáner QR en iOS y Android: OK");
