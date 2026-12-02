import { createRpcClient, createStorage } from './client';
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
