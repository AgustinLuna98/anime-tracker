export const MEDIA_FIELDS = /* GraphQL */ `
  fragment MediaFields on Media {
    id
    title { romaji english native userPreferred }
    synonyms
    format
    status
    episodes
    season
    seasonYear
    coverImage { extraLarge large color }
    bannerImage
    siteUrl
    nextAiringEpisode { episode airingAt timeUntilAiring }
  }
`;

export const VIEWER_QUERY = /* GraphQL */ `
  query Viewer {
    Viewer { id name avatar { medium } }
  }
`;

export const WATCHING_QUERY = /* GraphQL */ `
  query Watching($userId: Int) {
    MediaListCollection(
      userId: $userId
      type: ANIME
      status_in: [CURRENT, REPEATING, PAUSED]
      sort: UPDATED_TIME_DESC
    ) {
      lists {
        entries {
          id
          mediaId
          status
          progress
          updatedAt
          media {
            ...MediaFields
            streamingEpisodes { title thumbnail url site }
          }
        }
      }
    }
  }
  ${MEDIA_FIELDS}
`;

export const COMPLETED_QUERY = /* GraphQL */ `
  query Completed($userId: Int) {
    MediaListCollection(userId: $userId, type: ANIME, status_in: [COMPLETED], sort: UPDATED_TIME_DESC) {
      lists {
        entries { id mediaId status progress updatedAt media { ...MediaFields } }
      }
    }
  }
  ${MEDIA_FIELDS}
`;

export const LIST_PROGRESS_QUERY = /* GraphQL */ `
  query ListProgress($userId: Int) {
    MediaListCollection(userId: $userId, type: ANIME) {
      lists { entries { mediaId status progress } }
    }
  }
`;

export const SEARCH_QUERY = /* GraphQL */ `
  query Search($search: String, $perPage: Int) {
    Page(perPage: $perPage) {
      media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
        ...MediaFields
        relations { edges { relationType node { id format type } } }
      }
    }
  }
  ${MEDIA_FIELDS}
`;

export const MEDIA_QUERY = /* GraphQL */ `
  query MediaById($id: Int) {
    Media(id: $id, type: ANIME) {
      ...MediaFields
      relations { edges { relationType node { id format type } } }
    }
  }
  ${MEDIA_FIELDS}
`;

/** Como MEDIA_QUERY pero con la lista de episodios, para ubicar un capítulo por su nombre. */
export const MEDIA_EPISODES_QUERY = /* GraphQL */ `
  query MediaEpisodes($id: Int) {
    Media(id: $id, type: ANIME) {
      ...MediaFields
      streamingEpisodes { title thumbnail url site }
      airingSchedule(perPage: 50) { nodes { episode airingAt } }
      relations { edges { relationType node { id format type } } }
    }
  }
  ${MEDIA_FIELDS}
`;

export const SAVE_ENTRY_MUTATION = /* GraphQL */ `
  mutation SaveEntry($mediaId: Int, $status: MediaListStatus, $progress: Int) {
    SaveMediaListEntry(mediaId: $mediaId, status: $status, progress: $progress) {
      id
      mediaId
      status
      progress
    }
  }
`;

export const LIST_ENTRY_QUERY = /* GraphQL */ `
  query ListEntry($userId: Int, $mediaId: Int) {
    MediaList(userId: $userId, mediaId: $mediaId) { mediaId status progress }
  }
`;

export const REC_FIELDS = /* GraphQL */ `
  fragment RecFields on Media {
    ...MediaFields
    genres
    averageScore
    isAdult
    externalLinks { site url }
    relations { edges { relationType node { id format type } } }
  }
  ${MEDIA_FIELDS}
`;

export const PROFILE_QUERY = /* GraphQL */ `
  query Profile($userId: Int) {
    MediaListCollection(userId: $userId, type: ANIME) {
      lists {
        entries { mediaId status progress score(format: POINT_100) updatedAt media { ...RecFields } }
      }
    }
  }
  ${REC_FIELDS}
`;

export const RECOMMENDATIONS_QUERY = /* GraphQL */ `
  query Recommendations($ids: [Int], $perPage: Int, $recPerPage: Int) {
    Page(perPage: $perPage) {
      media(id_in: $ids, type: ANIME) {
        id
        recommendations(perPage: $recPerPage, sort: RATING_DESC) {
          nodes { rating mediaRecommendation { ...RecFields } }
        }
      }
    }
  }
  ${REC_FIELDS}
`;

export const SPANISH_VOICES_QUERY = /* GraphQL */ `
  query SpanishVoices($ids: [Int], $perPage: Int) {
    Page(perPage: $perPage) {
      media(id_in: $ids, type: ANIME) {
        id
        characters(perPage: 4, sort: [ROLE]) { edges { voiceActors(language: SPANISH) { id } } }
      }
    }
  }
`;

/** Una consulta con un alias por género: g0, g1, … */
export function genreRowsQuery(count: number, perPage: number): string {
  const params = Array.from({ length: count }, (_, i) => `$g${i}: String`).join(', ');
  const fields = Array.from(
    { length: count },
    (_, i) =>
      `g${i}: Page(perPage: ${perPage}) { media(genre: $g${i}, type: ANIME, sort: [SCORE_DESC], isAdult: false, format_in: [TV, TV_SHORT, ONA, MOVIE]) { ...RecFields } }`,
  ).join('\n    ');
  return `query GenreRows(${params}) {\n    ${fields}\n  }\n  ${REC_FIELDS}`;
}
