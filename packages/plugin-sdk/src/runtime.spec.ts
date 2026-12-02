import { definePlugin, type PluginContext } from './plugin';
import { CONTRACT_VERSION, MESSAGE_TAG, type InitContext, type PluginToCoreMessage } from './protocol';
import { startPlugin, type RuntimeEnvironment } from './runtime';

/** Fake iframe environment + a real MessageChannel playing the core. */
function fakeEnvironment() {
  const root = document.createElement('div');
  const posted: unknown[] = [];
  let init: ((context: InitContext, port: MessagePort) => void) | undefined;
  let error: ((message: string) => void) | undefined;
  let pageHide: (() => void) | undefined;
  const env: RuntimeEnvironment = {
    root,
    addStyles: () => {},
    postToParent: (m) => posted.push(m),
    onInit: (cb) => (init = cb),
    onError: (cb) => (error = cb),
    onPageHide: (cb) => (pageHide = cb),
  };
  const channel = new MessageChannel();
  const fromPlugin: PluginToCoreMessage[] = [];
  channel.port2.onmessage = (e: MessageEvent<PluginToCoreMessage>) => fromPlugin.push(e.data);
  const nextMessage = () =>
    vi.waitFor(() => {
      if (fromPlugin.length === 0) throw new Error('no message yet');
      return fromPlugin.shift()!;
    });
  return {
    env,
    root,
    posted,
    fromPlugin,
    nextMessage,
    sendInit: (contractVersion = CONTRACT_VERSION) =>
      init!({ contractVersion, pluginId: 'demo' }, channel.port1 as unknown as MessagePort),
    raise: (message: string) => error!(message),
    hide: () => pageHide!(),
    close: () => { channel.port1.close(); channel.port2.close(); },
  };
}

describe('startPlugin', () => {
  it('says ready, mounts after init and reports mounted', async () => {
    const mount = vi.fn((root: HTMLElement, _ctx: PluginContext) => void root.append('hello'));
    const f = fakeEnvironment();
    startPlugin(definePlugin({ mount }), f.env);

    expect(f.posted).toEqual([{ tag: MESSAGE_TAG, type: 'ready', contractVersion: CONTRACT_VERSION }]);
    expect(mount).not.toHaveBeenCalled();

    f.sendInit();
    expect(await f.nextMessage()).toEqual({ kind: 'mounted' });
    expect(f.root.textContent).toBe('hello');
    expect(mount.mock.calls[0]?.[1].pluginId).toBe('demo');
    f.close();
  });

  it('reports an error when mount fails, instead of crashing', async () => {
    const f = fakeEnvironment();
    startPlugin(definePlugin({ mount: () => { throw new Error('boom'); } }), f.env);
    f.sendInit();
    expect(await f.nextMessage()).toEqual({ kind: 'error', message: 'boom' });
    f.close();
  });

  it('reports uncaught errors, also those raised before the handshake', async () => {
    const f = fakeEnvironment();
    startPlugin(definePlugin({ mount: () => {} }), f.env);
    f.raise('early');
    f.sendInit();
    expect(await f.nextMessage()).toEqual({ kind: 'error', message: 'early' });
    f.raise('late');
    await f.nextMessage(); // mounted
    expect(await f.nextMessage()).toEqual({ kind: 'error', message: 'late' });
    f.close();
  });

  it('refuses a core with another contract version', async () => {
    const mount = vi.fn();
    const f = fakeEnvironment();
    startPlugin(definePlugin({ mount }), f.env);
    f.sendInit(CONTRACT_VERSION + 1);
    const message = await f.nextMessage();
    expect(message.kind).toBe('error');
    expect(mount).not.toHaveBeenCalled();
    f.close();
  });

  it('calls unmount when the page is hidden', () => {
    const unmount = vi.fn();
    const f = fakeEnvironment();
    startPlugin(definePlugin({ mount: () => {}, unmount }), f.env);
    f.hide();
    expect(unmount).toHaveBeenCalledOnce();
    f.close();
  });
});
