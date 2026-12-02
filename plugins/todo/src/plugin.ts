import { definePlugin, h, uid, type PluginContext } from '@widgety/plugin-sdk';
import styles from './style.css?inline';

const NOT_SAVED = '! NOT SAVED';

export type Task = { id: string; text: string; done: boolean };
type Filter = 'all' | 'open' | 'done';

/** Storage key of the task list. */
export const KEY = 'items';
export const MAX_TASKS = 200;
export const MAX_TEXT = 120;

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'ALL' },
  { id: 'open', label: 'OPEN' },
  { id: 'done', label: 'DONE' },
];

/** Keeps only well-formed tasks: saved data could come from an older version. */
function readTasks(value: unknown): Task[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((t): t is Task => typeof t?.id === 'string' && typeof t?.text === 'string' && typeof t?.done === 'boolean')
    .slice(0, MAX_TASKS);
}

class TodoApp {
  private tasks: Task[] = [];
  private filter: Filter = 'all';

  private readonly input = h('input', {
    class: 'w-input',
    type: 'text',
    placeholder: 'New task...',
    maxLength: MAX_TEXT,
    'aria-label': 'New task',
  });
  private readonly list = h('ul', { class: 'list' });
  private readonly filters = h('div', { class: 'filters', role: 'group', 'aria-label': 'Filter' });
  private readonly counter = h('span', { class: 'w-label counter' });
  private readonly clearButton = h('button', { class: 'w-btn', type: 'button', onclick: () => this.clearDone() }, 'CLEAR DONE');
  private readonly status = h('p', { class: 'w-status', role: 'status' });

  constructor(root: HTMLElement, private readonly ctx: PluginContext) {
    const form = h(
      'form',
      {
        class: 'add',
        onsubmit: (e: Event) => {
          e.preventDefault();
          this.add(this.input.value);
        },
      },
      this.input,
      h('button', { class: 'w-btn primary icon', type: 'submit', 'aria-label': 'Add task' }, '+'),
    );
    root.replaceChildren(
      h(
        'div',
        { class: 'todo' },
        form,
        h('div', { class: 'bar' }, this.filters, this.counter),
        this.list,
        h('div', { class: 'footer' }, this.status, this.clearButton),
      ),
    );
    this.render();
  }

  async load(): Promise<void> {
    try {
      this.tasks = readTasks(await this.ctx.storage.get(KEY));
    } catch {
      this.setStatus('! OFFLINE: CHANGES ARE NOT SAVED');
    }
    this.render();
  }

  add(text: string): void {
    const clean = text.trim().slice(0, MAX_TEXT);
    if (!clean) return;
    if (this.tasks.length >= MAX_TASKS) {
      this.setStatus(`! MAX ${MAX_TASKS} TASKS`);
      return;
    }
    this.tasks = [...this.tasks, { id: uid(), text: clean, done: false }];
    this.input.value = '';
    if (this.filter === 'done') this.filter = 'all';
    this.changed();
  }

  private toggle(id: string): void {
    this.tasks = this.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
    this.changed();
  }

  private remove(id: string): void {
    this.tasks = this.tasks.filter((t) => t.id !== id);
    this.changed();
  }

  private clearDone(): void {
    this.tasks = this.tasks.filter((t) => !t.done);
    this.changed();
  }

  /** Every change is saved at once: the core can remove the plugin at any time. */
  private changed(): void {
    this.render();
    this.ctx.storage.set(KEY, this.tasks).then(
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

  private render(): void {
    this.filters.replaceChildren(
      ...FILTERS.map((f) =>
        h(
          'button',
          {
            class: `w-btn${f.id === this.filter ? ' active' : ''}`,
            type: 'button',
            'aria-pressed': String(f.id === this.filter),
            onclick: () => {
              this.filter = f.id;
              this.render();
            },
          },
          f.label,
        ),
      ),
    );

    const open = this.tasks.filter((t) => !t.done).length;
    this.counter.textContent = `${open} LEFT`;
    this.clearButton.disabled = open === this.tasks.length;

    const visible = this.tasks.filter((t) => this.filter === 'all' || (this.filter === 'done') === t.done);
    if (visible.length === 0) {
      const text = this.tasks.length === 0 ? 'NO TASKS YET' : 'NOTHING HERE';
      this.list.replaceChildren(h('li', { class: 'empty' }, h('span', { class: 'w-label' }, text), h('span', { class: 'w-jp' }, 'タスクなし')));
      return;
    }
    this.list.replaceChildren(
      ...visible.map((t) =>
        h(
          'li',
          { class: `task${t.done ? ' done' : ''}` },
          h(
            'label',
            {},
            h('input', { class: 'w-check', type: 'checkbox', checked: t.done, onchange: () => this.toggle(t.id) }),
            // inner inline span: the strike line is drawn on each line of the text (style.css)
            h('span', { class: 'text' }, h('span', { class: 'strike' }, t.text)),
          ),
          h(
            'button',
            { class: 'w-btn icon del', type: 'button', 'aria-label': `Delete "${t.text}"`, onclick: () => this.remove(t.id) },
            'X',
          ),
        ),
      ),
    );
  }
}

let app: TodoApp | undefined;

export default definePlugin({
  styles,
  async mount(root, ctx) {
    app = new TodoApp(root, ctx);
    await app.load();
  },
  unmount() {
    app = undefined;
  },
});
