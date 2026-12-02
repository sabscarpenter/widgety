/**
 * Blackjack rules, without any UI: every action takes a game state and returns a new one.
 * The state is plain JSON, so the whole game (shoe included) is saved after each action.
 *
 * Rules:
 * - 6 decks, reshuffled before a round when less than 78 cards are left;
 * - blackjack pays 3:2, the dealer stands on all 17s and peeks for blackjack (US rules);
 * - double on any first two cards, also after a split;
 * - split two cards of the same value, once (2 hands at most); split aces get one card each;
 *   like at a real table the hands are played from right to left;
 * - insurance (half the bet, pays 2:1) when the dealer shows an ace;
 * - side bets on the first two cards: Perfect Pairs and 21+3 (with the dealer's up card).
 */

export const SUITS = ['S', 'H', 'D', 'C'] as const;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K'] as const;
export type Suit = (typeof SUITS)[number];
export type Rank = (typeof RANKS)[number];
/** A card is its rank + suit, e.g. "AS" (ace of spades), "TD" (ten of diamonds). */
export type Card = `${Rank}${Suit}`;

export const START_CHIPS = 100;
export const MIN_BET = 10;
export const DECKS = 6;
export const RESHUFFLE_BELOW = 78;
/** Only one split per round. */
export const MAX_HANDS = 2;

/** Bets: 10-90 by 10, 100-500 by 50, 1000-10000 by 1000. */
export const BET_STEPS: readonly number[] = [
  ...Array.from({ length: 9 }, (_, i) => (i + 1) * 10),
  ...Array.from({ length: 9 }, (_, i) => 100 + i * 50),
  ...Array.from({ length: 10 }, (_, i) => (i + 1) * 1000),
];
/** Side bets can also be off (0). */
export const SIDE_STEPS: readonly number[] = [0, ...BET_STEPS];

export const PAIRS_PAYTABLE = { 'PERFECT PAIR': 25, 'COLORED PAIR': 12, 'MIXED PAIR': 6 } as const;
export const TT_PAYTABLE = { 'SUITED TRIPS': 100, 'STRAIGHT FLUSH': 40, 'THREE OF A KIND': 30, STRAIGHT: 10, FLUSH: 5 } as const;

export type Phase = 'betting' | 'insurance' | 'playing' | 'done';
export type Outcome = 'blackjack' | 'win' | 'push' | 'lose' | 'bust';

export type Hand = {
  cards: Card[];
  bet: number;
  doubled: boolean;
  fromSplit: boolean;
  done: boolean;
  /** Set when the hand is over (bust, blackjack) or at the end of the round. */
  outcome: Outcome | null;
  /** Chips given back at the end (stake included). */
  payout: number;
};

/** Result of a side bet: its name ("FLUSH", "NO PAIR"...) and the chips given back (0 = lost). */
export type SideResult = { name: string; bet: number; payout: number };

export type GameState = {
  version: 1;
  chips: number;
  /** Highest number of chips ever reached (high score). */
  best: number;
  handsPlayed: number;
  shoe: Card[];
  phase: Phase;
  /** Bets chosen for the next round (kept from one round to the next). */
  bet: number;
  pairsBet: number;
  ttBet: number;
  dealer: Card[];
  holeHidden: boolean;
  hands: Hand[];
  active: number;
  insurance: number;
  /** Chips given back by the insurance (null = no insurance this round). */
  insuranceResult: number | null;
  pairs: SideResult | null;
  tt: SideResult | null;
  /** Chips put on the table this round and chips won back: net = back - staked. */
  staked: number;
  returned: number;
};

export type Rng = () => number;

// ---------------------------------------------------------------------------
// Cards and hands
// ---------------------------------------------------------------------------

export const rankOf = (card: Card) => card[0] as Rank;
export const suitOf = (card: Card) => card[1] as Suit;
export const isRed = (card: Card) => suitOf(card) === 'H' || suitOf(card) === 'D';

/** Blackjack value of a rank: ace 1 (the hand decides if it counts 11), faces 10. */
export function rankValue(rank: Rank): number {
  if (rank === 'A') return 1;
  if (rank === 'T' || rank === 'J' || rank === 'Q' || rank === 'K') return 10;
  return Number(rank);
}

