/**
 * Pixel-art sprites drawn as character maps.
 * Each character is one pixel; "." is transparent; the palette maps characters to colors.
 */
export type Palette = Readonly<Record<string, string>>;

/* ---------- 7x7 icons (X = current text color) ---------- */

export const ICON_PALETTE: Palette = { X: 'currentColor' };

export const ICON_HEART: readonly string[] = [
  '.XX.XX.',
  'XXXXXXX',
  'XXXXXXX',
  'XXXXXXX',
  '.XXXXX.',
  '..XXX..',
  '...X...',
];
