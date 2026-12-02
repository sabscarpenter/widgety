/**
 * Baccarat (Punto Banco), without any UI: every action takes a game state and returns a new one.
 * The state is plain JSON, so the whole game (shoe included) is saved after each hand.
 *
 * Rules:
 * - 8 decks, reshuffled before a hand when less than 60 cards are left;
 * - cards: ace 1, 2-9 their value, 10 and faces 0; a hand counts only the last digit (7+8 = 5);
 * - a natural 8 or 9 on the first two cards ends the hand;
 * - Player draws a third card on 0-5 and stands on 6-7;
 * - Banker: if Player stood, draws on 0-5; otherwise follows the third-card rule (bankerDraws);
 * - bets: Player 1:1, Banker 1:1 but 1:2 when Banker wins with 6 (no-commission baccarat),
 *   Tie 8:1 (Player and Banker bets are given back on a tie), Player Pair / Banker Pair 11:1.
 */

export const SUITS = ['S', 'H', 'D', 'C'] as const;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'] as const;
export type Suit = (typeof SUITS)[number];
export type Rank = (typeof RANKS)[number];
export type Card = `${Rank}${Suit}`;

export const START_CHIPS = 100;
export const MIN_BET = 10;
export const DECKS = 8;
export const RESHUFFLE_BELOW = 60;

/** Bets: 10-90 by 10, 100-500 by 50, 1000-10000 by 1000 (0 = no bet on that spot). */
export const BET_STEPS: readonly number[] = [
  0,
  ...Array.from({ length: 9 }, (_, i) => (i + 1) * 10),
  ...Array.from({ length: 9 }, (_, i) => 100 + i * 50),
  ...Array.from({ length: 10 }, (_, i) => (i + 1) * 1000),
];

export type Spot = 'playerPair' | 'player' | 'tie' | 'banker' | 'bankerPair';
/** Spots in the order they have on the table. */
export const SPOTS: readonly Spot[] = ['playerPair', 'player', 'tie', 'banker', 'bankerPair'];
export const PAYS: Record<Spot, string> = { playerPair: '11:1', player: '1:1', tie: '8:1', banker: '1:1', bankerPair: '11:1' };

export type Bets = Record<Spot, number>;
export type Winner = 'player' | 'banker' | 'tie';

export type GameState = {
  version: 1;
  chips: number;
  /** Highest number of chips ever reached (high score). */
  best: number;
  handsPlayed: number;
  shoe: Card[];
  phase: 'betting' | 'done';
  /** Bets on the table (kept from one hand to the next). */
  bets: Bets;
  player: Card[];
  banker: Card[];
  winner: Winner | null;
  /** Chips given back by each spot at the end of the hand (stake included; 0 = lost). */
  payouts: Bets;
  staked: number;
  returned: number;
  /** Last winners, newest last: P, B or T. */
  history: ('P' | 'B' | 'T')[];
};

export type Rng = () => number;

const NO_BETS: Bets = { playerPair: 0, player: 0, tie: 0, banker: 0, bankerPair: 0 };

export const rankOf = (card: Card) => card[0] as Rank;
export const suitOf = (card: Card) => card[1] as Suit;
export const isRed = (card: Card) => suitOf(card) === 'H' || suitOf(card) === 'D';

/** Baccarat value of a card: ace 1, 2-9 face value, 10 and faces 0. */
export function cardPoints(card: Card): number {
  const rank = rankOf(card);
  if (rank === 'A') return 1;
  if (rank === 'T' || rank === 'J' || rank === 'Q' || rank === 'K') return 0;
  return Number(rank);
}

/** Score of a hand: only the last digit counts. */
export const score = (cards: readonly Card[]) => cards.reduce((sum, c) => sum + cardPoints(c), 0) % 10;

/** Third-card rule: does the Banker draw, given its score and the Player's third card? */
export function bankerDraws(bankerScore: number, playerThird: Card): boolean {
  const p = cardPoints(playerThird);
  switch (bankerScore) {
    case 0:
    case 1:
    case 2:
      return true;
    case 3:
      return p !== 8;
    case 4:
      return p >= 2 && p <= 7;
    case 5:
      return p >= 4 && p <= 7;
    case 6:
      return p === 6 || p === 7;
    default:
      return false;
  }
}

export function newShoe(rng: Rng = Math.random): Card[] {
  const shoe: Card[] = [];
  for (let d = 0; d < DECKS; d++) for (const s of SUITS) for (const r of RANKS) shoe.push(`${r}${s}`);
  for (let i = shoe.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
  }
  return shoe;
}

export function newGame(rng: Rng = Math.random, best = START_CHIPS): GameState {
  return {
    version: 1,
    chips: START_CHIPS,
    best: Math.max(best, START_CHIPS),
    handsPlayed: 0,
    shoe: newShoe(rng),
    phase: 'betting',
    bets: { ...NO_BETS }, // the table starts empty
    player: [],
    banker: [],
    winner: null,
    payouts: { ...NO_BETS },
    staked: 0,
    returned: 0,
    history: [],
  };
}

export const totalStake = (s: GameState) => SPOTS.reduce((sum, spot) => sum + s.bets[spot], 0);
export const canDeal = (s: GameState) => s.phase === 'betting' && totalStake(s) >= MIN_BET && totalStake(s) <= s.chips;
/** Not enough chips for the smallest bet: the game has to restart. */
export const isBroke = (s: GameState) => s.chips < MIN_BET;
export const net = (s: GameState) => s.returned - s.staked;

