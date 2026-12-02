import { definePlugin, h, uid, type PluginContext } from '@widgety/plugin-sdk';
import styles from './style.css?inline';

const NOT_SAVED = '! NOT SAVED';

export type Card = { id: string; front: string; back: string };
export type Deck = { id: string; name: string; createdAt: number; cards: Card[] };

/** Each deck is saved under its own key, so a deck can grow up to the 100 KB limit by itself. */
export const DECK_PREFIX = 'deck:';
export const MAX_DECKS = 30;
export const MAX_CARDS = 200;
export const MAX_TEXT = 150;

type View =
  | { name: 'decks' }
  | { name: 'edit'; deckId: string }
  | { name: 'study'; deckId: string; queue: Card[]; missed: Set<string>; flipped: boolean; total: number };

function readDeck(value: unknown): Deck | null {
  const d = value as Partial<Deck> | null;
  if (!d || typeof d.id !== 'string' || typeof d.name !== 'string' || !Array.isArray(d.cards)) return null;
  const cards = d.cards
    .filter((c): c is Card => typeof c?.id === 'string' && typeof c?.front === 'string' && typeof c?.back === 'string')
    .slice(0, MAX_CARDS);
  return { id: d.id, name: d.name, createdAt: typeof d.createdAt === 'number' ? d.createdAt : 0, cards };
}

function shuffle<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const clean = (text: string) => text.trim().slice(0, MAX_TEXT);

class FlashcardsApp {
  private decks: Deck[] = [];
  private view: View = { name: 'decks' };
  /** Deck whose DELETE button was pressed once (press again to confirm). */
  private confirmDelete: string | null = null;
  private readonly box = h('div', { class: 'cards-app' });
  private readonly status = h('p', { class: 'w-status', role: 'status' });

  constructor(root: HTMLElement, private readonly ctx: PluginContext) {
    root.replaceChildren(this.box);
    this.render();
  }

  async load(): Promise<void> {
    try {
      const keys = (await this.ctx.storage.keys()).filter((k) => k.startsWith(DECK_PREFIX));
      const values = await Promise.all(keys.map((k) => this.ctx.storage.get(k)));
      this.decks = values
        .map(readDeck)
        .filter((d): d is Deck => d !== null)
        .sort((a, b) => a.createdAt - b.createdAt);
    } catch {
      this.setStatus('! OFFLINE: CHANGES ARE NOT SAVED');
    }
    this.render();
  }

  private deck(id: string): Deck | undefined {
    return this.decks.find((d) => d.id === id);
  }

  // ---------- changes (each one saved at once) ----------

  private createDeck(name: string): void {
    const n = clean(name);
    if (!n) return;
    if (this.decks.length >= MAX_DECKS) return this.setStatus(`! MAX ${MAX_DECKS} DECKS`);
    const deck: Deck = { id: uid(), name: n, createdAt: Date.now(), cards: [] };
    this.decks = [...this.decks, deck];
    this.save(deck);
    this.go({ name: 'edit', deckId: deck.id }, '.front');
  }

  private addCard(deck: Deck, front: string, back: string): void {
    const f = clean(front);
    const b = clean(back);
    if (!f || !b) return this.setStatus('! WRITE BOTH SIDES');
    if (deck.cards.length >= MAX_CARDS) return this.setStatus(`! MAX ${MAX_CARDS} CARDS`);
    this.update({ ...deck, cards: [...deck.cards, { id: uid(), front: f, back: b }] });
    this.render('.front');
  }

  private removeCard(deck: Deck, cardId: string): void {
    this.update({ ...deck, cards: deck.cards.filter((c) => c.id !== cardId) });
    this.render();
  }

  private deleteDeck(deck: Deck): void {
    if (this.confirmDelete !== deck.id) {
      this.confirmDelete = deck.id;
      return this.render();
    }
    this.confirmDelete = null;
    this.decks = this.decks.filter((d) => d.id !== deck.id);
    this.ctx.storage.delete(DECK_PREFIX + deck.id).then(
      () => this.saved(),
      () => this.setStatus(NOT_SAVED),
    );
    this.go({ name: 'decks' });
  }

