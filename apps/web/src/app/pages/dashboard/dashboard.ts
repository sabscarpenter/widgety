import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { PluginFrame } from '../../core/plugins/plugin-host/plugin-frame';
import { exeName, pluginAssetUrl } from '../../core/plugins/plugin-models';
import { PluginsStore } from '../../core/plugins/plugins.store';
import { PageHeader } from '../../shared/page-header/page-header';

/** Length of the insert animation, before the plugin shows up (the CRT "off" comes after). */
export const BOOT_MS = 1000;

/** Directions of the pixel sparkles around the icon (in px). */
const SPARKS = [
  [-46, -34], [0, -54], [46, -34], [58, 4], [42, 38], [-42, 38], [-58, 4], [0, 50],
];

/**
 * Personal dashboard (FR2): 6 slots, each one can show one of the installed plugins.
 * The core only knows the plugin id and its bundle URL: the plugin itself runs in
 * <app-plugin-frame>, isolated from the page.
 */
@Component({
  selector: 'app-dashboard-page',
  imports: [PageHeader, PluginFrame, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closePicker()' },
})
export class DashboardPage {
  protected readonly auth = inject(AuthService);
  protected readonly plugins = inject(PluginsStore);
  protected readonly exeName = exeName;
  protected readonly iconUrl = pluginAssetUrl;
  protected readonly sparks = SPARKS;

  /** Slot whose plugin chooser is open. */
  protected readonly pickerSlot = signal<number | null>(null);
  protected readonly saving = signal(false);
  protected readonly saveError = signal(false);

  /** Slots playing the "plugin inserted" animation (see .boot in dashboard.scss). */
  protected readonly booting = signal<ReadonlySet<number>>(new Set());
  private readonly bootTimers = new Map<number, ReturnType<typeof setTimeout>>();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.bootTimers.forEach((timer) => clearTimeout(timer)));
  }

  protected slotLabel(index: number): string {
    return `SLOT_0${index + 1}.EXE`;
  }

  protected openPicker(slot: number): void {
    this.saveError.set(false);
    this.pickerSlot.set(slot);
  }

  protected closePicker(): void {
    this.pickerSlot.set(null);
  }

  /** Puts a plugin in the slot (null empties it). */
  protected async choose(slot: number, pluginId: string | null): Promise<void> {
    if (this.saving()) return;
    if (pluginId !== null && this.plugins.slots()[slot]?.id === pluginId) {
      this.closePicker();
      return;
    }
    this.saving.set(true);
    this.saveError.set(false);
    const ok = await this.plugins.setSlot(slot, pluginId);
    this.saving.set(false);
    if (!ok) {
      this.saveError.set(true);
      return;
    }
    this.closePicker();
    if (pluginId !== null) this.playBoot(slot);
  }

  /** Shows the insert animation over the slot while the plugin starts underneath. */
  private playBoot(slot: number): void {
    clearTimeout(this.bootTimers.get(slot));
    this.booting.update((set) => new Set(set).add(slot));
    this.bootTimers.set(
      slot,
      setTimeout(() => {
        this.bootTimers.delete(slot);
        this.booting.update((set) => {
          const next = new Set(set);
          next.delete(slot);
          return next;
        });
      }, BOOT_MS),
    );
  }
}
