import { PHRASES, type Phrase, type VoiceChoice } from './voices/phrases';

/**
 * Sound of the timer: when time is up a voice says a phrase (voices/phrases.ts), or just
 * three beeps. If a voice cannot be played, the beep is used.
 *
 * Everything goes through the Web Audio API: the AudioContext is started inside a click
 * (browsers allow sound only after a user gesture) and can then play at any time.
 * The clips are decoded from the bundle itself: the plugin page cannot download anything
 * with fetch (its CSP blocks it), and it does not need to.
 */
/** One file per clip in the build (e.g. misa.js): only the clips that are used are downloaded. */
// ?inline: the clip is a data URL inside its file (also in the tests), no extra download.
const CLIPS = import.meta.glob<string>('./voices/*.{wav,mp3}', { query: '?inline', import: 'default' });

export class TimerSound {
  private audio: AudioContext | undefined;
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();
  /** Phrase chosen for the next time-up (picked and loaded when the timer starts). */
  private next: Phrase | null = null;
  private last: string | null = null;
  /** What is playing now (voice or beeps): stopped when something new starts. */
  private playing: AudioScheduledSourceNode[] = [];
  /** Increases at every play: a clip that finishes loading after a newer play is not started. */
  private playCount = 0;

  /** `onError` receives the reason when a voice cannot be played (the beep is used instead). */
  constructor(private readonly onError: (message: string) => void = () => {}) {}

  /** Call it inside a click: starts the audio. */
  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    this.audio ??= new AudioContext();
    void this.audio.resume();
  }

  /** Chooses the phrase for the next time-up and loads it in advance. */
  prepare(choice: VoiceChoice): void {
    this.next = this.pick(choice);
    if (this.next) void this.load(this.next).catch(() => {}); // a failure is handled at play time
  }

  /** Time is up: plays the prepared phrase (or picks one now); returns its text. */
  timeUp(choice: VoiceChoice): Promise<string | null> {
    const phrase = this.next ?? this.pick(choice);
    this.next = null;
    return this.play(phrase);
  }

  /** "Test" button: plays the chosen phrase (or a random one) right now. */
  test(choice: VoiceChoice): Promise<string | null> {
    this.unlock();
    return this.play(this.pick(choice));
  }

  close(): void {
    this.stop();
    void this.audio?.close();
    this.audio = undefined;
    this.buffers.clear();
  }

  private pick(choice: VoiceChoice): Phrase | null {
    if (choice === 'beep') return null;
    if (choice !== 'random') return PHRASES.find((p) => p.id === choice) ?? null;
    const others = PHRASES.filter((p) => p.id !== this.last); // never the same twice in a row
    return others[Math.floor(Math.random() * others.length)];
  }

  /** Plays a phrase (or the beep if null). Only one sound at a time: the newest wins. */
  private async play(phrase: Phrase | null): Promise<string | null> {
    const audio = this.audio;
    if (!audio) return null;
    void audio.resume();
    const id = ++this.playCount;
    this.stop();
    if (!phrase) {
      this.beep(audio);
      return null;
    }
    try {
      const buffer = await this.load(phrase);
      if (id !== this.playCount) return null; // another sound was started meanwhile
      const source = audio.createBufferSource();
      const gain = audio.createGain();
      source.buffer = buffer;
      gain.gain.value = 0.9;
      source.connect(gain).connect(audio.destination);
      this.track(source);
      source.start();
      this.last = phrase.id;
      return phrase.text;
    } catch (error) {
      console.warn('[timer] voice not available, using the beep:', error);
      this.onError(error instanceof Error ? error.message : String(error));
      if (id === this.playCount) this.beep(audio);
      return null;
    }
  }

  /** Stops whatever is playing. */
  private stop(): void {
    for (const node of this.playing) {
      try {
        node.stop();
      } catch {
        // already stopped
      }
    }
    this.playing = [];
  }

  private track(node: AudioScheduledSourceNode): void {
    this.playing.push(node);
    node.onended = () => (this.playing = this.playing.filter((n) => n !== node));
  }

  /** Downloads and decodes a clip once; after a failure the next call tries again. */
  private load(phrase: Phrase): Promise<AudioBuffer> {
    const audio = this.audio;
    if (!audio) return Promise.reject(new Error('audio not started'));
    let buffer = this.buffers.get(phrase.id);
    if (!buffer) {
      const clip = CLIPS[`./voices/${phrase.file}`];
      buffer = clip
        ? clip().then((url) => audio.decodeAudioData(dataUrlToBuffer(url)))
        : Promise.reject(new Error(`missing clip ${phrase.file}`));
      buffer.catch(() => this.buffers.delete(phrase.id));
      this.buffers.set(phrase.id, buffer);
    }
    return buffer;
  }

  /** Three short square-wave beeps, like an old digital watch. */
  private beep(audio: AudioContext): void {
    for (let i = 0; i < 3; i++) {
      const start = audio.currentTime + i * 0.3;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = 'square';
      osc.frequency.value = 880;
      gain.gain.value = 0.08;
      osc.connect(gain).connect(audio.destination);
      this.track(osc);
      osc.start(start);
      osc.stop(start + 0.15);
    }
  }
}

/** "data:audio/...;base64,...." -> bytes (fetch() on a data URL is blocked by the CSP too). */
function dataUrlToBuffer(url: string): ArrayBuffer {
  if (!url.startsWith('data:')) throw new Error(`clip not embedded in the bundle (${url.slice(0, 40)})`);
  const binary = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
