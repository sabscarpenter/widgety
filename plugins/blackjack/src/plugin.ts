import { definePlugin, h, type JsonValue, type PluginContext } from '@widgety/plugin-sdk';
import { cardElement } from './cards';
import { chipStack } from './chips';
import {
  BET_STEPS,
  MIN_BET,
  PAIRS_PAYTABLE,
  SIDE_STEPS,
  TT_PAYTABLE,
  canDeal,
  canDouble,
  canHit,
  canSplit,
  allIn,
  canAllIn,
  deal,
  double,
  handValue,
  hit,
  insure,
  isBroke,
  net,
  newGame,
  nextRound,
  readGame,
  restart,
  split,
  stand,
  stepBet,
  totalStake,
  type Card,
  type GameState,
  type Hand,
  type Outcome,
} from './engine';
import chipStyles from './chips.css?inline';
import styles from './style.css?inline';

/** Storage key of the whole game (chips, best score, shoe, current hand). */
export const KEY = 'game';
const NOT_SAVED = '! NOT SAVED';

const fmt = (n: number) => n.toLocaleString('en-US');

const OUTCOME_LABEL: Record<Outcome, string> = {
  blackjack: 'BLACKJACK',
  win: 'WIN',
  push: 'PUSH',
  lose: 'LOSE',
  bust: 'BUST',
};

class BlackjackApp {
  private state: GameState = newGame();
  /** Cards already on screen: only the new ones play the "deal" animation. */
  private seen = new Set<string>();
  private holeWasHidden = true;
  private showRules = false;
  /** Chips drawn in each stack at the last render: the new ones drop on the stack. */
  private chipMemory: Record<string, number[]> = {};
  private nextChipMemory: Record<string, number[]> = {};
  /** NEW GAME pressed once: press again (SURE?) to really start over. */
  private confirmRestart = false;
  private readonly box = h('div', { class: 'bj' });
  private readonly status = h('p', { class: 'w-status', role: 'status' });

  /** The slot can be resized: the cards are fitted again. */
  private readonly onResize = () => this.fitHands();

  constructor(root: HTMLElement, private readonly ctx: PluginContext) {
    root.replaceChildren(this.box);
    this.render(false);
    window.addEventListener('resize', this.onResize);
  }

  destroy(): void {
    window.removeEventListener('resize', this.onResize);
  }

  /**
   * Overlaps the cards of each hand just enough to fit its share of the table: the hands never
   * go out of their column, so the HIT/STAND and DOUBLE/SPLIT buttons never cover them.
   */
  private fitHands(): void {
    const area = this.box.querySelector<HTMLElement>('.hands');
    if (!area) return;
    const rows = [...area.querySelectorAll<HTMLElement>('.hand .cards')];
    const share = (area.clientWidth - 8 * (rows.length - 1)) / Math.max(1, rows.length) - 10; // gap, padding, border
    for (const row of rows) {
      const cards = row.children.length;
      const width = (row.firstElementChild as HTMLElement | null)?.offsetWidth ?? 0;
      if (cards < 2 || width === 0) continue;
      // visible part of every card after the first: between 6px and 24px
      const step = Math.max(6, Math.min(24, Math.floor((share - width) / (cards - 1))));
      row.style.setProperty('--step', `${step}px`);
    }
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
    if (next === this.state) return;
    this.state = next;
    this.confirmRestart = false;
    this.render(true);
    this.ctx.storage.set(KEY, this.state as unknown as JsonValue).then(
      () => this.status.textContent === NOT_SAVED && this.setStatus(''),
      () => this.setStatus(NOT_SAVED),
    );
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
  }

  private setBet(field: 'bet' | 'pairsBet' | 'ttBet', direction: 1 | -1): void {
    const s = this.state;
    const steps = field === 'bet' ? BET_STEPS : SIDE_STEPS;
    const max = s.chips - (totalStake(s) - s[field]); // the other bets stay on the table
    this.act({ ...s, [field]: stepBet(steps, s[field], direction, max) });
  }

  // ---------- view ----------

  /** A stack of chips that remembers what it showed: changed chips drop only when `animate`. */
  private stack(key: string, amount: number, animate: boolean, options: { small?: boolean; max?: number; className?: string; dropAll?: boolean } = {}): HTMLElement {
    const { el, chips } = chipStack(amount, {
      ...options,
      previous: animate ? (this.chipMemory[key] ?? []) : undefined,
      dropAll: animate && options.dropAll && !this.chipMemory[key],
    });
    this.nextChipMemory[key] = chips;
    return el;
  }

