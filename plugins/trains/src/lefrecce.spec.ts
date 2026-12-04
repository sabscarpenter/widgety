import { parseSolutions, parseStations, solutionsRequest, stationsUrl, trainKind } from './lefrecce';

/** A real answer of lefrecce.it (Milano Centrale -> Roma Termini), shortened. */
export const SAMPLE_SOLUTIONS = {
  searchId: 'x',
  solutions: [
    {
      solution: {
        id: 'a1',
        origin: 'Milano Centrale',
        destination: 'Roma Termini',
        departureTime: '2026-12-05T08:00:00.000+01:00',
        arrivalTime: '2026-12-05T11:10:00.000+01:00',
        duration: '3h 10min',
        status: 'SOLD_OUT',
        trains: [{ description: '9611', trainCategory: 'Frecciarossa', acronym: 'FR', denomination: 'FRECCIAROSSA', name: '9611' }],
        price: null,
        nodes: [{ id: 'n1' }],
      },
    },
    {
      solution: {
        id: 'a2',
        departureTime: '2026-12-05T23:05:00.000+01:00',
        arrivalTime: '2026-12-06T06:40:00.000+01:00',
        duration: '7h 35min',
        status: 'SALEABLE',
        trains: [
          { name: '2345', acronym: 'REG', trainCategory: 'Regionale' },
          { name: '35801', acronym: 'IC', trainCategory: 'Intercity' },
        ],
        price: { currency: '€', amount: 29.9 },
        nodes: [{ id: 'n1' }, { id: 'n2' }],
      },
    },
  ],
};

describe('lefrecce.it data', () => {
  it('builds the station search and reads its answer', () => {
    expect(stationsUrl(' milano ')).toBe('https://www.lefrecce.it/Channels.Website.BFF.WEB/website/locations/search?name=milano&limit=6');
    expect(
      parseStations([
        { id: 830001700, name: 'Milano Centrale', displayName: 'Milano Centrale' },
        { id: 'bad' },
        { id: 830001650, name: 'Milano ( Tutte Le Stazioni )' },
      ]),
    ).toEqual([
      { id: 830001700, name: 'Milano Centrale' },
      { id: 830001650, name: 'Milano ( Tutte Le Stazioni )' },
    ]);
    expect(parseStations({ error: 1 })).toEqual([]);
  });

  it('builds the search of the trains with the chosen filter', () => {
    expect(solutionsRequest(1, 2, '2026-12-05T08:00', 'frecce', 10)).toMatchObject({
      departureLocationId: 1,
      arrivalLocationId: 2,
      departureTime: '2026-12-05T08:00:00.000',
      criteria: { frecceOnly: true, regionalOnly: false, limit: 10, offset: 10 },
    });
  });

  it('reads the trains: times, duration, changes, availability and price', () => {
    const [fr, night] = parseSolutions(SAMPLE_SOLUTIONS);
    expect(fr).toMatchObject({
      departure: '08:00',
      arrival: '11:10',
      nextDay: false,
      duration: '3h 10min',
      trains: [{ acronym: 'FR', number: '9611', category: 'Frecciarossa' }],
      changes: 0,
      availability: 'sold-out',
      price: null,
    });
    expect(night).toMatchObject({ arrival: '06:40', nextDay: true, changes: 1, availability: 'available', price: 29.9 });
    expect(parseSolutions(null)).toEqual([]);
  });

  it('groups the train types for their colour', () => {
    expect(trainKind('FR')).toBe('frecce');
    expect(trainKind('IC')).toBe('intercity');
    expect(trainKind('REG')).toBe('regional');
    expect(trainKind('BUS')).toBe('other');
  });
});
