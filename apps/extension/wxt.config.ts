import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'Anime Tracker',
    description: 'Marca automáticamente en AniList los episodios que ves en Crunchyroll y Netflix.',
    permissions: ['storage', 'webRequest'],
    host_permissions: [
      'https://graphql.anilist.co/*',
      'https://www.crunchyroll.com/*',
      'https://beta-api.crunchyroll.com/*',
      'https://www.netflix.com/*',
    ],
    action: { default_title: 'Anime Tracker' },
  },
});
