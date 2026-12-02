import { chord, flagsLeft, minesAround, neighbors, newGame, reveal, seconds, toggleFlag, type GameState } from './engine';

/** 8x8 board with the mines already placed (the first click is not needed). */
function board(mines: number[], changes: Partial<GameState> = {}): GameState {
  return { ...newGame('easy'), mines, mineCount: mines.length, phase: 'playing', startedAt: 0, ...changes };
}

describe('Minesweeper rules', () => {
  it('finds the neighbors in the corners and in the middle', () => {
    expect(neighbors({ cols: 8, rows: 8 }, 0)).toEqual([1, 8, 9]);
    expect(neighbors({ cols: 8, rows: 8 }, 9)).toHaveLength(8);
  });

  it('never puts a mine on the first click or around it', () => {
    for (let run = 0; run < 30; run++) {
      const s = reveal(newGame('hard'), 50, 1000);
      expect(s.mines).toHaveLength(28);
      expect(s.mines).not.toContain(50);
      for (const n of neighbors(s, 50)) expect(s.mines).not.toContain(n);
      expect(s.phase === 'playing' || s.phase === 'won').toBe(true);
      expect(s.startedAt).toBe(1000);
    }
  });

  it('opening an empty cell opens all the empty area around it', () => {
    const s = reveal(board([63]), 0);
    // every cell except the mine is open: the game is won
    expect(s.open.filter((o) => o === 1)).toHaveLength(63);
    expect(s.phase).toBe('won');
    expect(s.flags[63]).toBe(1);
  });

  it('a number does not open the cells around it', () => {
    const s = reveal(board([2]), 1);
    expect(minesAround(s, 1)).toBe(1);
    expect(s.open.filter((o) => o === 1)).toHaveLength(1);
  });

  it('opening a mine loses the game', () => {
    const s = reveal(board([5, 30]), 30, 12_000);
    expect(s.phase).toBe('lost');
    expect(s.exploded).toBe(30);
    expect(s.elapsed).toBe(12);
  });

  it('flags block the cell and count down the mines left', () => {
    let s = toggleFlag(board([5, 30]), 30);
    expect(flagsLeft(s)).toBe(1);
    s = reveal(s, 30);
    expect(s.phase).toBe('playing'); // a flagged cell is not opened
    s = toggleFlag(s, 30);
    expect(flagsLeft(s)).toBe(2);
  });

  it('chord: a number with all its flags placed opens the cells around it', () => {
    let s = reveal(board([2, 40]), 1); // "1" next to the mine on 2
    s = chord(s, 1); // no flag yet: nothing happens
    expect(s.open.filter((o) => o === 1)).toHaveLength(1);
    s = chord(toggleFlag(s, 2), 1);
    expect(s.open[0]).toBe(1);
    expect(s.open[9]).toBe(1);
  });

  it('a wrong flag makes the chord open a mine', () => {
    const s = chord(toggleFlag(reveal(board([2, 40]), 1), 0), 1);
    expect(s.phase).toBe('lost');
    expect(s.exploded).toBe(2);
  });

  it('keeps the best time of every level', () => {
    let s = reveal(board([63], { startedAt: 0, best: { easy: 90, normal: null, hard: null } }), 0, 42_000);
    expect(s.best.easy).toBe(42);
    s = reveal(board([63], { startedAt: 0, best: s.best }), 0, 99_000);
    expect(s.best.easy).toBe(42);
    expect(seconds(s, 500_000)).toBe(99); // the clock stops at the end
  });
});
