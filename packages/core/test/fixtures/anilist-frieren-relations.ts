import type { RadarSourceMedia } from '../../src/index.ts';

/*
 * Respuesta real de AniList (consulta pública del 9/12/2026, sin cuenta) con las relaciones
 * de Frieren T1 (154587) y T2 (182255), con los campos de la consulta B del radar. Tal cual.
 * T1: SEQUEL T2 (TV, FINISHED), SIDE_STORY "●● no Mahou" y "Part 2" (ONA, FINISHED),
 * CHARACTER/OTHER de formato MUSIC y la ADAPTATION al manga.
 * T2: PREQUEL T1, SIDE_STORY "Part 3" (ONA) y SEQUEL T3 (TV, NOT_YET_RELEASED, octubre 2027 sin día).
 */
export const FRIEREN: Record<'t1' | 't2', RadarSourceMedia> = {
 "t1": {
  "id": 154587,
  "title": {
   "english": "Frieren: Beyond Journey’s End",
   "romaji": "Sousou no Frieren"
  },
  "relations": {
   "edges": [
    {
     "relationType": "ADAPTATION",
     "node": {
      "id": 118586,
      "type": "MANGA",
      "format": "MANGA",
      "status": "RELEASING",
      "isAdult": false,
      "startDate": {
       "year": 2020,
       "month": 4,
       "day": 28
      },
      "nextAiringEpisode": null,
      "title": {
       "english": "Frieren: Beyond Journey’s End",
       "romaji": "Sousou no Frieren"
      },
      "coverImage": {
       "large": "https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx118586-CXKgWikBFQgS.jpg",
       "color": "#e4ae5d"
      }
     }
    },
    {
     "relationType": "CHARACTER",
     "node": {
      "id": 169811,
      "type": "ANIME",
      "format": "MUSIC",
      "status": "FINISHED",
      "isAdult": false,
      "startDate": {
       "year": 2023,
       "month": 9,
       "day": 29
      },
      "nextAiringEpisode": null,
      "title": {
       "english": "The Brave",
       "romaji": "Yuusha"
      },
      "coverImage": {
       "large": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx169811-tsuH0SJVJy40.jpg",
       "color": null
      }
     }
    },
    {
     "relationType": "SIDE_STORY",
     "node": {
      "id": 170068,
      "type": "ANIME",
      "format": "ONA",
      "status": "FINISHED",
      "isAdult": false,
      "startDate": {
       "year": 2023,
       "month": 10,
       "day": 11
      },
      "nextAiringEpisode": null,
      "title": {
       "english": null,
       "romaji": "Sousou no Frieren: ●● no Mahou"
      },
      "coverImage": {
       "large": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx170068-ijY3tCP8KoWP.jpg",
       "color": "#bbd678"
      }
     }
    },
    {
     "relationType": "OTHER",
     "node": {
      "id": 175691,
      "type": "ANIME",
      "format": "MUSIC",
      "status": "FINISHED",
      "isAdult": false,
      "startDate": {
       "year": 2024,
       "month": 3,
       "day": 5
      },
      "nextAiringEpisode": null,
      "title": {
       "english": "Sunny",
       "romaji": "Haru"
      },
      "coverImage": {
       "large": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx175691-lTfPc3P63Uyx.png",
       "color": "#e4865d"
      }
     }
    },
    {
     "relationType": "SEQUEL",
     "node": {
      "id": 182255,
      "type": "ANIME",
      "format": "TV",
      "status": "FINISHED",
      "isAdult": false,
      "startDate": {
       "year": 2026,
       "month": 1,
       "day": 16
      },
      "nextAiringEpisode": null,
      "title": {
       "english": "Frieren: Beyond Journey’s End Season 2",
       "romaji": "Sousou no Frieren 2nd Season"
      },
      "coverImage": {
       "large": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx182255-butzrqd4I0aC.jpg",
       "color": "#5dc9f1"
      }
     }
    },
    {
     "relationType": "SIDE_STORY",
     "node": {
      "id": 189513,
      "type": "ANIME",
      "format": "ONA",
      "status": "FINISHED",
      "isAdult": false,
      "startDate": {
       "year": 2025,
       "month": 4,
       "day": 2
      },
      "nextAiringEpisode": null,
      "title": {
       "english": null,
       "romaji": "Sousou no Frieren: ●● no Mahou Part 2"
      },
      "coverImage": {
       "large": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx189513-1R9Sryve0K53.png",
       "color": "#aee45d"
      }
     }
    }
   ]
  }
 },
 "t2": {
  "id": 182255,
  "title": {
   "english": "Frieren: Beyond Journey’s End Season 2",
   "romaji": "Sousou no Frieren 2nd Season"
  },
  "relations": {
   "edges": [
    {
     "relationType": "ADAPTATION",
     "node": {
      "id": 118586,
      "type": "MANGA",
      "format": "MANGA",
      "status": "RELEASING",
      "isAdult": false,
      "startDate": {
       "year": 2020,
       "month": 4,
       "day": 28
      },
      "nextAiringEpisode": null,
      "title": {
       "english": "Frieren: Beyond Journey’s End",
       "romaji": "Sousou no Frieren"
      },
      "coverImage": {
       "large": "https://s4.anilist.co/file/anilistcdn/media/manga/cover/medium/bx118586-CXKgWikBFQgS.jpg",
       "color": "#e4ae5d"
      }
     }
    },
    {
     "relationType": "PREQUEL",
     "node": {
      "id": 154587,
      "type": "ANIME",
      "format": "TV",
      "status": "FINISHED",
      "isAdult": false,
      "startDate": {
       "year": 2023,
       "month": 9,
       "day": 29
      },
      "nextAiringEpisode": null,
      "title": {
       "english": "Frieren: Beyond Journey’s End",
       "romaji": "Sousou no Frieren"
      },
      "coverImage": {
       "large": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx154587-qQTzQnEJJ3oB.jpg",
       "color": "#bbf1a1"
      }
     }
    },
    {
     "relationType": "SIDE_STORY",
     "node": {
      "id": 206425,
      "type": "ANIME",
      "format": "ONA",
      "status": "FINISHED",
      "isAdult": false,
      "startDate": {
       "year": 2026,
       "month": 1,
       "day": 19
      },
      "nextAiringEpisode": null,
      "title": {
       "english": null,
       "romaji": "Sousou no Frieren: ●● no Mahou Part 3"
      },
      "coverImage": {
       "large": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/b206425-WOwXsfDbHZwb.jpg",
       "color": "#d6d678"
      }
     }
    },
    {
     "relationType": "SEQUEL",
     "node": {
      "id": 209939,
      "type": "ANIME",
      "format": "TV",
      "status": "NOT_YET_RELEASED",
      "isAdult": false,
      "startDate": {
       "year": 2027,
       "month": 10,
       "day": null
      },
      "nextAiringEpisode": null,
      "title": {
       "english": null,
       "romaji": "Sousou no Frieren 3rd Season"
      },
      "coverImage": {
       "large": "https://s4.anilist.co/file/anilistcdn/media/anime/cover/medium/bx209939-g2Njkml1rheG.jpg",
       "color": "#f1e4c9"
      }
     }
    }
   ]
  }
 }
};
