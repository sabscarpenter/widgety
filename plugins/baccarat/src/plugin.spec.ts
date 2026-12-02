import { createMockContext, describePluginContract } from '@widgety/plugin-sdk/testing';
import manifest from '../plugin.json';
import { newGame, newShoe, type Bets, type Card, type GameState } from './engine';
import plugin, { KEY } from './plugin';

describePluginContract({ plugin, manifest });

const bets = (b: Partial<Bets>): Bets => ({ playerPair: 0, player: 0, tie: 0, banker: 0, bankerPair: 0, ...b });

/** Saved game whose shoe starts with the given cards (P1, B1, P2, B2, third cards). */
function savedGame(cards: Card[], changes: Partial<GameState> = {}): GameState {
  return { ...newGame(), shoe: [...cards, ...newShoe()], ...changes };
}

async function mount(saved?: GameState) {
  const root = document.createElement('div');
  document.body.append(root);
  const ctx = createMockContext({ pluginId: 'baccarat', data: saved ? { [KEY]: saved } : {} });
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
  return { root, button, saved: saved$ };
}

afterEach(() => {
  plugin.unmount?.();
  document.body.replaceChildren();
});

describe('Baccarat plugin', () => {
  it('starts with 100 chips and an empty table with the five spots', async () => {
    const { root, button } = await mount();
    expect(root.querySelector('.chips')?.textContent).toBe('100');
    expect([...root.querySelectorAll('.spot-label')].map((e) => e.textContent)).toEqual(['P.PAIR', 'PLAYER', 'TIE', 'BANKER', 'B.PAIR']);
    expect(root.querySelectorAll('.spot .chip')).toHaveLength(0);
    expect(button('DEAL').disabled).toBe(true);
  });

  it('selects a spot on the table and changes its bet', async () => {
    const { root, saved } = await mount();
    root.querySelector<HTMLButtonElement>('.spot.tie')!.click();
    expect(root.querySelector('.bet-now')?.textContent).toContain('TIE');
    root.querySelector<HTMLButtonElement>('[aria-label="Raise TIE"]')!.click();
    expect((await saved()).bets.tie).toBe(10);
    expect(root.querySelector('.spot.tie .chip.drop')).not.toBeNull();
  });

  it('ALL IN puts all the chips on the selected spot', async () => {
    const { root, button, saved } = await mount(savedGame([], { chips: 640, bets: bets({ player: 10 }) }));
    root.querySelector<HTMLButtonElement>('.spot.banker')!.click();
    button('ALL IN').click();
    expect((await saved()).bets).toMatchObject({ player: 10, banker: 630 });
  });

  it('deals the hand and shows who won', async () => {
    const { root, button, saved } = await mount(savedGame(['9S', '2H', 'KD', '3C'], { bets: bets({ player: 20 }) }));
    button('DEAL').click();
    expect(root.querySelectorAll('.side.player .card')).toHaveLength(2);
    expect(root.querySelector('.message')?.textContent).toBe('PLAYER WINS 9-5 · +20');
    expect(root.querySelector('.side.player')?.classList.contains('won')).toBe(true);
    expect(root.querySelector('.road .bead.P')).not.toBeNull();
    expect((await saved()).chips).toBe(120);
    button('NEW HAND').click();
    expect(root.querySelector('.message')?.textContent).toBe('PLACE YOUR BETS');
  });

  it('the lost bets are taken from the table', async () => {
    const { root, button } = await mount(savedGame(['2S', '9H', '3D', 'KC'], { bets: bets({ player: 20, tie: 10 }) }));
    button('DEAL').click();
    expect(root.querySelector('.spot.player .stack')?.classList.contains('taken')).toBe(true);
    expect(root.querySelector('.spot.tie .stack')?.classList.contains('taken')).toBe(true);
  });

  it('NEW GAME asks for confirmation; RESTART when the chips are over', async () => {
    const { button, saved } = await mount(savedGame(['2S', '9H', '3D', 'KC'], { chips: 10, best: 333, bets: bets({ player: 10 }) }));
    button('DEAL').click();
    button('RESTART').click();
    expect(await saved()).toMatchObject({ chips: 100, best: 333 });
    button('NEW GAME').click();
    button('SURE?').click();
    expect((await saved()).chips).toBe(100);
  });
});