/** Total of a hand; `soft` when an ace counts 11. */
export function handValue(cards: readonly Card[]): { total: number; soft: boolean } {
  let total = 0;
  let aces = 0;
  for (const card of cards) {
    total += rankValue(rankOf(card));
    if (rankOf(card) === 'A') aces++;
  }
  if (aces > 0 && total + 10 <= 21) return { total: total + 10, soft: true };
  return { total, soft: false };
}

export const isBlackjack = (cards: readonly Card[]) => cards.length === 2 && handValue(cards).total === 21;

export function newShoe(rng: Rng = Math.random): Card[] {
  const shoe: Card[] = [];
  for (let d = 0; d < DECKS; d++) for (const s of SUITS) for (const r of RANKS) shoe.push(`${r}${s}`);
  for (let i = shoe.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shoe[i], shoe[j]] = [shoe[j], shoe[i]];
  }
  return shoe;
}

// ---------------------------------------------------------------------------
// Side bets
// ---------------------------------------------------------------------------

/** Perfect Pairs on the player's first two cards. */
export function evalPairs(a: Card, b: Card, bet: number): SideResult {
  if (rankOf(a) !== rankOf(b)) return { name: 'NO PAIR', bet, payout: 0 };
  const name = suitOf(a) === suitOf(b) ? 'PERFECT PAIR' : isRed(a) === isRed(b) ? 'COLORED PAIR' : 'MIXED PAIR';
  return { name, bet, payout: bet * (PAIRS_PAYTABLE[name] + 1) };
}

/** 21+3: the player's two cards and the dealer's up card as a 3-card poker hand. */
export function evalTwentyOnePlusThree(a: Card, b: Card, up: Card, bet: number): SideResult {
  const cards = [a, b, up];
  const flush = cards.every((c) => suitOf(c) === suitOf(a));
  const trips = cards.every((c) => rankOf(c) === rankOf(a));
  const order = cards.map((c) => RANKS.indexOf(rankOf(c)) + 1).sort((x, y) => x - y); // A=1 ... K=13
  const consecutive = (n: number[]) => n[1] === n[0] + 1 && n[2] === n[1] + 1;
  const straight = consecutive(order) || (order[0] === 1 && consecutive([order[1], order[2], 14])); // Q-K-A
  const name = trips && flush ? 'SUITED TRIPS'
    : straight && flush ? 'STRAIGHT FLUSH'
    : trips ? 'THREE OF A KIND'
    : straight ? 'STRAIGHT'
    : flush ? 'FLUSH'
    : null;
  return name ? { name, bet, payout: bet * (TT_PAYTABLE[name] + 1) } : { name: 'NOTHING', bet, payout: 0 };
}

// ---------------------------------------------------------------------------
// Game
// ---------------------------------------------------------------------------

export function newGame(rng: Rng = Math.random, best = START_CHIPS): GameState {
  return {
    version: 1,
    chips: START_CHIPS,
    best: Math.max(best, START_CHIPS),
    handsPlayed: 0,
    shoe: newShoe(rng),
    phase: 'betting',
    bet: MIN_BET,
    pairsBet: 0,
    ttBet: 0,
    dealer: [],
    holeHidden: true,
    hands: [],
    active: 0,
    insurance: 0,
    insuranceResult: null,
    pairs: null,
    tt: null,
    staked: 0,
    returned: 0,
  };
}

/** Next/previous value of a list of bet steps, never above `max`. */
export function stepBet(steps: readonly number[], value: number, direction: 1 | -1, max: number): number {
  let index = steps.findIndex((s) => s >= value);
  if (index < 0) index = steps.length - 1;
  const next = steps[Math.min(steps.length - 1, Math.max(0, index + direction))];
  return direction > 0 && next > max ? value : next;
}

export const totalStake = (s: GameState) => s.bet + s.pairsBet + s.ttBet;

/** Main bet that uses all the chips left after the side bets (rounded down to 10, so payouts stay whole). */
const allInAmount = (s: GameState) => Math.floor((s.chips - s.pairsBet - s.ttBet) / 10) * 10;

export const canAllIn = (s: GameState) => s.phase === 'betting' && allInAmount(s) >= MIN_BET && allInAmount(s) !== s.bet;

