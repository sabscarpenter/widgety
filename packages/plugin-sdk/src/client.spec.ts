import { createNet, createRpcClient, createStorage } from './client';
import { MAX_VALUE_BYTES, isPluginToCoreMessage, type RequestMessage } from './protocol';

/** Fake core on the other side of a real MessageChannel. */
function connect(answer: (request: RequestMessage) => { ok: true; result: unknown } | { ok: false; error: string }) {
  const channel = new MessageChannel();
  const received: RequestMessage[] = [];
  channel.port2.onmessage = (event: MessageEvent<RequestMessage>) => {
    received.push(event.data);
    channel.port2.postMessage({ kind: 'response', id: event.data.id, ...answer(event.data) });
  };
  const rpc = createRpcClient(channel.port1 as unknown as MessagePort);
  return { rpc, storage: createStorage(rpc.call), received, close: () => { rpc.dispose(); channel.port1.close(); channel.port2.close(); } };
}

describe('RPC client', () => {
  it('sends well-formed requests and resolves with the result', async () => {
    const { storage, received, close } = connect(() => ({ ok: true, result: { a: 1 } }));
    await expect(storage.get('settings')).resolves.toEqual({ a: 1 });
    expect(received).toEqual([{ kind: 'request', id: 1, method: 'storage.get', params: { key: 'settings' } }]);
    expect(isPluginToCoreMessage(received[0])).toBe(true);
    close();
  });

  it('rejects when the core answers with an error', async () => {
    const { storage, close } = connect(() => ({ ok: false, error: 'Plugin not installed' }));
    await expect(storage.set('items', [])).rejects.toThrow('Plugin not installed');
    close();
  });

  it('matches answers to requests by id', async () => {
    const { storage, close } = connect((r) => ({ ok: true, result: r.method === 'storage.get' ? r.params : null }));
    const [a, b] = await Promise.all([storage.get('a'), storage.get('b')]);
    expect(a).toEqual({ key: 'a' });
    expect(b).toEqual({ key: 'b' });
    close();
  });
});

describe('storage checks (before anything is sent)', () => {
  it('refuses invalid keys and values that are too big', async () => {
    const { storage, received, close } = connect(() => ({ ok: true, result: null }));
    await expect(storage.get('../other-plugin')).rejects.toThrow('Invalid storage key');
    await expect(storage.set('', 1)).rejects.toThrow('Invalid storage key');
    await expect(storage.set('big', 'x'.repeat(MAX_VALUE_BYTES))).rejects.toThrow('too big');
    expect(received).toEqual([]);
    close();
  });
});

describe('net.fetch (internet through the core)', () => {
  it('sends https requests to the core and returns its answer', async () => {
    const channel = new MessageChannel();
    const seen: unknown[] = [];
    channel.port2.onmessage = (e: MessageEvent<RequestMessage>) => {
      seen.push(e.data);
      channel.port2.postMessage({ kind: 'response', id: e.data.id, ok: true, result: { status: 200, body: { ok: true } } });
    };
    const rpc = createRpcClient(channel.port1 as unknown as MessagePort);
    const net = createNet(rpc.call);
    await expect(net.fetch('https://api.example.com/x')).resolves.toEqual({ status: 200, body: { ok: true } });
    await net.fetch('https://api.example.com/y', { method: 'POST', body: { a: 1 } });
    expect(seen).toEqual([
      { kind: 'request', id: 1, method: 'net.fetch', params: { url: 'https://api.example.com/x', method: 'GET' } },
      { kind: 'request', id: 2, method: 'net.fetch', params: { url: 'https://api.example.com/y', method: 'POST', body: { a: 1 } } },
    ]);
    rpc.dispose();
    channel.port1.close();
    channel.port2.close();
  });

  it('refuses http, other methods and bodies on GET before sending anything', async () => {
    const net = createNet(() => Promise.reject(new Error('should not be called')));
    await expect(net.fetch('http://api.example.com')).rejects.toThrow('Only https');
    await expect(net.fetch('https://api.example.com', { method: 'DELETE' as 'GET' })).rejects.toThrow('not allowed');
    await expect(net.fetch('https://api.example.com', { body: { a: 1 } })).rejects.toThrow('only with POST');
    await expect(net.fetch('not a url')).rejects.toThrow('Invalid URL');
  });
});
