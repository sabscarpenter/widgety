import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { exeName, pluginAssetUrl, type CatalogPlugin } from '../../core/plugins/plugin-models';
import { PluginsStore } from '../../core/plugins/plugins.store';
import { PageHeader } from '../../shared/page-header/page-header';

/**
 * Plugin Store (FR3): catalog on the left, details of the selected plugin in a second
 * window that opens next to it. Guests can browse, but must log in to install (U1).
 */
@Component({
  selector: 'app-store-page',
  imports: [PageHeader, RouterLink],
  templateUrl: './store.html',
  styleUrl: './store.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'selectedId.set(null)' },
})
export class StorePage {
  protected readonly auth = inject(AuthService);
  protected readonly plugins = inject(PluginsStore);
  protected readonly exeName = exeName;
  protected readonly iconUrl = pluginAssetUrl;

  protected readonly selectedId = signal<string | null>(null);
  protected readonly actionError = signal(false);

  protected readonly selected = computed<CatalogPlugin | null>(
    () => this.plugins.catalog()?.find((p) => p.id === this.selectedId()) ?? null,
  );

  /** Slot where the selected plugin is shown, if any. */
  protected readonly selectedSlot = computed(() => {
    const id = this.selectedId();
    return this.plugins.installed()?.find((p) => p.id === id)?.slot ?? null;
  });

  protected select(id: string): void {
    this.actionError.set(false);
    this.selectedId.set(this.selectedId() === id ? null : id);
  }

  protected async install(plugin: CatalogPlugin): Promise<void> {
    this.actionError.set(false);
    this.actionError.set(!(await this.plugins.install(plugin.id)));
  }

  protected async uninstall(plugin: CatalogPlugin): Promise<void> {
    this.actionError.set(false);
    this.actionError.set(!(await this.plugins.uninstall(plugin.id)));
  }

  /** 5 pixel stars: filled up to the rounded average. */
  protected stars(average: number | null): boolean[] {
    const full = Math.round(average ?? 0);
    return [1, 2, 3, 4, 5].map((n) => n <= full);
  }
}