  private update(deck: Deck): void {
    this.decks = this.decks.map((d) => (d.id === deck.id ? deck : d));
    this.save(deck);
  }

  private save(deck: Deck): void {
    this.ctx.storage.set(DECK_PREFIX + deck.id, deck).then(
      () => this.saved(),
      () => this.setStatus(NOT_SAVED),
    );
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
  }

  /** A save went well: removes a previous "not saved" error, but keeps other messages. */
  private saved(): void {
    if (this.status.textContent === NOT_SAVED) this.setStatus('');
  }

  // ---------- study ----------

  private study(deck: Deck): void {
    if (deck.cards.length === 0) return;
    this.go({ name: 'study', deckId: deck.id, queue: shuffle(deck.cards), missed: new Set(), flipped: false, total: deck.cards.length });
  }

  /** "GOT IT" removes the card; "AGAIN" puts it back at the end of the queue. */
  private answer(known: boolean): void {
    if (this.view.name !== 'study') return;
    const [card, ...rest] = this.view.queue;
    if (!known) {
      this.view.missed.add(card.id);
      rest.push(card);
    }
    this.view = { ...this.view, queue: rest, flipped: false };
    this.render();
  }

  // ---------- view ----------

  private go(view: View, focus?: string): void {
    this.view = view;
    this.confirmDelete = null;
    this.render(focus);
  }

  private render(focus?: string): void {
    const view = this.view;
    const deck = view.name === 'decks' ? undefined : this.deck(view.deckId);
    let content: HTMLElement;
    if (view.name === 'decks' || !deck) content = this.renderDecks();
    else if (view.name === 'edit') content = this.renderEdit(deck);
    else content = this.renderStudy(deck, view);
    this.box.replaceChildren(content, this.status);
    if (focus) this.box.querySelector<HTMLElement>(focus)?.focus();
  }

  private header(title: string, jp: string, back: boolean, extra?: HTMLElement): HTMLElement {
    return h(
      'div',
      { class: 'head' },
      back && h('button', { class: 'w-btn icon', type: 'button', 'aria-label': 'Back', onclick: () => this.go({ name: 'decks' }) }, '<'),
      h('div', { class: 'title' }, h('span', { class: 'w-label' }, title), h('span', { class: 'w-jp' }, jp)),
      extra,
    );
  }

  private renderDecks(): HTMLElement {
    const input = h('input', { class: 'w-input', type: 'text', placeholder: 'New deck name...', maxLength: MAX_TEXT, 'aria-label': 'New deck name' });
    const form = h(
      'form',
      { class: 'row', onsubmit: (e: Event) => { e.preventDefault(); this.createDeck(input.value); } },
      input,
      h('button', { class: 'w-btn primary icon', type: 'submit', 'aria-label': 'Create deck' }, '+'),
    );
    const list = h('ul', { class: 'list' });
    if (this.decks.length === 0) {
      list.append(h('li', { class: 'empty' }, h('span', { class: 'w-label' }, 'NO DECKS YET'), h('span', { class: 'w-muted' }, 'Create one to start studying')));
    }
    for (const deck of this.decks) {
      const count = deck.cards.length;
      list.append(
        h(
          'li',
          { class: 'deck' },
          h('div', { class: 'deck-info' }, h('span', { class: 'deck-name' }, deck.name), h('span', { class: 'w-label w-muted' }, `${count} CARD${count === 1 ? '' : 'S'}`)),
          h('button', { class: 'w-btn primary', type: 'button', disabled: count === 0, onclick: () => this.study(deck) }, 'STUDY'),
          h('button', { class: 'w-btn', type: 'button', onclick: () => this.go({ name: 'edit', deckId: deck.id }, '.front') }, 'EDIT'),
        ),
      );
    }
    return h('div', { class: 'view' }, this.header('DECKS', 'デッキ', false), form, list);
  }

