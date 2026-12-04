import { definePlugin, h, type JsonValue, type PluginContext } from '@widgety/plugin-sdk';
import { metaLine, parseSearch, searchRequest, type Kind, type Title } from './anilist';
import styles from './style.css?inline';

/** Storage: one list per kind ("anime", "manga"), plus the last view. */
export const VIEW_KEY = 'view';
/** Wait after the last key before asking AniList. */
const TYPE_DELAY_MS = 350;
/** Titles per list: about 150 bytes each, well inside the 100 KB of a storage value. */
export const MAX_ENTRIES = 300;

/** A title in one of the lists: to watch / to read (done = false) or watched / read. */
export interface Entry extends Title {
  done: boolean;
  added: number;
  doneAt: number | null;
}

type Tab = 'todo' | 'done';
type View = { kind: Kind; tab: Tab };

const WORDS: Record<Kind, { todo: string; done: string; again: string; add: string; empty: string; jp: string }> = {
  anime: { todo: 'TO WATCH', done: 'WATCHED', again: 'REWATCH', add: 'Add an anime...', empty: 'WHAT TO WATCH?', jp: 'なにをみる？' },
  manga: { todo: 'TO READ', done: 'READ', again: 'REREAD', add: 'Add a manga...', empty: 'WHAT TO READ?', jp: 'なにをよむ？' },
};

function readEntries(value: unknown): Entry[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (e): e is Entry => !!e && typeof e.id === 'number' && typeof e.title === 'string' && typeof e.done === 'boolean',
  );
}

function readView(value: unknown): View {
  const v = value as Partial<View> | null;
  return { kind: v?.kind === 'manga' ? 'manga' : 'anime', tab: v?.tab === 'done' ? 'done' : 'todo' };
}