/** ALL IN: the main bet becomes all the chips (the side bets stay as they are). */
export function allIn(state: GameState): GameState {
  if (!canAllIn(state)) return state;
  return { ...state, bet: allInAmount(state) };
}
export const canDeal = (s: GameState) => s.phase === 'betting' && s.bet >= MIN_BET && totalStake(s) <= s.chips;
/** Not enough chips for the smallest bet: the game has to restart. */
export const isBroke = (s: GameState) => (s.phase === 'done' || s.phase === 'betting') && s.chips < MIN_BET;
/** Chips won or lost in the round (only meaningful when it is over). */
export const net = (s: GameState) => s.returned - s.staked;

const current = (s: GameState): Hand | undefined => s.hands[s.active];

export function canHit(s: GameState): boolean {
  const hand = current(s);
  return s.phase === 'playing' && !!hand && !hand.done;
}

export function canDouble(s: GameState): boolean {
  const hand = current(s);
  return canHit(s) && hand!.cards.length === 2 && s.chips >= hand!.bet;
}

export function canSplit(s: GameState): boolean {
  const hand = current(s);
  if (!canHit(s) || hand!.cards.length !== 2 || s.hands.length >= MAX_HANDS || s.chips < hand!.bet) return false;
  const [a, b] = hand!.cards;
  return rankValue(rankOf(a)) === rankValue(rankOf(b));
}


function draw(s: GameState): Card {
  if (s.shoe.length === 0) s.shoe = newShoe(); // never happens in a normal round (78+ cards left)
  return s.shoe.shift()!;
}

const clone = (s: GameState): GameState => structuredClone(s);

/** Places the bets and deals: player, dealer up card, player, dealer hole card. */
export function deal(state: GameState, rng: Rng = Math.random): GameState {
  if (!canDeal(state)) return state;
  const s = clone(state);
  if (s.shoe.length < RESHUFFLE_BELOW) s.shoe = newShoe(rng);

  const stake = totalStake(s);
  s.chips -= stake;
  s.staked = stake;
  s.returned = 0;
  const p1 = draw(s);
  const d1 = draw(s);
  const p2 = draw(s);
  const d2 = draw(s);
  s.hands = [{ cards: [p1, p2], bet: s.bet, doubled: false, fromSplit: false, done: false, outcome: null, payout: 0 }];
  s.dealer = [d1, d2];
  s.holeHidden = true;
  s.active = 0;
  s.insurance = 0;
  s.insuranceResult = null;

  // side bets are paid at once
  s.pairs = s.pairsBet > 0 ? evalPairs(p1, p2, s.pairsBet) : null;
  s.tt = s.ttBet > 0 ? evalTwentyOnePlusThree(p1, p2, d1, s.ttBet) : null;
  for (const side of [s.pairs, s.tt]) {
    if (side) {
      s.chips += side.payout;
      s.returned += side.payout;
    }
  }

  // Dealer shows an ace: insurance is offered first (if the player can afford it)
  if (rankOf(d1) === 'A' && s.chips >= s.bet / 2) {
    s.phase = 'insurance';
    return s;
  }
  return afterInsurance(s);
}

/** Answer to the insurance question. */
export function insure(state: GameState, take: boolean): GameState {
  if (state.phase !== 'insurance') return state;
  const s = clone(state);
  if (take) {
    s.insurance = s.bet / 2;
    s.chips -= s.insurance;
    s.staked += s.insurance;
  }
  return afterInsurance(s);
}

/** The dealer peeks for blackjack; a player blackjack is paid at once. */
function afterInsurance(s: GameState): GameState {
  const hand = s.hands[0];
  if (isBlackjack(s.dealer)) {
    s.holeHidden = false;
    if (s.insurance > 0) s.insuranceResult = s.insurance * 3;
    hand.done = true;
    hand.outcome = isBlackjack(hand.cards) ? 'push' : 'lose';
    hand.payout = hand.outcome === 'push' ? hand.bet : 0;
    return finish(s);
  }
  if (s.insurance > 0) s.insuranceResult = 0;
  if (isBlackjack(hand.cards)) {
    s.holeHidden = false;
    hand.done = true;
    hand.outcome = 'blackjack';
    hand.payout = hand.bet * 2.5;
    return finish(s);
  }
  s.phase = 'playing';
  return s;
}

export function hit(state: GameState): GameState {
  if (!canHit(state)) return state;
  const s = clone(state);
  const hand = current(s)!;
  hand.cards.push(draw(s));
  closeIfOver(hand);
  return advance(s);
}

export function stand(state: GameState): GameState {
  if (!canHit(state)) return state;
  const s = clone(state);
  current(s)!.done = true;
  return advance(s);
}

