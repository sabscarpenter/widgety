import {
  BET_STEPS,
  allIn,
  canDeal,
  canDouble,
  canSplit,
  deal,
  double,
  evalPairs,
  evalTwentyOnePlusThree,
  handValue,
  hit,
  insure,
  isBroke,
  net,
  newGame,
  newShoe,
  nextRound,
  restart,
  split,
  stand,
  stepBet,
  type Card,
  type GameState,
} from './engine';

/**
 * A game whose shoe starts with the given cards, in dealing order:
 * player, dealer up card, player, dealer hole card, then the cards drawn later.
 */
function game(cards: Card[], changes: Partial<GameState> = {}): GameState {
  let seed = 1;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const filler = newShoe(rng); // enough cards: no reshuffle before the deal
  return { ...newGame(rng), shoe: [...cards, ...filler], ...changes };
}

describe('hand values', () => {
  it('counts aces as 11 when possible (soft) and faces as 10', () => {
    expect(handValue(['AS', '6H'])).toEqual({ total: 17, soft: true });
    expect(handValue(['AS', '6H', 'KD'])).toEqual({ total: 17, soft: false });
    expect(handValue(['AS', 'AH', '9D'])).toEqual({ total: 21, soft: true });
    expect(handValue(['KS', 'QH', '5D'])).toEqual({ total: 25, soft: false });
  });

  it('makes a shoe of 6 decks', () => {
    const shoe = newShoe();
    expect(shoe).toHaveLength(312);
    expect(shoe.filter((c) => c === 'AS')).toHaveLength(6);
  });
});

describe('bets', () => {
  it('goes 10-90 by 10, 100-500 by 50, 1000-10000 by 1000', () => {
    expect(BET_STEPS.slice(0, 10)).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
    expect(BET_STEPS.slice(9, 18)).toEqual([100, 150, 200, 250, 300, 350, 400, 450, 500]);
    expect(BET_STEPS.slice(18)).toEqual([1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000]);
  });

  it('steps up and down, never above the chips', () => {
    expect(stepBet(BET_STEPS, 90, 1, 1000)).toBe(100);
    expect(stepBet(BET_STEPS, 500, 1, 5000)).toBe(1000);
    expect(stepBet(BET_STEPS, 10, -1, 100)).toBe(10);
    expect(stepBet(BET_STEPS, 90, 1, 95)).toBe(90); // 100 > chips
  });

  it('ALL IN bets all the chips left after the side bets, rounded down to 10', () => {
    const s = allIn(game([], { chips: 1235, pairsBet: 20 }));
    expect(s.bet).toBe(1210);
    expect(canDeal(s)).toBe(true);
    expect(stepBet(BET_STEPS, s.bet, -1, s.chips)).toBe(1000); // back to the normal steps
  });

  it('cannot deal when the bets are more than the chips', () => {
    expect(canDeal(game([], { bet: 90, pairsBet: 20 }))).toBe(false);
    expect(canDeal(game([], { bet: 80, pairsBet: 20 }))).toBe(true);
  });
});

