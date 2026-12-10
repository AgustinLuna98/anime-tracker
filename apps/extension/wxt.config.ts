import { defineConfig } from 'wxt';

const isLocalhost = (pattern: string) => /^\w+:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(pattern);

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Anime Tracker',
    description: 'Marca automáticamente en AniList los episodios que ves en Crunchyroll y Netflix.',
    // alarms + notifications: avisos de episodios nuevos (fase 7).
    permissions: ['storage', 'webRequest', 'alarms', 'notifications'],
    // Netflix no necesita permiso de host: se lee la página (content script), no su API (revisión M4).
    host_permissions: ['https://graphql.anilist.co/*', 'https://www.crunchyroll.com/*', 'https://beta-api.crunchyroll.com/*'],
    action: { default_title: 'Anime Tracker' },
  },
  hooks: {
    // Revisión A2: fuera del modo desarrollo, ningún localhost en el manifiesto (segunda barrera).
    'build:manifestGenerated': (wxt, manifest) => {
      if (wxt.config.mode === 'development') return;
      for (const script of manifest.content_scripts ?? []) {
        script.matches = (script.matches ?? []).filter((m: string) => !isLocalhost(m));
      }
      manifest.content_scripts = (manifest.content_scripts ?? []).filter((s: { matches?: string[] }) => (s.matches ?? []).length > 0);
      manifest.host_permissions = (manifest.host_permissions ?? []).filter((m: string) => !isLocalhost(m));
    },
  },
});