/** Next/previous bet step for a spot, never above `max` (a bet that is not a step goes back to the steps). */
export function stepBet(value: number, direction: 1 | -1, max: number): number {
  let index = BET_STEPS.findIndex((s) => s >= value);
  if (index < 0) index = BET_STEPS.length;
  if (direction < 0 && BET_STEPS[index] !== value) return BET_STEPS[Math.max(0, index - 1)];
  const next = BET_STEPS[Math.min(BET_STEPS.length - 1, Math.max(0, index + direction))];
  return direction > 0 && next > max ? value : next;
}

/** Changes the bet on one spot (the other bets stay on the table). */
export function changeBet(state: GameState, spot: Spot, direction: 1 | -1): GameState {
  if (state.phase !== 'betting') return state;
  const max = state.chips - (totalStake(state) - state.bets[spot]);
  const value = stepBet(state.bets[spot], direction, max);
  return value === state.bets[spot] ? state : { ...state, bets: { ...state.bets, [spot]: value } };
}

/** ALL IN on a spot: all the chips left after the other bets (rounded down to 10, so payouts stay whole). */
export function allIn(state: GameState, spot: Spot): GameState {
  if (state.phase !== 'betting') return state;
  const amount = Math.floor((state.chips - (totalStake(state) - state.bets[spot])) / 10) * 10;
  if (amount < MIN_BET || amount === state.bets[spot]) return state;
  return { ...state, bets: { ...state.bets, [spot]: amount } };
}

export const clearBets = (state: GameState): GameState =>
  state.phase === 'betting' ? { ...state, bets: { ...NO_BETS } } : state;

function draw(s: GameState): Card {
  if (s.shoe.length === 0) s.shoe = newShoe(); // never happens in a normal hand
  return s.shoe.shift()!;
}

/** Deals a whole hand (the player has no decisions in baccarat) and pays the bets. */
export function deal(state: GameState, rng: Rng = Math.random): GameState {
  if (!canDeal(state)) return state;
  const s: GameState = structuredClone(state);
  if (s.shoe.length < RESHUFFLE_BELOW) s.shoe = newShoe(rng);

  s.staked = totalStake(s);
  s.chips -= s.staked;
  s.player = [draw(s)];
  s.banker = [draw(s)];
  s.player.push(draw(s));
  s.banker.push(draw(s));

  const natural = score(s.player) >= 8 || score(s.banker) >= 8;
  if (!natural) {
    let playerThird: Card | null = null;
    if (score(s.player) <= 5) {
      playerThird = draw(s);
      s.player.push(playerThird);
    }
    const bankerDrawsCard = playerThird === null ? score(s.banker) <= 5 : bankerDraws(score(s.banker), playerThird);
    if (bankerDrawsCard) s.banker.push(draw(s));
  }

  const p = score(s.player);
  const b = score(s.banker);
  s.winner = p > b ? 'player' : b > p ? 'banker' : 'tie';
  const isPair = (cards: Card[]) => rankOf(cards[0]) === rankOf(cards[1]);
  const bet = s.bets;
  s.payouts = {
    player: s.winner === 'player' ? bet.player * 2 : s.winner === 'tie' ? bet.player : 0,
    banker: s.winner === 'banker' ? (b === 6 ? bet.banker * 1.5 : bet.banker * 2) : s.winner === 'tie' ? bet.banker : 0,
    tie: s.winner === 'tie' ? bet.tie * 9 : 0,
    playerPair: isPair(s.player) ? bet.playerPair * 12 : 0,
    bankerPair: isPair(s.banker) ? bet.bankerPair * 12 : 0,
  };
  s.returned = SPOTS.reduce((sum, spot) => sum + s.payouts[spot], 0);
  s.chips += s.returned;
  s.best = Math.max(s.best, s.chips);
  s.handsPlayed++;
  s.history = [...s.history, s.winner === 'player' ? 'P' : s.winner === 'banker' ? 'B' : 'T'].slice(-24) as GameState['history'];
  s.phase = 'done';
  return s;
}

/** Back to the bets. They stay the same, but are removed if there are not enough chips. */
export function nextRound(state: GameState): GameState {
  if (state.phase !== 'done') return state;
  const s: GameState = { ...state, phase: 'betting', player: [], banker: [], winner: null, payouts: { ...NO_BETS }, staked: 0, returned: 0 };
  if (totalStake(s) > s.chips) {
    // keep only the main bet (Player or Banker), lowered to what is left
    const main: Spot = s.bets.banker > s.bets.player ? 'banker' : 'player';
    const amount = Math.min(s.bets[main], Math.floor(s.chips / 10) * 10);
    s.bets = { ...NO_BETS, [main]: amount >= MIN_BET ? amount : 0 };
  }
  return s;
}

/** Out of chips (or NEW GAME): 100 chips again; the high score stays. */
export function restart(state: GameState, rng: Rng = Math.random): GameState {
  return newGame(rng, state.best);
}

export function readGame(value: unknown): GameState | null {
  const v = value as Partial<GameState> | null;
  if (!v || v.version !== 1 || !Array.isArray(v.shoe) || !Array.isArray(v.player) || !Array.isArray(v.banker)) return null;
  if (typeof v.chips !== 'number' || typeof v.best !== 'number' || !v.bets || !v.payouts) return null;
  return v as GameState;
}
