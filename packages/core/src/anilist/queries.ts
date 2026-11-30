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
