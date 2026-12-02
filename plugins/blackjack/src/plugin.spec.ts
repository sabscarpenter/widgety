import { createMockContext, describePluginContract } from '@widgety/plugin-sdk/testing';
import manifest from '../plugin.json';
import { newGame, newShoe, type Card, type GameState } from './engine';
import plugin, { KEY } from './plugin';

describePluginContract({ plugin, manifest });

/** Saved game whose shoe starts with the given cards (player, dealer up, player, dealer hole...). */
function savedGame(cards: Card[], changes: Partial<GameState> = {}): GameState {
  return { ...newGame(), shoe: [...cards, ...newShoe()], ...changes };
}

async function mount(saved?: GameState) {
  const root = document.createElement('div');
  document.body.append(root);
  const ctx = createMockContext({ pluginId: 'blackjack', data: saved ? { [KEY]: saved } : {} });
  await plugin.mount(root, ctx);
  const button = (label: string) => {
    const b = [...root.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.startsWith(label));
    if (!b) throw new Error(`No button ${label}`);
    return b;
  };
  const saved$ = async () => {
    await ctx.flush();
    return ctx.data.get(KEY) as GameState;
  };
  return { root, ctx, button, saved: saved$ };
}

afterEach(() => {
  plugin.unmount?.();
  document.body.replaceChildren();
});

describe('Blackjack plugin', () => {
  it('starts with 100 chips and a 10 bet', async () => {
    const { root } = await mount();
    expect(root.querySelector('.chips')?.textContent).toBe('100');
    expect(root.querySelector('.message')?.textContent).toBe('PLACE YOUR BET');
    expect(root.querySelector('.amount')?.textContent).toBe('10');
  });

  it('raises the bet in steps and never above the chips', async () => {
    const { root } = await mount(savedGame([], { chips: 120 }));
    const plus = root.querySelector<HTMLButtonElement>('[aria-label="Raise BET"]')!;
    for (let i = 0; i < 20; i++) root.querySelector<HTMLButtonElement>('[aria-label="Raise BET"]')!.click();
    expect(root.querySelector('.amount')?.textContent).toBe('100');
    expect(plus).toBeDefined();
  });

  it('deals, hides the dealer hole card and lets the player hit and stand', async () => {
    const { root, button, saved } = await mount(savedGame(['TS', '6D', '6H', 'TC', '3D', '5S']));
    button('DEAL').click();
    expect(root.querySelectorAll('.dealer .card')).toHaveLength(2);
    expect(root.querySelectorAll('.dealer .card.back')).toHaveLength(1);
    expect(root.querySelector('.message')?.textContent).toBe('YOUR MOVE');
    button('HIT').click(); // 19
    button('STAND').click(); // dealer 16 -> draws 5 -> 21
    expect(root.querySelector('.message')?.textContent).toBe('YOU LOSE -10');
    expect(root.querySelector('.dealer .card.back')).toBeNull();
    expect((await saved()).chips).toBe(90);
  });

  it('shows the side bets and pays them', async () => {
    const { root, button } = await mount(savedGame(['8S', '8D', '8C', 'KC'], { pairsBet: 10, ttBet: 10 }));
    button('DEAL').click();
    expect(root.querySelector('.sides')?.textContent).toContain('COLORED PAIR +120');
    expect(root.querySelector('.sides')?.textContent).toContain('THREE OF A KIND +300');
  });

  it('keeps the best score and restarts when the chips are over', async () => {
    const { root, button, saved } = await mount(savedGame(['TS', 'TD', '7H', '9C'], { chips: 10, best: 900 }));
    button('DEAL').click();
    button('STAND').click();
    expect(root.querySelector('.message')?.textContent).toBe('OUT OF CHIPS');
    button('RESTART').click();
    expect(await saved()).toMatchObject({ chips: 100, best: 900, phase: 'betting' });
    expect(root.querySelector('.best')?.textContent).toBe('BEST 900');
  });

  it('puts HIT and STAND left of the cards, DOUBLE and SPLIT on the right (no SURRENDER)', async () => {
    const { root, button } = await mount(savedGame(['8S', '6D', '8H', 'TC']));
    button('DEAL').click();
    const labels = (side: string) => [...root.querySelectorAll(`.player .side.${side} button`)].map((b) => b.textContent);
    expect(labels('left')).toEqual(['HIT', 'STAND']);
    expect(labels('right')).toEqual(['DOUBLE', 'SPLIT']);
    expect(root.textContent).not.toContain('SURRENDER');
    button('SPLIT').click();
    expect(root.querySelectorAll('.hands .hand')).toHaveLength(2);
    expect(button('SPLIT').disabled).toBe(true); // only one split
  });

  it('NEW GAME asks for confirmation, then starts over with 100 chips', async () => {
    const { root, button, saved } = await mount(savedGame([], { chips: 640, best: 900 }));
    button('NEW GAME').click();
    expect(root.querySelector('.chips')?.textContent).toBe('640'); // not yet
    button('SURE?').click();
    expect(await saved()).toMatchObject({ chips: 100, best: 900 });
  });

  it('puts the chips of each bet on the table; raising a bet drops new chips', async () => {
    const { root } = await mount(savedGame([], { chips: 1000, bet: 70 }));
    const chips = (spot: number) => [...root.querySelectorAll(`.spots .spot:nth-child(${spot}) .chip`)];
    expect(chips(2).map((c) => c.className)).toEqual(['chip c50', 'chip c10', 'chip c10']); // 70 = 50 + 10 + 10
    root.querySelector<HTMLButtonElement>('[aria-label="Raise BET"]')!.click(); // 80
    expect(chips(2).filter((c) => c.classList.contains('drop'))).toHaveLength(1);
    root.querySelector<HTMLButtonElement>('[aria-label="Raise PAIRS"]')!.click();
    expect(chips(1)).toHaveLength(1);
  });

  it('the dealer pays a winning bet with new chips, and takes a losing one', async () => {
    const { root, button } = await mount(savedGame(['TS', '6D', '9H', 'TC', '5S']));
    button('DEAL').click();
    button('STAND').click(); // 19 vs 16+5 = 21
    expect(root.querySelector('.hand .stack')?.classList.contains('taken')).toBe(true);
    button('NEW HAND').click();
    const win = await mount(savedGame(['TS', '6D', '9H', 'TC', 'KS']));
    win.button('DEAL').click();
    win.button('STAND').click(); // dealer busts
    expect(win.root.querySelector('.hand .stack.paid .chip.drop')).not.toBeNull();
  });

  it('shows the rules', async () => {
    const { root } = await mount();
    root.querySelector<HTMLButtonElement>('[aria-label="Rules"]')!.click();
    expect(root.querySelector('.rules')?.textContent).toContain('BLACKJACK PAYS 3:2');
    expect(root.querySelector('.rules')?.textContent).toContain('PERFECT PAIR 25:1');
  });
});
