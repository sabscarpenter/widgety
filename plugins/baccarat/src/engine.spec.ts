import {
  BET_STEPS,
  allIn,
  bankerDraws,
  canDeal,
  cardPoints,
  changeBet,
  clearBets,
  deal,
  isBroke,
  net,
  newGame,
  newShoe,
  nextRound,
  restart,
  score,
  stepBet,
  type Bets,
  type Card,
  type GameState,
} from './engine';

const bets = (b: Partial<Bets>): Bets => ({ playerPair: 0, player: 0, tie: 0, banker: 0, bankerPair: 0, ...b });

/** Game whose shoe starts with the given cards, in dealing order: P1, B1, P2, B2, then third cards. */
function game(cards: Card[], changes: Partial<GameState> = {}): GameState {
  let seed = 7;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return { ...newGame(rng), shoe: [...cards, ...newShoe(rng)], ...changes };
}

describe('points', () => {
  it('ace 1, faces and tens 0, only the last digit counts', () => {
    expect(cardPoints('AS')).toBe(1);
    expect(cardPoints('KD')).toBe(0);
    expect(cardPoints('TC')).toBe(0);
    expect(score(['7S', '8H'])).toBe(5);
    expect(score(['9S', 'KH'])).toBe(9);
  });

  it('third-card rule of the Banker', () => {
    expect(bankerDraws(2, '8S')).toBe(true);
    expect(bankerDraws(3, '8S')).toBe(false);
    expect(bankerDraws(3, '9S')).toBe(true);
    expect(bankerDraws(4, '2S')).toBe(true);
    expect(bankerDraws(4, 'AS')).toBe(false);
    expect(bankerDraws(5, '4S')).toBe(true);
    expect(bankerDraws(5, '3S')).toBe(false);
    expect(bankerDraws(6, '7S')).toBe(true);
    expect(bankerDraws(6, '5S')).toBe(false);
    expect(bankerDraws(7, '7S')).toBe(false);
  });
});

describe('hand', () => {
  it('a natural ends the hand at once', () => {
    const s = deal(game(['9S', '2H', 'KD', '3C'], { bets: bets({ player: 10 }) }));
    expect(s.player).toEqual(['9S', 'KD']);
    expect(s.banker).toEqual(['2H', '3C']);
    expect(s.winner).toBe('player');
    expect(s.chips).toBe(110);
  });

  it('Player stands on 6-7; then the Banker draws on 0-5', () => {
    const s = deal(game(['6S', '2H', 'KD', '3C', '4D'], { bets: bets({ banker: 10 }) }));
    expect(s.player).toHaveLength(2);
    expect(s.banker).toEqual(['2H', '3C', '4D']); // 5 -> draws -> 9
    expect(s.winner).toBe('banker');
    expect(s.chips).toBe(110);
  });

  it('Player draws on 0-5, the Banker follows the third-card rule', () => {
    // Player 2+3 = 5 draws 8 -> 3. Banker 3 with Player's third card 8: stands
    const s = deal(game(['2S', '2H', '3D', 'AC', '8D', '9S'], { bets: bets({ player: 10 }) }));
    expect(s.player).toEqual(['2S', '3D', '8D']);
    expect(s.banker).toEqual(['2H', 'AC']);
    expect(s.winner).toBe('tie'); // 3 - 3
  });

  it('Banker winning with 6 pays 1:2 (no commission)', () => {
    const s = deal(game(['TS', '3H', '5D', '3C', 'KD'], { bets: bets({ banker: 20 }) }));
    // Player 5 draws K -> 5. Banker 6 with Player's third card 0: stands. 6 > 5
    expect(score(s.banker)).toBe(6);
    expect(s.winner).toBe('banker');
    expect(s.payouts.banker).toBe(30);
    expect(s.chips).toBe(110);
  });

  it('a tie pays 8:1 and gives back the Player and Banker bets', () => {
    const s = deal(game(['7S', '7H', 'KD', 'QC'], { bets: bets({ player: 10, banker: 20, tie: 10 }) }));
    expect(s.winner).toBe('tie');
    expect(s.payouts).toMatchObject({ player: 10, banker: 20, tie: 90 });
    expect(net(s)).toBe(80);
  });

  it('pairs on the first two cards pay 11:1', () => {
    const s = deal(game(['8S', '4H', '8D', '4C', '3S'], { bets: bets({ player: 10, playerPair: 10, bankerPair: 10 }) }));
    expect(s.payouts.playerPair).toBe(120);
    expect(s.payouts.bankerPair).toBe(120);
  });

  it('keeps the last winners for the history', () => {
    let s = deal(game(['9S', '2H', 'KD', '3C'], { bets: bets({ player: 10 }) }));
    s = deal(nextRound(s));
    expect(s.history).toHaveLength(2);
    expect(s.history[0]).toBe('P');
  });
});

describe('bets', () => {
  it('step by step, never above the chips, and only with at least 10 on the table', () => {
    let s = game([], { bets: bets({}) });
    expect(canDeal(s)).toBe(false);
    s = changeBet(s, 'tie', 1);
    expect(s.bets.tie).toBe(10);
    expect(canDeal(s)).toBe(true);
    for (let i = 0; i < 30; i++) s = changeBet(s, 'player', 1);
    expect(s.bets.player).toBe(90); // 100 chips - 10 on tie
    expect(BET_STEPS.slice(0, 3)).toEqual([0, 10, 20]);
    expect(stepBet(1210, -1, 5000)).toBe(1000);
  });

  it('ALL IN puts all the chips left on one spot; CLEAR removes the bets', () => {
    let s = allIn(game([], { chips: 1235, bets: bets({ tie: 20 }) }), 'banker');
    expect(s.bets.banker).toBe(1210);
    s = clearBets(s);
    expect(s.bets).toEqual(bets({}));
  });

  it('the next hand keeps the bets, or only the main one lowered when chips are few', () => {
    let s = nextRound(deal(game(['9S', '2H', 'KD', '3C'], { chips: 100, bets: bets({ player: 50, tie: 10 }) })));
    expect(s.bets).toEqual(bets({ player: 50, tie: 10 }));
    s = nextRound(deal(game(['2S', '9H', '3D', 'KC'], { chips: 100, bets: bets({ player: 70, tie: 10 }) })));
    expect(s.chips).toBe(20);
    expect(s.bets).toEqual(bets({ player: 20 }));
  });

  it('restarts with 100 chips when they are over, keeping the best score', () => {
    const s = deal(game(['2S', '9H', '3D', 'KC'], { chips: 10, best: 777, bets: bets({ player: 10 }) }));
    expect(isBroke(s)).toBe(true);
    expect(restart(s)).toMatchObject({ chips: 100, best: 777 });
  });
});
