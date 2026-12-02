import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  CONTRACT_VERSION,
  MESSAGE_TAG,
  isReadyMessage,
  type InitMessage,
} from '@widgety/plugin-sdk/protocol';
import { exeName, pluginAssetUrl, type InstalledPlugin } from '../plugin-models';
import { PluginBridge } from './plugin-bridge';
import { PluginDataApi } from './plugin-data.api';
import { pluginDocument } from './plugin-document';

/** A plugin that does not finish mounting in this time is considered broken (AC3). */
export const LOAD_TIMEOUT_MS = 8000;

type FrameState =
  | { name: 'loading' }
  | { name: 'ready' }
  | { name: 'crashed'; message: string };

/**
 * Hosts ONE plugin in a sandboxed iframe (sandbox="allow-scripts allow-forms", no allow-same-origin):
 * the plugin gets an opaque origin, so it cannot read the core page, its token or the other
 * plugins, and a crash stays inside the iframe.
 *
 *   1. the iframe loads the bundle from the plugin server;
 *   2. the plugin says "ready" -> the core answers "init" + a private MessagePort;
 *   3. every storage request arrives on that port and goes through PluginBridge.
 */
@Component({
  selector: 'app-plugin-frame',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:message)': 'onWindowMessage($event)' },
  template: `
    <div #host class="host" [class.hidden]="state().name !== 'ready'"></div>

    @switch (state().name) {
      @case ('loading') {
        <div class="overlay" role="status">
          <span class="label">LOADING {{ exe() }}<span class="caret"></span></span>
          <span class="jp">よみこみちゅう</span>
        </div>
      }
      @case ('crashed') {
        <div class="overlay crashed" role="alert">
          <span class="label">! {{ exe() }} HAS STOPPED</span>
          <span class="message">{{ crashMessage() }}</span>
          <span class="note">The rest of the dashboard keeps working.</span>
          <button type="button" class="px-btn primary reload" (click)="reload()">
            <span>RELOAD</span><span class="jp">さいきどう</span>
          </button>
        </div>
      }
    }

    @if (warning(); as w) {
      <div class="warning" role="alert">
        <span>! {{ w }}</span>
        <button type="button" (click)="warning.set(null)" aria-label="Dismiss">×</button>
      </div>
    }
  `,
  styleUrl: './plugin-frame.scss',
})
export class PluginFrame {
  readonly plugin = input.required<InstalledPlugin>();

  private readonly storage = inject(PluginDataApi);
  private readonly hostRef = viewChild.required<ElementRef<HTMLElement>>('host');

  protected readonly state = signal<FrameState>({ name: 'loading' });
  /** Error reported by a plugin that is still running (e.g. inside a click handler). */
  protected readonly warning = signal<string | null>(null);

  private iframe?: HTMLIFrameElement;
  private bridge?: PluginBridge;
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    afterNextRender(() => this.load());
    inject(DestroyRef).onDestroy(() => this.teardown());
  }

  protected exe(): string {
    return exeName(this.plugin().id);
  }

  protected crashMessage(): string {
    const state = this.state();
    return state.name === 'crashed' ? state.message : '';
  }

  protected reload(): void {
    this.load();
  }

  private load(): void {
    this.teardown();
    this.state.set({ name: 'loading' });
    this.warning.set(null);

    const plugin = this.plugin();
    const iframe = document.createElement('iframe');
    // allow-forms: without it the browser blocks forms before the "submit" event, so a plugin
    // could not react to Enter in a form. Sending the form anywhere is still blocked by the
    // CSP of the page (form-action 'none'). No allow-same-origin: the origin stays opaque.
    iframe.setAttribute('sandbox', 'allow-scripts allow-forms');
    iframe.setAttribute('referrerpolicy', 'no-referrer');
    iframe.title = `${plugin.name} plugin`;
    iframe.srcdoc = pluginDocument(pluginAssetUrl(plugin.entryUrl));
    this.iframe = iframe;
    this.hostRef().nativeElement.append(iframe);

    this.timer = setTimeout(() => this.crash('It did not start in time.'), LOAD_TIMEOUT_MS);
  }

  /** Window messages: only the "ready" of OUR iframe is accepted, everything else is ignored. */
  protected onWindowMessage(event: MessageEvent): void {
    const frameWindow = this.iframe?.contentWindow;
    if (!frameWindow || event.source !== frameWindow || !isReadyMessage(event.data) || this.bridge) return;

    if (event.data.contractVersion !== CONTRACT_VERSION) {
      this.crash(`Built for contract v${event.data.contractVersion}, the core speaks v${CONTRACT_VERSION}.`);
      return;
    }
    const channel = new MessageChannel();
    const plugin = this.plugin();
    this.bridge = new PluginBridge(plugin.id, channel.port1, this.storage, {
      mounted: () => {
        clearTimeout(this.timer);
        if (this.state().name === 'loading') this.state.set({ name: 'ready' });
      },
      error: (message) => {
        if (this.state().name === 'ready') this.warning.set(message);
        else this.crash(message);
      },
    });
    const init: InitMessage = {
      tag: MESSAGE_TAG,
      type: 'init',
      context: { contractVersion: CONTRACT_VERSION, pluginId: plugin.id },
    };
    // The sandboxed page has an opaque origin: '*' is the only possible target.
    // The message goes to the window of our own iframe, and the port only reaches this plugin's data.
    frameWindow.postMessage(init, '*', [channel.port2]);
  }

  private crash(message: string): void {
    this.teardown();
    this.state.set({ name: 'crashed', message });
  }

  /** Removes the iframe and closes the port: the plugin stops completely. */
  private teardown(): void {
    clearTimeout(this.timer);
    this.bridge?.close();
    this.bridge = undefined;
    this.iframe?.remove();
    this.iframe = undefined;
  }
}
