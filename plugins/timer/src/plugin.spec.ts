import { createMockContext, describePluginContract } from '@widgety/plugin-sdk/testing';
import manifest from '../plugin.json';
import plugin, { KEY, formatTime, initialState, type TimerState } from './plugin';

// No real audio in the tests: the voice "says" a fixed phrase
const sound = vi.hoisted(() => ({
  prepare: vi.fn(),
  timeUp: vi.fn(async (_choice: string) => '時間だよ〜！おつかれさま♪'),
  test: vi.fn(async (_choice: string) => 'タイムアップ！よくがんばったね！'),
}));
vi.mock('./sound', () => ({
  TimerSound: class {
    unlock() {}
    close() {}
    prepare = sound.prepare;
    timeUp = sound.timeUp;
    test = sound.test;
  },
}));

describePluginContract({ plugin, manifest });

async function mount(saved?: TimerState) {
  const root = document.createElement('div');
  const ctx = createMockContext({ pluginId: 'timer', data: saved ? { [KEY]: saved } : {} });
  await plugin.mount(root, ctx);
  const button = (label: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.startsWith(label))!;
  const display = () => root.querySelector('.display')!.textContent;
  /** What the plugin saved, once its pending saves are done. */
  const saved$ = async () => {
    await ctx.flush();
    return ctx.data.get(KEY) as TimerState;
  };
  return { root, ctx, button, display, saved: saved$ };
}

beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-02T10:00:00Z') }));
afterEach(() => {
  plugin.unmount?.();
  vi.useRealTimers();
});

describe('Timer plugin', () => {
  it('offers the presets SHORT 5, MID 15 and LONG 30', async () => {
    const { root } = await mount();
    const labels = [...root.querySelectorAll('.presets button')].map((b) => b.textContent);
    expect(labels).toEqual(['SHORT 5', 'MID 15', 'LONG 30']);
  });

  it('switches to LONG 30', async () => {
    const { button, display } = await mount();
    button('LONG').click();
    expect(display()).toBe('30:00');
  });

  it('formats the time', () => {
    expect(formatTime(25 * 60)).toBe('25:00');
    expect(formatTime(61.2)).toBe('01:02');
    expect(formatTime(-3)).toBe('00:00');
    expect(formatTime(2 * 3600)).toBe('2:00:00');
    expect(formatTime(3600 + 5 * 60 + 9)).toBe('1:05:09');
  });

  it('starts on 15 minutes by default and counts down', async () => {
    const { button, display, saved } = await mount();
    expect(display()).toBe('15:00');
    button('START').click();
    expect((await saved()).endsAt).toBe(Date.now() + 15 * 60 * 1000);
    vi.advanceTimersByTime(60_000);
    expect(display()).toBe('14:00');
  });

  it('pauses and keeps the time left', async () => {
    const { button, display, saved } = await mount();
    button('START').click();
    vi.advanceTimersByTime(10_000);
    button('PAUSE').click();
    vi.advanceTimersByTime(60_000);
    expect(display()).toBe('14:50');
    expect(await saved()).toMatchObject({ endsAt: null, remaining: 890 });
  });

  it('finishes, blinks and counts the completed timers of today', async () => {
    const { button, root, saved } = await mount();
    button('SHORT').click();
    button('START').click();
    vi.advanceTimersByTime(5 * 60_000 + 500);
    expect(root.querySelector('.timer')!.classList.contains('finished')).toBe(true);
    expect(await saved()).toMatchObject({ finished: true, today: { count: 1 } });
    expect(root.textContent).toContain('DONE TODAY: 1');
  });

  it('plays the voice chosen in the selector, and saves the choice', async () => {
    const { root, button, saved } = await mount();
    const select = root.querySelector<HTMLSelectElement>('.voice select')!;
    expect([...select.options].map((o) => o.value)).toEqual(['random', 'time-up', 'great-job', 'break', 'beep']);
    expect(select.options[4].textContent).toBe('BEEP');
    expect(select.value).toBe('random');

    select.value = 'great-job';
    select.dispatchEvent(new Event('change'));
    expect((await saved()).voice).toBe('great-job');

    button('SHORT').click();
    button('START').click();
    expect(sound.prepare).toHaveBeenLastCalledWith('great-job');
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 500);
    expect(sound.timeUp).toHaveBeenLastCalledWith('great-job');
  });

  it('tests the chosen voice with the ▶ button', async () => {
    const { root } = await mount();
    root.querySelector<HTMLButtonElement>('.voice button')!.click();
    expect(sound.test).toHaveBeenCalledWith('random');
    expect(root.querySelector('.speech')).toBeNull(); // no text on screen, only the voice
  });

  it('accepts a custom length in hours and minutes (up to 23 h 59 min)', async () => {
    const { root, display } = await mount();
    const hours = root.querySelector<HTMLInputElement>('[aria-label="Custom hours"]')!;
    const minutes = root.querySelector<HTMLInputElement>('[aria-label="Custom minutes"]')!;
    const set = () => root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    hours.value = '0';
    minutes.value = '7';
    set();
    expect(display()).toBe('07:00');
    hours.value = '2';
    minutes.value = '0';
    set();
    expect(display()).toBe('2:00:00');
    expect(root.querySelector('.state')?.textContent).toBe('READY · 2 H');
    hours.value = '1';
    minutes.value = '75'; // refused: minutes go up to 59
    set();
    expect(display()).toBe('2:00:00');
    hours.value = '0';
    minutes.value = '0'; // refused: at least 1 minute
    set();
    expect(display()).toBe('2:00:00');
  });

  it('resumes a timer that kept running while the dashboard was closed', async () => {
    const state = { ...initialState(), endsAt: Date.now() + 90_000 };
    const { display } = await mount(state);
    expect(display()).toBe('01:30');
  });

  it('marks as finished a timer that ended while the dashboard was closed', async () => {
    const state = { ...initialState(), endsAt: Date.now() - 1000 };
    const { root } = await mount(state);
    expect(root.textContent).toContain("TIME'S UP!");
  });
});
