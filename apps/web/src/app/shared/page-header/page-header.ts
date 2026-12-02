import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Retro page title shown at the top of every section. */
@Component({
  selector: 'app-page-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <span class="jp">{{ jp() }}</span>
      <h1>{{ title() }}</h1>
      <div class="rule" aria-hidden="true"><span>▓▒░</span></div>
    </header>
  `,
  styles: `
    :host { display: block; }

    header { display: flex; flex-direction: column; gap: 14px; }

    .jp {
      font-family: var(--font-jp);
      font-size: 14px;
      letter-spacing: 0.3em;
      color: var(--c-red);
    }

    h1 {
      position: relative;
      width: fit-content;
      margin: 0;
      padding-bottom: 8px;
      font-family: var(--font-pixel);
      font-size: clamp(22px, 3.2vw, 40px);
      font-weight: normal;
      color: var(--c-text);
      text-shadow: 3px 3px 0 var(--c-red), 6px 6px 0 var(--c-red-deep);
      white-space: nowrap;
      animation: type 0.8s steps(12) both;

      &::after {
        content: '';
        display: inline-block;
        width: 0.6em;
        height: 1em;
        margin-left: 0.3em;
        vertical-align: top;
        background: var(--c-red);
        text-shadow: none;
        animation: caret 1s steps(1) infinite;
      }
    }

    @keyframes type { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 -20px -20px 0); } }
    @keyframes caret { 50% { opacity: 0; } }

    .rule {
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: 520px;
      color: var(--c-red);
      font-size: 12px;

      &::before {
        content: '';
        flex: 1;
        height: 2px;
        background: linear-gradient(to right, var(--c-red), transparent);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      h1 { animation: none; }
    }
  `,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly jp = input.required<string>();
}
