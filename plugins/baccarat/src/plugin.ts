import { definePlugin, h, type JsonValue, type PluginContext } from '@widgety/plugin-sdk';
import { cardElement } from './cards';
import { chipStack } from './chips';
import {
  MIN_BET,
  PAYS,
  SPOTS,
  allIn,
  canDeal,
  changeBet,
  clearBets,
  deal,
  isBroke,
  net,
  newGame,
  nextRound,
  readGame,
  restart,
  score,
  stepBet,
  totalStake,
  type GameState,
  type Spot,
} from './engine';
import chipStyles from './chips.css?inline';
import styles from './style.css?inline';

/** Storage key of the whole game (chips, best score, shoe, bets). */
export const KEY = 'game';
const NOT_SAVED = '! NOT SAVED';

const fmt = (n: number) => n.toLocaleString('en-US');

const SPOT_LABEL: Record<Spot, string> = {
  playerPair: 'P.PAIR',
  player: 'PLAYER',
  tie: 'TIE',
  banker: 'BANKER',
  bankerPair: 'B.PAIR',
};

/** Seconds between two dealt cards. */
const CARD_GAP = 0.18;

class BaccaratApp {
  private state: GameState = newGame();
  private selected: Spot = 'player';
  private showRules = false;
  private confirmRestart = false;
  /** Chips drawn on each spot at the last render: the new ones are put on the pile. */
  private chipMemory: Record<string, number[]> = {};
  private readonly box = h('div', { class: 'bc' });
  private readonly status = h('p', { class: 'w-status', role: 'status' });

  constructor(root: HTMLElement, private readonly ctx: PluginContext) {
    root.replaceChildren(this.box);
    this.render(false);
  }

  async load(): Promise<void> {
    try {
      this.state = readGame(await this.ctx.storage.get(KEY)) ?? this.state;
    } catch {
      this.setStatus('! OFFLINE: CHIPS ARE NOT SAVED');
    }
    this.render(false);
  }

  /** Every action: new state, redraw, save (the core can remove the plugin at any time). */
  private act(next: GameState): void {
    this.confirmRestart = false;
    if (next === this.state) return this.render(false);
    const dealt = next.phase === 'done' && this.state.phase === 'betting';
    this.state = next;
    this.render(true, dealt);
    this.ctx.storage.set(KEY, this.state as unknown as JsonValue).then(
      () => this.status.textContent === NOT_SAVED && this.setStatus(''),
      () => this.setStatus(NOT_SAVED),
    );
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
  }

  // ---------- view ----------

  /**
   * @param animate chips that changed are put on the piles
   * @param dealt   a hand was just dealt: cards come one by one, then the result
   */
  private render(animate: boolean, dealt = false): void {
    const s = this.state;
    const cardCount = s.player.length + s.banker.length;
    const reveal = dealt ? cardCount * CARD_GAP + 0.25 : 0;
    this.box.style.setProperty('--reveal', `${reveal}s`);

    const parts: (HTMLElement | null)[] = [
      this.header(),
      h('div', { class: 'table' }, this.side('player', dealt), this.side('banker', dealt)),
      this.message(dealt),
      this.spots(animate),
      this.controls(),
      this.status,
      this.showRules ? this.rules() : null,
    ];
    this.box.replaceChildren(...parts.filter((part): part is HTMLElement => part !== null));
  }

  /** PLAYER or BANKER side of the table, with its cards and score. */
  private side(who: 'player' | 'banker', dealt: boolean): HTMLElement {
    const s = this.state;
    const cards = who === 'player' ? s.player : s.banker;
    // dealing order: P1 B1 P2 B2, then Player's third card and Banker's third card
    const order = (i: number) => (i < 2 ? i * 2 + (who === 'banker' ? 1 : 0) : who === 'player' ? 4 : 4 + (s.player.length > 2 ? 1 : 0));
    const els = cards.map((card, i) => {
      const el = cardElement(card, dealt ? 'deal' : '');
      if (dealt) el.style.animationDelay = `${order(i) * CARD_GAP}s`;
      return el;
    });
    const won = s.winner === who;
    return h(
      'div',
      { class: `side ${who}${won ? ' won' : ''}` },
      h(
        'div',
        { class: 'side-head' },
        h('span', { class: 'w-label' }, who === 'player' ? 'PLAYER' : 'BANKER'),
        cards.length > 0 && h('span', { class: 'total' }, String(score(cards))),
      ),
      h('div', { class: 'cards' }, ...els),
    );
  }

