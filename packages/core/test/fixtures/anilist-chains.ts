import type { Media } from '../../src/index.ts';

/*
 * Respuestas reales de AniList (consulta pública del 5/12/2026, sin cuenta) para las
 * cadenas de temporadas de series largas. Se guardaron tal cual, salvo portadas,
 * miniaturas y URL de episodios (no hacen falta). Son las que usa
 * fetchMediaWithEpisodes: streamingEpisodes, airingSchedule (50) y SEQUEL/PREQUEL.
 * Ojo, son datos de AniList con sus errores: Re:Zero y Dr. Stone repiten la misma
 * lista de episodios en varias temporadas, y One Piece tiene una lista parcial.
 */
export const ANILIST_CHAINS: Record<'black-clover' | 'one-piece' | 'boruto' | 'dr-stone' | 're-zero', Media[]> = {
 "black-clover": [
  {
   "id": 97940,
   "title": {
    "romaji": "Black Clover",
    "english": "Black Clover",
    "native": "ブラッククローバー",
    "userPreferred": "Black Clover"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 170,
   "season": "FALL",
   "seasonYear": 2017,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/97940",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 1 - Asta and Yuno",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 2 - The Boys' Promise",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 3 - To the Royal Capital of the Clover Kingdom!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 4 - The Magic Knights Entrance Exam",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 5 - The Path to the Wizard King",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 6 - The Black Bulls",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 7 - The Other New Recruit",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 8 - Go! Go! First Mission",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 9 - Beasts",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 10 - Those Who Protect",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 11 - What Happened on a Certain Day in the Castle Town",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 12 - The Wizard King Saw",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 13 - The Wizard King Saw, Continued",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 14 - Dungeon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 15 - The Diamond Mage",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 16 - Friends",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 17 - Destroyer",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 18 - Memories of You",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 19 - Destruction and Salvation",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 20 - Assembly at the Royal Capital",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 21 - Capital Riot",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 22 - Wild Magic Dance",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 23 - The Crimson Lion King",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 24 - Blackout",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 25 - Adversity",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 26 - Wounded Beasts",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 27 - Light",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 28 - The One I've Set My Heart On",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 29 - Path",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 30 - The Mirror Mage",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 31 - Pursuit Over the Snow",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 32 - Three-Leaf Sprouts",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 33 - To Help Somebody Someday",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 34 - Light Magic vs. Dark Magic",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 35 - The Light of Judgment",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 36 - Three Eyes",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 37 - The One With No Magic",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 38 - The Magic Knights Captain Conference",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 39 - Three-Leaf Salute",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 40 - A Black Beach Story",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 41 - The Water Girl Grows Up",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 42 - The Underwater Temple",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 43 - Temple Battle Royale",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 44 - The Pointlessly Direct Fireball and the Wild Lightning",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 45 - The Guy Who Doesn't Know When to Quit",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 46 - Awakening",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 47 - The Only Weapon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 48 - Despair vs. Hope",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 49 - Beyond Limits",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 50 - End of the Battle, End of Despair",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 51 - Proof of Rightness",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 52 - Whoever's Strongest Wins",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 53 - Behind the Mask",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 54 - Never Again",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 55 - The Man Named Fanzell",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 56 - The Man Named Fanzell Continued",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 57 - Infiltration",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 58 - Battlefield Decision",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 59 - Flames of Hatred",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 60 - Defectors' Atonement",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 61 - The Promised World",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 62 - Those Who Boost Each Other Up",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 63 - Not in the Slightest",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 64 - The Red Thread of Fate",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 65 - I'm Home",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 66 - The Eye of the Midnight Sun's Secret",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 67 - A Fun Festival Double Date",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 68 - Battle to the Death?! Yami VS Jack",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 69 - The Briar Maiden's Melancholy",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 70 - Two New Stars",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 71 - The Uncrowned, Undefeated Lioness",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 72 - Saint Elmo's Fire",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 73 - The Royal Knights Selection Test",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 74 - Flower of Resolution",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 75 - Fierce Battle",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 76 - Mage X",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 77 - Bad Blood",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 78 - Peasant Trap",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 79 - Mister Delinquent vs. Muscle Brains",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 80 - Special Little Brother vs. Failed Big Brother",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 81 - The Life of a Certain Man",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 82 - Petit Clover! The Nightmarish Charmy SP!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 83 - Burn It Into You",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 84 - The Victors",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 85 - Together in the Bath",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 86 - Yami and Vangeance",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 87 - Formation of the Royal Knights",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 88 - Storming the Eye of the Midnight Sun's Hideout!!!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 89 - The Black Bulls' Hideout",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 90 - Crazy Magic Battle",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 91 - Mereoleona vs. Raia the Disloyal",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 92 - The Wizard King vs. The Leader of the Eye of the Midnight Sun",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 93 - Julius Novachrono",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 94 - New Future",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 95 - Reincarnation",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 96 - The Black Bulls Captain vs the Crimson Wild Rose",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 97 - Overwhelming Disadvantage",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 98 - The Sleeping Lion",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 99 - The Desperate Path Toward Survival",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 100 - We Won't Lose to You",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 101 - The Lives of the Village in the Sticks",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 102 - Two Miracles",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 103 - Release from Misfortune",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 104 - Lightning of Rage vs. Friends",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 105 - Smiles, Tears",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 106 - Path of Revenge, Path of Atonement",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 107 - The Battle for Clover Castle",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 108 - Battlefield Dancer",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 109 - Spatial Mage Brothers",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 110 - The Raging Bull Joins the Showdown!!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 111 - The Eyes in the Mirror",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 112 - Humans Who Can Be Trusted",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 113 - Storming the Shadow Palace",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 114 - The Final Invaders",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 115 - Mastermind",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 116 - The Ultimate Natural Enemy",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 117 - Breaking the Seal",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 118 - A Reunion Across Time and Space",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 119 - The Final Attack",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 120 - Dawn",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 121 - Three Problems",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 122 - As Pitch Black as It Gets",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 123 - Nero Reminisces... Part One",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 124 - Nero Reminisces... Part Two",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 125 - Return",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 126 - The Blue Rose's Confession",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 127 - Clues",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 128 - To the Heart Kingdom!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 129 - The Devil Megicula",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 130 - The New Magic Knights Captain Conference",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 131 - A New Resolve",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 132 - The Lion Awakens",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 133 - The Lion Awakens, Continued",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 134 - Those Who Have Been Gathered",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 135 - The One Who Has My Heart, My Mind, and Soul",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 136 - A Black Deep-Sea Story",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 137 - Charmy's Century of Hunger, Gordon's Millennium of Loneliness",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 138 - In Zara's Footsteps",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 139 - A Witch's Homecoming",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 140 - A Favor for Julius",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 141 - The Golden Family",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 142 - Those Remaining",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 143 - The Tilted Scale",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 144 - Those Who Wish for the Devil's Demise",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 145 - Rescue",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 146 - Those Who Worship the Devil",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 147 - Prepared to Die",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 148 - Becoming the Light That Shines Through the Darkness",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 149 - Two Things We Need to Find",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 150 - The Maidens' Challenge",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 151 - Clash! The Battle of the Magic Knights Squad Captains",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 152 - To Tomorrow!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 153 - The Chosen Ones",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 154 - Vice Captain Langris Vaude",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 155 - The 5 Spirit Guardians",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 156 - Awakening Powers",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 157 - Five-Leaf Clover",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 158 - The Beginning of Hope and Despair",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 159 - Quiet Lakes and Forest Shadows",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 160 - The Messenger from the Spade Kingdom",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 161 - Zenon's Power",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 162 - The Great War Breaks Out",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 163 - Dante VS The Captain of the Black Bulls",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 164 - Battlefield: Heart Kingdom",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 165 - Water Crusade",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 166 - Captain: Yami Sukehiro",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 167 - Black Oath",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 168 - Stirrings of the Strongest",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 169 - The Devil-Binding Ritual",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 170 - The Faraway Future",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 133,
      "airingAt": 1594113900
     },
     {
      "episode": 134,
      "airingAt": 1594718700
     },
     {
      "episode": 135,
      "airingAt": 1595323500
     },
     {
      "episode": 136,
      "airingAt": 1595928300
     },
     {
      "episode": 137,
      "airingAt": 1596533100
     },
     {
      "episode": 138,
      "airingAt": 1597137900
     },
     {
      "episode": 139,
      "airingAt": 1597742700
     },
     {
      "episode": 140,
      "airingAt": 1598347500
     },
     {
      "episode": 141,
      "airingAt": 1598952300
     },
     {
      "episode": 142,
      "airingAt": 1599557100
     },
     {
      "episode": 143,
      "airingAt": 1600161900
     },
     {
      "episode": 144,
      "airingAt": 1600766700
     },
     {
      "episode": 145,
      "airingAt": 1601371500
     },
     {
      "episode": 146,
      "airingAt": 1601976300
     },
     {
      "episode": 147,
      "airingAt": 1602581100
     },
     {
      "episode": 148,
      "airingAt": 1603185900
     },
     {
      "episode": 149,
      "airingAt": 1603790700
     },
     {
      "episode": 150,
      "airingAt": 1604395500
     },
     {
      "episode": 151,
      "airingAt": 1605000300
     },
     {
      "episode": 152,
      "airingAt": 1605605100
     },
     {
      "episode": 153,
      "airingAt": 1606209900
     },
     {
      "episode": 154,
      "airingAt": 1606814700
     },
     {
      "episode": 155,
      "airingAt": 1607419500
     },
     {
      "episode": 156,
      "airingAt": 1608024300
     },
     {
      "episode": 157,
      "airingAt": 1608629100
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 195604,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 195604,
   "title": {
    "romaji": "Black Clover 2nd Season",
    "english": "Black Clover Season 2",
    "native": "ブラッククローバー 第2期",
    "userPreferred": "Black Clover 2nd Season"
   },
   "synonyms": [],
   "format": "TV",
   "status": "RELEASING",
   "episodes": null,
   "season": "FALL",
   "seasonYear": 2026,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/195604",
   "nextAiringEpisode": {
    "episode": 11,
    "airingAt": 1797084000,
    "timeUntilAiring": 592330
   },
   "streamingEpisodes": [],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1791036000
     },
     {
      "episode": 2,
      "airingAt": 1791640800
     },
     {
      "episode": 3,
      "airingAt": 1792245600
     },
     {
      "episode": 4,
      "airingAt": 1792850400
     },
     {
      "episode": 5,
      "airingAt": 1793455200
     },
     {
      "episode": 6,
      "airingAt": 1794060000
     },
     {
      "episode": 7,
      "airingAt": 1794664800
     },
     {
      "episode": 8,
      "airingAt": 1795269600
     },
     {
      "episode": 9,
      "airingAt": 1795874400
     },
     {
      "episode": 10,
      "airingAt": 1796479200
     },
     {
      "episode": 11,
      "airingAt": 1797084000
     },
     {
      "episode": 12,
      "airingAt": 1797688800
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 97940,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  }
 ],
 "one-piece": [
  {
   "id": 167404,
   "title": {
    "romaji": "MONSTERS: Ippaku Sanjou Hiryuu Jigoku",
    "english": "MONSTERS: 103 Mercies Dragon Damnation",
    "native": "MONSTERS 一百三情飛龍侍極",
    "userPreferred": "MONSTERS: Ippaku Sanjou Hiryuu Jigoku"
   },
   "synonyms": [],
   "format": "ONA",
   "status": "FINISHED",
   "episodes": 1,
   "season": "WINTER",
   "seasonYear": 2024,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/167404",
   "nextAiringEpisode": null,
   "streamingEpisodes": [],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1705762800
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 21,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 21,
   "title": {
    "romaji": "ONE PIECE",
    "english": "ONE PIECE",
    "native": "ONE PIECE",
    "userPreferred": "ONE PIECE"
   },
   "synonyms": [],
   "format": "TV",
   "status": "RELEASING",
   "episodes": null,
   "season": "FALL",
   "seasonYear": 1999,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/21",
   "nextAiringEpisode": {
    "episode": 1181,
    "airingAt": 1798985760,
    "timeUntilAiring": 2494087
   },
   "streamingEpisodes": [
    {
     "title": "Episode 130 - Scent of Danger! the Seventh Member Is Nico Robin!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 129 - It All Started On That Day! Vivi Tells the Story of Her Adventure!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 128 - The Pirates' Banquet and Operation Escape from Alabasta!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 127 - A Farewell to Arms! Pirates and Different Ideas of Justice!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 126 - I Will Surpass You! Rain Falls in Alabasta!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 125 - Magnificent Wings! My Name Is Pell, Guardian Deity of the Country!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 124 - The Nightmare Draws Near! This Is the Sand-Sand Clan's Secret Base!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 123 - That Looks Croc-ish! Luffy, Run to the Royal Tomb!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 122 - Sand Croc and Water Luffy! the Second Round of the Duel!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 121 - Where Vivi's Voice Gets Heard! the Hero Descends!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 120 - The Battle Is Over! Koza Raises the White Flag!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 119 - Secret of Powerful Swordplay! Ability to Cut Steel and the Rhythm Things Have!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 118 - Secret Passed Down in the Royal Family! the Ancient Weapon Pluton!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 117 - Nami's Cyclone Advisory! Clima Takt Burst!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 116 - Transformed Into Nami! Bon Clay's Rapid-Fire Ballet Kenpo!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 115 - Big Opening Day Today! the Copy-Copy Montage!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 114 - Sworn On a Friend's Dream! the Battle of Molehill, Block 4!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 113 - Alubarna Grieves! the Fierce Captain Karoo!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 112 - Rebel Army Vs. Royal Army! Showdown at Alubarna!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 111 - Dash for a Miracle! Alabasta Animal Land!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 110 - Merciless Mortal Combat! Luffy Vs. Crocodile!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 109 - The Key to a Great Comeback Escape! the Wax-Wax Ball!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 108 - The Terrifying Banana Gators and Mr. Prince!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 107 - Operation Utopia Commences! the Swell of Rebellion Stirs!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 106 - The Trap of Certain Defeat! Storming Raindinners!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 105 - The Battlefront of Alabasta! Rainbase, the City of Dreams!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 104 - Luffy Vs. Vivi! the Tearful Vow to Put Friends On the Line!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 103 - Spider's Cafe at 8 O'Clock! the Enemy Leaders Gather!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 102 - Ruins and Lost Ways! Vivi, Her Friends and the Country's Form!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 101 - Showdown in a Heat Haze! Ace Vs. the Gallant Scorpion!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 100 - Rebel Warrior Koza! the Dream Vowed to Vivi!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 99 - False Fortitude! Camu, Rebel Soldier at Heart!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 98 - Enter the Desert Pirates! the Men Who Live Freely!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 97 - Adventure in the Country of Sand! the Monsters That Live in the Scorching Land!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 96 - Erumalu, the City of Green and the Kung Fu Dugongs!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 95 - Ace and Luffy! Hot Emotions and Brotherly Bonds!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 94 - The Heroes' Reunion! His Name Is Fire Fist Ace!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 93 - Off to the Desert Kingdom! the Rain-Summoning Powder and the Rebel Army!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 92 - Alabasta's Hero and a Ballerina On the Ship!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 91 - Goodbye Drum Island! I'm Going Out to Sea!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 90 - Hiriluk's Cherry Blossoms! Miracle in the Drum Rockies!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 89 - When the Kingdom's Rule Ends! the Flag of Faith Flies Forever!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 88 - Zoan-type Devil Fruit! Chopper's Seven-form Transformation!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 87 - Fight Wapol's Crew! the Power of the Munch Munch Fruit!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 86 - Hiriluk's Cherry Blossoms and the Will That Gets Carried On!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 85 - An Outcast's Dream! Hiriluk the Quack!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 84 - Blue-nosed Reindeer! Chopper's Secret!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 83 - The Island Where Snow Lives! Climb the Drum Rockies!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 82 - Dalton's Resolve! Wapol's Corps Land On the Island!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 81 - Are You Happy? the Doctor Called Witch!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 80 - An Island Without Doctors? Adventure in a Nameless Land!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 79 - A Raid! the Tin Tyrant and Tin Plate Wapol!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 78 - Nami's Sick? Beyond the Snow Falling On the Stars!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 77 - Farewell Giant Island! Head for Alabasta!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 76 - Time to Fight Back! Usopp's Quick Thinking and Fire Star!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 75 - A Hex On Luffy! Colors Trap!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 74 - The Devilish Candle! Tears of Regret and Tears of Anger!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 73 - Broggy's Bitter Tears of Victory! The Conclusion of Elbaf!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 72 - Luffy Gets Angry! a Dirty Trick Violates the Sacred Duel!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 71 - Huge Duel! the Giants Dorry and Broggy!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 70 - An Ancient Island! the Shadow Hiding in Little Garden!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 69 - Coby and Helmeppo's Resolve! Vice-Admiral Garp's Parental Affection!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 68 - Try Hard, Coby! Coby and Helmeppo's Struggles in the Marines!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 67 - Deliver Princess Vivi! the Luffy Pirates Set Sail!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 66 - All-out Battle! Luffy Vs. Zoro, Mysterious Grand Duel!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 65 - Explosion! the Three Swords Style! Zoro Vs. Baroque Works!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 64 - A Town That Welcomes Pirates? Setting Foot On Whisky Peak!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 63 - A Promise Between Men! Luffy and the Whale Vow to Meet Again!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 62 - The First Line of Defense? the Giant Whale Laboon Appears!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1123,
      "airingAt": 1743854400
     },
     {
      "episode": 1124,
      "airingAt": 1743948960
     },
     {
      "episode": 1125,
      "airingAt": 1744553760
     },
     {
      "episode": 1126,
      "airingAt": 1745158560
     },
     {
      "episode": 1127,
      "airingAt": 1745763360
     },
     {
      "episode": 1128,
      "airingAt": 1746368160
     },
     {
      "episode": 1129,
      "airingAt": 1747577760
     },
     {
      "episode": 1130,
      "airingAt": 1748182560
     },
     {
      "episode": 1131,
      "airingAt": 1748787360
     },
     {
      "episode": 1132,
      "airingAt": 1749392160
     },
     {
      "episode": 1133,
      "airingAt": 1749996960
     },
     {
      "episode": 1134,
      "airingAt": 1751206560
     },
     {
      "episode": 1135,
      "airingAt": 1751811360
     },
     {
      "episode": 1136,
      "airingAt": 1752416160
     },
     {
      "episode": 1137,
      "airingAt": 1753625760
     },
     {
      "episode": 1138,
      "airingAt": 1754230560
     },
     {
      "episode": 1139,
      "airingAt": 1754835360
     },
     {
      "episode": 1140,
      "airingAt": 1755440160
     },
     {
      "episode": 1141,
      "airingAt": 1756044960
     },
     {
      "episode": 1142,
      "airingAt": 1757254560
     },
     {
      "episode": 1143,
      "airingAt": 1757859360
     },
     {
      "episode": 1144,
      "airingAt": 1758464160
     },
     {
      "episode": 1145,
      "airingAt": 1759068960
     },
     {
      "episode": 1146,
      "airingAt": 1760883360
     },
     {
      "episode": 1147,
      "airingAt": 1761488160
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 167404,
       "format": "ONA",
       "type": "ANIME"
      }
     }
    ]
   }
  }
 ],
 "boruto": [
  {
   "id": 1735,
   "title": {
    "romaji": "NARUTO: Shippuuden",
    "english": "Naruto: Shippuden",
    "native": "NARUTO -ナルト- 疾風伝",
    "userPreferred": "NARUTO: Shippuuden"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 500,
   "season": "WINTER",
   "seasonYear": 2007,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/1735",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 1 - Homecoming",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 2 - The Akatsuki Makes Its Move",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 3 - The Results of Training",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 4 - The Jinchuriki of the Sand",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 5 - The Kazekage Stands Tall",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 6 - Mission Cleared",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 7 - Run, Kankuro",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 8 - Team Kakashi, Deployed",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 9 - The Jinchuriki's Tears",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 10 - Sealing Jutsu: Nine Phantom Dragons",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 11 - The Medical Ninja's Student",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 12 - The Retired Granny's Determination",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 13 - A Meeting With Destiny",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 14 - Naruto’s Growth",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 15 - The Secret Weapon is Called….",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 16 - The Secret of Jinchuriki",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 17 - The Death of Gaara!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 18 - Charge Tactic! Button Hook Entry!!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 19 - Traps Activate! Team Guy’s Enemy",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 20 - Hiruko vs. Two Kunoichi!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 21 - Sasori's Real Face",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 22 - Chiyo's Secret Skills",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 23 - Father and Mother",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 24 - The Third Kazekage",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 25 - Three Minutes Between Life and Death",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 26 - Puppet Fight: 10 vs. 100!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 27 - Impossible Dream",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 28 - Beasts:  Alive Again!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 29 - Kakashi Enlightened!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 30 - Aesthetics of an Instant",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 31 - The Legacy",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 32 - Return of the Kazekage",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 498,
      "airingAt": 1489055400
     },
     {
      "episode": 499,
      "airingAt": 1489660200
     },
     {
      "episode": 500,
      "airingAt": 1490265000
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 20,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 21579,
       "format": "SPECIAL",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 97938,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 97938,
   "title": {
    "romaji": "BORUTO: NARUTO NEXT GENERATIONS",
    "english": "Boruto: Naruto Next Generations",
    "native": "BORUTO-ボルト- NARUTO NEXT GENERATIONS",
    "userPreferred": "BORUTO: NARUTO NEXT GENERATIONS"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 293,
   "season": "SPRING",
   "seasonYear": 2017,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/97938",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 226 - Samurai vs. Science",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 225 - Showdown Between Best Friends",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 224 - The Legend of the Monster Cat",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 223 - Inojin vs. Houki",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 222 - The Night Before the Final Round",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 221 - The Chunin Exams Resume",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 220 - Remaining Time",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 219 - Return",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 218 - Partner",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 217 - Decision",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 216 - Sacrifice",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 215 - Prepared",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 214 - Predestined Fate",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 213 - True Identity",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 212 - Amado's Defection",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 211 - The Chase",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 210 - Clues to Kara",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 209 - The Outcast",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 208 - Momoshiki's Manifestation",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 207 - Regeneration",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 206 - The New Team Seven",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 205 - Proof",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 204 - He's Bad News",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 203 - Surprise Attack!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 202 - The Cult",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 201 - Empty Tears",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 200 - Becoming a Student",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 199 - Overload",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 198 - Monsters",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 197 - Delta",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 196 - A Binding Force",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 195 - A Vase",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 194 - The Uzumaki Household",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 193 - Coexistence",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 192 - The Past",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 191 - Stray Dog",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 190 - Escape",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 189 - Resonance",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 188 - Awakening",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 187 - Karma",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 186 - How You Use It",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 185 - Tools",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 184 - Puppets",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 183 - The Hand",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 182 - Ao",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 181 - The Vessel",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 180 - The Assassin, Mugino",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 179 - Victor's Scheme",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 178 - Our Fathers' Example",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 177 - The Iron Wall's Sensing System",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 176 - Blockade the A-Un Gate!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 175 - Beyond the Limits!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 174 - The Revival of the Divine Tree",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 173 - The Secret Behind the Underground Room",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 172 - A Signature of Fear",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 171 - The Results of Training",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 170 - A New Rasengan",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 169 - A Joint Mission With the Sand",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 168 - Training Begins!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 167 - Their Decision",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 166 - Death Match",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 165 - The Quadruplets' Duty",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 164 - The Forbidden Jutsu of Death",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 163 - The Pursuers",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 162 - Escaping the Tightening Net",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 161 - The Castle of Nightmares",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 160 - To the Land of Silence",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 159 - The Hashirama Cell",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 158 - The Man Who Disappeared",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 157 - Kara's Footprints",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 156 - I Can't Stay in My Slim Form",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 155 - Mitsuki's Rainy Day",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 154 - HImawari's Ninja Trial Session",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 153 - Harmony in Gold",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 152 - Developing One’s Medical Ninjutsu",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 151 - Boruto and Tento",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 150 - The Value of a Hidden Ace",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 149 - Friends!!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 148 - A New Mission!!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 147 - The Fateful Moonlit Battle",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 146 - Executing the Prison Break!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 145 - Breaking out of Hozuki Castle",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 144 - Kokuri's Secret",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 143 - The Criminal Targeting Kokuri",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 142 - A Test of Willpower",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 141 - The Shinobi Prison: Hozuki Castle",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 140 - The Mind Transfer Jutsu that Lost to Potato Chips",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 139 - The Terror! Enko Onikuma",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 138 - Hiashi's Birthday",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 137 - The Samurai Exchange Student",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 136 - Crossing Time!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 135 - The Last Battle, Urashiki",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 134 - The Power to See the Future",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 133 - A Village Without Sasuke",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 132 - Jiraiya's Assignment",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 131 - The Power of the Nine Tails",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 130 - Genin, Assemble!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 129 - The Village Hidden in the Leaves",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 128 - Urashiki's Target",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 127 - Make-Out Tactics",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 126 - Shukaku's Trick",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 125 - Boruto and Shinki",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 124 - Decision Time",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 123 - Urashiki Returns",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 122 - The Puppet Battle!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 121 - The Entrusted Mission: Protect the One Tails!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 120 - With Sasuke As the Goal",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 119 - Konohamaru's Ninja Way",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 118 - Something That Steals Memories",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 117 - Remon's Secret",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 116 - Konohamaru and Remon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 115 - Team 25",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 114 - X Cards Proxy War!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 113 - The Qualities of a Captain",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 112 - The Chunin Selection Conference",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 111 - The Steam Ninja Scrolls: Mirai's King!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 110 - The Steam Ninja Scrolls: The Resurrection Hot Springs!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 109 - The Steam Ninja Scrolls: Potato Chips and the Giant Boulder!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 108 - The Steam Ninja Scrolls: The Haunted Inn!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 107 - The Steam Ninja Scrolls: The Dog and Cat War!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 106 - The Steam Ninja Scrolls: The S-Rank Mission!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 105 - A Wound on the Heart",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 104 - The Little Roommate",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 103 - Migration Season",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 102 - Melee!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 101 - Jugo's Reinforcements",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 100 - The Predestined Path",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 99 - Jugo and The Curse Mark",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 98 - The Cursed Forest",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 97 - Shikadai's Decision",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 96 - Blood, Sweat, and Namida",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 95 - Tactics for Getting Along With Your Daughter",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 94 - A Heaping Helping! The Eating Contest!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 93 - Parent and Child Day",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 92 - A New Ordinary",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 91 - Ohnoki's Will",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 90 - Mitsuki and Sekiei",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 89 - A Piercing Heart",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 88 - Clash: Kokuyou!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 87 - The Sensation of Living",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 86 - Kozuchi's Will",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 85 - The Heart Stone",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 84 - Ohnoki's Thoughts, Ku's Thoughts",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 83 - Ohnoki's Justice",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 82 - Infiltrating the Hidden Stone Village",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 81 - Boruto's Wish",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 80 - Mitsuki's Friend",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 79 - Reunion with Mitsuki",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 78 - Everyone’s Motives",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 77 - A Fierce Enemy: Garaga’s Ferocious Attack!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 76 - Incurring Wrath",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 75 - The Trials of Ryuchi Cave",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 74 - The Enemy, Ino-Shika-Cho!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 73 - The Other Side of the Moon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 72 - Mitsuki's Will",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 71 - The Hardest Rock in the World",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 70 - The Other Side of Anxiety",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 69 - Super Cho-Cho Love Upheaval!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 68 - Super Cho-Cho Kiss Mode!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 67 - Super Cho-Cho Butterfly Mode!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 66 - My Story!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 65 - Father and Child",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 64 - Rescuing Naruto!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 63 - Sasuke’s Secret Weapon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 62 - The Otsutsuki Invasion",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 61 - The Iron Sand User: Shinki",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 60 - The Hidden Leaf vs. The Hidden Sand",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 59 - Boruto vs. Shikadai",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 58 - The Tournament Begins!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 57 - The Reason I Can't Lose",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 56 - Rivals, Gather!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 55 - The Scientific Ninja Tool",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 54 - Sasuke and Boruto",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 53 - Himawari's Birthday",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 52 - Sasuke's Shadow",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 51 - Boruto's Birthday",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 50 - The Chunin Exams: The Recommendation Meeting",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 49 - Wasabi and Namida",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 48 - The Genin Documentary",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 47 - The Figure I Want to Be",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 46 - Go! The Crest of Night Strategy",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 45 - Memories from the Day of Snow",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 44 - Shikadai's Doubts",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 43 - The Byakuya Gang Surfaces!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 42 - A Ninja's Job",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 41 - Strength in Unity",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 40 - Team 7: The First Mission!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 39 - The Path Lit by the Full Moon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 38 - Formation of the Three-Man Squad?",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 37 - A Shinobi's Resolve",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 36 - The Graduation Exam Begins!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 35 - The Parent Teacher Conference!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 34 - The Night of the Shooting Stars",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 33 - The Super Beast Scroll Slump!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 32 - The Quest for Souvenirs",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 31 - Boruto and Kagura",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 30 - The Sharingan vs. The Lightning Blade, Kiba the Fang!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 29 - The New Seven Ninja Swordsmen!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 28 - Declaration of War",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 27 - A Shinobi Bout of Friendship",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 26 - The Mizukage’s Successor",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 25 - The Turbulent Field Trip",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 24 - Boruto and Sarada",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 23 - Bonds Come In All Shapes",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 22 - Connected Feelings",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 21 - Sasuke and Sarada",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 20 - The Boy With The Sharingan",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 19 - Sarada Uchiha",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 18 - A Day in The Life of the Uzumaki Family",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 17 - Run, Sarada!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 16 - Crisis: The Threat of Failing!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 15 - A New Path",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 14 - The Path That Boruto Can See",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 13 - The Demon Beast Appears!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 12 - Boruto and Mitsuki",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 11 - The Shadow of the Mastermind",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 10 - The Ghost Incident: The Investigation Begins!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 9 - Proof of Oneself",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 8 - The Dream’s Revelation",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 7 - Love and Potato Chips!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 6 - The Final Lesson!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 5 - The Mysterious Transfer Student!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 4 - A Ninjutsu Battle of the Sexes!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 3 - Metal Lee Goes Wild!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 2 - The Hokage's Son!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 1 - Boruto Uzumaki!",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 180,
      "airingAt": 1609057800
     },
     {
      "episode": 181,
      "airingAt": 1610267400
     },
     {
      "episode": 182,
      "airingAt": 1610872200
     },
     {
      "episode": 183,
      "airingAt": 1611477000
     },
     {
      "episode": 184,
      "airingAt": 1612081800
     },
     {
      "episode": 185,
      "airingAt": 1612686600
     },
     {
      "episode": 186,
      "airingAt": 1613291400
     },
     {
      "episode": 187,
      "airingAt": 1613896200
     },
     {
      "episode": 188,
      "airingAt": 1614501000
     },
     {
      "episode": 189,
      "airingAt": 1615105800
     },
     {
      "episode": 190,
      "airingAt": 1615710600
     },
     {
      "episode": 191,
      "airingAt": 1616315400
     },
     {
      "episode": 192,
      "airingAt": 1616920200
     },
     {
      "episode": 193,
      "airingAt": 1617525000
     },
     {
      "episode": 194,
      "airingAt": 1618129800
     },
     {
      "episode": 195,
      "airingAt": 1618734600
     },
     {
      "episode": 196,
      "airingAt": 1619339400
     },
     {
      "episode": 197,
      "airingAt": 1619944200
     },
     {
      "episode": 198,
      "airingAt": 1620549000
     },
     {
      "episode": 199,
      "airingAt": 1621153800
     },
     {
      "episode": 200,
      "airingAt": 1621758600
     },
     {
      "episode": 201,
      "airingAt": 1622363400
     },
     {
      "episode": 202,
      "airingAt": 1622968200
     },
     {
      "episode": 203,
      "airingAt": 1623573000
     },
     {
      "episode": 204,
      "airingAt": 1624177800
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 1735,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 165523,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 165523,
   "title": {
    "romaji": "BORUTO: NARUTO NEXT GENERATIONS Part 2",
    "english": null,
    "native": "BORUTO-ボルト- NARUTO NEXT GENERATIONS 第二部",
    "userPreferred": "BORUTO: NARUTO NEXT GENERATIONS Part 2"
   },
   "synonyms": [],
   "format": "TV",
   "status": "NOT_YET_RELEASED",
   "episodes": null,
   "season": null,
   "seasonYear": null,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/165523",
   "nextAiringEpisode": null,
   "streamingEpisodes": [],
   "airingSchedule": {
    "nodes": []
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 97938,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  }
 ],
 "dr-stone": [
  {
   "id": 105333,
   "title": {
    "romaji": "Dr. STONE",
    "english": "Dr. STONE",
    "native": "Dr.STONE",
    "userPreferred": "Dr. STONE"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 24,
   "season": "SUMMER",
   "seasonYear": 2019,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/105333",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 16 - Medusa Mechanism",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 15 - The Escape",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 14 - EARTH RACE",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 13 - Watching the Same Moon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 12 - Reunion",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 11 - Those Who Know the Rules; Those Who Make Them",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 10 - Dirty Roads",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 9 - Light of Science",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 8 - LOCK ON",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 7 - The Two Scientists",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 6 - SCIENCE IS ELEGANT",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 5 - DOCTOR VS. DOCTOR",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 4 - Dr. X",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 3 - Light Trap in the Darkness",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 2 - SCIENCE JOURNEY",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 1 - RYUSUI VS. SENKU",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1562331600
     },
     {
      "episode": 2,
      "airingAt": 1562936400
     },
     {
      "episode": 3,
      "airingAt": 1563541200
     },
     {
      "episode": 4,
      "airingAt": 1564146000
     },
     {
      "episode": 5,
      "airingAt": 1564750800
     },
     {
      "episode": 6,
      "airingAt": 1565355600
     },
     {
      "episode": 7,
      "airingAt": 1565960400
     },
     {
      "episode": 8,
      "airingAt": 1566565200
     },
     {
      "episode": 9,
      "airingAt": 1567170000
     },
     {
      "episode": 10,
      "airingAt": 1567774800
     },
     {
      "episode": 11,
      "airingAt": 1568379600
     },
     {
      "episode": 12,
      "airingAt": 1568984400
     },
     {
      "episode": 13,
      "airingAt": 1569589200
     },
     {
      "episode": 14,
      "airingAt": 1570194000
     },
     {
      "episode": 15,
      "airingAt": 1570798800
     },
     {
      "episode": 16,
      "airingAt": 1571403600
     },
     {
      "episode": 17,
      "airingAt": 1572008400
     },
     {
      "episode": 18,
      "airingAt": 1572613200
     },
     {
      "episode": 19,
      "airingAt": 1573218000
     },
     {
      "episode": 20,
      "airingAt": 1573822800
     },
     {
      "episode": 21,
      "airingAt": 1574427600
     },
     {
      "episode": 22,
      "airingAt": 1575032400
     },
     {
      "episode": 23,
      "airingAt": 1575637200
     },
     {
      "episode": 24,
      "airingAt": 1576242000
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 113936,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 113936,
   "title": {
    "romaji": "Dr. STONE: STONE WARS",
    "english": "Dr. STONE: STONE WARS",
    "native": "Dr.STONE STONE WARS",
    "userPreferred": "Dr. STONE: STONE WARS"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 11,
   "season": "WINTER",
   "seasonYear": 2021,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/113936",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 16 - Medusa Mechanism",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 15 - The Escape",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 14 - EARTH RACE",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 13 - Watching the Same Moon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 12 - Reunion",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 11 - Those Who Know the Rules; Those Who Make Them",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 10 - Dirty Roads",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 9 - Light of Science",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 8 - LOCK ON",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 7 - The Two Scientists",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 6 - SCIENCE IS ELEGANT",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 5 - DOCTOR VS. DOCTOR",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 4 - Dr. X",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 3 - Light Trap in the Darkness",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 2 - SCIENCE JOURNEY",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 1 - RYUSUI VS. SENKU",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1610631000
     },
     {
      "episode": 2,
      "airingAt": 1611235800
     },
     {
      "episode": 3,
      "airingAt": 1611840600
     },
     {
      "episode": 4,
      "airingAt": 1612445400
     },
     {
      "episode": 5,
      "airingAt": 1613050200
     },
     {
      "episode": 6,
      "airingAt": 1613655000
     },
     {
      "episode": 7,
      "airingAt": 1614259800
     },
     {
      "episode": 8,
      "airingAt": 1614864600
     },
     {
      "episode": 9,
      "airingAt": 1615469400
     },
     {
      "episode": 10,
      "airingAt": 1616074200
     },
     {
      "episode": 11,
      "airingAt": 1616679000
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 105333,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 142876,
       "format": "SPECIAL",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 142876,
   "title": {
    "romaji": "Dr. STONE: Ryuusui",
    "english": "Dr. STONE Special Episode – RYUSUI",
    "native": "Dr.STONE 龍水",
    "userPreferred": "Dr. STONE: Ryuusui"
   },
   "synonyms": [],
   "format": "SPECIAL",
   "status": "FINISHED",
   "episodes": 1,
   "season": "SUMMER",
   "seasonYear": 2022,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/142876",
   "nextAiringEpisode": null,
   "streamingEpisodes": [],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1657447200
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 131518,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 113936,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 131518,
   "title": {
    "romaji": "Dr. STONE: NEW WORLD",
    "english": "Dr. STONE New World",
    "native": "Dr.STONE NEW WORLD",
    "userPreferred": "Dr. STONE: NEW WORLD"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 11,
   "season": "SPRING",
   "seasonYear": 2023,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/131518",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 16 - Medusa Mechanism",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 15 - The Escape",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 14 - EARTH RACE",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 13 - Watching the Same Moon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 12 - Reunion",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 11 - Those Who Know the Rules; Those Who Make Them",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 10 - Dirty Roads",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 9 - Light of Science",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 8 - LOCK ON",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 7 - The Two Scientists",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 6 - SCIENCE IS ELEGANT",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 5 - DOCTOR VS. DOCTOR",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 4 - Dr. X",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 3 - Light Trap in the Darkness",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 2 - SCIENCE JOURNEY",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 1 - RYUSUI VS. SENKU",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1680787800
     },
     {
      "episode": 2,
      "airingAt": 1681392600
     },
     {
      "episode": 3,
      "airingAt": 1681997400
     },
     {
      "episode": 4,
      "airingAt": 1682602200
     },
     {
      "episode": 5,
      "airingAt": 1683207000
     },
     {
      "episode": 6,
      "airingAt": 1683811800
     },
     {
      "episode": 7,
      "airingAt": 1684416600
     },
     {
      "episode": 8,
      "airingAt": 1685021400
     },
     {
      "episode": 9,
      "airingAt": 1685626200
     },
     {
      "episode": 10,
      "airingAt": 1686231000
     },
     {
      "episode": 11,
      "airingAt": 1686835800
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 142876,
       "format": "SPECIAL",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 162670,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 162670,
   "title": {
    "romaji": "Dr. STONE: NEW WORLD Part 2",
    "english": "Dr. STONE New World Part 2",
    "native": "Dr.STONE NEW WORLD 第2クール",
    "userPreferred": "Dr. STONE: NEW WORLD Part 2"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 11,
   "season": "FALL",
   "seasonYear": 2023,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/162670",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 16 - Medusa Mechanism",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 15 - The Escape",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 14 - EARTH RACE",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 13 - Watching the Same Moon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 12 - Reunion",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 11 - Those Who Know the Rules; Those Who Make Them",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 10 - Dirty Roads",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 9 - Light of Science",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 8 - LOCK ON",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 7 - The Two Scientists",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 6 - SCIENCE IS ELEGANT",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 5 - DOCTOR VS. DOCTOR",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 4 - Dr. X",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 3 - Light Trap in the Darkness",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 2 - SCIENCE JOURNEY",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 1 - RYUSUI VS. SENKU",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1697117400
     },
     {
      "episode": 2,
      "airingAt": 1697722200
     },
     {
      "episode": 3,
      "airingAt": 1698327000
     },
     {
      "episode": 4,
      "airingAt": 1698931800
     },
     {
      "episode": 5,
      "airingAt": 1699536600
     },
     {
      "episode": 6,
      "airingAt": 1700141400
     },
     {
      "episode": 7,
      "airingAt": 1700746200
     },
     {
      "episode": 8,
      "airingAt": 1701351000
     },
     {
      "episode": 9,
      "airingAt": 1701955800
     },
     {
      "episode": 10,
      "airingAt": 1702560600
     },
     {
      "episode": 11,
      "airingAt": 1703165400
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 131518,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 172019,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 172019,
   "title": {
    "romaji": "Dr. STONE: SCIENCE FUTURE",
    "english": "Dr. STONE SCIENCE FUTURE",
    "native": "Dr.STONE SCIENCE FUTURE",
    "userPreferred": "Dr. STONE: SCIENCE FUTURE"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 12,
   "season": "WINTER",
   "seasonYear": 2025,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/172019",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 16 - Medusa Mechanism",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 15 - The Escape",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 14 - EARTH RACE",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 13 - Watching the Same Moon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 12 - Reunion",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 11 - Those Who Know the Rules; Those Who Make Them",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 10 - Dirty Roads",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 9 - Light of Science",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 8 - LOCK ON",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 7 - The Two Scientists",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 6 - SCIENCE IS ELEGANT",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 5 - DOCTOR VS. DOCTOR",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 4 - Dr. X",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 3 - Light Trap in the Darkness",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 2 - SCIENCE JOURNEY",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 1 - RYUSUI VS. SENKU",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1736427600
     },
     {
      "episode": 2,
      "airingAt": 1737032400
     },
     {
      "episode": 3,
      "airingAt": 1737637200
     },
     {
      "episode": 4,
      "airingAt": 1738242000
     },
     {
      "episode": 5,
      "airingAt": 1738846800
     },
     {
      "episode": 6,
      "airingAt": 1739451600
     },
     {
      "episode": 7,
      "airingAt": 1740056400
     },
     {
      "episode": 8,
      "airingAt": 1740661200
     },
     {
      "episode": 9,
      "airingAt": 1741266000
     },
     {
      "episode": 10,
      "airingAt": 1741870800
     },
     {
      "episode": 11,
      "airingAt": 1742475600
     },
     {
      "episode": 12,
      "airingAt": 1743080400
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 162670,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 189117,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 189117,
   "title": {
    "romaji": "Dr. STONE: SCIENCE FUTURE Part 2",
    "english": "Dr. STONE SCIENCE FUTURE Cour 2",
    "native": "Dr.STONE SCIENCE FUTURE 2クール",
    "userPreferred": "Dr. STONE: SCIENCE FUTURE Part 2"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 12,
   "season": "SUMMER",
   "seasonYear": 2025,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/189117",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 16 - Medusa Mechanism",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 15 - The Escape",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 14 - EARTH RACE",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 13 - Watching the Same Moon",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 12 - Reunion",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 11 - Those Who Know the Rules; Those Who Make Them",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 10 - Dirty Roads",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 9 - Light of Science",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 8 - LOCK ON",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 7 - The Two Scientists",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 6 - SCIENCE IS ELEGANT",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 5 - DOCTOR VS. DOCTOR",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 4 - Dr. X",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 3 - Light Trap in the Darkness",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 2 - SCIENCE JOURNEY",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 1 - RYUSUI VS. SENKU",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1752152400
     },
     {
      "episode": 2,
      "airingAt": 1752757200
     },
     {
      "episode": 3,
      "airingAt": 1753362000
     },
     {
      "episode": 4,
      "airingAt": 1753966800
     },
     {
      "episode": 5,
      "airingAt": 1754571600
     },
     {
      "episode": 6,
      "airingAt": 1755176400
     },
     {
      "episode": 7,
      "airingAt": 1755781200
     },
     {
      "episode": 8,
      "airingAt": 1756386000
     },
     {
      "episode": 9,
      "airingAt": 1756990800
     },
     {
      "episode": 10,
      "airingAt": 1757595600
     },
     {
      "episode": 11,
      "airingAt": 1758200400
     },
     {
      "episode": 12,
      "airingAt": 1758805200
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 172019,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 199221,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  }
 ],
 "re-zero": [
  {
   "id": 21355,
   "title": {
    "romaji": "Re:Zero kara Hajimeru Isekai Seikatsu",
    "english": "Re:ZERO -Starting Life in Another World-",
    "native": "Re:ゼロから始める異世界生活",
    "userPreferred": "Re:Zero kara Hajimeru Isekai Seikatsu"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 25,
   "season": "SPRING",
   "seasonYear": 2016,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/21355",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 66 - The Result of the Battle for Priestella",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 65 - A Hideous Dinner Party",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 64 - Theresia van Astrea",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 63 - The Warrior's Commendation",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 62 - Regulus Corneas",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 61 - Liliana Masquerade",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 60 - The Plan to Conquer Greed",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 59 - City Scramble",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 58 - The One I'll Love Someday",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 57 - The Newest of Heroes and the Most Ancient of Heroes",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 56 - Conditions of the Knight",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 55 - A Dark Torrent",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 54 - Operation: Take Back the Government Office",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 53 - Gorgeous Tiger",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 52 - A Showdown of Fire and Ice",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 51 - Theatrical Malice",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1459699500
     },
     {
      "episode": 2,
      "airingAt": 1460304300
     },
     {
      "episode": 3,
      "airingAt": 1460909100
     },
     {
      "episode": 4,
      "airingAt": 1461513900
     },
     {
      "episode": 5,
      "airingAt": 1462118700
     },
     {
      "episode": 6,
      "airingAt": 1462723500
     },
     {
      "episode": 7,
      "airingAt": 1463328300
     },
     {
      "episode": 8,
      "airingAt": 1463933100
     },
     {
      "episode": 9,
      "airingAt": 1464537900
     },
     {
      "episode": 10,
      "airingAt": 1465142700
     },
     {
      "episode": 11,
      "airingAt": 1465747500
     },
     {
      "episode": 12,
      "airingAt": 1466352300
     },
     {
      "episode": 13,
      "airingAt": 1466957100
     },
     {
      "episode": 14,
      "airingAt": 1467561900
     },
     {
      "episode": 15,
      "airingAt": 1468166700
     },
     {
      "episode": 16,
      "airingAt": 1468771500
     },
     {
      "episode": 17,
      "airingAt": 1469376300
     },
     {
      "episode": 18,
      "airingAt": 1469981100
     },
     {
      "episode": 19,
      "airingAt": 1470585900
     },
     {
      "episode": 20,
      "airingAt": 1471190700
     },
     {
      "episode": 21,
      "airingAt": 1471795500
     },
     {
      "episode": 22,
      "airingAt": 1472400300
     },
     {
      "episode": 23,
      "airingAt": 1473005100
     },
     {
      "episode": 24,
      "airingAt": 1473609900
     },
     {
      "episode": 25,
      "airingAt": 1474214700
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 108632,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 108632,
   "title": {
    "romaji": "Re:Zero kara Hajimeru Isekai Seikatsu 2nd Season",
    "english": "Re:ZERO -Starting Life in Another World- Season 2",
    "native": "Re:ゼロから始める異世界生活 2nd Season",
    "userPreferred": "Re:Zero kara Hajimeru Isekai Seikatsu 2nd Season"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 13,
   "season": "SUMMER",
   "seasonYear": 2020,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/108632",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 66 - The Result of the Battle for Priestella",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 65 - A Hideous Dinner Party",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 64 - Theresia van Astrea",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 63 - The Warrior's Commendation",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 62 - Regulus Corneas",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 61 - Liliana Masquerade",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 60 - The Plan to Conquer Greed",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 59 - City Scramble",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 58 - The One I'll Love Someday",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 57 - The Newest of Heroes and the Most Ancient of Heroes",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 56 - Conditions of the Knight",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 55 - A Dark Torrent",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 54 - Operation: Take Back the Government Office",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 53 - Gorgeous Tiger",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 52 - A Showdown of Fire and Ice",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 51 - Theatrical Malice",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1594215000
     },
     {
      "episode": 2,
      "airingAt": 1594819800
     },
     {
      "episode": 3,
      "airingAt": 1595424600
     },
     {
      "episode": 4,
      "airingAt": 1596029400
     },
     {
      "episode": 5,
      "airingAt": 1596634200
     },
     {
      "episode": 6,
      "airingAt": 1597239000
     },
     {
      "episode": 7,
      "airingAt": 1597843800
     },
     {
      "episode": 8,
      "airingAt": 1598448600
     },
     {
      "episode": 9,
      "airingAt": 1599053400
     },
     {
      "episode": 10,
      "airingAt": 1599658200
     },
     {
      "episode": 11,
      "airingAt": 1600263000
     },
     {
      "episode": 12,
      "airingAt": 1600867800
     },
     {
      "episode": 13,
      "airingAt": 1601472600
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 21355,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 119661,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 119661,
   "title": {
    "romaji": "Re:Zero kara Hajimeru Isekai Seikatsu 2nd Season Part 2",
    "english": "Re:ZERO -Starting Life in Another World- Season 2 Part 2",
    "native": "Re:ゼロから始める異世界生活 2nd Season Part 2",
    "userPreferred": "Re:Zero kara Hajimeru Isekai Seikatsu 2nd Season Part 2"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 12,
   "season": "WINTER",
   "seasonYear": 2021,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/119661",
   "nextAiringEpisode": null,
   "streamingEpisodes": [
    {
     "title": "Episode 66 - The Result of the Battle for Priestella",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 65 - A Hideous Dinner Party",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 64 - Theresia van Astrea",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 63 - The Warrior's Commendation",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 62 - Regulus Corneas",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 61 - Liliana Masquerade",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 60 - The Plan to Conquer Greed",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 59 - City Scramble",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 58 - The One I'll Love Someday",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 57 - The Newest of Heroes and the Most Ancient of Heroes",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 56 - Conditions of the Knight",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 55 - A Dark Torrent",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 54 - Operation: Take Back the Government Office",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 53 - Gorgeous Tiger",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 52 - A Showdown of Fire and Ice",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    },
    {
     "title": "Episode 51 - Theatrical Malice",
     "thumbnail": null,
     "url": null,
     "site": "Crunchyroll"
    }
   ],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1609939800
     },
     {
      "episode": 2,
      "airingAt": 1610544600
     },
     {
      "episode": 3,
      "airingAt": 1611149400
     },
     {
      "episode": 4,
      "airingAt": 1611754200
     },
     {
      "episode": 5,
      "airingAt": 1612359000
     },
     {
      "episode": 6,
      "airingAt": 1612963800
     },
     {
      "episode": 7,
      "airingAt": 1613568600
     },
     {
      "episode": 8,
      "airingAt": 1614173400
     },
     {
      "episode": 9,
      "airingAt": 1614778200
     },
     {
      "episode": 10,
      "airingAt": 1615383000
     },
     {
      "episode": 11,
      "airingAt": 1615987800
     },
     {
      "episode": 12,
      "airingAt": 1616592600
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 108632,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 163134,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 163134,
   "title": {
    "romaji": "Re:Zero kara Hajimeru Isekai Seikatsu 3rd Season",
    "english": "Re:ZERO -Starting Life in Another World- Season 3",
    "native": "Re:ゼロから始める異世界生活 3rd season",
    "userPreferred": "Re:Zero kara Hajimeru Isekai Seikatsu 3rd Season"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 16,
   "season": "FALL",
   "seasonYear": 2024,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/163134",
   "nextAiringEpisode": null,
   "streamingEpisodes": [],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 10,
      "airingAt": 1739367000
     },
     {
      "episode": 11,
      "airingAt": 1739971800
     },
     {
      "episode": 12,
      "airingAt": 1740576600
     },
     {
      "episode": 13,
      "airingAt": 1741181400
     },
     {
      "episode": 14,
      "airingAt": 1741786200
     },
     {
      "episode": 15,
      "airingAt": 1742391000
     },
     {
      "episode": 16,
      "airingAt": 1742995800
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 119661,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 189046,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 189046,
   "title": {
    "romaji": "Re:Zero kara Hajimeru Isekai Seikatsu 4th Season",
    "english": "Re:ZERO -Starting Life in Another World- Season 4",
    "native": "Re:ゼロから始める異世界生活 4th season",
    "userPreferred": "Re:Zero kara Hajimeru Isekai Seikatsu 4th Season"
   },
   "synonyms": [],
   "format": "TV",
   "status": "FINISHED",
   "episodes": 19,
   "season": "SPRING",
   "seasonYear": 2026,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/189046",
   "nextAiringEpisode": null,
   "streamingEpisodes": [],
   "airingSchedule": {
    "nodes": [
     {
      "episode": 1,
      "airingAt": 1775653200
     },
     {
      "episode": 2,
      "airingAt": 1776258000
     },
     {
      "episode": 3,
      "airingAt": 1776862800
     },
     {
      "episode": 4,
      "airingAt": 1777467600
     },
     {
      "episode": 5,
      "airingAt": 1778072400
     },
     {
      "episode": 6,
      "airingAt": 1778677200
     },
     {
      "episode": 7,
      "airingAt": 1779282000
     },
     {
      "episode": 8,
      "airingAt": 1779886800
     },
     {
      "episode": 9,
      "airingAt": 1780491600
     },
     {
      "episode": 10,
      "airingAt": 1781096400
     },
     {
      "episode": 11,
      "airingAt": 1781701200
     },
     {
      "episode": 12,
      "airingAt": 1786539600
     },
     {
      "episode": 13,
      "airingAt": 1787144400
     },
     {
      "episode": 14,
      "airingAt": 1787749200
     },
     {
      "episode": 15,
      "airingAt": 1788354000
     },
     {
      "episode": 16,
      "airingAt": 1788958800
     },
     {
      "episode": 17,
      "airingAt": 1789563600
     },
     {
      "episode": 18,
      "airingAt": 1790168400
     },
     {
      "episode": 19,
      "airingAt": 1790773200
     }
    ]
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 163134,
       "format": "TV",
       "type": "ANIME"
      }
     },
     {
      "relationType": "SEQUEL",
      "node": {
       "id": 219904,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  },
  {
   "id": 219904,
   "title": {
    "romaji": "Re:Zero kara Hajimeru Isekai Seikatsu 5th Season",
    "english": null,
    "native": "Re:ゼロから始める異世界生活 5th season",
    "userPreferred": "Re:Zero kara Hajimeru Isekai Seikatsu 5th Season"
   },
   "synonyms": [],
   "format": "TV",
   "status": "NOT_YET_RELEASED",
   "episodes": null,
   "season": null,
   "seasonYear": null,
   "coverImage": {
    "extraLarge": null,
    "large": null,
    "color": null
   },
   "bannerImage": null,
   "siteUrl": "https://anilist.co/anime/219904",
   "nextAiringEpisode": null,
   "streamingEpisodes": [],
   "airingSchedule": {
    "nodes": []
   },
   "relations": {
    "edges": [
     {
      "relationType": "PREQUEL",
      "node": {
       "id": 189046,
       "format": "TV",
       "type": "ANIME"
      }
     }
    ]
   }
  }
 ]
};
