/**
 * Minesweeper rules, without any UI: every action takes a game state and returns a new one.
 *
 * - the mines are placed at the first click, never on that cell or around it;
 * - opening a cell with no mines around opens the cells around it too (flood fill);
 * - clicking an open number whose flags around are all placed opens the other cells (chord);
 * - the game is won when every cell without a mine is open.
 */

export type Level = 'easy' | 'normal' | 'hard';
export const LEVELS: Record<Level, { cols: number; rows: number; mines: number }> = {
  easy: { cols: 8, rows: 8, mines: 10 },
  normal: { cols: 10, rows: 10, mines: 16 },
  // wider than tall: in the dashboard slot the free room is wide, so the cells stay bigger
  hard: { cols: 13, rows: 10, mines: 26 },
};

export type Phase = 'ready' | 'playing' | 'won' | 'lost';

export type GameState = {
  version: 1;
  level: Level;
  cols: number;
  rows: number;
  mineCount: number;
  /** Indexes of the mines (empty until the first click). */
  mines: number[];
  /** 1 = open, 0 = closed, for every cell. */
  open: number[];
  /** 1 = flag, for every cell. */
  flags: number[];
  phase: Phase;
  /** When the first cell was opened (epoch ms). */
  startedAt: number | null;
  /** Seconds, set when the game ends. */
  elapsed: number;
  /** The mine that was clicked (lost game). */
  exploded: number | null;
  /** Best time in seconds for every level. */
  best: Record<Level, number | null>;
};

export type Rng = () => number;

export function newGame(level: Level = 'easy', best: GameState['best'] = { easy: null, normal: null, hard: null }): GameState {
  const { cols, rows, mines } = LEVELS[level];
  return {
    version: 1,
    level,
    cols,
    rows,
    mineCount: mines,
    mines: [],
    open: Array(cols * rows).fill(0),
    flags: Array(cols * rows).fill(0),
    phase: 'ready',
    startedAt: null,
    elapsed: 0,
    exploded: null,
    best,
  };
}

/** Indexes of the cells around a cell (up to 8). */
export function neighbors(s: Pick<GameState, 'cols' | 'rows'>, index: number): number[] {
  const x = index % s.cols;
  const y = Math.floor(index / s.cols);
  const result: number[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if ((dx || dy) && nx >= 0 && ny >= 0 && nx < s.cols && ny < s.rows) result.push(ny * s.cols + nx);
    }
  }
  return result;
}

/** Number of mines around a cell. */
export function minesAround(s: GameState, index: number): number {
  const mines = new Set(s.mines);
  return neighbors(s, index).filter((n) => mines.has(n)).length;
}

export const flagsLeft = (s: GameState) => s.mineCount - s.flags.reduce((a, b) => a + b, 0);
export const isOver = (s: GameState) => s.phase === 'won' || s.phase === 'lost';

/** Seconds since the first click (or the final time). */
export function seconds(s: GameState, now: number): number {
  if (isOver(s)) return s.elapsed;
  return s.startedAt === null ? 0 : Math.floor((now - s.startedAt) / 1000);
}

/** Places the mines away from the first clicked cell and its neighbors. */
function placeMines(s: GameState, first: number, rng: Rng): void {
  const forbidden = new Set([first, ...neighbors(s, first)]);
  let cells = s.open.map((_, i) => i).filter((i) => !forbidden.has(i));
  if (cells.length < s.mineCount) cells = s.open.map((_, i) => i).filter((i) => i !== first); // tiny boards
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
  s.mines = cells.slice(0, s.mineCount).sort((a, b) => a - b);
}

/** Opens a cell (left click). */
export function reveal(state: GameState, index: number, now: number = Date.now(), rng: Rng = Math.random): GameState {
  if (isOver(state) || state.open[index] || state.flags[index]) return state;
  const s: GameState = structuredClone(state);
  if (s.phase === 'ready') {
    placeMines(s, index, rng);
    s.phase = 'playing';
    s.startedAt = now;
  }
  openCells(s, [index], now);
  return s;
}

/** Click on an open number: if its flags are all placed, opens the other cells around. */
export function chord(state: GameState, index: number, now: number = Date.now()): GameState {
  if (state.phase !== 'playing' || !state.open[index]) return state;
  const around = neighbors(state, index);
  const flags = around.filter((n) => state.flags[n]).length;
  const closed = around.filter((n) => !state.open[n] && !state.flags[n]);
  if (flags !== minesAround(state, index) || closed.length === 0) return state;
  const s: GameState = structuredClone(state);
  openCells(s, closed, now);
  return s;
}

export function toggleFlag(state: GameState, index: number): GameState {
  if (isOver(state) || state.open[index]) return state;
  const s: GameState = structuredClone(state);
  s.flags[index] = s.flags[index] ? 0 : 1;
  return s;
}

function openCells(s: GameState, start: number[], now: number): void {
  const mines = new Set(s.mines);
  const hit = start.find((i) => mines.has(i));
  if (hit !== undefined) {
    s.phase = 'lost';
    s.exploded = hit;
    s.elapsed = seconds({ ...s, phase: 'playing' }, now);
    return;
  }
  const queue = [...start];
  while (queue.length) {
    const i = queue.pop()!;
    if (s.open[i] || s.flags[i]) continue;
    s.open[i] = 1;
    if (minesAround(s, i) === 0) queue.push(...neighbors(s, i).filter((n) => !s.open[n]));
  }
  const opened = s.open.reduce((a, b) => a + b, 0);
  if (opened === s.cols * s.rows - s.mineCount) {
    s.phase = 'won';
    s.elapsed = seconds({ ...s, phase: 'playing' }, now);
    // all mines get a flag, and the best time is kept
    s.flags = s.open.map((_, i) => (mines.has(i) ? 1 : 0));
    const best = s.best[s.level];
    if (best === null || s.elapsed < best) s.best = { ...s.best, [s.level]: s.elapsed };
  }
}

export function readGame(value: unknown): GameState | null {
  const v = value as Partial<GameState> | null;
  if (!v || v.version !== 1 || !v.level || !(v.level in LEVELS) || !Array.isArray(v.open) || !Array.isArray(v.flags) || !Array.isArray(v.mines)) return null;
  return v as GameState;
}
