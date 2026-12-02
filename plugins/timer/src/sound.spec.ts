import { TimerSound } from './sound';

/** Minimal fake Web Audio API: records which sources start and stop. */
class FakeSource {
  static all: FakeSource[] = [];
  buffer: unknown = null;
  started = false;
  stopped = false;
  onended: (() => void) | null = null;
  frequency = { value: 0 };
  type = '';
  constructor() {
    FakeSource.all.push(this);
  }
  connect() {
    return { connect: () => {} };
  }
  start() {
    this.started = true;
  }
  stop() {
    this.stopped = true;
  }
}

class FakeAudioContext {
  currentTime = 0;
  destination = {};
  resume = async () => {};
  close = async () => {};
  createBufferSource = () => new FakeSource();
  createOscillator = () => new FakeSource();
  createGain = () => ({ gain: { value: 0 }, connect: () => ({}) });
  decodeAudioData = async () => ({ duration: 2 });
}

beforeEach(() => {
  FakeSource.all = [];
  vi.stubGlobal('AudioContext', FakeAudioContext);
});
afterEach(() => vi.unstubAllGlobals());

describe('TimerSound', () => {
  it('plays the chosen phrase', async () => {
    const sound = new TimerSound();
    await expect(sound.test('great-job')).resolves.toBe('タイムアップ！よくがんばったね！');
    expect(FakeSource.all.filter((s) => s.started)).toHaveLength(1);
  });

  it('stops the phrase that is playing when a new one starts', async () => {
    const sound = new TimerSound();
    await sound.test('time-up');
    const first = FakeSource.all.find((s) => s.started)!;
    await sound.test('break');
    expect(first.stopped).toBe(true);
    expect(FakeSource.all.filter((s) => s.started && !s.stopped)).toHaveLength(1);
  });

  it('starts only the last one when two are asked very quickly', async () => {
    const sound = new TimerSound();
    const a = sound.test('time-up');
    const b = sound.test('break');
    await expect(a).resolves.toBeNull();
    await expect(b).resolves.toContain('休憩');
    expect(FakeSource.all.filter((s) => s.started)).toHaveLength(1);
  });

  it('only beeps when the choice is "beep"', async () => {
    const sound = new TimerSound();
    await expect(sound.test('beep')).resolves.toBeNull();
    expect(FakeSource.all.filter((s) => s.started)).toHaveLength(3); // three beeps
  });
});
