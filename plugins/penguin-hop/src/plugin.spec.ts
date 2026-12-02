import { createMockContext, describePluginContract } from '@widgety/plugin-sdk/testing';
import manifest from '../plugin.json';
import { newGame, type GameState } from './engine';
import plugin, { KEY } from './plugin';

describePluginContract({ plugin, manifest });

async function mount(saved?: GameState) {
  const root = document.createElement('div');
  document.body.append(root);
  const ctx = createMockContext({ pluginId: 'penguin-hop', data: saved ? { [KEY]: saved } : {} });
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
  vi.restoreAllMocks();
});

describe('Penguin Hop plugin', () => {
  it('shows the shore, 8 floes with their multipliers and the penguin', async () => {
    const { root } = await mount();
    expect(root.querySelectorAll('.col')).toHaveLength(9);
    expect([...root.querySelectorAll('.mult')].map((m) => m.textContent).slice(0, 3)).toEqual(['GO', '1.28', '1.70']);
    expect(root.querySelector('.penguin svg')).not.toBeNull();
  });

  it('changes level: the multipliers change too', async () => {
    const { root, button } = await mount();
    button('HARD').click();
    expect(root.querySelectorAll('.mult')[8].textContent).toBe('114');
  });

  it('hops, then cashes out the bet times the multiplier', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0); // every hop is safe
    const { root, button, saved } = await mount({ ...newGame(), bet: 50 });
    button('START').click();
    expect(button('CASH OUT').disabled).toBe(true);
    button('HOP').click();
    button('HOP').click();
    expect(root.querySelector('.penguin')?.classList.contains('hop')).toBe(true);
    expect(root.querySelector('.message')?.textContent).toBe('x1.70 · CASH 85');
    button('CASH OUT').click();
    expect(root.querySelector('.message')?.textContent).toBe('CASHED +35');
    expect((await saved()).chips).toBe(135);
  });

  it('a broken floe: the penguin sinks and the bet is lost', async () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const { root, button, saved } = await mount({ ...newGame(), bet: 50 });
    button('START').click();
    button('HOP').click();
    expect(root.querySelector('.penguin')?.classList.contains('sink')).toBe(true);
    expect(root.querySelector('.col.broken')).not.toBeNull();
    expect(root.querySelector('.message')?.textContent).toBe('SPLASH! -50');
    expect((await saved()).chips).toBe(50);
    button('AGAIN').click();
    expect(root.querySelector('.message')?.textContent).toContain('MEDIUM');
  });

  it('ALL IN bets all the chips', async () => {
    const { button, saved } = await mount({ ...newGame(), chips: 735 });
    button('ALL IN').click();
    expect((await saved()).bet).toBe(730);
  });
});
