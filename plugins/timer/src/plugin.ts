import { definePlugin, h, type PluginContext } from '@widgety/plugin-sdk';
import { TimerSound } from './sound';
import styles from './style.css?inline';
import { PHRASES, VOICE_CREDIT, type VoiceChoice } from './voices/phrases';

const NOT_SAVED = '! NOT SAVED';

export type TimerState = {
  /** Id of the selected preset, or "custom". */
  preset: string;
  /** Length of the timer, in seconds. */
  duration: number;
  /** Seconds left, while the timer is not running. */
  remaining: number;
  /** When the timer ends (epoch ms) while it is running, otherwise null. */
  endsAt: number | null;
  finished: boolean;
  /** Timers completed today. */
  today: { date: string; count: number };
  /** What happens when time is up: a phrase, a random phrase, or only the beep. */
  voice: VoiceChoice;
};

export const KEY = 'state';
export const PRESETS = [
  { id: 'short', label: 'SHORT 5', minutes: 5 },
  { id: 'medium', label: 'MID 15', minutes: 15 },
  { id: 'long', label: 'LONG 30', minutes: 30 },
] as const;
/** Preset selected the first time the timer is opened (15 minutes). */
const DEFAULT_PRESET = PRESETS[1];
const MAX_MINUTES = 180;
const SEGMENTS = 20;

const todayString = () => new Date().toISOString().slice(0, 10);

export function initialState(): TimerState {
  const duration = DEFAULT_PRESET.minutes * 60;
  return { preset: DEFAULT_PRESET.id, duration, remaining: duration, endsAt: null, finished: false, today: { date: todayString(), count: 0 }, voice: 'random' };
}

/** Reads the saved state; anything missing or wrong falls back to the defaults. */
function readState(value: unknown): TimerState {
  const base = initialState();
  if (typeof value !== 'object' || value === null) return base;
  const v = value as Partial<TimerState>;
  const duration = Number.isInteger(v.duration) && v.duration! > 0 && v.duration! <= MAX_MINUTES * 60 ? v.duration! : base.duration;
  return {
    preset: typeof v.preset === 'string' ? v.preset : base.preset,
    duration,
    remaining: typeof v.remaining === 'number' && v.remaining >= 0 && v.remaining <= duration ? v.remaining : duration,
    endsAt: typeof v.endsAt === 'number' ? v.endsAt : null,
    finished: v.finished === true,
    today:
      v.today && v.today.date === base.today.date && Number.isInteger(v.today.count) ? v.today : base.today,
    voice: isVoiceChoice(v.voice) ? v.voice : base.voice,
  };
}

