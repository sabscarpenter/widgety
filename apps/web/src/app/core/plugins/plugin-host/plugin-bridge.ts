import {
  MAX_NET_BODY_BYTES,
  MAX_VALUE_BYTES,
  isPluginToCoreMessage,
  isStorageKey,
  jsonByteLength,
  type JsonValue,
  type NetRequest,
  type NetResponse,
  type RequestMessage,
  type ResponseMessage,
} from '@widgety/plugin-sdk/protocol';

/** Where the core keeps the plugin data and makes its requests (the API in the app, a fake in tests). */
export interface PluginStorageBackend {
  keys(pluginId: string): Promise<string[]>;
  get(pluginId: string, key: string): Promise<JsonValue | null>;
  set(pluginId: string, key: string, value: JsonValue): Promise<void>;
  delete(pluginId: string, key: string): Promise<void>;
  /** Internet access: the server checks the hosts allowed for the plugin. */
  fetch(pluginId: string, request: NetRequest): Promise<NetResponse>;
}

export interface BridgeEvents {
  mounted(): void;
  error(message: string): void;
}

/** A plugin cannot keep more requests than this waiting at the same time (protects the API). */
const MAX_PENDING = 20;

/**
 * Core side of the plugin contract, for ONE plugin instance: receives the messages of the
 * plugin from its private MessagePort, checks them and answers.
 *
 * The plugin id is fixed when the bridge is created (the core knows which iframe owns the
 * port): whatever the plugin writes in its messages, it can only reach its own data.
 */
export class PluginBridge {
  private pending = 0;
  private closed = false;

  constructor(
    private readonly pluginId: string,
    private readonly port: MessagePort,
    private readonly backend: PluginStorageBackend,
    private readonly events: BridgeEvents,
  ) {
    port.onmessage = (event) => void this.receive(event.data);
  }

  close(): void {
    this.closed = true;
    this.port.onmessage = null;
    this.port.close();
  }

  private async receive(data: unknown): Promise<void> {
    if (this.closed || !isPluginToCoreMessage(data)) return; // unknown messages are ignored
    switch (data.kind) {
      case 'mounted':
        return this.events.mounted();
      case 'error':
        return this.events.error(data.message.slice(0, 300));
      case 'request':
        return this.answer(data);
    }
  }

  private async answer(request: RequestMessage): Promise<void> {
    if (this.pending >= MAX_PENDING) return this.reply({ kind: 'response', id: request.id, ok: false, error: 'Too many requests' });
    this.pending++;
    let response: ResponseMessage;
    try {
      response = { kind: 'response', id: request.id, ok: true, result: await this.run(request) };
    } catch (error) {
      response = { kind: 'response', id: request.id, ok: false, error: error instanceof Error ? error.message : 'Storage error' };
    } finally {
      this.pending--;
    }
    this.reply(response);
  }

  private reply(response: ResponseMessage): void {
    if (!this.closed) this.port.postMessage(response);
  }

  /** Runs one method of the contract after checking its parameters. */
  private run(request: RequestMessage): Promise<unknown> {
    const params = request.params as Record<string, unknown>;
    if (request.method === 'storage.keys') return this.backend.keys(this.pluginId);
    if (request.method === 'net.fetch') return this.backend.fetch(this.pluginId, checkNet(params));

    const key = params['key'];
    if (!isStorageKey(key)) throw new Error('Invalid storage key');
    switch (request.method) {
      case 'storage.get':
        return this.backend.get(this.pluginId, key);
      case 'storage.delete':
        return this.backend.delete(this.pluginId, key).then(() => null);
      case 'storage.set': {
        const value = params['value'] as JsonValue;
        const size = jsonByteLength(value);
        if (size < 0 || size > MAX_VALUE_BYTES) throw new Error('Invalid or too big value');
        return this.backend.set(this.pluginId, key, value).then(() => null);
      }
    }
  }
}

/** Shape of a net.fetch request (the server checks it again, with the allowed hosts). */
function checkNet(params: Record<string, unknown>): NetRequest {
  const { url, method = 'GET', body } = params;
  if (typeof url !== 'string' || !url.startsWith('https://')) throw new Error('Only https:// addresses can be used');
  if (method !== 'GET' && method !== 'POST') throw new Error('Only GET or POST');
  if (body !== undefined && (method !== 'POST' || jsonByteLength(body) > MAX_NET_BODY_BYTES)) throw new Error('Invalid request body');
  return body === undefined ? { url, method } : { url, method, body: body as JsonValue };
}
