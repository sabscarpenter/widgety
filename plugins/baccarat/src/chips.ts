import { h } from '@widgety/plugin-sdk';

/** Chip values, from the biggest: an amount is shown with as few chips as possible. */
export const CHIP_VALUES = [1000, 100, 50, 10] as const;

/** Chips for an amount, bottom to top (biggest at the bottom); at most `max` chips are drawn. */
export function chipsFor(amount: number, max = 5): number[] {
  const chips: number[] = [];
  let rest = amount;
  for (const value of CHIP_VALUES) {
    while (rest >= value && chips.length < max) {
      chips.push(value);
      rest -= value;
    }
  }
  return chips;
}

export interface StackOptions {
  /** Chips shown before: the ones that changed are put on the pile. Omit for no animation. */
  previous?: readonly number[];
  /** Every chip is put down (e.g. the dealer paying a win). */
  dropAll?: boolean;
  small?: boolean;
  max?: number;
  className?: string;
}

/**
 * Chips seen from above (chips.css), laid in two columns side by side: the 1st chip, the 2nd
 * next to it, the 3rd on the 1st, the 4th on the 2nd... so the pile stays low and inside the
 * betting circle. Every chip has its own fixed place: a new chip "falls" towards the viewer
 * and lands there, without moving the others.
 * The delay of a falling chip is `--reveal` (set by the game) + its position.
 */
export function chipStack(amount: number, options: StackOptions = {}): { el: HTMLElement; chips: number[] } {
  const chips = chipsFor(amount, options.max);
  let firstNew = chips.length;
  if (options.dropAll) firstNew = 0;
  else if (options.previous) {
    const changed = chips.findIndex((chip, i) => options.previous![i] !== chip);
    firstNew = changed < 0 ? chips.length : changed;
  }
  const el = h(
    'span',
    { class: `stack${options.small ? ' small' : ''}${options.className ? ` ${options.className}` : ''}`, 'aria-hidden': 'true' },
    ...chips.map((value, i) => {
      const chip = h('span', { class: `chip c${value}${i >= firstNew ? ' drop' : ''}` });
      chip.style.setProperty('--col', String(i % 2)); // left or right column
      chip.style.setProperty('--lvl', String(Math.floor(i / 2))); // level in the column
      if (i >= firstNew) chip.style.setProperty('--i', String(i - firstNew)); // order of the fall
      return chip;
    }),
  );
  el.style.setProperty('--cols', String(chips.length > 1 ? 2 : 1));
  el.style.setProperty('--levels', String(Math.max(1, Math.ceil(chips.length / 2))));
  return { el, chips };
}
