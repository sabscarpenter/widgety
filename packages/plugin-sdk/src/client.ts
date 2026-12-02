import type { PluginStorage } from './plugin';
import {
  MAX_VALUE_BYTES,
  isResponseMessage,
  isStorageKey,
  jsonByteLength,
  type JsonValue,
  type MethodName,
  type MethodParams,
  type MethodResult,
  type RequestMessage,
} from './protocol';

/** Something that can send a message and receive the answers (a MessagePort in the browser). */
export interface MessageEndpoint {
  postMessage(message: unknown): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  removeEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
  start?(): void;
}

export type CallFn = <M extends MethodName>(method: M, params: MethodParams<M>) => Promise<MethodResult<M>>;

/** How long the plugin waits for an answer from the core. */
const REQUEST_TIMEOUT_MS = 15_000;

/** Request/response over the port: each request has an id, the answer comes back with the same id. */
export function createRpcClient(port: MessageEndpoint): { call: CallFn; dispose(): void } {
  let nextId = 1;
  const pending = new Map<number, { resolve(v: unknown): void; reject(e: Error): void; timer: ReturnType<typeof setTimeout> }>();

  const onMessage = (event: MessageEvent) => {
    const data: unknown = event.data;
    if (!isResponseMessage(data)) return;
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    clearTimeout(request.timer);
    if (data.ok) request.resolve(data.result);
    else request.reject(new Error(data.error));
  };
  port.addEventListener('message', onMessage);
  port.start?.();

  const call: CallFn = (method, params) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${method}: no answer from the core`));
      }, REQUEST_TIMEOUT_MS);
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      const message: RequestMessage = { kind: 'request', id, method, params } as RequestMessage;
      port.postMessage(message);
    });

  return {
    call,
    dispose() {
      port.removeEventListener('message', onMessage);
      for (const { reject, timer } of pending.values()) {
        clearTimeout(timer);
        reject(new Error('Plugin disconnected'));
      }
      pending.clear();
    },
  };
}

/** Checks done on the plugin side too, so a mistake is reported at once with a clear message. */
export function checkKey(key: string): void {
  if (!isStorageKey(key)) {
    throw new Error(`Invalid storage key "${key}": use 1-100 letters, digits or . _ : -`);
  }
}

export function checkValue(value: JsonValue): void {
  const size = jsonByteLength(value);
  if (size < 0) throw new Error('The value cannot be saved: it is not JSON');
  if (size > MAX_VALUE_BYTES) throw new Error(`The value is too big (${size} bytes, max ${MAX_VALUE_BYTES})`);
}

/** The `ctx.storage` object given to plugins, built on top of the RPC calls. */
export function createStorage(call: CallFn): PluginStorage {
  return {
    async get<T extends JsonValue = JsonValue>(key: string) {
      checkKey(key);
      return (await call('storage.get', { key })) as T | null;
    },
    async set(key, value) {
      checkKey(key);
      checkValue(value);
      await call('storage.set', { key, value });
    },
    async delete(key) {
      checkKey(key);
      await call('storage.delete', { key });
    },
    keys: () => call('storage.keys', {}),
  };
}
