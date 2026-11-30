# Anime Tracker

App personal para ver en qué capítulo vas de cada anime, con la miniatura del
episodio y la barra de progreso. Funciona en la compu y en el celu (se instala
como app desde el navegador) y no necesita servidor: tu lista se guarda en
[AniList](https://anilist.co).

## Qué hay

- **Siguiendo:** cada anime con la miniatura del próximo episodio, en cuál
  quedaste, cuántos te faltan, cuándo sale el próximo y un botón "Vi el ep N".
- **Completados:** grilla de portadas.
- **Importar:** subís el CSV de "Actividad de visualización" de Netflix, la app
  busca cada serie y temporada en AniList, te deja revisar las coincidencias y
  guarda todo en tu lista (sin bajar progreso que ya tengas).

- **Extensión del navegador** (Chrome, Edge, Brave):
  - Importa tu historial de Crunchyroll desde la pantalla Importar.
  - Mientras mirás en Crunchyroll o Netflix, cuando pasás el 85 % del
    episodio lo marca en AniList y te avisa con un cartelito.

Próximo paso: calendario de estrenos.

## Estructura

```
apps/web        PWA en React + Vite + Tailwind
apps/extension  Extensión (WXT, Manifest V3)
packages/core   Cliente de AniList, lectura de historiales de Netflix y
                Crunchyroll, emparejamiento con AniList
```

## Desarrollo

```bash
pnpm install
pnpm dev        # http://localhost:5173
pnpm test
pnpm build
```

La primera vez la app te pide un **Client ID** de AniList:

1. Entrá a <https://anilist.co/settings/developer> → *Create New Client*.
2. En *Redirect URL* poné la dirección donde corre la app
   (`http://localhost:5173/` para desarrollo).
3. Pegá el ID en la app. AniList permite una sola Redirect URL por cliente, así
   que conviene crear uno para desarrollo y otro para la versión publicada.

## Extensión

```bash
pnpm --filter extension dev     # abre Chrome con la extensión cargada
pnpm build:extension            # genera apps/extension/.output/*-chrome.zip
```

Cómo funciona:

- **Sesión de AniList:** la extensión no tiene login propio. Cuando abrís tu
  app, un content script lee la sesión que guarda la app y se la pasa a la
  extensión. Las direcciones de la app están en `apps/extension/lib/config.ts`.
- **Crunchyroll:** no tiene API pública. La extensión escucha los pedidos que
  hace la propia web de Crunchyroll (con tu sesión) y reusa ese token para leer
  el historial (`/content/v2/{cuenta}/watch-history`) y los datos de cada
  episodio. Si no tenés Crunchyroll abierto, abre una pestaña un momento.
- **Netflix:** lee el título del reproductor (`[data-uia="video-title"]`, p. ej.
  "T1:E5"), que aparece cuando se muestran los controles.
- Cada serie se busca una vez en AniList y queda asociada. Si no hay una
  coincidencia segura (o no es anime) no se marca nada. "Reiniciar
  asociaciones" en el popup borra esas asociaciones.

El workflow publica el zip junto a la app como `anime-tracker-extension.zip`,
y la pantalla Importar tiene el link y los pasos para instalarla.

## Publicar gratis en GitHub Pages

El workflow `.github/workflows/deploy.yml` corre los tests, compila y publica en
cada push a `main`.

1. En el repo: *Settings → Pages → Source: GitHub Actions*.
2. (Opcional) *Settings → Secrets and variables → Actions → Variables*: creá
   `ANILIST_CLIENT_ID` con el ID del cliente de producción, así no tenés que
   pegarlo en cada dispositivo.
3. La Redirect URL de ese cliente es `https://<usuario>.github.io/anime-tracker/`.

GitHub Pages en repos privados necesita GitHub Pro. Si el repo es privado y no
tenés Pro, hacelo público (no tiene datos tuyos: la lista vive en AniList) o
publicá `apps/web/dist` en Cloudflare Pages / Netlify, que también son gratis.