function isVoiceChoice(value: unknown): value is VoiceChoice {
  return value === 'random' || value === 'beep' || PHRASES.some((p) => p.id === value);
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

class TimerApp {
  private state = initialState();
  private interval: ReturnType<typeof setInterval> | undefined;
  private readonly sound = new TimerSound((reason) => this.setStatus(`! VOICE: ${reason}`.slice(0, 60)));

  private readonly display = h('div', { class: 'display', role: 'timer', 'aria-live': 'off' });
  private readonly label = h('div', { class: 'w-label state' });
  private readonly progress = h('div', { class: 'progress', 'aria-hidden': 'true' });
  private readonly presets = h('div', { class: 'presets', role: 'group', 'aria-label': 'Presets' });
  private readonly startButton = h('button', { class: 'w-btn primary', type: 'button', onclick: () => this.startPause() });
  private readonly resetButton = h('button', { class: 'w-btn', type: 'button', onclick: () => this.reset() }, 'RESET');
  private readonly minutes = h('input', {
    class: 'w-input',
    type: 'number',
    min: '1',
    max: String(MAX_MINUTES),
    value: '10',
    'aria-label': 'Custom minutes',
  });
  /** Voice selector: random, one of the phrases, or only the beep. */
  private readonly voiceSelect = h(
    'select',
    { class: 'w-input', 'aria-label': 'Voice when time is up', title: `Voice: ${VOICE_CREDIT}`, onchange: () => this.chooseVoice(this.voiceSelect.value) },
    h('option', { value: 'random' }, 'RANDOM'),
    ...[...new Set(PHRASES.map((p) => p.group))].map((group) =>
      h('optgroup', { label: group }, ...PHRASES.filter((p) => p.group === group).map((p) => h('option', { value: p.id }, p.label))),
    ),
    h('option', { value: 'beep' }, 'BEEP'),
  );
  private readonly todayCount = h('span', { class: 'w-label' });
  private readonly status = h('p', { class: 'w-status', role: 'status' });
  private readonly box = h('div', { class: 'timer' });

  constructor(root: HTMLElement, private readonly ctx: PluginContext) {
    const custom = h(
      'form',
      {
        class: 'custom',
        onsubmit: (e: Event) => {
          e.preventDefault();
          this.setCustom(Number(this.minutes.value));
        },
      },
      this.minutes,
      h('span', { class: 'w-label' }, 'MIN'),
      h('button', { class: 'w-btn', type: 'submit' }, 'SET'),
    );
    for (let i = 0; i < SEGMENTS; i++) this.progress.append(h('span'));
    this.box.append(
      this.presets,
      this.display,
      this.label,
      this.progress,
      h('div', { class: 'controls' }, this.startButton, this.resetButton),
      custom,
      h(
        'div',
        { class: 'voice' },
        h('span', { class: 'w-label' }, 'VOICE'),
        this.voiceSelect,
        h('button', { class: 'w-btn icon', type: 'button', title: 'Test the voice', 'aria-label': 'Test the voice', onclick: () => this.testVoice() }, '▶'),
      ),
      h('div', { class: 'footer' }, this.todayCount, this.status),
    );
    root.replaceChildren(this.box);
    this.render();
  }

  async load(): Promise<void> {
    try {
      this.state = readState(await this.ctx.storage.get(KEY));
    } catch {
      this.setStatus('! OFFLINE');
    }
    // The timer kept running while the dashboard was closed
    if (this.state.endsAt !== null) {
      if (this.state.endsAt <= Date.now()) this.finish(false);
      else {
        this.tick();
        // no click yet in this page: the sound can start only after one
        this.box.addEventListener(
          'pointerdown',
          () => {
            this.sound.unlock();
            this.sound.prepare(this.state.voice);
          },
          { once: true },
        );
      }
    }
    this.render();
  }

  destroy(): void {
    this.stopTicking();
    this.sound.close();
  }

  private get running(): boolean {
    return this.state.endsAt !== null;
  }

  private secondsLeft(): number {
    return this.state.endsAt !== null ? Math.max(0, (this.state.endsAt - Date.now()) / 1000) : this.state.remaining;
  }

  private startPause(): void {
    if (this.running) {
      this.state = { ...this.state, remaining: this.secondsLeft(), endsAt: null };
      this.stopTicking();
    } else {
      this.sound.unlock(); // inside the click: browsers allow sound only after a user gesture
      this.sound.prepare(this.state.voice); // picks the phrase now and loads it in advance
      const remaining = this.state.finished || this.state.remaining <= 0 ? this.state.duration : this.state.remaining;
      this.state = { ...this.state, finished: false, remaining, endsAt: Date.now() + remaining * 1000 };
      this.tick();
    }
    this.changed();
  }

  private reset(): void {
    this.stopTicking();
    this.state = { ...this.state, remaining: this.state.duration, endsAt: null, finished: false };
    this.changed();
  }

  private choose(preset: string, minutes: number): void {
    this.stopTicking();
    const duration = minutes * 60;
    this.state = { ...this.state, preset, duration, remaining: duration, endsAt: null, finished: false };
    this.changed();
  }

  private setCustom(minutes: number): void {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) {
      this.setStatus(`! 1-${MAX_MINUTES} MIN`);
      return;
    }
    this.choose('custom', minutes);
  }

  private tick(): void {
    this.stopTicking();
    this.interval = setInterval(() => {
      if (this.secondsLeft() <= 0) this.finish(true);
      else this.renderTime();
    }, 250);
  }

  private stopTicking(): void {
    clearInterval(this.interval);
    this.interval = undefined;
  }

  private finish(withSound: boolean): void {
    this.stopTicking();
    const today = this.state.today.date === todayString() ? this.state.today : { date: todayString(), count: 0 };
    this.state = { ...this.state, remaining: 0, endsAt: null, finished: true, today: { ...today, count: today.count + 1 } };
    this.changed();
    if (withSound) void this.sound.timeUp(this.state.voice);
  }

  private chooseVoice(value: string): void {
    if (!isVoiceChoice(value)) return;
    this.state = { ...this.state, voice: value };
    if (this.running) this.sound.prepare(value);
    this.changed();
  }

  /** ▶ button: plays the chosen phrase (or a random one) now. */
  private testVoice(): void {
    void this.sound.test(this.state.voice);
  }

  private changed(): void {
    this.render();
    this.ctx.storage.set(KEY, this.state).then(
      () => this.saved(),
      () => this.setStatus(NOT_SAVED),
    );
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
  }

  /** A save went well: removes a previous "not saved" error, but keeps other messages. */
  private saved(): void {
    if (this.status.textContent === NOT_SAVED) this.setStatus('');
  }

  // ---------- view ----------

  private render(): void {
    this.presets.replaceChildren(
      ...PRESETS.map((p) =>
        h(
          'button',
          {
            class: `w-btn${p.id === this.state.preset ? ' active' : ''}`,
            type: 'button',
            'aria-pressed': String(p.id === this.state.preset),
            onclick: () => this.choose(p.id, p.minutes),
          },
          p.label,
        ),
      ),
    );
    this.startButton.textContent = this.running ? 'PAUSE' : this.state.finished ? 'AGAIN' : 'START';
    this.voiceSelect.value = this.state.voice;
    this.box.classList.toggle('finished', this.state.finished);
    this.box.classList.toggle('running', this.running);

    this.label.textContent = this.state.finished
      ? "TIME'S UP!"
      : this.running
        ? 'RUNNING...'
        : this.state.remaining < this.state.duration
          ? 'PAUSED'
          : `READY · ${this.state.duration / 60} MIN`;
    this.todayCount.textContent = `DONE TODAY: ${this.state.today.count}`;
    this.renderTime();
  }

  private renderTime(): void {
    const left = this.secondsLeft();
    this.display.textContent = formatTime(left);
    const done = Math.round((1 - left / this.state.duration) * SEGMENTS);
    [...this.progress.children].forEach((segment, i) => segment.classList.toggle('on', i < done));
  }
}

let app: TimerApp | undefined;

export default definePlugin({
  styles,
  async mount(root, ctx) {
    app?.destroy();
    app = new TimerApp(root, ctx);
    await app.load();
  },
  unmount() {
    app?.destroy();
    app = undefined;
  },
});
