import type { JsonValue, ResponseMessage } from '@widgety/plugin-sdk/protocol';
import { PluginBridge, type PluginStorageBackend } from './plugin-bridge';
import { pluginDocument } from './plugin-document';

/** Real MessageChannel: port1 to the bridge (core), port2 plays the plugin. */
function setup(backend: Partial<PluginStorageBackend> = {}) {
  const store = new Map<string, JsonValue>();
  const full: PluginStorageBackend = {
    keys: vi.fn(async () => [...store.keys()]),
    get: vi.fn(async (_p: string, k: string) => store.get(k) ?? null),
    set: vi.fn(async (_p: string, k: string, v: JsonValue) => void store.set(k, v)),
    delete: vi.fn(async (_p: string, k: string) => void store.delete(k)),
    fetch: vi.fn(async () => ({ status: 200, body: { trains: [] } })),
    ...backend,
  };
  const events = { mounted: vi.fn(), error: vi.fn() };
  const channel = new MessageChannel();
  const bridge = new PluginBridge('todo', channel.port1, full, events);
  const responses: ResponseMessage[] = [];
  channel.port2.onmessage = (e: MessageEvent<ResponseMessage>) => responses.push(e.data);

  const send = (message: unknown) => channel.port2.postMessage(message);
  const request = async (id: number, method: string, params: unknown) => {
    send({ kind: 'request', id, method, params });
    await vi.waitFor(() => {
      if (!responses.some((r) => r.id === id)) throw new Error('waiting');
    });
    return responses.find((r) => r.id === id)!;
  };
  const done = () => {
    bridge.close();
    channel.port2.close();
  };
  return { backend: full, events, send, request, done };
}

describe('PluginBridge', () => {
  it('answers storage requests, always for its own plugin id', async () => {
    const { backend, request, done } = setup();
    expect(await request(1, 'storage.set', { key: 'items', value: [1, 2] })).toEqual({ kind: 'response', id: 1, ok: true, result: null });
    expect(await request(2, 'storage.get', { key: 'items' })).toMatchObject({ ok: true, result: [1, 2] });
    expect(await request(3, 'storage.keys', {})).toMatchObject({ ok: true, result: ['items'] });
    expect(backend.set).toHaveBeenCalledWith('todo', 'items', [1, 2]);
    done();
  });

  it('ignores a pluginId written by the plugin in its params', async () => {
    const { backend, request, done } = setup();
    await request(1, 'storage.get', { key: 'items', pluginId: 'flashcards' });
    expect(backend.get).toHaveBeenCalledWith('todo', 'items');
    done();
  });

  it('refuses invalid keys, values and unknown methods', async () => {
    const { backend, request, send, done } = setup();
    expect(await request(1, 'storage.get', { key: '../x' })).toMatchObject({ ok: false, error: 'Invalid storage key' });
    expect(await request(2, 'storage.set', { key: 'a', value: 'x'.repeat(200_000) })).toMatchObject({ ok: false });
    send({ kind: 'request', id: 3, method: 'users.list', params: {} }); // not part of the contract: no answer
    expect(await request(4, 'storage.keys', {})).toMatchObject({ ok: true });
    expect(backend.set).not.toHaveBeenCalled();
    done();
  });

  it('forwards net.fetch with its own plugin id, only https', async () => {
    const { backend, request, done } = setup();
    expect(await request(1, 'net.fetch', { url: 'https://www.lefrecce.it/x', method: 'GET' })).toMatchObject({ ok: true, result: { status: 200 } });
    expect(backend.fetch).toHaveBeenCalledWith('todo', { url: 'https://www.lefrecce.it/x', method: 'GET' });
    expect(await request(2, 'net.fetch', { url: 'http://www.lefrecce.it/x' })).toMatchObject({ ok: false });
    expect(await request(3, 'net.fetch', { url: 'https://a.it', method: 'GET', body: { a: 1 } })).toMatchObject({ ok: false });
    expect(backend.fetch).toHaveBeenCalledTimes(1);
    done();
  });

  it('turns backend failures into error answers', async () => {
    const { request, done } = setup({ get: async () => { throw new Error('Plugin not installed'); } });
    expect(await request(1, 'storage.get', { key: 'a' })).toEqual({ kind: 'response', id: 1, ok: false, error: 'Plugin not installed' });
    done();
  });

  it('forwards mounted and error events', async () => {
    const { events, send, done } = setup();
    send({ kind: 'mounted' });
    send({ kind: 'error', message: 'boom' });
    await vi.waitFor(() => expect(events.error).toHaveBeenCalledWith('boom'));
    expect(events.mounted).toHaveBeenCalledOnce();
    done();
  });
});

describe('pluginDocument', () => {
  it('loads only the bundle and blocks network access with a CSP', () => {
    const html = pluginDocument('http://localhost:4300/plugins/todo/index.js');
    expect(html).toContain('<script type="module" src="http://localhost:4300/plugins/todo/index.js"></script>');
    expect(html).toContain("connect-src 'none'");
    expect(html).toContain('script-src http://localhost:4300;');
  });

  it('escapes the bundle URL', () => {
    const html = pluginDocument('http://localhost:4300/plugins/x/"><script>alert(1)</script>.js');
    expect(html).not.toContain('"><script>alert(1)');
  });
});