  private header(): HTMLElement {
    const s = this.state;
    return h(
      'div',
      { class: 'top' },
      h('span', { class: 'chips' }, h('span', { class: 'coin', 'aria-hidden': 'true' }), fmt(s.chips)),
      // last results, like the bead road of a casino table
      h(
        'span',
        { class: 'road', 'aria-label': `Last results: ${s.history.slice(-10).join(' ') || 'none'}` },
        ...s.history.slice(-10).map((r) => h('i', { class: `bead ${r}` }, r)),
      ),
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
            this.render(false);
          },
        },
        '?',
      ),
    );
  }

  private message(dealt: boolean): HTMLElement {
    const s = this.state;
    let text = 'PLACE YOUR BETS';
    let tone = '';
    if (s.phase === 'done' && s.winner) {
      const p = score(s.player);
      const b = score(s.banker);
      const result = net(s);
      const head = s.winner === 'tie' ? `TIE ${p}-${b}` : s.winner === 'player' ? `PLAYER WINS ${p}-${b}` : `BANKER WINS ${b}-${p}`;
      text = `${head} · ${result > 0 ? '+' : result < 0 ? '-' : ''}${fmt(Math.abs(result))}`;
      tone = result > 0 ? 'win' : result < 0 ? 'lose' : '';
    } else if (isBroke(this.state)) {
      text = 'OUT OF CHIPS';
      tone = 'lose';
    }
    return h('div', { class: `message ${tone}${dealt ? ' late' : ''}`, role: 'status' }, text);
  }

  /** The five betting spots of the table, with the chips of each bet. */
  private spots(animate: boolean): HTMLElement {
    const s = this.state;
    const memory: Record<string, number[]> = {};
    const betting = s.phase === 'betting';
    const row = h(
      'div',
      { class: 'spots', role: 'radiogroup', 'aria-label': 'Bets' },
      ...SPOTS.map((spot) => {
        const bet = s.bets[spot];
        const payout = s.payouts[spot];
        // after the hand: a winning bet becomes the payout (new chips on the pile), a lost one is taken
        const amount = !betting && payout > 0 ? payout : bet;
        const lost = !betting && bet > 0 && payout === 0;
        const { el, chips } = chipStack(amount, {
          previous: animate ? (this.chipMemory[spot] ?? []) : undefined,
          className: lost ? 'taken' : '',
        });
        memory[spot] = chips;
        const selected = betting && this.selected === spot;
        return h(
          'button',
          {
            class: `spot ${spot}${selected ? ' selected' : ''}${bet === 0 ? ' off' : ''}${!betting && payout > bet ? ' won' : ''}`,
            type: 'button',
            role: 'radio',
            'aria-checked': String(selected),
            'aria-label': `${SPOT_LABEL[spot]} pays ${PAYS[spot]}, bet ${bet}`,
            disabled: !betting,
            onclick: () => {
              this.selected = spot;
              this.render(false);
            },
          },
          h('span', { class: 'ring' }, el),
          h('span', { class: 'spot-label' }, SPOT_LABEL[spot]),
          h('span', { class: 'spot-pays' }, bet > 0 ? fmt(bet) : PAYS[spot]),
        );
      }),
    );
    this.chipMemory = memory;
    return row;
  }

  private controls(): HTMLElement {
    const s = this.state;
    const button = (label: string, onclick: () => void, enabled = true, primary = false, cls = '') =>
      h('button', { class: `w-btn${primary ? ' primary' : ''}${cls ? ` ${cls}` : ''}`, type: 'button', disabled: !enabled, onclick }, label);

    if (s.phase === 'done') {
      return h(
        'div',
        { class: 'controls' },
        isBroke(s)
          ? button('RESTART · 100 CHIPS', () => this.act(restart(s)), true, true)
          : button('NEW HAND', () => this.act(nextRound(s)), true, true),
      );
    }
    if (isBroke(s)) {
      return h('div', { class: 'controls' }, button('RESTART · 100 CHIPS', () => this.act(restart(s)), true, true));
    }
    const spot = this.selected;
    const max = s.chips - (totalStake(s) - s.bets[spot]);
    return h(
      'div',
      { class: 'controls' },
      h(
        'div',
        { class: 'bet-row' },
        h('button', { class: 'w-btn icon', type: 'button', 'aria-label': `Lower ${SPOT_LABEL[spot]}`, disabled: s.bets[spot] === 0, onclick: () => this.act(changeBet(s, spot, -1)) }, '-'),
        h('span', { class: 'bet-now' }, h('span', { class: 'w-label' }, SPOT_LABEL[spot]), h('span', { class: 'amount' }, s.bets[spot] ? fmt(s.bets[spot]) : 'OFF')),
        h('button', { class: 'w-btn icon', type: 'button', 'aria-label': `Raise ${SPOT_LABEL[spot]}`, disabled: stepBet(s.bets[spot], 1, max) === s.bets[spot], onclick: () => this.act(changeBet(s, spot, 1)) }, '+'),
        button('ALL IN', () => this.act(allIn(s, spot)), Math.floor(max / 10) * 10 >= MIN_BET && Math.floor(max / 10) * 10 !== s.bets[spot]),
      ),
      h(
        'div',
        { class: 'deal-row' },
        button('CLEAR', () => this.act(clearBets(s)), totalStake(s) > 0),
        button(`DEAL · ${fmt(totalStake(s))}`, () => this.act(deal(s)), canDeal(s), true),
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
                this.render(false);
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
      '8 DECKS · NO COMMISSION',
      'CARDS: ACE 1, 2-9 FACE VALUE, 10 AND FACES 0',
      'ONLY THE LAST DIGIT COUNTS (7+8 = 5)',
      'NATURAL 8 OR 9 ON THE FIRST TWO CARDS: NO MORE CARDS',
      'PLAYER DRAWS ON 0-5, STANDS ON 6-7',
      'IF PLAYER STANDS, BANKER DRAWS ON 0-5',
      "OTHERWISE BANKER DRAWS: ON 0-2 ALWAYS; ON 3 UNLESS PLAYER'S 3RD CARD IS 8; ON 4 IF IT IS 2-7; ON 5 IF 4-7; ON 6 IF 6-7",
    ];
    const pays = [
      'PLAYER 1:1',
      'BANKER 1:1 · WINNING WITH 6 PAYS 1:2',
      'TIE 8:1 · PLAYER AND BANKER BETS COME BACK',
      'PLAYER PAIR / BANKER PAIR 11:1 (FIRST TWO CARDS)',
    ];
    return h(
      'div',
      { class: 'rules', role: 'dialog', 'aria-label': 'Rules' },
      h('span', { class: 'w-label' }, 'RULES · ルール'),
      h('ul', {}, ...lines.map((l) => h('li', {}, l))),
      h('span', { class: 'w-label' }, 'PAYS'),
      h('ul', {}, ...pays.map((l) => h('li', {}, l))),
      h('button', { class: 'w-btn primary', type: 'button', onclick: () => { this.showRules = false; this.render(false); } }, 'CLOSE'),
    );
  }
}

let app: BaccaratApp | undefined;

export default definePlugin({
  styles: `${styles}\n${chipStyles}`,
  async mount(root, ctx) {
    app = new BaccaratApp(root, ctx);
    await app.load();
  },
  unmount() {
    app = undefined;
  },
});
