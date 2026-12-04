import { createNet, createRpcClient, createStorage } from './client';
import type { PluginContext, WidgetyPlugin } from './plugin';
import {
  CONTRACT_VERSION,
  MESSAGE_TAG,
  isInitMessage,
  type ErrorMessage,
  type InitContext,
  type MountedMessage,
  type ReadyMessage,
} from './protocol';
import themeCss from './theme.css?inline';

/**
 * Where the plugin runs. In the browser it is the iframe window (see browserEnvironment);
 * tests can pass a fake one.
 */
export interface RuntimeEnvironment {
  readonly root: HTMLElement;
  addStyles(css: string): void;
  /** Sends a message to the core (the parent window). */
  postToParent(message: ReadyMessage): void;
  /** Calls back once the core sends the init message with its port. */
  onInit(callback: (context: InitContext, port: MessagePort) => void): void;
  /** Uncaught errors of the plugin page. */
  onError(callback: (message: string) => void): void;
  /** The core removed the plugin (iframe unloaded). */
  onPageHide(callback: () => void): void;
}

/**
 * Starts a plugin inside its iframe: handshake with the core, then mount.
 * Called once in the entry file of each plugin: `startPlugin(plugin)`.
 */
export function startPlugin(plugin: WidgetyPlugin, env: RuntimeEnvironment = browserEnvironment()): void {
  env.addStyles(themeCss);
  if (plugin.styles) env.addStyles(plugin.styles);

  let port: MessagePort | undefined;
  const early: string[] = [];
  const report = (message: string) => {
    if (!port) {
      early.push(message);
      return;
    }
    const error: ErrorMessage = { kind: 'error', message: message.slice(0, 500) };
    port.postMessage(error);
  };
  env.onError(report);

  env.onInit((context, receivedPort) => {
    if (port) return; // the handshake happens only once
    port = receivedPort;
    early.splice(0).forEach(report);

    if (context.contractVersion !== CONTRACT_VERSION) {
      report(`Contract v${context.contractVersion} not supported (plugin built for v${CONTRACT_VERSION})`);
      return;
    }
    const rpc = createRpcClient(port);
    const ctx: PluginContext = { pluginId: context.pluginId, storage: createStorage(rpc.call), net: createNet(rpc.call) };
    const connected = port;
    Promise.resolve()
      .then(() => plugin.mount(env.root, ctx))
      .then(
        () => connected.postMessage({ kind: 'mounted' } satisfies MountedMessage),
        (error: unknown) => report(errorText(error)),
      );
  });

  env.onPageHide(() => plugin.unmount?.());
  env.postToParent({ tag: MESSAGE_TAG, type: 'ready', contractVersion: CONTRACT_VERSION });
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** The real environment: the plugin page inside the sandboxed iframe. */
export function browserEnvironment(): RuntimeEnvironment {
  return {
    root: document.getElementById('widgety-root') ?? document.body,
    addStyles(css) {
      const style = document.createElement('style');
      style.textContent = css;
      document.head.append(style);
    },
    // The plugin has an opaque origin and does not know the core's one: '*' is required.
    // The message contains no secret.
    postToParent: (message) => window.parent.postMessage(message, '*'),
    onInit(callback) {
      window.addEventListener('message', (event) => {
        // Only the parent window (the core) can start the plugin
        if (event.source !== window.parent || !isInitMessage(event.data) || !event.ports[0]) return;
        callback(event.data.context, event.ports[0]);
      });
    },
    onError(callback) {
      window.addEventListener('error', (event) => callback(event.message || 'Unknown error'));
      window.addEventListener('unhandledrejection', (event) => callback(errorText(event.reason)));
    },
    onPageHide: (callback) => window.addEventListener('pagehide', callback),
  };
}