  private render(animate: boolean): void {
    const s = this.state;
    this.nextChipMemory = {};
    const newCards: HTMLElement[] = [];
    const card = (key: string, c: Card | null, extra = '') => {
      const el = cardElement(c, extra);
      if (animate && !this.seen.has(key)) newCards.push(el);
      return el;
    };
    const seen = new Set<string>();

    // dealer
    const dealerCards = s.dealer.map((c, i) => {
      const hidden = i === 1 && s.holeHidden;
      const key = `d${i}${c}`;
      seen.add(key);
      const flip = i === 1 && !hidden && this.holeWasHidden && animate ? 'flip' : '';
      return card(key, hidden ? null : c, flip);
    });
    const dealerTotal = s.dealer.length === 0 ? '' : s.holeHidden ? String(handValue([s.dealer[0]]).total) : this.totalText(s.dealer, true);

    // player hands
    const hands = s.hands.map((hand, hi) => {
      const cards = hand.cards.map((c, ci) => {
        const key = `h${hi}c${ci}${c}`;
        seen.add(key);
        return card(key, c);
      });
      return this.handView(hand, hi, cards, animate);
    });

    const parts: (HTMLElement | null)[] = [
      this.header(),
      h(
        'div',
        { class: 'zone dealer' },
        h('div', { class: 'zone-head' }, h('span', { class: 'w-label' }, 'DEALER'), dealerTotal && h('span', { class: 'total' }, dealerTotal)),
        h('div', { class: `cards${dealerCards.length === 0 ? ' empty' : ''}` }, ...dealerCards),
      ),
      this.message(),
      // player: HIT / STAND on the left, the hands in the middle, DOUBLE / SPLIT on the right.
      // The three columns never overlap: the buttons cannot cover the cards, also after a split.
      s.phase === 'betting'
        ? this.spots(animate)
        : h(
            'div',
            { class: `zone player${s.hands.length > 1 ? ' split' : ''}` },
            h('div', { class: 'side left' }, ...this.playButtons(['HIT', 'STAND'])),
            h('div', { class: 'hands' }, ...hands),
            h('div', { class: 'side right' }, ...this.playButtons(['DOUBLE', 'SPLIT'])),
          ),
      this.sideResults(),
      this.controls(),
      this.status,
      this.showRules ? this.rules() : null,
    ];
    this.box.replaceChildren(...parts.filter((part): part is HTMLElement => part !== null));
    this.fitHands();

    // deal animation: new cards slide in one after the other; the results (chips paid or
    // taken, message) come after the last card (--reveal)
    newCards.forEach((el, i) => {
      el.classList.add('deal');
      el.style.animationDelay = `${i * 0.13}s`;
    });
    this.box.style.setProperty('--reveal', newCards.length ? `${newCards.length * 0.13 + 0.15}s` : '0s');
    this.chipMemory = this.nextChipMemory;
    this.seen = seen;
    this.holeWasHidden = s.holeHidden;
  }

  private totalText(cards: readonly Card[], final: boolean): string {
    const { total, soft } = handValue(cards);
    return soft && total < 21 && !final ? `${total - 10}/${total}` : String(total);
  }

  /** Betting circles in the middle of the table, with the chips of each bet. */
  private spots(animate: boolean): HTMLElement {
    const s = this.state;
    const spot = (key: string, label: string, amount: number, main = false) =>
      h(
        'div',
        { class: `spot${main ? ' main' : ''}${amount === 0 ? ' off' : ''}` },
        h('div', { class: 'ring' }, this.stack(key, amount, animate)),
        h('span', { class: 'spot-label' }, label),
      );
    return h('div', { class: 'zone spots' }, spot('pairs', 'PAIRS', s.pairsBet), spot('bet', 'BET', s.bet, true), spot('tt', '21+3', s.ttBet));
  }

