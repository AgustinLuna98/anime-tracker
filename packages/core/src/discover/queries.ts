/*
 * Consultas de la Etapa 3 (spec §2, §3 y §7). Todas pasan por `anilistRequest`
 * (cola de ~28/min, pausas por 429, cancelación). `mediaListEntry` viene en null si se
 * consulta sin sesión.
 */

export const CARD_FIELDS = /* GraphQL */ `
  fragment CardFields on Media {
    id
    title { romaji english native userPreferred }
    format
    status
    episodes
    season
    seasonYear
    coverImage { extraLarge large color }
    averageScore
    genres
    isAdult
    siteUrl
    nextAiringEpisode { episode airingAt timeUntilAiring }
    mediaListEntry { status progress }
  }
`;

export const RELATION_NODE_FIELDS = /* GraphQL */ `
  fragment RelationNodeFields on Media {
    id
    type
    format
    title { romaji english native userPreferred }
    season
    seasonYear
    status
    episodes
    coverImage { large }
    siteUrl
    mediaListEntry { status progress }
  }
`;

const LINK_FIELDS = 'site url type language notes isDisabled color icon';

/** Búsqueda con filtros (sin adultos). `format_in`/`status` son opcionales. */
export const SEARCH_MEDIA_QUERY = /* GraphQL */ `
  query SearchMedia($search: String, $page: Int, $perPage: Int, $format_in: [MediaFormat], $status: MediaStatus) {
    Page(page: $page, perPage: $perPage) {
      pageInfo { hasNextPage }
      media(search: $search, type: ANIME, isAdult: false, format_in: $format_in, status: $status, sort: SEARCH_MATCH) {
        ...CardFields
      }
    }
  }
  ${CARD_FIELDS}
`;

/** Descubrir: temporada actual (por popularidad) y tendencias, en una sola consulta. */
export const DISCOVER_HOME_QUERY = /* GraphQL */ `
  query DiscoverHome($season: MediaSeason, $seasonYear: Int, $perPage: Int) {
    seasonal: Page(perPage: $perPage) {
      media(type: ANIME, isAdult: false, season: $season, seasonYear: $seasonYear, sort: POPULARITY_DESC) {
        ...CardFields
      }
    }
    trending: Page(perPage: $perPage) {
      media(type: ANIME, isAdult: false, sort: TRENDING_DESC) {
        ...CardFields
      }
    }
  }
  ${CARD_FIELDS}
`;

/** La ficha completa. */
export const MEDIA_DETAIL_QUERY = /* GraphQL */ `
  query MediaDetail($id: Int) {
    Media(id: $id) {
      ...CardFields
      type
      bannerImage
      description(asHtml: true)
      studios(isMain: true) { nodes { name } }
      trailer { id site }
      externalLinks { ${LINK_FIELDS} }
      relations { edges { relationType node { ...RelationNodeFields } } }
      recommendations(perPage: 6, sort: RATING_DESC) { nodes { mediaRecommendation { ...CardFields } } }
    }
  }
  ${CARD_FIELDS}
  ${RELATION_NODE_FIELDS}
`;

/** Varios animes con sus relaciones: para extender la cadena de temporadas en una consulta. */
export const MEDIA_BY_IDS_QUERY = /* GraphQL */ `
  query MediaByIds($ids: [Int], $perPage: Int) {
    Page(perPage: $perPage) {
      media(id_in: $ids, type: ANIME) {
        ...RelationNodeFields
        relations { edges { relationType node { ...RelationNodeFields } } }
      }
    }
  }
  ${RELATION_NODE_FIELDS}
`;

/** Emisiones entre dos instantes (segundos), opcionalmente solo de ciertos animes. */
export const AIRING_SCHEDULE_QUERY = /* GraphQL */ `
  query AiringSchedule($from: Int, $to: Int, $mediaIds: [Int], $page: Int, $perPage: Int) {
    Page(page: $page, perPage: $perPage) {
      pageInfo { hasNextPage }
      airingSchedules(airingAt_greater: $from, airingAt_lesser: $to, mediaId_in: $mediaIds, sort: TIME) {
        id
        episode
        airingAt
        media {
          id
          title { romaji english native userPreferred }
          format
          episodes
          isAdult
          coverImage { large color }
          bannerImage
          description(asHtml: true)
          genres
          averageScore
          studios(isMain: true) { nodes { name } }
          streamingEpisodes { title thumbnail url site }
          siteUrl
          mediaListEntry { status progress }
          externalLinks { ${LINK_FIELDS} }
        }
      }
    }
  }
`;
