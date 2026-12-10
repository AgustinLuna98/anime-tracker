// @vitest-environment node
// Corre scripts/check-manifest.mjs contra builds falsos en una carpeta temporal.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../scripts/check-manifest.mjs', import.meta.url));
const HOSTS = ['https://graphql.anilist.co/*', 'https://www.crunchyroll.com/*', 'https://beta-api.crunchyroll.com/*'];

const valid = () => ({
  manifest_version: 3,
  name: 'Anime Tracker',
  permissions: ['storage', 'webRequest', 'alarms', 'notifications'],
  host_permissions: [...HOSTS],
  content_scripts: [
    { matches: ['https://agustinluna98.github.io/anime-tracker/*'], js: ['content-scripts/app.js'] },
    { matches: ['https://www.crunchyroll.com/*'], js: ['content-scripts/crunchyroll.js'] },
  ],
});

const dirs = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function check(manifest) {
  const dir = mkdtempSync(join(tmpdir(), 'check-manifest-'));
  dirs.push(dir);
  mkdirSync(join(dir, 'content-scripts'));
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest));
  writeFileSync(join(dir, 'content-scripts', 'app.js'), 'console.log(1);');
  const run = spawnSync(process.execPath, [SCRIPT], { env: { ...process.env, CHECK_MANIFEST_DIR: dir }, encoding: 'utf8' });
  return { ok: run.status === 0, output: `${run.stdout}${run.stderr}` };
}

describe('check-manifest: permisos de host', () => {
  it('acepta exactamente los 3 hosts aprobados, en cualquier orden', () => {
    expect(check(valid()).ok).toBe(true);
    expect(check({ ...valid(), host_permissions: [...HOSTS].reverse() }).ok).toBe(true);
  });

  it.each([
    ['un host extra', [...HOSTS, 'https://api.example.com/*']],
    ['un comodín de Crunchyroll', [...HOSTS.slice(0, 2), 'https://*.crunchyroll.com/*']],
    ['http en vez de https', ['http://graphql.anilist.co/*', ...HOSTS.slice(1)]],
    ['<all_urls>', [...HOSTS, '<all_urls>']],
    ['Netflix', [...HOSTS, 'https://www.netflix.com/*']],
    ['falta uno', HOSTS.slice(0, 2)],
    ['uno repetido', [...HOSTS, HOSTS[0]]],
  ])('rechaza %s', (_name, hosts) => {
    const result = check({ ...valid(), host_permissions: hosts });
    expect(result.ok).toBe(false);
    expect(result.output).toContain('permisos de host no previstos');
  });

  it('sin host_permissions también falla', () => {
    const { host_permissions: _, ...manifest } = valid();
    expect(check(manifest).ok).toBe(false);
  });
});