class AnimeMangaApp {
  private view: View = { kind: 'anime', tab: 'todo' };
  private readonly lists: Record<Kind, Entry[]> = { anime: [], manga: [] };
  private suggestions: Title[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private asked = 0;

  private readonly kinds = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Kind' });
  private readonly tabs = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'List' });
  private readonly input = h('input', {
    class: 'w-input',
    type: 'search',
    autocomplete: 'off',
    'aria-label': 'Search',
    oninput: () => this.typed(),
    onkeydown: (e: Event) => {
      const key = (e as KeyboardEvent).key;
      if (key === 'Enter' && this.suggestions[0]) {
        e.preventDefault();
        void this.add(this.suggestions[0]);
      } else if (key === 'Escape') {
        this.closeSuggestions();
      }
    },
    onblur: () => this.closeSuggestions(),
  });
  private readonly suggest = h('ul', { class: 'suggest', role: 'listbox' });
  private readonly items = h('ul', { class: 'items', 'aria-live': 'polite' });
  private readonly status = h('p', { class: 'w-status', role: 'status' });

  constructor(root: HTMLElement, private readonly ctx: PluginContext) {
    root.replaceChildren(
      h(
        'div',
        { class: 'am' },
        this.kinds,
        this.tabs,
        h('div', { class: 'add' }, this.input, this.suggest),
        this.items,
        this.status,
        h('p', { class: 'credit' }, 'DATA: ANILIST.CO'),
      ),
    );
  }

  async load(): Promise<void> {
    try {
      const [view, anime, manga] = await Promise.all([
        this.ctx.storage.get(VIEW_KEY),
        this.ctx.storage.get('anime'),
        this.ctx.storage.get('manga'),
      ]);
      this.view = readView(view);
      this.lists.anime = readEntries(anime);
      this.lists.manga = readEntries(manga);
    } catch {
      this.setStatus('! OFFLINE');
    }
    this.render();
  }

  destroy(): void {
    clearTimeout(this.timer);
  }

  // ---------- search ----------

  private typed(): void {
    clearTimeout(this.timer);
    const text = this.input.value.trim();
    if (text.length < 2) return this.closeSuggestions();
    this.timer = setTimeout(() => void this.search(text), TYPE_DELAY_MS);
  }

  private async search(text: string): Promise<void> {
    const ask = ++this.asked;
    const kind = this.view.kind;
    let found: Title[];
    try {
      const { url, ...init } = searchRequest(kind, text);
      const answer = await this.ctx.net.fetch(url, init);
      if (answer.status === 429) throw new Error('AniList is busy, try again in a minute');
      if (answer.status !== 200) throw new Error(`AniList answered ${answer.status}`);
      found = parseSearch(answer.body, kind);
      this.setStatus(found.length ? '' : 'NOTHING FOUND');
    } catch (error) {
      if (ask === this.asked) this.setStatus(`! ${error instanceof Error ? error.message.toUpperCase() : 'ANILIST NOT REACHABLE'}`);
      return;
    }
    // an older answer, another kind, or the field was left meanwhile
    if (ask !== this.asked || kind !== this.view.kind || document.activeElement !== this.input) return;
    this.suggestions = found;
    const list = this.lists[kind];
    this.suggest.replaceChildren(
      ...found.map((t) => {
        const known = list.find((e) => e.id === t.id);
        return h(
          'li',
          {
            role: 'option',
            // mousedown (not click): it comes before the field loses the focus
            onmousedown: (e: Event) => {
              e.preventDefault();
              void this.add(t);
            },
          },
          h('span', { class: 's-title' }, t.title),
          h(
            'span',
            { class: 's-meta' },
            metaLine(t),
            known ? h('b', {}, ` · ${known.done ? WORDS[kind].done : 'IN LIST'}`) : '',
          ),
        );
      }),
    );
    this.suggest.classList.toggle('open', found.length > 0);
  }

  private closeSuggestions(): void {
    this.suggestions = [];
    this.suggest.classList.remove('open');
    this.suggest.replaceChildren();
  }

  // ---------- lists ----------

  /** Adds a title to the "to watch / to read" list of the current kind. */
  private async add(t: Title): Promise<void> {
    const kind = this.view.kind;
    const list = this.lists[kind];
    this.input.value = '';
    this.closeSuggestions();
    const known = list.find((e) => e.id === t.id);
    if (known) {
      this.view = { kind, tab: known.done ? 'done' : 'todo' };
      this.setStatus(`ALREADY IN ${known.done ? WORDS[kind].done : WORDS[kind].todo}`);
      return this.render();
    }
    if (list.length >= MAX_ENTRIES) return this.setStatus(`! LIST FULL (${MAX_ENTRIES} TITLES)`);
    this.lists[kind] = [{ ...t, done: false, added: Date.now(), doneAt: null }, ...list];
    this.view = { kind, tab: 'todo' };
    this.setStatus(`ADDED TO ${WORDS[kind].todo}`);
    this.render();
    await this.save(kind);
  }

  /** Moves a title between "to watch" and "watched" (or "to read" and "read"). */
  private async toggleDone(entry: Entry): Promise<void> {
    const kind = this.view.kind;
    this.lists[kind] = this.lists[kind].map((e) =>
      e.id === entry.id ? { ...e, done: !e.done, doneAt: e.done ? null : Date.now() } : e,
    );
    this.setStatus(entry.done ? `BACK TO ${WORDS[kind].todo}` : `MOVED TO ${WORDS[kind].done}`);
    this.render();
    await this.save(kind);
  }

  private async remove(entry: Entry): Promise<void> {
    const kind = this.view.kind;
    this.lists[kind] = this.lists[kind].filter((e) => e.id !== entry.id);
    this.setStatus('REMOVED');
    this.render();
    await this.save(kind);
  }

  private async save(kind: Kind): Promise<void> {
    try {
      await this.ctx.storage.set(kind, this.lists[kind] as unknown as JsonValue);
    } catch {
      this.setStatus('! NOT SAVED');
    }
  }

  private setView(view: View): void {
    this.view = view;
    this.closeSuggestions();
    this.input.value = '';
    this.setStatus('');
    this.render();
    this.ctx.storage.set(VIEW_KEY, view).catch(() => undefined);
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
  }

  // ---------- view ----------

  private render(): void {
    const { kind, tab } = this.view;
    const words = WORDS[kind];
    const list = this.lists[kind];
    const segButton = (label: string, active: boolean, onclick: () => void, count?: number) =>
      h(
        'button',
        { class: `w-btn${active ? ' active' : ''}`, type: 'button', role: 'radio', 'aria-checked': String(active), onclick },
        label,
        count !== undefined ? h('span', { class: 'count' }, String(count)) : '',
      );

    this.kinds.replaceChildren(
      segButton('ANIME', kind === 'anime', () => this.setView({ kind: 'anime', tab })),
      segButton('MANGA', kind === 'manga', () => this.setView({ kind: 'manga', tab })),
    );
    const todo = list.filter((e) => !e.done);
    const done = list.filter((e) => e.done);
    this.tabs.replaceChildren(
      segButton(words.todo, tab === 'todo', () => this.setView({ kind, tab: 'todo' }), todo.length),
      segButton(words.done, tab === 'done', () => this.setView({ kind, tab: 'done' }), done.length),
    );
    this.input.placeholder = words.add;

    // to watch: newest first; watched: the last one finished first
    const shown = tab === 'todo' ? todo : [...done].sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
    if (shown.length === 0) {
      this.items.replaceChildren(
        h(
          'li',
          { class: 'empty' },
          h('span', { class: 'w-label' }, tab === 'todo' ? words.empty : `NOTHING ${words.done} YET`),
          h('span', { class: 'w-jp' }, tab === 'todo' ? words.jp : 'まだない'),
        ),
      );
      return;
    }
    this.items.replaceChildren(
      ...shown.map((e) =>
        h(
          'li',
          { class: `entry${e.done ? ' done' : ''}` },
          h('div', { class: 'entry-text' }, h('span', { class: 'e-title', title: e.title }, e.title), h('span', { class: 'e-meta' }, metaLine(e))),
          h(
            'button',
            {
              class: 'w-btn mark',
              type: 'button',
              title: e.done ? `Back to ${words.todo.toLowerCase()}` : `Mark as ${words.done.toLowerCase()}`,
              onclick: () => void this.toggleDone(e),
            },
            e.done ? words.again : 'DONE',
          ),
          h(
            'button',
            { class: 'w-btn icon remove', type: 'button', title: 'Remove', 'aria-label': `Remove ${e.title}`, onclick: () => void this.remove(e) },
            '×',
          ),
        ),
      ),
    );
  }
}

let app: AnimeMangaApp | undefined;

export default definePlugin({
  styles,
  async mount(root, ctx) {
    app = new AnimeMangaApp(root, ctx);
    await app.load();
  },
  unmount() {
    app?.destroy();
    app = undefined;
  },
});
