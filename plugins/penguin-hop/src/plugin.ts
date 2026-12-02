import { definePlugin, h, type JsonValue, type PluginContext } from '@widgety/plugin-sdk';
import { chipStack } from './chips';
import {
  FLOES,
  LEVELS,
  RTP,
  allIn,
  again,
  canCashOut,
  canStart,
  cashOut,
  changeBet,
  hop,
  isBroke,
  multiplier,
  newGame,
  payout,
  readGame,
  restart,
  setLevel,
  start,
  stepBet,
  type GameState,
  type Level,
} from './engine';
import chipStyles from './chips.css?inline';
import styles from './style.css?inline';

/** Storage key of the game (chips, best score, run in progress). */
export const KEY = 'game';
const NOT_SAVED = '! NOT SAVED';

const fmt = (n: number) => n.toLocaleString('en-US');
const short = (m: number) => (m < 10 ? m.toFixed(2) : m < 100 ? m.toFixed(1) : String(Math.floor(m)));

/** Pixel penguin, 12x13. K black, W white, R red (beak, scarf, feet), E eye. */
const PENGUIN = [
  '....KKKK....',
  '...KKKKKK...',
  '..KKKKKKKK..',
  '..KEKKKKEK..',
  '..KKKRRKKK..',
  '..RRRRRRRR..',
  '.KKWWWWWWKK.',
  'KKKWWWWWWKKK',
  'K.KWWWWWWK.K',
  '..KWWWWWWK..',
  '..KKWWWWKK..',
  '...KKKKKK...',
  '..RRR..RRR..',
];
const COLORS: Record<string, string> = { K: '#1a070c', W: '#ffe8ec', R: '#ff1f3d', E: '#ffffff' };
const SVG = 'http://www.w3.org/2000/svg';

function penguinSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 12 13');
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('aria-hidden', 'true');
  PENGUIN.forEach((row, y) => {
    for (const m of row.matchAll(/K+|W+|R+|E+/g)) {
      const rect = document.createElementNS(SVG, 'rect');
      rect.setAttribute('x', String(m.index));
      rect.setAttribute('y', String(y));
      rect.setAttribute('width', String(m[0].length));
      rect.setAttribute('height', '1');
      rect.setAttribute('fill', COLORS[m[0][0]]);
      svg.append(rect);
    }
  });
  return svg;
}

class PenguinApp {
  private state: GameState = newGame();
  private chipMemory: number[] = [];
  private showRules = false;
  private confirmRestart = false;
  private readonly box = h('div', { class: 'ph' });
  private readonly status = h('p', { class: 'w-status', role: 'status' });

  constructor(root: HTMLElement, private readonly ctx: PluginContext) {
    root.replaceChildren(this.box);
    this.render(null);
  }

  async load(): Promise<void> {
    try {
      this.state = readGame(await this.ctx.storage.get(KEY)) ?? this.state;
    } catch {
      this.setStatus('! OFFLINE: CHIPS ARE NOT SAVED');
    }
    this.render(null);
  }

  private act(next: GameState): void {
    this.confirmRestart = false;
    if (next === this.state) return this.render(null);
    const previous = this.state;
    this.state = next;
    this.render(previous);
    this.ctx.storage.set(KEY, this.state as unknown as JsonValue).then(
      () => this.status.textContent === NOT_SAVED && this.setStatus(''),
      () => this.setStatus(NOT_SAVED),
    );
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
  }

  // ---------- view ----------

  /** @param previous state before the action (null = no animation) */
  private render(previous: GameState | null): void {
    const parts: (HTMLElement | null)[] = [
      this.header(),
      this.scene(previous),
      this.info(previous),
      this.controls(),
      this.status,
      this.showRules ? this.rules() : null,
    ];
    this.box.replaceChildren(...parts.filter((part): part is HTMLElement => part !== null));
  }

