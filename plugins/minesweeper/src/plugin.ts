import { definePlugin, h, type JsonValue, type PluginContext } from '@widgety/plugin-sdk';
import {
  LEVELS,
  chord,
  flagsLeft,
  isOver,
  minesAround,
  newGame,
  readGame,
  reveal,
  seconds,
  toggleFlag,
  type GameState,
  type Level,
} from './engine';
import styles from './style.css?inline';

/** Storage key of the game in progress and the best times. */
export const KEY = 'game';
const NOT_SAVED = '! NOT SAVED';

/** Pixel art, 9x9 ("#" = pixel), drawn as SVG in the current text colour. */
const ART = {
  mine: [
    '....#....',
    '.#.###.#.',
    '..#####..',
    '.##.####.',
    '#########',
    '.#######.',
    '..#####..',
    '.#.###.#.',
    '....#....',
  ],
  flag: [
    '..##.....',
    '..####...',
    '..######.',
    '..####...',
    '..##.....',
    '..#......',
    '..#......',
    '.###.....',
    '#####....',
  ],
};
const SVG = 'http://www.w3.org/2000/svg';

function pixelIcon(art: string[]): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 9 9');
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  art.forEach((row, y) => {
    for (const m of row.matchAll(/#+/g)) {
      const rect = document.createElementNS(SVG, 'rect');
      rect.setAttribute('x', String(m.index));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', String(m[0].length));
      rect.setAttribute('height', '1');
      svg.append(rect);
    }
  });
  return svg;
}

const pad = (n: number) => String(Math.min(999, Math.max(0, n))).padStart(3, '0');
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

class MinesweeperApp {
  private state: GameState = newGame();
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly box = h('div', { class: 'ms' });
  private readonly time = h('span', { class: 'counter', 'aria-label': 'Time' });
  private readonly status = h('p', { class: 'w-status', role: 'status' });

  constructor(root: HTMLElement, private readonly ctx: PluginContext) {
    root.replaceChildren(this.box);
    this.render();
  }

  async load(): Promise<void> {
    try {
      this.state = readGame(await this.ctx.storage.get(KEY)) ?? this.state;
    } catch {
      this.setStatus('! OFFLINE: NOT SAVED');
    }
    this.render();
  }

  destroy(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  private act(next: GameState): void {
    if (next === this.state) return;
    this.state = next;
    this.render();
    this.ctx.storage.set(KEY, this.state as unknown as JsonValue).then(
      () => this.status.textContent === NOT_SAVED && this.setStatus(''),
      () => this.setStatus(NOT_SAVED),
    );
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
  }

  /** The clock ticks only while a game is going on. */
  private syncTimer(): void {
    const running = this.state.phase === 'playing';
    if (running && !this.timer) this.timer = setInterval(() => this.updateTime(), 1000);
    if (!running && this.timer) this.destroy();
    this.updateTime();
  }

  private updateTime(): void {
    this.time.textContent = pad(seconds(this.state, Date.now()));
  }

  /** Left click opens (or quick-opens a number); right click puts a flag. */
  private clickCell(index: number): void {
    const s = this.state;
    this.act(s.open[index] ? chord(s, index) : reveal(s, index));
  }

  // ---------- view ----------

  private render(): void {
    const s = this.state;
    const face = s.phase === 'won' ? 'B)' : s.phase === 'lost' ? 'X(' : ':)';
    const best = s.best[s.level];

    this.box.replaceChildren(
      h(
        'div',
        { class: 'top' },
        h('span', { class: 'counter', 'aria-label': 'Mines left' }, pad(flagsLeft(s))),
        h('button', { class: `w-btn face ${s.phase}`, type: 'button', 'aria-label': 'New game', title: 'New game', onclick: () => this.act(newGame(s.level, s.best)) }, face),
        this.time,
      ),
      h(
        'div',
        { class: 'levels' },
        ...(Object.keys(LEVELS) as Level[]).map((level) =>
          h(
            'button',
            { class: `w-btn${level === s.level ? ' active' : ''}`, type: 'button', onclick: () => level !== s.level && this.act(newGame(level, s.best)) },
            level.toUpperCase(),
          ),
        ),
      ),
      h('div', { class: 'board-wrap' }, this.board()),
      h(
        'div',
        { class: 'bottom' },
        h('span', { class: `w-label result ${s.phase}` }, s.phase === 'won' ? `CLEARED IN ${clock(s.elapsed)}!` : s.phase === 'lost' ? 'BOOM! TRY AGAIN' : ''),
        h('span', { class: 'w-label best' }, `BEST ${best === null ? '-' : clock(best)}`),
      ),
      this.status,
    );
    this.syncTimer();
  }

  private board(): HTMLElement {
    const s = this.state;
    const mines = new Set(s.mines);
    const over = isOver(s);
    const board = h('div', {
      class: `board${over ? ' over' : ''}`,
      role: 'grid',
      'aria-label': `Minefield ${s.cols} by ${s.rows}`,
      oncontextmenu: (e: Event) => e.preventDefault(),
    });
    board.style.setProperty('--cols', String(s.cols));
    board.style.setProperty('--rows', String(s.rows));

    for (let i = 0; i < s.cols * s.rows; i++) {
      const open = s.open[i] === 1;
      const flag = s.flags[i] === 1;
      const mine = mines.has(i);
      const n = open && !mine ? minesAround(s, i) : 0;
      let cls = open ? `cell open n${n}` : 'cell closed';
      let content: Node | string = open && n > 0 ? String(n) : '';
      let label = open ? (n ? `${n} mines around` : 'empty') : flag ? 'flag' : 'closed';
      if (flag) {
        content = pixelIcon(ART.flag);
        cls += ' flag';
        if (s.phase === 'lost' && !mine) cls += ' wrong'; // flag on a cell without a mine
      }
      if (over && mine && !flag) {
        content = pixelIcon(ART.mine);
        cls = `cell mine${i === s.exploded ? ' exploded' : ''}`;
        label = 'mine';
      }
      board.append(
        h(
          'button',
          {
            class: cls,
            type: 'button',
            role: 'gridcell',
            'aria-label': label,
            disabled: over,
            onclick: () => this.clickCell(i),
            oncontextmenu: (e: Event) => {
              e.preventDefault();
              this.act(toggleFlag(this.state, i));
            },
          },
          content,
        ),
      );
    }
    return board;
  }
}

let app: MinesweeperApp | undefined;

export default definePlugin({
  styles,
  async mount(root, ctx) {
    app = new MinesweeperApp(root, ctx);
    await app.load();
  },
  unmount() {
    app?.destroy();
    app = undefined;
  },
});