export function double(state: GameState): GameState {
  if (!canDouble(state)) return state;
  const s = clone(state);
  const hand = current(s)!;
  s.chips -= hand.bet;
  s.staked += hand.bet;
  hand.bet *= 2;
  hand.doubled = true;
  hand.cards.push(draw(s));
  hand.done = true; // one card only
  if (handValue(hand.cards).total > 21) hand.outcome = 'bust';
  return advance(s);
}

export function split(state: GameState): GameState {
  if (!canSplit(state)) return state;
  const s = clone(state);
  const hand = current(s)!;
  s.chips -= hand.bet;
  s.staked += hand.bet;
  const aces = rankOf(hand.cards[0]) === 'A';
  const make = (card: Card): Hand => {
    const h: Hand = { cards: [card, draw(s)], bet: hand.bet, doubled: false, fromSplit: true, done: aces, outcome: null, payout: 0 };
    closeIfOver(h); // 21 after a split counts 21, not blackjack
    return h;
  };
  // the right hand gets its card first and is played first (right to left)
  const right = make(hand.cards[1]);
  const left = make(hand.cards[0]);
  s.hands.splice(s.active, 1, left, right);
  s.active += 1;
  return advance(s);
}


/** Back to the betting phase. The bets stay the same, lowered if there are not enough chips. */
export function nextRound(state: GameState): GameState {
  if (state.phase !== 'done') return state;
  const s = clone(state);
  s.phase = 'betting';
  s.dealer = [];
  s.hands = [];
  s.holeHidden = true;
  s.insurance = 0;
  s.insuranceResult = null;
  s.pairs = null;
  s.tt = null;
  s.staked = 0;
  s.returned = 0;
  if (s.bet > s.chips) s.bet = [...BET_STEPS].reverse().find((b) => b <= s.chips) ?? MIN_BET;
  if (totalStake(s) > s.chips) {
    s.pairsBet = 0;
    s.ttBet = 0;
  }
  return s;
}

/** Out of chips: a new game with 100 chips; the high score stays. */
export function restart(state: GameState, rng: Rng = Math.random): GameState {
  return newGame(rng, state.best);
}

/** 21 stands by itself, over 21 is bust. */
function closeIfOver(hand: Hand): void {
  const { total } = handValue(hand.cards);
  if (total > 21) {
    hand.done = true;
    hand.outcome = 'bust';
  } else if (total === 21) {
    hand.done = true;
  }
}

/** When the current hand is over: goes to the next hand to play (right to left), or lets the dealer play. */
function advance(s: GameState): GameState {
  if (!s.hands[s.active].done) return s;
  for (let i = s.active - 1; i >= 0; i--) {
    if (!s.hands[i].done) {
      s.active = i;
      return s;
    }
  }
  // all hands done: the dealer plays only if a hand is still in the game
  s.holeHidden = false;
  if (s.hands.some((h) => h.outcome === null)) {
    while (handValue(s.dealer).total < 17) s.dealer.push(draw(s)); // stands on all 17s
  }
  const dealer = handValue(s.dealer).total;
  for (const hand of s.hands) {
    if (hand.outcome !== null) continue;
    const player = handValue(hand.cards).total;
    hand.outcome = dealer > 21 || player > dealer ? 'win' : player === dealer ? 'push' : 'lose';
    hand.payout = hand.outcome === 'win' ? hand.bet * 2 : hand.outcome === 'push' ? hand.bet : 0;
  }
  return finish(s);
}

/** End of the round: hands and insurance are paid, the high score is updated. */
function finish(s: GameState): GameState {
  const back = s.hands.reduce((sum, h) => sum + h.payout, 0) + (s.insuranceResult ?? 0);
  s.chips += back;
  s.returned += back;
  s.best = Math.max(s.best, s.chips);
  s.handsPlayed++;
  s.phase = 'done';
  s.active = Math.max(0, s.hands.length - 1);
  return s;
}

/** Saved state from storage, or null if it is not a valid game. */
export function readGame(value: unknown): GameState | null {
  const v = value as Partial<GameState> | null;
  if (!v || v.version !== 1 || !Array.isArray(v.shoe) || !Array.isArray(v.hands) || !Array.isArray(v.dealer)) return null;
  if (typeof v.chips !== 'number' || typeof v.best !== 'number' || typeof v.phase !== 'string') return null;
  return v as GameState;
}
