import { createMockContext, describePluginContract } from '@widgety/plugin-sdk/testing';
import manifest from '../plugin.json';
import { adopt, type Pet } from './engine';
import plugin, { KEY } from './plugin';

describePluginContract({ plugin, manifest });

async function mount(saved?: Pet) {
  const root = document.createElement('div');
  document.body.append(root);
  const ctx = createMockContext({ pluginId: 'pixel-pet', data: saved ? { [KEY]: saved } : {} });
  await plugin.mount(root, ctx);
  const button = (label: string) => {
    const b = [...root.querySelectorAll<HTMLButtonElement>('button')].find((x) => x.textContent?.includes(label));
    if (!b) throw new Error(`No button ${label}`);
    return b;
  };
  const saved$ = async () => {
    await ctx.flush();
    return ctx.data.get(KEY) as Pet | null;
  };
  return { root, button, saved: saved$ };
}

beforeEach(() => vi.useFakeTimers({ now: new Date(2026, 11, 2, 12, 0) })); // daytime
afterEach(() => {
  plugin.unmount?.();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('Pixel Pet plugin', () => {
  it('first asks to choose a pet and a name', async () => {
    const { root, button, saved } = await mount();
    expect([...root.querySelectorAll('.choice .w-label')].map((e) => e.textContent)).toEqual(['FISH', 'BUNNY', 'CHICK']);
    button('BUNNY').click();
    root.querySelector<HTMLInputElement>('.adopt input')!.value = 'fluffy';
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(await saved()).toMatchObject({ species: 'bunny', name: 'FLUFFY' });
    expect(root.querySelector('.habitat.bunny .pet')).not.toBeNull();
  });

  it('shows the habitat of each pet', async () => {
    const fish = await mount(adopt('fish', 'blub', Date.now()));
    expect(fish.root.querySelectorAll('.habitat.fish .weed')).toHaveLength(3);
    plugin.unmount?.();
    const chick = await mount(adopt('chick', 'piyo', Date.now()));
    expect(chick.root.querySelector('.habitat.chick .nest')).not.toBeNull();
  });

  it('a neglected pet is hungry, sad and its home gets dirty', async () => {
    const pet = adopt('fish', 'blub', Date.now() - 8 * 3_600_000); // 8 hours ago: food 16, fun 32, clean 68
    const { root } = await mount(pet);
    expect(root.querySelector('.bubble-text')?.textContent).toBe('HUNGRY!');
    expect(root.querySelector('.pet')?.getAttribute('data-mood')).toBe('sad');
    expect(root.querySelectorAll('.dirt.show').length).toBeGreaterThan(0);
  });

  it('FEED, PLAY and CLEAN take care of it, with their animations', async () => {
    const { root, button, saved } = await mount(adopt('bunny', 'mochi', Date.now() - 10 * 3_600_000));
    const pet = root.querySelector('.pet');
    button('FEED').click();
    // the scene is not drawn again: the pet goes on moving from where it was
    expect(root.querySelector('.pet')).toBe(pet);
    expect(root.querySelector('.sprite')?.classList.contains('chomp')).toBe(true);
    expect(root.querySelectorAll('.food')).toHaveLength(3);
    button('PLAY').click();
    expect(root.querySelectorAll('.heart')).toHaveLength(3);
    button('CLEAN').click();
    expect(root.querySelector('.wash-wave')).not.toBeNull();
    expect(root.querySelectorAll('.dirt.show')).toHaveLength(0);
    expect(await saved()).toMatchObject({ love: 3, clean: 100 });
    expect(root.querySelector('.pet')).toBe(pet);
  });

  it('shows only the day of life at the top', async () => {
    const { root } = await mount(adopt('fish', 'blub', Date.now() - 30 * 3_600_000));
    expect(root.querySelector('.age')?.textContent).toBe('DAY 2');
  });

  it('the needs on screen go down with the time', async () => {
    const { root } = await mount(adopt('chick', 'piyo', Date.now()));
    const food = () => root.querySelectorAll('.bar')[0].querySelectorAll('i.on').length;
    expect(food()).toBe(8);
    vi.advanceTimersByTime(3 * 3_600_000); // 3 hours: -24 food
    expect(food()).toBe(6);
  });

  it('NEW asks for confirmation, then goes back to the choice', async () => {
    const { root, button, saved } = await mount(adopt('fish', 'blub', Date.now()));
    button('NEW').click();
    button('SURE?').click();
    expect(await saved()).toBeNull();
    expect(root.querySelector('.choices')).not.toBeNull();
  });
});
