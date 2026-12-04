/**
 * Pixel Pet: a small virtual pet, without any UI.
 *
 * The pet has three needs, from 0 (empty) to 100 (full): food, fun and clean. They go down
 * with the real time, also while the dashboard is closed: the saved values are the ones at
 * `updatedAt`, and `current()` computes them for now. Feeding, playing and cleaning fill them
 * up and give "love" points. The pet never dies: when it is neglected it gets sad.
 */

export type Species = 'fish' | 'bunny' | 'chick';
export type Need = 'food' | 'fun' | 'clean';

export const SPECIES: Record<Species, { label: string; jp: string; home: string; defaultName: string }> = {
  fish: { label: 'FISH', jp: 'さかな', home: 'AQUARIUM', defaultName: 'BLUB' },
  bunny: { label: 'BUNNY', jp: 'うさぎ', home: 'MEADOW', defaultName: 'MOCHI' },
  chick: { label: 'CHICK', jp: 'ひよこ', home: 'NEST', defaultName: 'PIYO' },
};

/** How much each need goes down in one hour. */
export const DECAY_PER_HOUR: Record<Need, number> = { food: 8, fun: 6, clean: 4 };
export const NEEDS: readonly Need[] = ['food', 'fun', 'clean'];
export const MAX_NAME = 12;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type Pet = {
  version: 1;
  species: Species;
  name: string;
  /** When the pet was adopted (epoch ms). */
  born: number;
  food: number;
  fun: number;
  clean: number;
  /** When the needs above were computed (epoch ms). */
  updatedAt: number;
  /** Care given: +1 for every action. */
  love: number;
};

const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n * 10) / 10));

export function cleanName(name: string, species: Species): string {
  const n = name.trim().toUpperCase().slice(0, MAX_NAME);
  return n || SPECIES[species].defaultName;
}

export function adopt(species: Species, name: string, now: number = Date.now()): Pet {
  return { version: 1, species, name: cleanName(name, species), born: now, food: 80, fun: 80, clean: 100, updatedAt: now, love: 0 };
}

/** The needs as they are now (time has passed since `updatedAt`). */
export function current(pet: Pet, now: number = Date.now()): Pet {
  const hours = Math.max(0, now - pet.updatedAt) / HOUR;
  return {
    ...pet,
    food: clamp(pet.food - DECAY_PER_HOUR.food * hours),
    fun: clamp(pet.fun - DECAY_PER_HOUR.fun * hours),
    clean: clamp(pet.clean - DECAY_PER_HOUR.clean * hours),
    updatedAt: now,
  };
}

export function feed(pet: Pet, now: number = Date.now()): Pet {
  const p = current(pet, now);
  return { ...p, food: clamp(p.food + 30), love: p.love + 1 };
}

/** Playing is fun but makes the pet a bit hungry. */
export function play(pet: Pet, now: number = Date.now()): Pet {
  const p = current(pet, now);
  return { ...p, fun: clamp(p.fun + 25), food: clamp(p.food - 5), love: p.love + 1 };
}

export function wash(pet: Pet, now: number = Date.now()): Pet {
  const p = current(pet, now);
  return { ...p, clean: 100, love: p.love + 1 };
}

export type Mood = 'happy' | 'ok' | 'sad' | 'sick';

/** sick: a need is (almost) empty; otherwise it depends on the average of the needs. */
export function mood(pet: Pet): Mood {
  if (NEEDS.some((n) => pet[n] <= 10)) return 'sick';
  const average = (pet.food + pet.fun + pet.clean) / 3;
  return average >= 70 ? 'happy' : average >= 40 ? 'ok' : 'sad';
}

/** Needs below 40, the most urgent first (shown in the thought bubble). */
export function needsNow(pet: Pet): Need[] {
  return NEEDS.filter((n) => pet[n] < 40).sort((a, b) => pet[a] - pet[b]);
}

/** The pet sleeps from 22:00 to 7:00 (local time). */
export const isNight = (date: Date) => date.getHours() >= 22 || date.getHours() < 7;

/** Day of life: 1 on the day of adoption. */
export const ageDays = (pet: Pet, now: number = Date.now()) => Math.floor((now - pet.born) / DAY) + 1;

export function readPet(value: unknown): Pet | null {
  const v = value as Partial<Pet> | null;
  if (!v || v.version !== 1 || !v.species || !(v.species in SPECIES)) return null;
  if (typeof v.food !== 'number' || typeof v.fun !== 'number' || typeof v.clean !== 'number' || typeof v.updatedAt !== 'number') return null;
  return v as Pet;
}
