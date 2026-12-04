import { ANILIST_URL, formatLabel, metaLine, parseSearch, searchRequest } from './anilist';

/** A real answer of AniList (search "one piece"), shortened. */
export const SAMPLE_ANIME = {
  data: {
    Page: {
      media: [
        { id: 21, title: { romaji: 'ONE PIECE', english: 'ONE PIECE' }, format: 'TV', episodes: null, chapters: null, volumes: null, startDate: { year: 1999 }, averageScore: 87, status: 'RELEASING' },
        { id: 459, title: { romaji: 'ONE PIECE (Movie)', english: 'ONE PIECE: The Movie' }, format: 'MOVIE', episodes: 1, chapters: null, volumes: null, startDate: { year: 2000 }, averageScore: 68, status: 'FINISHED' },
        { id: 16498, title: { romaji: 'Shingeki no Kyojin', english: null }, format: 'TV', episodes: 25, chapters: null, volumes: null, startDate: { year: 2013 }, averageScore: 85, status: 'FINISHED' },
        { id: 'broken', title: {} },
      ],
    },
  },
};

export const SAMPLE_MANGA = {
  data: {
    Page: {
      media: [
        { id: 30013, title: { romaji: 'ONE PIECE', english: 'One Piece' }, format: 'MANGA', episodes: null, chapters: null, volumes: null, startDate: { year: 1997 }, averageScore: 91, status: 'RELEASING' },
        { id: 102533, title: { romaji: 'One Piece Party', english: null }, format: 'MANGA', episodes: null, chapters: 34, volumes: 7, startDate: { year: 2014 }, averageScore: 66, status: 'FINISHED' },
        { id: 155103, title: { romaji: 'Boku no One Piece', english: null }, format: 'ONE_SHOT', episodes: null, chapters: null, volumes: 2, startDate: { year: 2017 }, averageScore: null, status: 'FINISHED' },
      ],
    },
  },
};

describe('AniList', () => {
  it('searches anime or manga with one small GraphQL request', () => {
    const request = searchRequest('manga', 'berserk');
    expect(request.url).toBe(ANILIST_URL);
    expect(request.method).toBe('POST');
    expect(request.body).toMatchObject({ variables: { search: 'berserk', type: 'MANGA' } });
    expect(JSON.stringify(request.body)).toContain('isAdult: false');
  });

  it('reads the anime found: English title first, episodes, skips broken items', () => {
    const titles = parseSearch(SAMPLE_ANIME, 'anime');
    expect(titles.map((t) => t.title)).toEqual(['ONE PIECE', 'ONE PIECE: The Movie', 'Shingeki no Kyojin']);
    expect(titles[1]).toMatchObject({ id: 459, format: 'MOVIE', year: 2000, count: 1, unit: 'EP', score: 68, ongoing: false });
    expect(titles[0]).toMatchObject({ count: null, unit: null, ongoing: true });
  });

  it('reads the manga found: chapters, otherwise volumes', () => {
    const titles = parseSearch(SAMPLE_MANGA, 'manga');
    expect(titles.map((t) => [t.count, t.unit])).toEqual([[null, null], [34, 'CH'], [2, 'VOL']]);
  });

  it('refuses answers that are not a search result', () => {
    expect(() => parseSearch({ errors: [{ message: 'Too Many Requests.' }] }, 'anime')).toThrow('Unexpected answer');
  });

  it('writes the short info line', () => {
    const [onePiece, movie] = parseSearch(SAMPLE_ANIME, 'anime');
    expect(metaLine(onePiece)).toBe('TV · 1999 · ONGOING · 87%');
    expect(metaLine(movie)).toBe('MOVIE · 2000 · 1 EP · 68%');
    expect(metaLine(parseSearch(SAMPLE_MANGA, 'manga')[2])).toBe('ONE SHOT · 2017 · 2 VOL');
    expect(formatLabel('TV_SHORT')).toBe('TV SHORT');
  });
});
