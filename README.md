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

Próximos pasos: extensión del navegador (Crunchyroll + Netflix) y calendario de
estrenos.

## Estructura

```
apps/web        PWA en React + Vite + Tailwind
packages/core   Cliente de AniList, lectura del CSV de Netflix y emparejamiento
                (lo va a reusar la extensión)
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
