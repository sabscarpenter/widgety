import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';

/** Small deterministic PRNG so the scene looks the same on every load. */
function random(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Star { x: number; y: number; size: number; delay: number; duration: number; }
interface Building { width: number; height: number; windows: { x: number; y: number; delay: number }[]; }
interface Petal { x: number; size: number; delay: number; duration: number; drift: number; }
interface Drop { x: number; length: number; delay: number; duration: number; near: boolean; }

/** Reds and blacks of the sprite palette, used for the corrupted pixels on the window girl's face. */
const GLITCH_COLORS = ['#0c0207', '#1a050b', '#2a0a12', '#3d1019', '#52161f', '#6e0a1c', '#9c0f26', '#c4122f', '#e8193a', '#ff4d64'];
/** finestra.png is 128×128; this is the face area, in art pixels. */
const ART_SIZE = 128;
const FACE = { x: 42, y: 44, w: 40, h: 32 };

interface GlitchBlock { x: number; y: number; w: number; h: number; color: string; }
interface GlitchSlice { top: number; height: number; shift: number; dark: boolean; }
interface GlitchFrame { blocks: GlitchBlock[]; slices: GlitchSlice[]; }

/** One frame of signal corruption: clusters of red/black pixels on the face, sometimes a shifted band. */
function glitchFrame(): GlitchFrame {
  const int = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));
  const pct = (px: number) => (px / ART_SIZE) * 100; // whole art pixels, so blocks stay on the sprite grid
  const blocks: GlitchBlock[] = [];
  for (let cluster = int(2, 4); cluster > 0; cluster--) {
    const cx = FACE.x + int(0, FACE.w);
    const cy = FACE.y + int(0, FACE.h);
    for (let n = int(3, 7); n > 0; n--) {
      const size = [2, 2, 3, 3, 4, 5, 6][int(0, 6)];
      const streak = Math.random() < 0.2; // now and then a flat streak instead of a square
      blocks.push({
        x: pct(cx + int(-7, 7)),
        y: pct(cy + int(-5, 5)),
        w: pct(streak ? size * 3 : size),
        h: pct(streak ? Math.max(1, size >> 1) : size),
        color: GLITCH_COLORS[int(0, GLITCH_COLORS.length - 1)],
      });
    }
  }
  const slices = Array.from({ length: Math.random() < 0.6 ? int(1, 2) : 0 }, () => ({
    top: pct(int(8, 112)),
    height: pct(int(2, 10)),
    shift: pct((Math.random() < 0.5 ? -1 : 1) * int(2, 6)),
    dark: Math.random() < 0.5,
  }));
  return { blocks, slices };
}

/** depth 0 = far (small, blurred, dim) … 2 = near (big, sharp). */
interface Glyph { text: string; x: number; rise: number; size: number; depth: 0 | 1 | 2; delay: number; duration: number; }

/** Vertical Japanese lines that rise out of the mist. x in vw, rise in vh above the horizon. */
const GLYPHS: Glyph[] = [
  { text: '電脳少女', x: 19, rise: 6, size: 15, depth: 0, delay: 0, duration: 22 },
  { text: '赤い夢を見た', x: 26, rise: 2, size: 26, depth: 1, delay: -6, duration: 18 },
  { text: '夜明けまで接続中', x: 33, rise: 10, size: 14, depth: 0, delay: -13, duration: 26 },
  { text: '深紅の霧', x: 39, rise: 4, size: 38, depth: 2, delay: -3, duration: 16 },
  { text: '永遠の放課後', x: 46, rise: 8, size: 16, depth: 0, delay: -9, duration: 24 },
  { text: '心の残響', x: 52, rise: 1, size: 24, depth: 1, delay: -15, duration: 20 },
  { text: '星屑の信号', x: 58, rise: 12, size: 15, depth: 0, delay: -4, duration: 23 },
  { text: '東京ノイズ', x: 64, rise: 6, size: 30, depth: 2, delay: -11, duration: 17 },
  { text: '孤独な画面', x: 71, rise: 9, size: 17, depth: 0, delay: -1, duration: 25 },
  { text: '忘れないで', x: 77, rise: 3, size: 22, depth: 1, delay: -8, duration: 19 },
  { text: 'さよなら世界', x: 84, rise: 11, size: 14, depth: 0, delay: -17, duration: 27 },
  { text: '終わらない夏', x: 90, rise: 5, size: 26, depth: 1, delay: -5, duration: 21 },
];

/** Fixed, decorative vaporwave scene behind the whole application. */
@Component({
  selector: 'app-retro-background',
  templateUrl: './retro-background.html',
  styleUrl: './retro-background.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
})
export class RetroBackground {
  protected readonly glyphs = GLYPHS;

  /** Current corrupted frame of the CRT window, or null while the picture is clean. */
  protected readonly glitch = signal<GlitchFrame | null>(null);

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    inject(DestroyRef).onDestroy(() => clearTimeout(timer));
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // every few seconds: a short burst of 3–6 random frames, then back to clean
    const burst = (framesLeft: number): void => {
      if (framesLeft === 0) {
        this.glitch.set(null);
        idle();
        return;
      }
      this.glitch.set(glitchFrame());
      timer = setTimeout(() => burst(framesLeft - 1), 50 + Math.random() * 70);
    };
    const idle = (): void => {
      timer = setTimeout(() => burst(3 + Math.floor(Math.random() * 4)), 2500 + Math.random() * 5000);
    };
    idle();
  }

  protected readonly stars: Star[] = (() => {
    const rnd = random(7);
    return Array.from({ length: 90 }, () => ({
      x: rnd() * 100,
      y: rnd() * 55,
      size: rnd() < 0.8 ? 2 : 4,
      delay: rnd() * 6,
      duration: 2 + rnd() * 4,
    }));
  })();

  protected readonly buildings: Building[] = (() => {
    const rnd = random(42);
    return Array.from({ length: 34 }, () => {
      const width = 28 + Math.round(rnd() * 5) * 8;
      const height = 40 + Math.round(rnd() * 14) * 8;
      const windows = Array.from({ length: Math.floor(rnd() * 6) }, () => ({
        x: 4 + Math.floor(rnd() * ((width - 8) / 8)) * 8,
        y: 8 + Math.floor(rnd() * ((height - 16) / 8)) * 8,
        delay: rnd() * 10,
      }));
      return { width, height, windows };
    });
  })();

  /** Light rain: mostly thin far streaks, a few longer and faster near ones. */
  protected readonly rain: Drop[] = (() => {
    const rnd = random(23);
    return Array.from({ length: 70 }, () => {
      const near = rnd() < 0.3;
      const duration = near ? 0.55 + rnd() * 0.25 : 0.9 + rnd() * 0.5;
      return {
        x: rnd() * 100,
        length: near ? 18 + Math.round(rnd() * 10) : 8 + Math.round(rnd() * 8),
        delay: -rnd() * duration,
        duration,
        near,
      };
    });
  })();

  protected readonly petals: Petal[] = (() => {
    const rnd = random(99);
    return Array.from({ length: 18 }, () => ({
      x: rnd() * 100,
      size: rnd() < 0.5 ? 6 : 9,
      delay: -rnd() * 14,
      duration: 9 + rnd() * 9,
      drift: 40 + rnd() * 120,
    }));
  })();
}