  private handView(hand: Hand, index: number, cards: HTMLElement[], animate: boolean): HTMLElement {
    const s = this.state;
    const active = s.phase === 'playing' && index === s.active;
    // the bet stays on the table next to the cards; at the end the dealer pays it or takes it
    const won = hand.outcome === 'win' || hand.outcome === 'blackjack';
    const taken = hand.outcome === 'lose' || hand.outcome === 'bust';
    const bet = this.stack(`hand${index}`, hand.bet, animate, { small: true, max: 3, className: taken ? 'taken' : '' });
    const paid = won ? this.stack(`paid${index}`, hand.payout - hand.bet, animate, { small: true, max: 3, className: 'paid', dropAll: true }) : null;
    return h(
      'div',
      { class: `hand${active ? ' active' : ''}${hand.outcome ? ` ${hand.outcome}` : ''}` },
      h('div', { class: 'cards' }, ...cards),
      h(
        'div',
        { class: 'hand-info' },
        h('span', { class: 'total' }, this.totalText(hand.cards, hand.done)),
        h('span', { class: 'hand-bet' }, bet, paid, h('span', { class: 'bet-amount' }, `${fmt(hand.bet)}${hand.doubled ? ' x2' : ''}`)),
        hand.outcome && h('span', { class: 'tag' }, OUTCOME_LABEL[hand.outcome]),
      ),
    );
  }

