import type { NetRequest } from '@widgety/plugin-sdk';

/**
 * AniList (https://anilist.co): free GraphQL API with every anime and manga, no key needed.
 * The plugin asks it only through ctx.net.fetch (the core checks that the host is in
 * plugin.json "permissions.hosts"); it never talks to the internet by itself.
 */
export const ANILIST_URL = 'https://graphql.anilist.co';

export type Kind = 'anime' | 'manga';

/** A title found on AniList, with what the lists show. */
export interface Title {
  id: number;
  title: string;
  /** e.g. TV, MOVIE, MANGA, NOVEL (see formatLabel). */
  format: string | null;
  year: number | null;
  /** Episodes (anime), or chapters / volumes (manga), when known. */
  count: number | null;
  unit: 'EP' | 'CH' | 'VOL' | null;
  /** Average score of AniList users, 0-100. */
  score: number | null;
  ongoing: boolean;
}

const QUERY = `query ($search: String, $type: MediaType) {
  Page(perPage: 8) {
    media(search: $search, type: $type, sort: SEARCH_MATCH, isAdult: false) {
      id title { romaji english } format episodes chapters volumes startDate { year } averageScore status
    }
  }
}`;

/** The request to search anime or manga by title. */
export function searchRequest(kind: Kind, text: string): NetRequest {
  return {
    url: ANILIST_URL,
    method: 'POST',
    body: { query: QUERY, variables: { search: text, type: kind === 'anime' ? 'ANIME' : 'MANGA' } },
  };
}

interface Media {
  id?: unknown;
  title?: { romaji?: unknown; english?: unknown };
  format?: unknown;
  episodes?: unknown;
  chapters?: unknown;
  volumes?: unknown;
  startDate?: { year?: unknown };
  averageScore?: unknown;
  status?: unknown;
}

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** Reads the answer of AniList; anything unexpected is skipped instead of breaking the plugin. */
export function parseSearch(body: unknown, kind: Kind): Title[] {
  const media = (body as { data?: { Page?: { media?: unknown } } } | null)?.data?.Page?.media;
  if (!Array.isArray(media)) throw new Error('Unexpected answer from AniList');
  const titles: Title[] = [];
  for (const m of media as Media[]) {
    const id = num(m?.id);
    // the English title is the most known one here; otherwise the original in romaji
    const title = str(m?.title?.english) ?? str(m?.title?.romaji);
    if (id === null || title === null) continue;
    const chapters = num(m.chapters);
    const volumes = num(m.volumes);
    const [count, unit]: [number | null, Title['unit']] =
      kind === 'anime'
        ? [num(m.episodes), num(m.episodes) === null ? null : 'EP']
        : chapters !== null
          ? [chapters, 'CH']
          : volumes !== null
            ? [volumes, 'VOL']
            : [null, null];
    titles.push({
      id,
      title: title.slice(0, 120),
      format: str(m.format),
      year: num(m.startDate?.year),
      count,
      unit,
      score: num(m.averageScore),
      ongoing: m.status === 'RELEASING',
    });
  }
  return titles;
}

const FORMATS: Record<string, string> = {
  TV: 'TV',
  TV_SHORT: 'TV SHORT',
  MOVIE: 'MOVIE',
  SPECIAL: 'SPECIAL',
  OVA: 'OVA',
  ONA: 'ONA',
  MUSIC: 'MUSIC',
  MANGA: 'MANGA',
  NOVEL: 'NOVEL',
  ONE_SHOT: 'ONE SHOT',
};

export function formatLabel(format: string | null): string | null {
  return format ? (FORMATS[format] ?? format.replace(/_/g, ' ')) : null;
}

/** "TV · 1999 · 24 EP · 87%" (only what is known). */
export function metaLine(t: Pick<Title, 'format' | 'year' | 'count' | 'unit' | 'score' | 'ongoing'>): string {
  return [
    formatLabel(t.format),
    t.year,
    t.count !== null && t.unit ? `${t.count} ${t.unit}` : t.ongoing ? 'ONGOING' : null,
    t.score !== null ? `${t.score}%` : null,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}
