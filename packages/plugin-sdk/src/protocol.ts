/**
 * Widgety plugin contract – the messages exchanged between the core and a plugin.
 *
 * This file is the ONLY thing the core and the plugins share. It has no dependencies,
 * so the core (Angular) can import it without importing any plugin code.
 *
 * Flow (see docs/widgety.tex, "Plugin runtime and message protocol"):
 *   1. the core creates a sandboxed iframe and loads the plugin bundle in it;
 *   2. plugin -> core (window.postMessage):  { type: 'ready', contractVersion }
 *   3. core -> plugin (window.postMessage):  { type: 'init', context } + a private MessagePort
 *   4. everything else goes through that port:
 *        plugin -> core: request { id, method, params } | mounted | error
 *        core -> plugin: response { id, ok, result | error }
 *
 * Changing anything here is a breaking change for every plugin: bump CONTRACT_VERSION.
 * Adding a new method is not: plugins built before simply do not call it (net.fetch was
 * added this way, contract v1 stays the same for the existing plugins).
 */

/** Version of the contract. Only breaking changes increase it. */
export const CONTRACT_VERSION = 1;

/** Marks the window messages that belong to the contract (other scripts may post messages too). */
export const MESSAGE_TAG = 'widgety-plugin';

/** Any value that survives JSON.stringify / JSON.parse unchanged. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** Keys of the plugin storage: letters, digits and . _ : - (e.g. "items", "deck:spanish"). */
export const STORAGE_KEY_PATTERN = /^[A-Za-z0-9._:-]{1,100}$/;

/** Largest value a plugin can save under one key (same limit as the database). */
export const MAX_VALUE_BYTES = 100 * 1024;

export function isStorageKey(key: unknown): key is string {
  return typeof key === 'string' && STORAGE_KEY_PATTERN.test(key);
}

/** Size in bytes of the JSON text of a value, or -1 if it cannot be turned into JSON. */
export function jsonByteLength(value: unknown): number {
  try {
    const text = JSON.stringify(value);
    return text === undefined ? -1 : new TextEncoder().encode(text).length;
  } catch {
    return -1;
  }
}

// ---------------------------------------------------------------------------
// Services offered by the core
// ---------------------------------------------------------------------------

/** Every method a plugin can call, with its parameters and its result. */
export interface PluginApi {
  /** Value saved under key, or null if there is none. */
  'storage.get': { params: { key: string }; result: JsonValue | null };
  /** Saves (or replaces) the value under key. */
  'storage.set': { params: { key: string; value: JsonValue }; result: null };
  /** Deletes the value under key (no error if it does not exist). */
  'storage.delete': { params: { key: string }; result: null };
  /** All the keys saved by this plugin for the current user. */
  'storage.keys': { params: Record<string, never>; result: string[] };
  /**
   * Internet access through the core: only HTTPS, only to the hosts listed in the plugin's
   * manifest (permissions.hosts) and allowed by the catalog. The plugin page itself can
   * never reach the network (sandbox + CSP).
   */
  'net.fetch': { params: NetRequest; result: NetResponse };
}

export interface NetRequest {
  url: string;
  method?: 'GET' | 'POST';
  /** JSON body, POST only (max 20 KB). */
  body?: JsonValue;
}

export interface NetResponse {
  status: number;
  /** Parsed JSON when the server answers with JSON, otherwise the text (or null). */
  body: JsonValue | string | null;
}

/** Biggest JSON body a plugin can send. */
export const MAX_NET_BODY_BYTES = 20 * 1024;

export type MethodName = keyof PluginApi;
export type MethodParams<M extends MethodName> = PluginApi[M]['params'];
export type MethodResult<M extends MethodName> = PluginApi[M]['result'];

export const METHODS: readonly MethodName[] = ['storage.get', 'storage.set', 'storage.delete', 'storage.keys', 'net.fetch'];

export function isMethodName(value: unknown): value is MethodName {
  return typeof value === 'string' && (METHODS as readonly string[]).includes(value);
}

// ---------------------------------------------------------------------------
// Handshake (window.postMessage)
// ---------------------------------------------------------------------------

/** plugin -> core: the bundle is loaded and waits for its context. */
export interface ReadyMessage {
  tag: typeof MESSAGE_TAG;
  type: 'ready';
  contractVersion: number;
}

/** Information the core gives to the plugin when it starts. */
export interface InitContext {
  contractVersion: number;
  /** Id of the plugin, as registered in the catalog. */
  pluginId: string;
}

/** core -> plugin: sent together with the MessagePort used for everything else. */
export interface InitMessage {
  tag: typeof MESSAGE_TAG;
  type: 'init';
  context: InitContext;
}

// ---------------------------------------------------------------------------
// Messages on the private port
// ---------------------------------------------------------------------------

export interface RequestMessage<M extends MethodName = MethodName> {
  kind: 'request';
  id: number;
  method: M;
  params: MethodParams<M>;
}

/** plugin -> core: mount() finished, the plugin is on screen. */
export interface MountedMessage {
  kind: 'mounted';
}

/** plugin -> core: an error the plugin did not handle. */
export interface ErrorMessage {
  kind: 'error';
  message: string;
}

export type ResponseMessage =
  | { kind: 'response'; id: number; ok: true; result: unknown }
  | { kind: 'response'; id: number; ok: false; error: string };

export type PluginToCoreMessage = RequestMessage | MountedMessage | ErrorMessage;
export type CoreToPluginMessage = ResponseMessage;

// ---------------------------------------------------------------------------
// Guards: messages come from code we do not trust, so we check their shape
// ---------------------------------------------------------------------------

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isReadyMessage(data: unknown): data is ReadyMessage {
  return (
    isObject(data) &&
    data['tag'] === MESSAGE_TAG &&
    data['type'] === 'ready' &&
    typeof data['contractVersion'] === 'number'
  );
}

export function isInitMessage(data: unknown): data is InitMessage {
  if (!isObject(data) || data['tag'] !== MESSAGE_TAG || data['type'] !== 'init') return false;
  const context = data['context'];
  return (
    isObject(context) &&
    typeof context['contractVersion'] === 'number' &&
    typeof context['pluginId'] === 'string'
  );
}

export function isPluginToCoreMessage(data: unknown): data is PluginToCoreMessage {
  if (!isObject(data)) return false;
  switch (data['kind']) {
    case 'mounted':
      return true;
    case 'error':
      return typeof data['message'] === 'string';
    case 'request':
      return Number.isInteger(data['id']) && isMethodName(data['method']) && isObject(data['params']);
    default:
      return false;
  }
}

export function isResponseMessage(data: unknown): data is ResponseMessage {
  return (
    isObject(data) &&
    data['kind'] === 'response' &&
    Number.isInteger(data['id']) &&
    typeof data['ok'] === 'boolean'
  );
}
