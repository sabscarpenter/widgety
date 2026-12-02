import { h } from '@widgety/plugin-sdk';
import { isRed, rankOf, suitOf, type Card, type Suit } from './engine';

/** Pixel-art suits, 9x9 ("#" = pixel). Drawn as SVG rectangles in the current text colour. */
const SUIT_ART: Record<Suit, string[]> = {
  H: [
    '.##...##.',
    '####.####',
    '#########',
    '#########',
    '.#######.',
    '..#####..',
    '...###...',
    '....#....',
    '.........',
  ],
  D: [
    '....#....',
    '...###...',
    '..#####..',
    '.#######.',
    '#########',
    '.#######.',
    '..#####..',
    '...###...',
    '....#....',
  ],
  S: [
    '....#....',
    '...###...',
    '..#####..',
    '.#######.',
    '#########',
    '#########',
    '.##.#.##.',
    '....#....',
    '...###...',
  ],
  C: [
    '...###...',
    '..#####..',
    '...###...',
    '.#.###.#.',
    '#########',
    '#########',
    '.#..#..#.',
    '....#....',
    '...###...',
  ],
};

const SUIT_NAMES: Record<Suit, string> = { S: 'spades', H: 'hearts', D: 'diamonds', C: 'clubs' };
const SVG = 'http://www.w3.org/2000/svg';

export function suitIcon(suit: Suit, size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 9 9');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  SUIT_ART[suit].forEach((row, y) => {
    // one rectangle for each run of pixels in the row
    for (const match of row.matchAll(/#+/g)) {
      const rect = document.createElementNS(SVG, 'rect');
      rect.setAttribute('x', String(match.index));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', String(match[0].length));
      rect.setAttribute('height', '1');
      svg.append(rect);
    }
  });
  return svg;
}

export const rankLabel = (card: Card) => (rankOf(card) === 'T' ? '10' : rankOf(card));

/** A playing card; `null` draws the back (dealer's hidden card). */
export function cardElement(card: Card | null, extraClass = ''): HTMLElement {
  if (!card) return h('div', { class: `card back ${extraClass}`, 'aria-label': 'Hidden card' });
  const suit = suitOf(card);
  return h(
    'div',
    { class: `card ${isRed(card) ? 'red' : 'black'} ${extraClass}`, 'aria-label': `${rankLabel(card)} of ${SUIT_NAMES[suit]}` },
    h('span', { class: 'corner' }, h('span', { class: 'rank' }, rankLabel(card)), suitIcon(suit, 9)),
    h('span', { class: 'pip' }, suitIcon(suit, 22)),
  );
}
