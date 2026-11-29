import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Palette } from './sprites';

interface PixelRun {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly color: string;
}

/**
 * Renders a character-map sprite as a crisp SVG.
 * Consecutive pixels of the same color on a row are merged into one rect.
 */
@Component({
  selector: 'app-pixel-art',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg
      [attr.viewBox]="viewBox()"
      preserveAspectRatio="xMidYMax meet"
      shape-rendering="crispEdges"
      aria-hidden="true"
    >
      @for (run of runs(); track $index) {
        <rect [attr.x]="run.x" [attr.y]="run.y" [attr.width]="run.w" height="1.02" [attr.fill]="run.color" />
      }
    </svg>
  `,
  styles: `
    :host { display: block; line-height: 0; }
    svg { display: block; width: 100%; height: 100%; }
  `,
})
export class PixelArt {
  readonly rows = input.required<readonly string[]>();
  readonly palette = input.required<Palette>();

  protected readonly viewBox = computed(() => {
    const rows = this.rows();
    const width = Math.max(0, ...rows.map((r) => r.length));
    return `0 0 ${width} ${rows.length}`;
  });

  protected readonly runs = computed<PixelRun[]>(() => {
    const palette = this.palette();
    const runs: PixelRun[] = [];
    this.rows().forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        const color = palette[row[x]];
        let end = x + 1;
        while (end < row.length && row[end] === row[x]) end++;
        if (color) runs.push({ x, y, w: end - x, color });
        x = end;
      }
    });
    return runs;
  });
}
