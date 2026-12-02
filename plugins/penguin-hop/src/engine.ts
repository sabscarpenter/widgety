/**
 * Penguin Hop: a "crossing" casino game, without any UI.
 *
 * The player bets, then the penguin hops across FLOES ice floes. Every hop succeeds with a
 * fixed chance (depending on the level); after k safe hops the bet is worth
 *
 *     multiplier(k) = RTP / chance^k      (rounded down to 2 decimals)
 *
 * so whatever the player does, cashing out after k hops is worth on average
 * chance^k * multiplier(k) <= RTP = 96% of the bet: in the long run the casino keeps 4%.
 */

export const FLOES = 8;
export const RTP = 0.96;
export const START_CHIPS = 100;
export const MIN_BET = 10;

export type Level = 'easy' | 'medium' | 'hard';
/** Chance that a hop is safe, for each level. */
export const LEVELS: Record<Level, number> = { easy: 0.9, medium: 0.75, hard: 0.55 };

/** Bets: 10-90 by 10, 100-500 by 50, 1000-10000 by 1000. */
export const BET_STEPS: readonly number[] = [
  ...Array.from({ length: 9 }, (_, i) => (i + 1) * 10),
  ...Array.from({ length: 9 }, (_, i) => 100 + i * 50),
  ...Array.from({ length: 10 }, (_, i) => (i + 1) * 1000),
];

export type Phase = 'betting' | 'running' | 'fallen' | 'cashed';

export type GameState = {
  version: 1;
  chips: number;
  best: number;
  phase: Phase;
  level: Level;
  bet: number;
  /** Floe of the penguin: 0 = the shore, 1..FLOES = the floes. */
  position: number;
  /** Chips won by the last run (0 if the penguin fell). */
  lastWin: number;
  runs: number;
};

export type Rng = () => number;

/** What the bet is worth after `hops` safe hops on a level. */
export function multiplier(level: Level, hops: number): number {
  if (hops <= 0) return 1;
  return Math.floor((RTP / LEVELS[level] ** hops) * 100) / 100;
}

/** Chips paid when cashing out after `hops` safe hops (rounded down). */
export const payout = (s: GameState, hops = s.position) => Math.floor(s.bet * multiplier(s.level, hops));

export function newGame(best = START_CHIPS): GameState {
  return { version: 1, chips: START_CHIPS, best: Math.max(best, START_CHIPS), phase: 'betting', level: 'medium', bet: MIN_BET, position: 0, lastWin: 0, runs: 0 };
}

export const isBroke = (s: GameState) => s.phase !== 'running' && s.chips < MIN_BET;
export const canStart = (s: GameState) => s.phase === 'betting' && s.bet >= MIN_BET && s.bet <= s.chips;
export const canCashOut = (s: GameState) => s.phase === 'running' && s.position > 0;

export function stepBet(value: number, direction: 1 | -1, max: number): number {
  let index = BET_STEPS.findIndex((s) => s >= value);
  if (index < 0) index = BET_STEPS.length;
  if (direction < 0 && BET_STEPS[index] !== value) return BET_STEPS[Math.max(0, index - 1)];
  const next = BET_STEPS[Math.min(BET_STEPS.length - 1, Math.max(0, index + direction))];
  return direction > 0 && next > max ? value : next;
}

export function changeBet(s: GameState, direction: 1 | -1): GameState {
  if (s.phase !== 'betting') return s;
  const bet = stepBet(s.bet, direction, s.chips);
  return bet === s.bet ? s : { ...s, bet };
}

/** ALL IN: all the chips, rounded down to 10. */
export function allIn(s: GameState): GameState {
  const amount = Math.floor(s.chips / 10) * 10;
  if (s.phase !== 'betting' || amount < MIN_BET || amount === s.bet) return s;
  return { ...s, bet: amount };
}

export function setLevel(s: GameState, level: Level): GameState {
  return s.phase === 'betting' && s.level !== level ? { ...s, level } : s;
}

/** The bet goes on the table and the penguin waits on the shore. */
export function start(s: GameState): GameState {
  if (!canStart(s)) return s;
  return { ...s, chips: s.chips - s.bet, phase: 'running', position: 0, lastWin: 0 };
}

/** One hop: safe with the chance of the level, otherwise the floe breaks and the bet is lost. */
export function hop(s: GameState, rng: Rng = Math.random): GameState {
  if (s.phase !== 'running' || s.position >= FLOES) return s;
  const position = s.position + 1;
  if (rng() >= LEVELS[s.level]) {
    return { ...s, position, phase: 'fallen', lastWin: 0, runs: s.runs + 1 };
  }
  const next = { ...s, position };
  return position === FLOES ? cashOut(next) : next; // the other shore: paid at once
}

export function cashOut(s: GameState): GameState {
  if (!canCashOut(s)) return s;
  const win = payout(s);
  const chips = s.chips + win;
  return { ...s, chips, best: Math.max(s.best, chips), phase: 'cashed', lastWin: win, runs: s.runs + 1 };
}

/** Back to the bet; lowered if there are not enough chips. */
export function again(s: GameState): GameState {
  if (s.phase !== 'fallen' && s.phase !== 'cashed') return s;
  const bet = s.bet <= s.chips ? s.bet : ([...BET_STEPS].reverse().find((b) => b <= s.chips) ?? MIN_BET);
  return { ...s, phase: 'betting', position: 0, bet };
}

export function restart(s: GameState): GameState {
  return newGame(s.best);
}

export function readGame(value: unknown): GameState | null {
  const v = value as Partial<GameState> | null;
  if (!v || v.version !== 1 || typeof v.chips !== 'number' || typeof v.position !== 'number' || !v.level || !(v.level in LEVELS)) return null;
  return v as GameState;
}
