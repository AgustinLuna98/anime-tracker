// Revisión A2: verifica el manifiesto del build de producción (lo corre `pnpm zip`).
// Falla si el ZIP podría aceptar una app en localhost u otra dirección no prevista.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_MATCH = 'https://agustinluna98.github.io/anime-tracker/*';
const path = fileURLToPath(new URL('../.output/chrome-mv3/manifest.json', import.meta.url));
const manifest = JSON.parse(readFileSync(path, 'utf8'));
const errors = [];

const text = JSON.stringify(manifest);
if (/localhost|127\.0\.0\.1/.test(text)) errors.push('el manifiesto menciona localhost');

const scripts = manifest.content_scripts ?? [];
const bridge = scripts.filter((s) => (s.matches ?? []).some((m) => m.includes('github.io')));
if (bridge.length !== 1) errors.push(`se esperaba 1 content script para la app, hay ${bridge.length}`);
for (const s of bridge) {
  if (JSON.stringify(s.matches) !== JSON.stringify([APP_MATCH])) errors.push(`matches de la app: ${JSON.stringify(s.matches)}`);
  if (s.all_frames) errors.push('el puente no puede correr en iframes');
}
for (const s of scripts) {
  for (const m of s.matches ?? []) {
    if (m === '<all_urls>' || m.startsWith('*://') || m.includes('://*/')) errors.push(`patrón demasiado amplio: ${m}`);
  }
}
// Solo los permisos aprobados (alarms + notifications: avisos de la fase 7).
const ALLOWED_PERMISSIONS = ['alarms', 'notifications', 'storage', 'webRequest'];
const permissions = [...(manifest.permissions ?? [])].sort();
if (JSON.stringify(permissions) !== JSON.stringify(ALLOWED_PERMISSIONS)) errors.push(`permisos no previstos: ${JSON.stringify(permissions)}`);
if (manifest.optional_permissions?.length) errors.push('no debe pedir permisos opcionales');
const hosts = manifest.host_permissions ?? [];
if (hosts.some((h) => h.includes('netflix'))) errors.push('Netflix no necesita permiso de host');
if (hosts.includes('<all_urls>')) errors.push('permiso de host <all_urls>');
if (manifest.externally_connectable) errors.push('no debe declarar externally_connectable');

// Ni el manifiesto ni el código empaquetado pueden mencionar direcciones locales.
const outDir = fileURLToPath(new URL('../.output/chrome-mv3/', import.meta.url));
const walk = (dir) => readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? walk(join(dir, f)) : [join(dir, f)]));
for (const file of walk(outDir).filter((f) => /\.(js|json|html|css)$/.test(f))) {
  if (/localhost|127\.0\.0\.1/.test(readFileSync(file, 'utf8'))) errors.push(`menciona localhost: ${file.slice(outDir.length)}`);
}

if (errors.length) {
  console.error(`✗ Manifiesto de producción inválido (${path}):\n  - ${errors.join('\n  - ')}`);
  process.exit(1);
}
console.log(`✓ Manifiesto de producción verificado: la app solo en ${APP_MATCH}, sin localhost.`);
