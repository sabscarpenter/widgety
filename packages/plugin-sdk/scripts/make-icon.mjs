#!/usr/bin/env node
// Creates the icon of a plugin from the pixelarticons library (MIT, https://pixelarticons.com),
// coloured like the titles of Widgety: light pink pixels with a red and a dark red shadow.
//
//   widgety-icon <pixelarticons-name> [output]      e.g.  widgety-icon alarm-clock icon.svg
//
// The list of the names: node_modules/pixelarticons/svg/ (or the website).
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const PALETTE = {
  front: '#ffd9de', // --c-text
  shadow: '#ff1f3d', // --c-red
  deep: '#3d0610', // --c-red-deep
};

const [name, output = 'icon.svg'] = process.argv.slice(2);
if (!name || !/^[a-z0-9-]+$/.test(name)) {
  console.error('Usage: widgety-icon <pixelarticons-name> [output.svg]');
  process.exit(1);
}

const require = createRequire(import.meta.url);
const folder = join(dirname(require.resolve('pixelarticons/package.json')), 'svg');
const source = await readFile(join(folder, `${name}.svg`), 'utf8').catch(() => {
  console.error(`Icon "${name}" not found in pixelarticons (${folder})`);
  process.exit(1);
});

// pixelarticons are 24x24, one colour: keep only the shapes, without their fill
const shapes = [...source.matchAll(/<(path|rect|polygon)\b[^>]*\/>/g)]
  .map(([tag]) => tag.replace(/\sfill="[^"]*"/g, ''))
  .join('');
if (!shapes) {
  console.error(`No shapes found in ${name}.svg`);
  process.exit(1);
}

// 26x26: room for the two shadows, 1 and 2 pixels down-right (like the page titles)
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 26" width="64" height="64" shape-rendering="crispEdges">
<!-- pixelarticons "${name}" by Gerrit Halfmann, MIT License - https://pixelarticons.com -->
<g fill="${PALETTE.deep}" transform="translate(2 2)">${shapes}</g>
<g fill="${PALETTE.shadow}" transform="translate(1 1)">${shapes}</g>
<g fill="${PALETTE.front}">${shapes}</g>
</svg>
`;
await writeFile(output, svg);
console.log(`${output} <- pixelarticons/${name}`);
