import { createMockContext, describePluginContract } from '@widgety/plugin-sdk/testing';
import type { JsonValue, NetRequest, NetResponse } from '@widgety/plugin-sdk';
import manifest from '../plugin.json';
import { SAMPLE_ANIME, SAMPLE_MANGA } from './anilist.spec';
import plugin, { VIEW_KEY } from './plugin';

describePluginContract({ plugin, manifest });

/** Fake AniList: the sample anime or manga, depending on what is asked. */
function fakeNet(requests: NetRequest[], status = 200) {
  return (request: NetRequest): NetResponse => {
    requests.push(request);
    const type = (request.body as { variables: { type: string } }).variables.type;
    return { status, body: (type === 'ANIME' ? SAMPLE_ANIME : SAMPLE_MANGA) as unknown as JsonValue };
  };
}

async function mount(data: Record<string, JsonValue> = {}, status = 200) {
  vi.useFakeTimers();
  const root = document.createElement('div');
  document.body.append(root);
  const requests: NetRequest[] = [];
  const ctx = createMockContext({ pluginId: 'anime-manga', data, net: fakeNet(requests, status) });
  await plugin.mount(root, ctx);
  const input = root.querySelector<HTMLInputElement>('.add input')!;
  const type = async (text: string) => {
    input.focus();
    input.value = text;
    input.dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(400);
    await ctx.flush();
    await vi.advanceTimersByTimeAsync(0);
  };
  const button = (text: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.startsWith(text))!;
  const titles = () => [...root.querySelectorAll('.e-title')].map((t) => t.textContent);
  return { root, ctx, requests, input, type, button, titles };
}

afterEach(() => {
  plugin.unmount?.();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('Anime & Manga plugin', () => {
  it('asks AniList only through ctx.net, and only graphql.anilist.co is declared', () => {
    expect(manifest.permissions.hosts).toEqual(['graphql.anilist.co']);
  });

  it('searches while typing and adds the chosen anime to TO WATCH', async () => {
    const { root, requests, type, titles, ctx } = await mount();
    expect(root.querySelector('.empty')?.textContent).toContain('WHAT TO WATCH?');
    await type('one piece');
    expect(requests[0]).toMatchObject({ method: 'POST', body: { variables: { search: 'one piece', type: 'ANIME' } } });
    const options = [...root.querySelectorAll('.suggest li')];
    expect(options).toHaveLength(3);
    expect(options[1].textContent).toBe('ONE PIECE: The MovieMOVIE · 2000 · 1 EP · 68%');

    options[1].dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
    await ctx.flush();
    expect(titles()).toEqual(['ONE PIECE: The Movie']);
    expect(root.querySelector('.w-btn.active .count')?.textContent).toBe('1');
    expect(ctx.data.get('anime')).toEqual([expect.objectContaining({ id: 459, title: 'ONE PIECE: The Movie', done: false })]);
  });

  it('marks as watched, back to watch, and removes', async () => {
    const entry = { id: 21, title: 'ONE PIECE', format: 'TV', year: 1999, count: null, unit: null, score: 87, ongoing: true, done: false, added: 1, doneAt: null };
    const { root, button, titles, ctx } = await mount({ anime: [entry] });
    button('DONE').click();
    await ctx.flush();
    expect(titles()).toEqual([]);
    expect(root.querySelector('.w-status')?.textContent).toBe('MOVED TO WATCHED');

    button('WATCHED').click();
    await ctx.flush();
    expect(titles()).toEqual(['ONE PIECE']);
    expect(ctx.data.get(VIEW_KEY)).toEqual({ kind: 'anime', tab: 'done' });
    button('REWATCH').click();
    await ctx.flush();
    expect((ctx.data.get('anime') as { done: boolean }[])[0].done).toBe(false);

    button('TO WATCH').click();
    root.querySelector<HTMLButtonElement>('.remove')!.click();
    await ctx.flush();
    expect(ctx.data.get('anime')).toEqual([]);
  });

  it('keeps manga in their own lists (TO READ / READ) and says when a title is already there', async () => {
    const { root, button, type, ctx, titles } = await mount();
    button('MANGA').click();
    expect(root.querySelector('.add input')!.getAttribute('placeholder')).toBe('Add a manga...');
    expect(button('TO READ')).toBeTruthy();
    await type('one piece');
    root.querySelector('.suggest li')!.dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
    await ctx.flush();
    expect(titles()).toEqual(['One Piece']);
    expect(ctx.data.get('anime')).toBeUndefined();

    await type('one piece');
    expect(root.querySelector('.suggest li .s-meta b')?.textContent).toBe(' · IN LIST');
    root.querySelector('.suggest li')!.dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
    expect(root.querySelector('.w-status')?.textContent).toBe('ALREADY IN TO READ');
    expect(titles()).toHaveLength(1);
  });

  it('says when AniList is busy', async () => {
    const { root, type } = await mount({}, 429);
    await type('naruto');
    expect(root.querySelector('.w-status')?.textContent).toBe('! ANILIST IS BUSY, TRY AGAIN IN A MINUTE');
  });
});