describe('round', () => {
  it('pays a player blackjack 3:2 at once', () => {
    const s = deal(game(['AS', '9H', 'KD', '7C']));
    expect(s.phase).toBe('done');
    expect(s.hands[0].outcome).toBe('blackjack');
    expect(s.chips).toBe(115);
    expect(s.best).toBe(115);
    expect(net(s)).toBe(15);
  });

  it('offers insurance on an ace; insurance pays 2:1 when the dealer has blackjack', () => {
    let s = deal(game(['9S', 'AH', '9D', 'KC']));
    expect(s.phase).toBe('insurance');
    s = insure(s, true);
    expect(s.phase).toBe('done');
    expect(s.hands[0].outcome).toBe('lose');
    expect(s.chips).toBe(100); // -10 bet, -5 insurance, +15 insurance
  });

  it('a player blackjack pushes against a dealer blackjack', () => {
    const s = insure(deal(game(['AS', 'AH', 'KD', 'KC'])), false);
    expect(s.hands[0].outcome).toBe('push');
    expect(s.chips).toBe(100);
  });

  it('the dealer peeks with a ten up too', () => {
    const s = deal(game(['9S', 'KH', '9D', 'AC']));
    expect(s.phase).toBe('done');
    expect(s.holeHidden).toBe(false);
    expect(s.chips).toBe(90);
  });

  it('insurance is lost when the dealer has no blackjack, and the game goes on', () => {
    const s = insure(deal(game(['9S', 'AH', '9D', '7C'])), true);
    expect(s.phase).toBe('playing');
    expect(s.insuranceResult).toBe(0);
    expect(s.chips).toBe(85);
  });

  it('the dealer stands on soft 17', () => {
    const s = stand(deal(game(['TS', '6D', '8H', 'AC', '5S'])));
    expect(s.dealer).toEqual(['6D', 'AC']);
    expect(s.hands[0].outcome).toBe('win');
    expect(s.chips).toBe(110);
  });

  it('the dealer draws up to 17', () => {
    const s = stand(deal(game(['TS', '6D', '8H', 'TC', '5S'])));
    expect(s.dealer).toEqual(['6D', 'TC', '5S']);
    expect(s.hands[0].outcome).toBe('lose');
    expect(s.chips).toBe(90);
  });

  it('a bust loses at once and the dealer does not draw', () => {
    const s = hit(deal(game(['TS', '6D', '6H', 'TC', 'KD', '5S'])));
    expect(s.hands[0].outcome).toBe('bust');
    expect(s.dealer).toHaveLength(2);
    expect(s.chips).toBe(90);
  });

  it('hitting to 21 stands by itself', () => {
    const s = hit(deal(game(['TS', '9D', '6H', 'TC', '5S'])));
    expect(s.phase).toBe('done');
    expect(s.hands[0].outcome).toBe('win');
  });

  it('double: one card only, the bet doubles', () => {
    let s = deal(game(['5S', '9D', '6H', '7C', 'TS', '2D'], { bet: 20 }));
    expect(canDouble(s)).toBe(true);
    s = double(s);
    expect(s.hands[0]).toMatchObject({ bet: 40, doubled: true, outcome: 'win' });
    expect(s.dealer).toEqual(['9D', '7C', '2D']);
    expect(s.chips).toBe(140);
  });

  it('cannot double without enough chips', () => {
    expect(canDouble(deal(game(['5S', '9D', '6H', '7C'], { bet: 40 })))).toBe(true); // 60 chips left
    expect(canDouble(deal(game(['5S', '9D', '6H', '7C'], { bet: 60 })))).toBe(false); // 40 chips left
  });

  it('split: two hands with the same bet, played from right to left', () => {
    let s = deal(game(['8S', '9D', '8H', '7C', '3D', 'TD', 'TS']));
    expect(canSplit(s)).toBe(true);
    s = split(s);
    // the right hand gets its card first (3D) and is played first
    expect(s.hands.map((h) => h.cards)).toEqual([['8S', 'TD'], ['8H', '3D']]);
    expect(s.chips).toBe(80);
    expect(s.active).toBe(1);
    s = hit(s); // right: 8+3+TS = 21, stands by itself, then the left hand
    expect(s.active).toBe(0);
    s = stand(s); // left: 18 vs dealer 16 -> dealer draws
    expect(s.phase).toBe('done');
    expect(s.hands.every((h) => h.fromSplit && h.outcome !== null)).toBe(true);
  });

  it('cards of the same value can be split (K and Q), but only once', () => {
    let s = deal(game(['KS', '9D', 'QH', '7C', 'KD', 'KC'], { bet: 10, chips: 1000 }));
    expect(canSplit(s)).toBe(true);
    s = split(s);
    expect(s.hands.map((h) => h.cards)).toEqual([['KS', 'KC'], ['QH', 'KD']]);
    expect(canSplit(s)).toBe(false); // K-K again, but no second split
    expect(split(s)).toBe(s);
  });

  it('split aces get one card each and the round goes on to the dealer', () => {
    const s = split(deal(game(['AS', '9D', 'AH', '7C', '5C', 'KD', 'TS'])));
    expect(s.hands.map((h) => h.cards)).toEqual([['AS', 'KD'], ['AH', '5C']]);
    expect(s.phase).toBe('done');
    expect(s.hands[0].outcome).toBe('win'); // 21 after a split is not a blackjack: paid 1:1
    expect(s.hands[0].payout).toBe(20);
  });

});

