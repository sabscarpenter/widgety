/**
 * @widgety/plugin-sdk – everything a plugin needs:
 *
 *   // src/plugin.ts
 *   export default definePlugin({ mount(root, ctx) { ... }, unmount() { ... } });
 *
 *   // src/index.ts (entry of the bundle)
 *   startPlugin(plugin);
 *
 * Plugins never use postMessage directly: the runtime does it for them.
 */
export { definePlugin, type PluginContext, type PluginNet, type PluginStorage, type WidgetyPlugin } from './plugin';
export { startPlugin, type RuntimeEnvironment } from './runtime';
export { validateManifest, type PluginManifest } from './manifest';
export { h, uid } from './dom';
export {
  CONTRACT_VERSION,
  MAX_VALUE_BYTES,
  isStorageKey,
  type JsonValue,
  type NetRequest,
  type NetResponse,
} from './protocol';