  private header(): HTMLElement {
    const s = this.state;
    return h(
      'div',
      { class: 'top' },
      h('span', { class: 'chips' }, h('span', { class: 'coin', 'aria-hidden': 'true' }), fmt(s.chips)),
      h('span', { class: 'w-label best' }, `BEST ${fmt(s.best)}`),
      h(
        'button',
        {
          class: `w-btn icon${this.showRules ? ' active' : ''}`,
          type: 'button',
          'aria-label': 'Rules',
          title: 'Rules',
          onclick: () => {
            this.showRules = !this.showRules;
            this.render(null);
          },
        },
        '?',
      ),
    );
  }

  /** Shore, 8 ice floes with their multipliers, water and the penguin. */
  private scene(previous: GameState | null): HTMLElement {
    const s = this.state;
    const playing = s.phase !== 'betting';
    const cols = FLOES + 1;
    const track = h('div', { class: 'track' });
    track.style.setProperty('--cols', String(cols));

    for (let i = 0; i <= FLOES; i++) {
      const passed = playing && i < s.position;
      const here = playing && i === s.position;
      const broken = s.phase === 'fallen' && i === s.position;
      const next = s.phase === 'running' && i === s.position + 1;
      track.append(
        h(
          'div',
          { class: `col${i === 0 ? ' shore' : ''}${passed ? ' passed' : ''}${here ? ' here' : ''}${broken ? ' broken' : ''}${next ? ' next' : ''}` },
          h('span', { class: 'mult' }, i === 0 ? 'GO' : short(multiplier(s.level, i))),
          h('span', { class: i === 0 ? 'bank' : 'ice' }),
        ),
      );
    }

    // the penguin: hops from the previous floe, sinks if the floe breaks, cheers when cashing out
    const penguin = h('span', { class: 'penguin' }, penguinSvg());
    const from = previous && previous.phase === 'running' && s.position === previous.position + 1 ? previous.position : s.position;
    penguin.style.setProperty('--from', String(from));
    penguin.style.setProperty('--to', String(s.position));
    if (from !== s.position) penguin.classList.add('hop');
    if (s.phase === 'fallen') penguin.classList.add('sink');
    if (s.phase === 'cashed' && previous?.phase === 'running') penguin.classList.add('cheer');
    track.append(penguin);
    if (s.phase === 'fallen') {
      const splash = h('span', { class: 'splash', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'));
      splash.style.setProperty('--to', String(s.position));
      track.append(splash);
    }
    return h('div', { class: 'scene', 'aria-label': `Penguin on floe ${s.position} of ${FLOES}` }, track, h('div', { class: 'water' }));
  }

  /** Bet chips on the table and what the run is worth. */
  private info(previous: GameState | null): HTMLElement {
    const s = this.state;
    let amount = s.bet;
    let className = '';
    if (s.phase === 'cashed') amount = s.lastWin;
    if (s.phase === 'fallen') className = 'taken';
    const { el, chips } = chipStack(amount, { previous: previous ? this.chipMemory : undefined, className });
    this.chipMemory = chips;

    let text: string;
    let tone = '';
    switch (s.phase) {
      case 'betting':
        text = isBroke(s) ? 'OUT OF CHIPS' : `${s.level.toUpperCase()} · ${Math.round(LEVELS[s.level] * 100)}% SAFE HOPS`;
        break;
      case 'running':
        text = s.position === 0 ? 'HOP ON THE FIRST FLOE!' : `x${short(multiplier(s.level, s.position))} · CASH ${fmt(payout(s))}`;
        break;
      case 'fallen':
        text = `SPLASH! -${fmt(s.bet)}`;
        tone = 'lose';
        break;
      default:
        text = `${s.position === FLOES ? 'OTHER SHORE! ' : 'CASHED '}+${fmt(s.lastWin - s.bet)}`;
        tone = 'win';
    }
    return h('div', { class: 'info' }, h('span', { class: 'pile' }, el), h('span', { class: `message ${tone}`, role: 'status' }, text));
  }

  private controls(): HTMLElement {
    const s = this.state;
    const button = (label: string, onclick: () => void, enabled = true, primary = false) =>
      h('button', { class: `w-btn${primary ? ' primary' : ''}`, type: 'button', disabled: !enabled, onclick }, label);

    if (isBroke(s)) {
      return h('div', { class: 'controls' }, button('RESTART · 100 CHIPS', () => this.act(restart(s)), true, true));
    }
    if (s.phase === 'running') {
      return h(
        'div',
        { class: 'controls play' },
        button('HOP', () => this.act(hop(s)), true, true),
        button(canCashOut(s) ? `CASH OUT · ${fmt(payout(s))}` : 'CASH OUT', () => this.act(cashOut(s)), canCashOut(s)),
      );
    }
    if (s.phase === 'fallen' || s.phase === 'cashed') {
      return h('div', { class: 'controls' }, button('AGAIN', () => this.act(again(s)), true, true));
    }
    return h(
      'div',
      { class: 'controls' },
      h(
        'div',
        { class: 'bet-row' },
        h('button', { class: 'w-btn icon', type: 'button', 'aria-label': 'Lower bet', disabled: s.bet <= 10, onclick: () => this.act(changeBet(s, -1)) }, '-'),
        h('span', { class: 'bet-now' }, h('span', { class: 'w-label' }, 'BET'), h('span', { class: 'amount' }, fmt(s.bet))),
        h('button', { class: 'w-btn icon', type: 'button', 'aria-label': 'Raise bet', disabled: stepBet(s.bet, 1, s.chips) === s.bet, onclick: () => this.act(changeBet(s, 1)) }, '+'),
        button('ALL IN', () => this.act(allIn(s)), Math.floor(s.chips / 10) * 10 !== s.bet),
      ),
      h(
        'div',
        { class: 'levels', role: 'radiogroup', 'aria-label': 'Level' },
        ...(Object.keys(LEVELS) as Level[]).map((level) =>
          h(
            'button',
            { class: `w-btn${level === s.level ? ' active' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(level === s.level), onclick: () => this.act(setLevel(s, level)) },
            level.toUpperCase(),
          ),
        ),
      ),
      h(
        'div',
        { class: 'deal-row' },
        button(`START · ${fmt(s.bet)}`, () => this.act(start(s)), canStart(s), true),
        h(
          'button',
          {
            class: `w-btn${this.confirmRestart ? ' active' : ''}`,
            type: 'button',
            title: 'Start over with 100 chips (the best score stays)',
            onclick: () => {
              if (this.confirmRestart) this.act(restart(s));
              else {
                this.confirmRestart = true;
                this.render(null);
              }
            },
          },
          this.confirmRestart ? 'SURE?' : 'NEW GAME',
        ),
      ),
    );
  }

  private rules(): HTMLElement {
    const lines = [
      'BET, THEN HOP FROM FLOE TO FLOE (8 FLOES)',
      'EVERY SAFE HOP RAISES THE MULTIPLIER',
      'CASH OUT WHENEVER YOU WANT: YOU GET BET x MULTIPLIER',
      'IF THE FLOE BREAKS, THE PENGUIN FALLS AND THE BET IS LOST',
      'THE LAST FLOE IS THE OTHER SHORE: PAID AT ONCE',
      `SAFE HOP: EASY ${LEVELS.easy * 100}% · MEDIUM ${LEVELS.medium * 100}% · HARD ${LEVELS.hard * 100}%`,
      `MULTIPLIER = ${RTP} / CHANCE^HOPS: THE GAME GIVES BACK ${RTP * 100}% ON AVERAGE`,
    ];
    return h(
      'div',
      { class: 'rules', role: 'dialog', 'aria-label': 'Rules' },
      h('span', { class: 'w-label' }, 'RULES · ルール'),
      h('ul', {}, ...lines.map((l) => h('li', {}, l))),
      h('button', { class: 'w-btn primary', type: 'button', onclick: () => { this.showRules = false; this.render(null); } }, 'CLOSE'),
    );
  }
}

let app: PenguinApp | undefined;

export default definePlugin({
  styles: `${styles}\n${chipStyles}`,
  async mount(root, ctx) {
    app = new PenguinApp(root, ctx);
    await app.load();
  },
  unmount() {
    app = undefined;
  },
});