describe('side bets', () => {
  it('Perfect Pairs: mixed 6:1, colored 12:1, perfect 25:1', () => {
    expect(evalPairs('8S', '8H', 10)).toEqual({ name: 'MIXED PAIR', bet: 10, payout: 70 });
    expect(evalPairs('8S', '8C', 10)).toEqual({ name: 'COLORED PAIR', bet: 10, payout: 130 });
    expect(evalPairs('8S', '8S', 10)).toEqual({ name: 'PERFECT PAIR', bet: 10, payout: 260 });
    expect(evalPairs('8S', '9S', 10).payout).toBe(0);
  });

  it('21+3: flush, straight, trips, straight flush, suited trips', () => {
    const tt = (a: Card, b: Card, c: Card) => evalTwentyOnePlusThree(a, b, c, 10);
    expect(tt('2H', '9H', 'KH')).toMatchObject({ name: 'FLUSH', payout: 60 });
    expect(tt('4S', '5H', '6D')).toMatchObject({ name: 'STRAIGHT', payout: 110 });
    expect(tt('QS', 'KH', 'AD')).toMatchObject({ name: 'STRAIGHT', payout: 110 });
    expect(tt('AS', '2H', '3D')).toMatchObject({ name: 'STRAIGHT', payout: 110 });
    expect(tt('KS', 'AH', '2D').payout).toBe(0); // K-A-2 is not a straight
    expect(tt('7S', '7H', '7D')).toMatchObject({ name: 'THREE OF A KIND', payout: 310 });
    expect(tt('7S', '8S', '9S')).toMatchObject({ name: 'STRAIGHT FLUSH', payout: 410 });
    expect(tt('7S', '7S', '7S')).toMatchObject({ name: 'SUITED TRIPS', payout: 1010 });
  });

  it('are paid at the deal, whatever happens to the hand', () => {
    const s = deal(game(['8S', '8D', '8C', 'KC'], { pairsBet: 10, ttBet: 10 }));
    expect(s.pairs).toMatchObject({ name: 'COLORED PAIR', payout: 130 });
    expect(s.tt).toMatchObject({ name: 'THREE OF A KIND', payout: 310 });
    expect(s.chips).toBe(100 - 30 + 130 + 310);
  });
});

describe('chips', () => {
  it('when the chips are over, the game restarts with 100 and keeps the best score', () => {
    let s = stand(deal(game(['TS', 'TD', '7H', '9C'], { chips: 10, best: 450 })));
    expect(s.chips).toBe(0);
    expect(isBroke(s)).toBe(true);
    s = restart(s);
    expect(s).toMatchObject({ chips: 100, best: 450, phase: 'betting' });
  });

  it('the next round lowers the bet if there are not enough chips', () => {
    let s = nextRound(stand(deal(game(['TS', 'TD', '7H', '9C'], { chips: 100, bet: 90, pairsBet: 10 }))));
    expect(s.chips).toBe(0); // lost 90 + 10
    expect(isBroke(s)).toBe(true);
    s = nextRound(stand(deal(game(['TS', 'TD', '7H', '9C'], { chips: 200, bet: 150, pairsBet: 10 }))));
    expect(s.chips).toBe(40);
    expect(s.bet).toBe(40);
    expect(s.pairsBet).toBe(0);
  });
});
