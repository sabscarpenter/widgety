import type { JsonValue } from '@widgety/plugin-sdk';

/**
 * Trenitalia data (www.lefrecce.it, the service behind the Trenitalia ticket website).
 * It is not an official public API: it can change without notice. The plugin only reads
 * train times and availability; tickets are bought on the Trenitalia website.
 */
export const BASE = 'https://www.lefrecce.it/Channels.Website.BFF.WEB/website';

export type Station = { id: number; name: string };
export type Filter = 'all' | 'frecce' | 'regional';
export type Availability = 'available' | 'sold-out' | 'unavailable';

export type TrainInfo = { acronym: string; number: string; category: string };

export type Trip = {
  id: string;
  /** Day of departure, YYYY-MM-DD. */
  date: string;
  /** HH:MM, Italian time. */
  departure: string;
  arrival: string;
  /** The train arrives the day after it leaves. */
  nextDay: boolean;
  duration: string;
  trains: TrainInfo[];
  /** 0 = direct train. */
  changes: number;
  availability: Availability;
  /** Lowest price in euro, when Trenitalia gives it. */
  price: number | null;
};

export const PAGE_SIZE = 10;

export const stationsUrl = (query: string) => `${BASE}/locations/search?name=${encodeURIComponent(query.trim())}&limit=6`;
export const solutionsUrl = `${BASE}/ticket/solutions`;

type RawStation = { id?: unknown; name?: unknown; displayName?: unknown };

export function parseStations(body: unknown): Station[] {
  if (!Array.isArray(body)) return [];
  return (body as RawStation[])
    .filter((s) => typeof s?.id === 'number' && (typeof s.displayName === 'string' || typeof s.name === 'string'))
    .map((s) => ({ id: s.id as number, name: String(s.displayName ?? s.name) }));
}

/** Body of the search: departure in "YYYY-MM-DDTHH:MM" (Italian time). */
export function solutionsRequest(from: number, to: number, dateTime: string, filter: Filter, offset = 0): JsonValue {
  return {
    departureLocationId: from,
    arrivalLocationId: to,
    departureTime: `${dateTime}:00.000`,
    adults: 1,
    children: 0,
    criteria: {
      frecceOnly: filter === 'frecce',
      regionalOnly: filter === 'regional',
      noChanges: false,
      order: 'DEPARTURE_DATE',
      limit: PAGE_SIZE,
      offset,
    },
    advancedSearchRequest: { bestFare: false },
  };
}

type RawTrain = { acronym?: unknown; name?: unknown; description?: unknown; trainCategory?: unknown; denomination?: unknown };
type RawSolution = {
  solution?: {
    id?: unknown;
    departureTime?: unknown;
    arrivalTime?: unknown;
    duration?: unknown;
    status?: unknown;
    trains?: RawTrain[];
    nodes?: unknown[];
    price?: { amount?: unknown } | null;
  };
};

const time = (iso: string) => iso.slice(11, 16);
const day = (iso: string) => iso.slice(0, 10);

export function parseSolutions(body: unknown): Trip[] {
  const solutions = (body as { solutions?: unknown } | null)?.solutions;
  if (!Array.isArray(solutions)) return [];
  const trips: Trip[] = [];
  for (const raw of solutions as RawSolution[]) {
    const s = raw?.solution;
    if (!s || typeof s.departureTime !== 'string' || typeof s.arrivalTime !== 'string') continue;
    const trains = (Array.isArray(s.trains) ? s.trains : []).map((t) => ({
      acronym: String(t.acronym ?? '').toUpperCase() || 'TRN',
      number: String(t.name ?? t.description ?? ''),
      category: String(t.trainCategory ?? t.denomination ?? ''),
    }));
    const status = String(s.status ?? '');
    trips.push({
      id: String(s.id ?? `${s.departureTime}-${trains.map((t) => t.number).join('-')}`),
      date: day(s.departureTime),
      departure: time(s.departureTime),
      arrival: time(s.arrivalTime),
      nextDay: day(s.arrivalTime) !== day(s.departureTime),
      duration: typeof s.duration === 'string' ? s.duration : '',
      trains,
      changes: Math.max(0, (Array.isArray(s.nodes) ? s.nodes.length : trains.length) - 1),
      availability: status === 'SALEABLE' ? 'available' : status === 'SOLD_OUT' ? 'sold-out' : 'unavailable',
      price: typeof s.price?.amount === 'number' ? s.price.amount : null,
    });
  }
  return trips;
}

/** "Frecciarossa" family (FR, FA, FB) vs regional and the others, for the badge colour. */
export function trainKind(acronym: string): 'frecce' | 'intercity' | 'regional' | 'other' {
  if (['FR', 'FA', 'FB', 'EC FR'].includes(acronym)) return 'frecce';
  if (acronym.startsWith('IC') || acronym === 'EC' || acronym === 'EN') return 'intercity';
  if (['REG', 'RV', 'R', 'RE', 'REX', 'SUB', 'MET'].includes(acronym)) return 'regional';
  return 'other';
}
