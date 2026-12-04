import { adopt, ageDays, current, feed, isNight, mood, needsNow, play, wash, type Pet } from './engine';

const HOUR = 3_600_000;

describe('Pixel Pet', () => {
  it('adopts a pet with a clean name (or the default one)', () => {
    expect(adopt('fish', '  bubbles  ', 0)).toMatchObject({ species: 'fish', name: 'BUBBLES', food: 80, fun: 80, clean: 100 });
    expect(adopt('bunny', '', 0).name).toBe('MOCHI');
    expect(adopt('chick', 'a very long name indeed', 0).name).toHaveLength(12);
  });

  it('needs go down with the real time, also while the dashboard is closed', () => {
    const pet = current(adopt('fish', 'x', 0), 5 * HOUR);
    expect(pet).toMatchObject({ food: 40, fun: 50, clean: 80, updatedAt: 5 * HOUR });
    expect(current(pet, 100 * HOUR)).toMatchObject({ food: 0, fun: 0, clean: 0 }); // never below 0
  });

  it('feed, play and clean fill the needs up (max 100) and give love', () => {
    let pet = adopt('bunny', 'x', 0);
    pet = feed(pet, 0);
    expect(pet.food).toBe(100);
    pet = play(current(pet, 10 * HOUR), 10 * HOUR); // fun 20 -> 45, food 20 -> 15
    expect(pet).toMatchObject({ fun: 45, food: 15 });
    pet = wash(pet, 10 * HOUR);
    expect(pet).toMatchObject({ clean: 100, love: 3 });
  });

  it('mood depends on the needs', () => {
    const base: Pet = adopt('chick', 'x', 0);
    expect(mood({ ...base, food: 90, fun: 90, clean: 90 })).toBe('happy');
    expect(mood({ ...base, food: 50, fun: 50, clean: 50 })).toBe('ok');
    expect(mood({ ...base, food: 30, fun: 30, clean: 30 })).toBe('sad');
    expect(mood({ ...base, food: 5, fun: 90, clean: 90 })).toBe('sick');
  });

  it('tells what it needs most', () => {
    const base: Pet = adopt('chick', 'x', 0);
    expect(needsNow({ ...base, food: 30, fun: 10, clean: 90 })).toEqual(['fun', 'food']);
    expect(needsNow({ ...base, food: 90, fun: 90, clean: 90 })).toEqual([]);
  });

  it('sleeps at night and counts its days', () => {
    expect(isNight(new Date(2026, 0, 1, 23, 0))).toBe(true);
    expect(isNight(new Date(2026, 0, 1, 6, 59))).toBe(true);
    expect(isNight(new Date(2026, 0, 1, 12, 0))).toBe(false);
    expect(ageDays(adopt('fish', 'x', 0), 0)).toBe(1);
    expect(ageDays(adopt('fish', 'x', 0), 49 * HOUR)).toBe(3);
  });
});
