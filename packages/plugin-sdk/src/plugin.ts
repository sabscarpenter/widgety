import type { JsonValue, NetRequest, NetResponse } from './protocol';

/** Data of the plugin for the current user, saved by the core. Each plugin sees only its own. */
export interface PluginStorage {
  /** Value saved under key, or null if there is none. */
  get<T extends JsonValue = JsonValue>(key: string): Promise<T | null>;
  /** Saves a JSON value (max 100 KB) under key. */
  set(key: string, value: JsonValue): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

/**
 * Internet access through the core, only towards the hosts declared in plugin.json
 * ("permissions": { "hosts": ["example.com"] }). Any other host is refused.
 */
export interface PluginNet {
  fetch(url: string, init?: Omit<NetRequest, 'url'>): Promise<NetResponse>;
}

/** What the core gives to the plugin when it is mounted. */
export interface PluginContext {
  readonly pluginId: string;
  readonly storage: PluginStorage;
  readonly net: PluginNet;
}

/**
 * A Widgety plugin. This is all a plugin has to implement.
 *
 * - `mount` draws the plugin inside `root` and can load its data from `ctx.storage`.
 *   It should save its data as soon as it changes: the core can remove the plugin at any time.
 * - `unmount` (optional) stops timers and listeners.
 * - `styles` (optional) CSS added to the plugin page, on top of the shared Widgety theme.
 */
export interface WidgetyPlugin {
  readonly styles?: string;
  mount(root: HTMLElement, ctx: PluginContext): void | Promise<void>;
  unmount?(): void;
}

/** Declares a plugin. Only gives type checking: the runtime is started by `startPlugin`. */
export function definePlugin(plugin: WidgetyPlugin): WidgetyPlugin {
  return plugin;
}