  private renderEdit(deck: Deck): HTMLElement {
    const confirming = this.confirmDelete === deck.id;
    const del = h(
      'button',
      { class: `w-btn${confirming ? ' primary' : ''}`, type: 'button', onclick: () => this.deleteDeck(deck) },
      confirming ? 'SURE?' : 'DELETE',
    );
    const front = h('input', { class: 'w-input front', type: 'text', placeholder: 'Front (question)', maxLength: MAX_TEXT, 'aria-label': 'Front' });
    const back = h('input', { class: 'w-input back', type: 'text', placeholder: 'Back (answer)', maxLength: MAX_TEXT, 'aria-label': 'Back' });
    const form = h(
      'form',
      { class: 'new-card', onsubmit: (e: Event) => { e.preventDefault(); this.addCard(deck, front.value, back.value); } },
      front,
      back,
      h('button', { class: 'w-btn primary', type: 'submit' }, '+ ADD CARD'),
    );
    const list = h('ul', { class: 'list' });
    if (deck.cards.length === 0) list.append(h('li', { class: 'empty' }, h('span', { class: 'w-label' }, 'NO CARDS YET')));
    for (const card of deck.cards) {
      list.append(
        h(
          'li',
          { class: 'card-row' },
          h('span', { class: 'side' }, card.front),
          h('span', { class: 'arrow', 'aria-hidden': 'true' }, '→'),
          h('span', { class: 'side w-muted' }, card.back),
          h('button', { class: 'w-btn icon del', type: 'button', 'aria-label': `Delete card "${card.front}"`, onclick: () => this.removeCard(deck, card.id) }, 'X'),
        ),
      );
    }
    return h('div', { class: 'view' }, this.header(deck.name.toUpperCase(), `${deck.cards.length} CARDS`, true, del), form, list);
  }

  private renderStudy(deck: Deck, view: Extract<View, { name: 'study' }>): HTMLElement {
    const card = view.queue[0];
    const done = view.total - view.queue.length;
    const counter = h('span', { class: 'w-label' }, `${Math.min(done + 1, view.total)}/${view.total}`);
    const head = this.header(deck.name.toUpperCase(), 'べんきょう', true, counter);

    if (!card) {
      const known = view.total - view.missed.size;
      return h(
        'div',
        { class: 'view' },
        head,
        h(
          'div',
          { class: 'result' },
          h('span', { class: 'w-label' }, 'DECK COMPLETE!'),
          h('span', { class: 'score' }, `${known}/${view.total}`),
          h('span', { class: 'w-muted' }, 'known at the first try'),
          h('div', { class: 'row' },
            h('button', { class: 'w-btn primary', type: 'button', onclick: () => this.study(deck) }, 'AGAIN'),
            h('button', { class: 'w-btn', type: 'button', onclick: () => this.go({ name: 'decks' }) }, 'DECKS'),
          ),
        ),
      );
    }

    const flip = () => {
      if (this.view.name !== 'study') return;
      this.view = { ...this.view, flipped: !this.view.flipped };
      this.render('.flashcard');
    };
    const face = h(
      'button',
      { class: `flashcard${view.flipped ? ' flipped' : ''}`, type: 'button', 'aria-label': view.flipped ? 'Answer. Click to see the question' : 'Question. Click to see the answer', onclick: flip },
      h('span', { class: 'w-label side-label' }, view.flipped ? 'BACK' : 'FRONT'),
      h('span', { class: 'card-text' }, view.flipped ? card.back : card.front),
      h('span', { class: 'w-status' }, view.flipped ? '' : 'CLICK TO FLIP'),
    );
    const progress = h('div', { class: 'progress', 'aria-hidden': 'true' }, h('span', { style: `width:${(done / view.total) * 100}%` }));
    const answers = h(
      'div',
      { class: 'row answers' },
      h('button', { class: 'w-btn', type: 'button', disabled: !view.flipped, onclick: () => this.answer(false) }, 'AGAIN'),
      h('button', { class: 'w-btn primary', type: 'button', disabled: !view.flipped, onclick: () => this.answer(true) }, 'GOT IT'),
    );
    return h('div', { class: 'view' }, head, progress, face, answers);
  }
}

let app: FlashcardsApp | undefined;

export default definePlugin({
  styles,
  async mount(root, ctx) {
    app = new FlashcardsApp(root, ctx);
    await app.load();
  },
  unmount() {
    app = undefined;
  },
});
