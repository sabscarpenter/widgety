import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { exeName, pluginAssetUrl, type CatalogPlugin } from '../../core/plugins/plugin-models';
import { PluginsStore } from '../../core/plugins/plugins.store';
import { PageHeader } from '../../shared/page-header/page-header';

/**
 * Plugin Store (FR3): catalog on the left, details of the selected plugin in a second
 * window that opens next to it. Guests can browse, but must log in to install (U1).
 * Users rate the plugins they installed (FR6). `/store?plugin=todo` opens a plugin at once
 * (used by the Roadmap for the released proposals).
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

  protected readonly selectedId = signal<string | null>(inject(ActivatedRoute).snapshot.queryParamMap.get('plugin'));
  protected readonly actionError = signal(false);
  protected readonly ratingError = signal(false);
  /** Star under the mouse while choosing the rating (0 = none): previews the new rating. */
  protected readonly hoverStar = signal(0);
  protected readonly starValues = [1, 2, 3, 4, 5];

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
    this.ratingError.set(false);
    this.hoverStar.set(0);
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

  /** Gives 1-5 stars, or removes the rating with null. Choosing the same stars again changes nothing. */
  protected async rate(plugin: CatalogPlugin, stars: number | null): Promise<void> {
    if (stars === plugin.rating.mine) return;
    this.ratingError.set(false);
    this.ratingError.set(!(await this.plugins.rate(plugin.id, stars)));
  }

  /** 5 pixel stars: filled up to the rounded average. */
  protected stars(average: number | null): boolean[] {
    const full = Math.round(average ?? 0);
    return [1, 2, 3, 4, 5].map((n) => n <= full);
  }
}