  private header(): HTMLElement {
    return h(
      'div',
      { class: 'top' },
      h('span', { class: 'chips' }, h('span', { class: 'coin', 'aria-hidden': 'true' }), fmt(this.state.chips)),
      h('span', { class: 'w-label best' }, `BEST ${fmt(this.state.best)}`),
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

  private message(): HTMLElement {
    const s = this.state;
    let text: string;
    let tone = '';
    if (isBroke(s)) {
      text = 'OUT OF CHIPS';
      tone = 'lose';
    } else if (s.phase === 'betting') {
      text = 'PLACE YOUR BET';
    } else if (s.phase === 'insurance') {
      text = 'INSURANCE?';
    } else if (s.phase === 'playing') {
      // split hands are played right to left: the right one is "hand 1"
      text = s.hands.length > 1 ? `HAND ${s.hands.length - s.active} OF ${s.hands.length}` : 'YOUR MOVE';
    } else {
      const result = net(s);
      const blackjack = s.hands.some((hand) => hand.outcome === 'blackjack');
      text = result > 0 ? `${blackjack ? 'BLACKJACK! ' : 'YOU WIN '}+${fmt(result)}` : result < 0 ? `YOU LOSE -${fmt(-result)}` : 'PUSH';
      tone = result > 0 ? 'win' : result < 0 ? 'lose' : '';
    }
    return h('div', { class: `message ${tone}`, role: 'status' }, text);
  }

  private sideResults(): HTMLElement | null {
    const s = this.state;
    const parts: string[] = [];
    if (s.pairs) parts.push(`PAIRS ${s.pairs.payout ? `${s.pairs.name} +${fmt(s.pairs.payout - s.pairs.bet)}` : 'LOST'}`);
    if (s.tt) parts.push(`21+3 ${s.tt.payout ? `${s.tt.name} +${fmt(s.tt.payout - s.tt.bet)}` : 'LOST'}`);
    if (s.insuranceResult !== null) parts.push(s.insuranceResult ? `INSURANCE +${fmt(s.insuranceResult - s.insurance)}` : 'INSURANCE LOST');
    return parts.length ? h('div', { class: 'sides' }, ...parts.map((p) => h('span', { class: p.includes('+') ? 'won' : '' }, p))) : null;
  }

  /** Small buttons on the sides of the cards, only while the player is playing. */
  private playButtons(labels: ('HIT' | 'STAND' | 'DOUBLE' | 'SPLIT')[]): HTMLElement[] {
    const s = this.state;
    if (s.phase !== 'playing') return [];
    const actions = {
      HIT: { run: hit, enabled: canHit(s), primary: true },
      STAND: { run: stand, enabled: canHit(s), primary: true },
      DOUBLE: { run: double, enabled: canDouble(s), primary: false },
      SPLIT: { run: split, enabled: canSplit(s), primary: false },
    };
    return labels.map((label) => {
      const a = actions[label];
      return h(
        'button',
        { class: `w-btn${a.primary ? ' primary' : ''}`, type: 'button', disabled: !a.enabled, onclick: () => this.act(a.run(s)) },
        label,
      );
    });
  }

  private controls(): HTMLElement | null {
    const s = this.state;
    const button = (label: string, onclick: () => void, enabled = true, primary = false) =>
      h('button', { class: `w-btn${primary ? ' primary' : ''}`, type: 'button', disabled: !enabled, onclick }, label);

    if (isBroke(s)) {
      return h('div', { class: 'controls one' }, button('RESTART · 100 CHIPS', () => this.act(restart(s)), true, true));
    }
    switch (s.phase) {
      case 'betting':
        return h(
          'div',
          { class: 'controls betting' },
          h(
            'div',
            { class: 'bets' },
            this.stepper('BET', s.bet, 'bet'),
            this.stepper('PAIRS', s.pairsBet, 'pairsBet'),
            this.stepper('21+3', s.ttBet, 'ttBet'),
          ),
          h(
            'div',
            { class: 'deal-row' },
            button('ALL IN', () => this.act(allIn(s)), canAllIn(s)),
            button(`DEAL · ${fmt(totalStake(s))}`, () => this.act(deal(s)), canDeal(s), true),
            h(
              'button',
              {
                class: `w-btn restart${this.confirmRestart ? ' active' : ''}`,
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
      case 'insurance':
        return h(
          'div',
          { class: 'controls two' },
          button(`INSURE · ${fmt(s.bet / 2)}`, () => this.act(insure(s, true)), true, true),
          button('NO THANKS', () => this.act(insure(s, false))),
        );
      case 'playing':
        return null; // the play buttons are next to the cards (playButtons)
      default:
        return h('div', { class: 'controls one' }, button('NEW HAND', () => this.act(nextRound(s)), true, true));
    }
  }

  private stepper(label: string, value: number, field: 'bet' | 'pairsBet' | 'ttBet'): HTMLElement {
    const s = this.state;
    const min = field === 'bet' ? MIN_BET : 0;
    const max = s.chips - (totalStake(s) - s[field]);
    const steps = field === 'bet' ? BET_STEPS : SIDE_STEPS;
    return h(
      'div',
      { class: 'stepper' },
      h('span', { class: 'w-label' }, label),
      h(
        'div',
        { class: 'stepper-row' },
        h('button', { class: 'w-btn icon', type: 'button', 'aria-label': `Lower ${label}`, disabled: value <= min, onclick: () => this.setBet(field, -1) }, '-'),
        h('span', { class: `amount${value === 0 ? ' off' : ''}` }, value === 0 ? 'OFF' : fmt(value)),
        h('button', { class: 'w-btn icon', type: 'button', 'aria-label': `Raise ${label}`, disabled: stepBet(steps, value, 1, max) === value, onclick: () => this.setBet(field, 1) }, '+'),
      ),
    );
  }

  private rules(): HTMLElement {
    const pay = (table: Record<string, number>) => Object.entries(table).map(([name, x]) => `${name} ${x}:1`);
    const lines = [
      '6 DECKS · BLACKJACK PAYS 3:2',
      'DEALER STANDS ON ALL 17s AND PEEKS FOR BLACKJACK',
      'DOUBLE ON ANY 2 CARDS, ALSO AFTER A SPLIT',
      'SPLIT TWO CARDS OF EQUAL VALUE, ONCE · SPLIT ACES GET 1 CARD',
      'INSURANCE (HALF THE BET) PAYS 2:1',
    ];
    return h(
      'div',
      { class: 'rules', role: 'dialog', 'aria-label': 'Rules' },
      h('span', { class: 'w-label' }, 'RULES · ルール'),
      h('ul', {}, ...lines.map((l) => h('li', {}, l))),
      h('span', { class: 'w-label' }, 'PERFECT PAIRS'),
      h('ul', {}, ...pay(PAIRS_PAYTABLE).map((l) => h('li', {}, l))),
      h('span', { class: 'w-label' }, '21+3 (YOUR 2 CARDS + DEALER UP CARD)'),
      h('ul', {}, ...pay(TT_PAYTABLE).map((l) => h('li', {}, l))),
      h('button', { class: 'w-btn primary', type: 'button', onclick: () => { this.showRules = false; this.render(false); } }, 'CLOSE'),
    );
  }
}

let app: BlackjackApp | undefined;

export default definePlugin({
  styles: `${styles}
${chipStyles}`,
  async mount(root, ctx) {
    app = new BlackjackApp(root, ctx);
    await app.load();
  },
  unmount() {
    app?.destroy();
    app = undefined;
  },
});
