import { Injectable, signal } from '@angular/core';

/** off: not linked · connecting: share dialog open · live: listening · no-audio: shared without audio · denied: dialog cancelled */
export type AudioLinkState = 'off' | 'connecting' | 'live' | 'no-audio' | 'denied' | 'unsupported';

export const AUDIO_BANDS = 12;

/**
 * Listens to the system/tab audio and exposes its spectrum as AUDIO_BANDS levels (0..1).
 *
 * Browsers can't read system audio silently: the only way is a screen share with audio
 * (getDisplayMedia), which the user has to accept every time. The video track is kept but
 * disabled because some browsers end the whole capture when it is stopped.
 */
@Injectable({ providedIn: 'root' })
export class SystemAudio {
  readonly state = signal<AudioLinkState>(SystemAudio.isSupported() ? 'off' : 'unsupported');
  readonly levels = signal<readonly number[]>(Array(AUDIO_BANDS).fill(0));

  private stream?: MediaStream;
  private context?: AudioContext;
  private frame = 0;
  private lastPaint = 0;

  private static isSupported(): boolean {
    return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia;
  }

  async toggle(): Promise<void> {
    if (this.state() === 'live') this.stop();
    else if (this.state() !== 'connecting' && this.state() !== 'unsupported') await this.start();
  }

  private async start(): Promise<void> {
    this.state.set('connecting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        systemAudio: 'include',
      } as DisplayMediaStreamOptions);
    } catch {
      this.state.set('denied');
      return;
    }

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      stream.getTracks().forEach((t) => t.stop());
      this.state.set('no-audio');
      return;
    }

    stream.getVideoTracks().forEach((t) => (t.enabled = false));
    stream.getTracks().forEach((t) => t.addEventListener('ended', () => this.stop()));

    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.75;
    // not connected to the speakers: we only analyse, so there is no echo
    context.createMediaStreamSource(new MediaStream(audioTracks)).connect(analyser);

    this.stream = stream;
    this.context = context;
    this.state.set('live');
    this.listen(analyser);
  }

  stop(): void {
    cancelAnimationFrame(this.frame);
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.context?.close();
    this.stream = undefined;
    this.context = undefined;
    this.levels.set(Array(AUDIO_BANDS).fill(0));
    if (this.state() === 'live') this.state.set('off');
  }

  private listen(analyser: AnalyserNode): void {
    const data = new Uint8Array(analyser.frequencyBinCount);
    // logarithmic band edges, roughly 90 Hz .. 11 kHz (at 48 kHz, one bin = ~94 Hz)
    const edges = Array.from({ length: AUDIO_BANDS + 1 }, (_, i) => Math.round(Math.pow(120, i / AUDIO_BANDS)));
    for (let i = 1; i < edges.length; i++) edges[i] = Math.max(edges[i], edges[i - 1] + 1);
    // Each band remembers its recent peak and is scaled against it (automatic gain),
    // so high frequencies, which carry much less energy, move as much as the bass.
    const MIN_PEAK = 40;
    const peaks = new Float32Array(AUDIO_BANDS).fill(MIN_PEAK);

    const tick = (time: number) => {
      this.frame = requestAnimationFrame(tick);
      if (time - this.lastPaint < 33) return; // ~30 fps is plenty
      this.lastPaint = time;
      analyser.getByteFrequencyData(data);
      this.levels.set(
        edges.slice(0, -1).map((start, i) => {
          const end = Math.max(edges[i + 1], start + 1);
          let sum = 0;
          for (let b = start; b < end; b++) sum += data[b];
          const value = sum / (end - start);
          peaks[i] = Math.max(value, peaks[i] * 0.996, MIN_PEAK);
          // the power curve exaggerates the difference between peaks and lows
          return Math.min(1, Math.pow(value / peaks[i], 1.8));
        }),
      );
    };
    this.frame = requestAnimationFrame(tick);
  }
}
