import type { Species } from './engine';

/**
 * The pets in pixel art. Every letter is a colour (see PALETTE), "." is transparent.
 * Drawn as SVG rectangles, one for each run of pixels of the same colour.
 */
const PALETTE: Record<string, string> = {
  R: '#ff1f3d', // red
  D: '#8a0f22', // dark red
  P: '#ff8fa0', // pink
  W: '#ffe8ec', // white
  K: '#1a070c', // black
  Y: '#ffd9a0', // chick yellow
  O: '#ff4d64', // beak and feet
};

export const ART: Record<Species, string[]> = {
  // a little red fish looking left, with a dark tail
  fish: [
    '................',
    '.......DDD......',
    '.....RRRRRR...D.',
    '...RRRRRRRRR.DD.',
    '..RWKRRRRRRRRRD.',
    '..RKKRRPRRRRRDD.',
    '...RRRRPRRRRR.D.',
    '.....RRRRRR.....',
    '.......DD.......',
    '................',
  ],
  // a white bunny with pink ears
  bunny: [
    '..W.....W...',
    '.WPW...WPW..',
    '.WPW...WPW..',
    '.WPW...WPW..',
    '..WWWWWWW...',
    '.WWWWWWWWW..',
    '.WKWWWWWKW..',
    '.WWWWRWWWW..',
    '..WWWWWWW...',
    '.WWWWWWWWWW.',
    '.WWWWWWWWWW.',
    '..WW....WW..',
  ],
  // a round chick looking right
  chick: [
    '....YYY...',
    '...YYYYY..',
    '..YYKYYYY.',
    '..YYYYYYOO',
    '..YYYYYYY.',
    '.YYYYYYYY.',
    'YYYYYYYYYY',
    '.YYYYYYYY.',
    '..YYYYYY..',
    '...O..O...',
  ],
};

const SVG = 'http://www.w3.org/2000/svg';

export function petSvg(species: Species): SVGSVGElement {
  const rows = ART[species];
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${rows[0].length} ${rows.length}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  rows.forEach((row, y) => {
    for (const m of row.matchAll(/([A-Z])\1*/g)) {
      const rect = document.createElementNS(SVG, 'rect');
      rect.setAttribute('x', String(m.index));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', String(m[0].length));
      rect.setAttribute('height', '1');
      rect.setAttribute('fill', PALETTE[m[1]]);
      svg.append(rect);
    }
  });
  return svg;
}

/** Size of the art in pixels (columns, rows). */
export const artSize = (species: Species) => ({ w: ART[species][0].length, h: ART[species].length });
