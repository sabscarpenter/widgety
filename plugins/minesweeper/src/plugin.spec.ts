import { createMockContext, describePluginContract } from '@widgety/plugin-sdk/testing';
import manifest from '../plugin.json';
import { newGame, type GameState } from './engine';
import plugin, { KEY } from './plugin';

describePluginContract({ plugin, manifest });

async function mount(saved?: GameState) {
  const root = document.createElement('div');
  document.body.append(root);
  const ctx = createMockContext({ pluginId: 'minesweeper', data: saved ? { [KEY]: saved } : {} });
  await plugin.mount(root, ctx);
  const cells = () => [...root.querySelectorAll<HTMLButtonElement>('.cell')];
  const saved$ = async () => {
    await ctx.flush();
    return ctx.data.get(KEY) as GameState;
  };
  return { root, cells, saved: saved$ };
}

/** Easy board with one mine in the last cell, already started. */
const oneMine = (): GameState => ({ ...newGame('easy'), mines: [63], mineCount: 1, phase: 'playing', startedAt: Date.now() });

afterEach(() => {
  plugin.unmount?.();
  document.body.replaceChildren();
});

describe('Minesweeper plugin', () => {
  it('shows an 8x8 board, 10 mines left and the time at 000', async () => {
    const { root, cells } = await mount();
    expect(cells()).toHaveLength(64);
    expect(root.querySelector('[aria-label="Mines left"]')?.textContent).toBe('010');
    expect(root.querySelector('[aria-label="Time"]')?.textContent).toBe('000');
  });

  it('the first click opens a safe area and starts the game', async () => {
    const { cells, saved } = await mount();
    cells()[27].click();
    const s = await saved();
    expect(s.phase === 'playing' || s.phase === 'won').toBe(true);
    expect(s.open[27]).toBe(1);
  });

  it('right click puts a flag (there is no FLAG button)', async () => {
    const { root, cells } = await mount(oneMine());
    cells()[63].dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(cells()[63].classList.contains('flag')).toBe(true);
    expect(root.querySelector('[aria-label="Mines left"]')?.textContent).toBe('000');
    expect(root.textContent).not.toContain('FLAG');
  });

  it('wins when every safe cell is open and saves the best time', async () => {
    const { root, cells, saved } = await mount(oneMine());
    cells()[0].click();
    expect(root.querySelector('.result')?.textContent).toContain('CLEARED IN');
    expect(root.querySelector('.face')?.textContent).toBe('B)');
    expect((await saved()).best.easy).not.toBeNull();
  });

  it('shows the mines when one is opened', async () => {
    const { root, cells } = await mount(oneMine());
    cells()[63].click();
    expect(root.querySelector('.cell.exploded')).not.toBeNull();
    expect(root.querySelector('.result')?.textContent).toBe('BOOM! TRY AGAIN');
  });

  it('the face starts a new game on the same level', async () => {
    const { root, cells, saved } = await mount(oneMine());
    cells()[63].click(); // boom
    root.querySelector<HTMLButtonElement>('.face')!.click();
    expect(await saved()).toMatchObject({ phase: 'ready', level: 'easy', mines: [] });
  });

  it('changes level', async () => {
    const { root, cells } = await mount();
    [...root.querySelectorAll<HTMLButtonElement>('.levels button')].find((b) => b.textContent === 'HARD')!.click();
    expect(cells()).toHaveLength(130); // 13 x 10, wider than tall
    expect(root.querySelector('[aria-label="Mines left"]')?.textContent).toBe('026');
  });
});
