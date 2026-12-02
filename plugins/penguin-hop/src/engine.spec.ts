import {
  FLOES,
  LEVELS,
  RTP,
  allIn,
  again,
  cashOut,
  canCashOut,
  changeBet,
  hop,
  isBroke,
  multiplier,
  newGame,
  restart,
  start,
  type GameState,
  type Level,
} from './engine';

const safe = () => 0; // rng: every hop is safe
const fall = () => 0.999; // rng: the floe breaks

describe('multipliers', () => {
  it('grow with every hop, faster on harder levels', () => {
    expect([1, 2, 3, 8].map((k) => multiplier('easy', k))).toEqual([1.06, 1.18, 1.31, 2.23]);
    expect(multiplier('medium', 8)).toBe(9.58); // 0.96 / 0.75^8 = 9.589...
    expect(multiplier('hard', 8)).toBe(114.64); // 0.96 / 0.55^8 = 114.649...
  });

  it('the casino always wins in the long run: every cash out is worth at most 96% on average', () => {
    for (const level of Object.keys(LEVELS) as Level[]) {
      for (let k = 1; k <= FLOES; k++) {
        const expected = LEVELS[level] ** k * multiplier(level, k);
        expect(expected).toBeLessThanOrEqual(RTP);
        expect(expected).toBeGreaterThan(RTP - 0.01);
      }
    }
  });

  it('a simulation of 200,000 runs gives back about 96% of the bets', () => {
    let seed = 42;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    let bet = 0;
    let back = 0;
    for (let run = 0; run < 200_000; run++) {
      // a player who always tries 3 hops on medium
      let s: GameState = start({ ...newGame(), chips: 1_000_000, bet: 100 });
      bet += 100;
      for (let k = 0; k < 3 && s.phase === 'running'; k++) s = hop(s, rng);
      if (s.phase === 'running') s = cashOut(s);
      back += s.lastWin;
    }
    expect(back / bet).toBeGreaterThan(0.94);
    expect(back / bet).toBeLessThan(0.98);
  });
});

describe('a run', () => {
  it('bets, hops and cashes out', () => {
    let s = start({ ...newGame(), bet: 50 });
    expect(s).toMatchObject({ chips: 50, phase: 'running', position: 0 });
    expect(canCashOut(s)).toBe(false); // nothing to cash out on the shore
    s = hop(hop(s, safe), safe);
    expect(s.position).toBe(2);
    s = cashOut(s);
    expect(s.lastWin).toBe(Math.floor(50 * multiplier('medium', 2)));
    expect(s.chips).toBe(50 + s.lastWin);
    expect(s.best).toBe(s.chips);
  });

  it('a broken floe loses the bet', () => {
    const s = hop(start({ ...newGame(), bet: 50 }), fall);
    expect(s).toMatchObject({ phase: 'fallen', position: 1, chips: 50, lastWin: 0 });
  });

  it('reaching the other shore pays at once', () => {
    let s = start({ ...newGame(), bet: 10, level: 'easy' });
    for (let k = 0; k < FLOES; k++) s = hop(s, safe);
    expect(s.phase).toBe('cashed');
    expect(s.lastWin).toBe(22); // 10 x 2.23
  });

  it('bets in steps, ALL IN, and lowers the bet when chips are few', () => {
    let s = newGame();
    for (let i = 0; i < 20; i++) s = changeBet(s, 1);
    expect(s.bet).toBe(100);
    s = allIn({ ...s, chips: 1235 });
    expect(s.bet).toBe(1230);
    s = again(hop(start({ ...newGame(), bet: 90 }), fall));
    expect(s.chips).toBe(10);
    expect(s.bet).toBe(10);
  });

  it('restarts with 100 chips when they are over, keeping the best score', () => {
    const s = hop(start({ ...newGame(), bet: 100, best: 500 }), fall);
    expect(isBroke(s)).toBe(true);
    expect(restart(s)).toMatchObject({ chips: 100, best: 500, phase: 'betting' });
  });
});
