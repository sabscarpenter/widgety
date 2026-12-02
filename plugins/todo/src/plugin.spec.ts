import { createMockContext, describePluginContract } from '@widgety/plugin-sdk/testing';
import manifest from '../plugin.json';
import plugin, { KEY, type Task } from './plugin';

describePluginContract({ plugin, manifest });

async function mount(data: Record<string, Task[]> = {}) {
  const root = document.createElement('div');
  document.body.append(root); // checkboxes fire "change" only when they are in the document
  const ctx = createMockContext({ pluginId: 'todo', data });
  await plugin.mount(root, ctx);
  const input = root.querySelector<HTMLInputElement>('input[type=text]')!;
  const add = async (text: string) => {
    input.value = text;
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await ctx.flush();
  };
  const texts = () => [...root.querySelectorAll('.task .text')].map((el) => el.textContent);
  return { root, ctx, add, texts };
}

afterEach(() => {
  plugin.unmount?.();
  document.body.replaceChildren();
});

describe('To-do plugin', () => {
  it('restores the saved tasks', async () => {
    const { texts, root } = await mount({ [KEY]: [{ id: '1', text: 'Study', done: false }, { id: '2', text: 'Gym', done: true }] });
    expect(texts()).toEqual(['Study', 'Gym']);
    expect(root.querySelector('.counter')?.textContent).toBe('1 LEFT');
  });

  it('adds a task and saves it', async () => {
    const { add, texts, ctx } = await mount();
    await add('  Buy milk  ');
    await add('   ');
    expect(texts()).toEqual(['Buy milk']);
    expect(ctx.data.get(KEY)).toMatchObject([{ text: 'Buy milk', done: false }]);
  });

  it('ticks, filters, deletes and clears tasks', async () => {
    const { add, texts, root, ctx } = await mount();
    await add('A');
    await add('B');
    root.querySelector<HTMLInputElement>('.task input')!.click(); // tick A
    await ctx.flush();
    expect(ctx.data.get(KEY)).toMatchObject([{ text: 'A', done: true }, { text: 'B', done: false }]);

    const filter = (label: string) =>
      [...root.querySelectorAll<HTMLButtonElement>('.filters button')].find((b) => b.textContent === label)!.click();
    filter('DONE');
    expect(texts()).toEqual(['A']);
    filter('OPEN');
    expect(texts()).toEqual(['B']);
    filter('ALL');

    root.querySelector<HTMLButtonElement>('.task:nth-child(2) .del')!.click(); // delete B
    [...root.querySelectorAll<HTMLButtonElement>('.footer button')][0].click(); // clear done (A)
    await ctx.flush();
    expect(texts()).toEqual([]);
    expect(ctx.data.get(KEY)).toEqual([]);
  });

  it('ignores corrupted saved data', async () => {
    const { texts } = await mount({ [KEY]: [{ id: 1 } as unknown as Task] });
    expect(texts()).toEqual([]);
  });
});
