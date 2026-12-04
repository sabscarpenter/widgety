import { checkKey, checkNetRequest, checkValue } from '../client';
import type { PluginContext } from '../plugin';
import type { JsonValue, NetRequest, NetResponse } from '../protocol';

export interface MockContext extends PluginContext {
  /** What the plugin saved, as the core would store it. */
  readonly data: Map<string, JsonValue>;
  /** When true every storage call fails, like when the server is not reachable. */
  failing: boolean;
  /** Waits until all the storage calls started so far are finished. */
  flush(): Promise<void>;
}

/**
 * A fake core for unit tests: lets a plugin run without the real dashboard, iframe or API.
 * It applies the same rules as the real core (valid keys, JSON values, 100 KB).
 */
export interface MockOptions {
  pluginId?: string;
  data?: Record<string, JsonValue>;
  /** Fake internet: answers the plugin's ctx.net.fetch calls. Without it every call fails. */
  net?: (request: NetRequest) => NetResponse | Promise<NetResponse>;
}

export function createMockContext(options: MockOptions = {}): MockContext {
  const data = new Map<string, JsonValue>(Object.entries(options.data ?? {}).map(([k, v]) => [k, clone(v)]));
  const calls = new Set<Promise<unknown>>();

  const track = <T>(work: () => T): Promise<T> => {
    const promise = Promise.resolve().then(() => {
      if (ctx.failing) throw new Error('Storage not available');
      return work();
    });
    calls.add(promise);
    const forget = () => calls.delete(promise);
    promise.then(forget, forget);
    return promise;
  };

  const ctx: MockContext = {
    pluginId: options.pluginId ?? 'test-plugin',
    data,
    failing: false,
    storage: {
      get: <T extends JsonValue = JsonValue>(key: string) =>
        track(() => {
          checkKey(key);
          return data.has(key) ? (clone(data.get(key)!) as T) : null;
        }),
      set: (key, value) =>
        track(() => {
          checkKey(key);
          checkValue(value);
          data.set(key, clone(value));
        }),
      delete: (key) =>
        track(() => {
          checkKey(key);
          data.delete(key);
        }),
      keys: () => track(() => [...data.keys()]),
    },
    net: {
      fetch: (url, init = {}) =>
        track(() => {
          const method = init.method ?? 'GET';
          checkNetRequest(url, method, init.body);
          if (!options.net) throw new Error('No network in this test');
          return options.net({ url, method, body: init.body });
        }).then((response) => response), // the fake can answer with a value or a promise
    },
    async flush() {
      while (calls.size > 0) await Promise.allSettled([...calls]);
    },
  };
  return ctx;
}

function clone<T extends JsonValue>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
