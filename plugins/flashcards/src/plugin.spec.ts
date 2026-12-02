import { createMockContext, describePluginContract } from '@widgety/plugin-sdk/testing';
import manifest from '../plugin.json';
import plugin, { DECK_PREFIX, type Deck } from './plugin';

describePluginContract({ plugin, manifest });

const spanish: Deck = {
  id: 'es',
  name: 'Spanish',
  createdAt: 1,
  cards: [
    { id: 'c1', front: 'hola', back: 'hello' },
    { id: 'c2', front: 'gato', back: 'cat' },
  ],
};

async function mount(decks: Deck[] = []) {
  const root = document.createElement('div');
  const ctx = createMockContext({
    pluginId: 'flashcards',
    data: Object.fromEntries(decks.map((d) => [DECK_PREFIX + d.id, d])),
  });
  await plugin.mount(root, ctx);
  const click = (label: string) => {
    const button = [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === label);
    if (!button) throw new Error(`No button "${label}"`);
    button.click();
  };
  const submit = (values: Record<string, string>) => {
    for (const [selector, value] of Object.entries(values)) root.querySelector<HTMLInputElement>(selector)!.value = value;
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
  };
  return { root, ctx, click, submit };
}

afterEach(() => plugin.unmount?.());

describe('Flashcards plugin', () => {
  it('lists the saved decks', async () => {
    const { root } = await mount([spanish]);
    expect(root.querySelector('.deck-name')?.textContent).toBe('Spanish');
    expect(root.textContent).toContain('2 CARDS');
  });

  it('creates a deck, adds cards and saves each deck under its own key', async () => {
    const { ctx, submit, root } = await mount();
    submit({ 'input[type=text]': 'Japanese' });
    expect(root.querySelector('.new-card')).not.toBeNull(); // now editing the new deck
    submit({ '.front': 'ねこ', '.back': 'cat' });
    submit({ '.front': 'only front', '.back': '' }); // refused
    await ctx.flush();

    const [key] = [...ctx.data.keys()];
    expect(key.startsWith(DECK_PREFIX)).toBe(true);
    expect(ctx.data.get(key)).toMatchObject({ name: 'Japanese', cards: [{ front: 'ねこ', back: 'cat' }] });
    expect(root.textContent).toContain('WRITE BOTH SIDES');
  });

  it('studies a deck: flip, again, got it, score', async () => {
    const { click, root } = await mount([spanish]);
    click('STUDY');
    expect(root.querySelector<HTMLButtonElement>('.answers button')!.disabled).toBe(true); // flip first

    root.querySelector<HTMLButtonElement>('.flashcard')!.click();
    expect(root.querySelector('.side-label')?.textContent).toBe('BACK');
    click('AGAIN'); // first card goes back in the queue
    root.querySelector<HTMLButtonElement>('.flashcard')!.click();
    click('GOT IT');
    root.querySelector<HTMLButtonElement>('.flashcard')!.click();
    click('GOT IT');

    expect(root.textContent).toContain('DECK COMPLETE!');
    expect(root.querySelector('.score')?.textContent).toBe('1/2');
  });

  it('deletes a deck only after confirmation', async () => {
    const { click, ctx, root } = await mount([spanish]);
    click('EDIT');
    click('DELETE');
    expect(ctx.data.has(DECK_PREFIX + 'es')).toBe(true);
    click('SURE?');
    await ctx.flush();
    expect(ctx.data.has(DECK_PREFIX + 'es')).toBe(false);
    expect(root.textContent).toContain('NO DECKS YET');
  });
});
