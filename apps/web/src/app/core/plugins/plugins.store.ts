import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { APP_CONFIG } from '../config';
import { DASHBOARD_SLOTS, type CatalogPlugin, type InstalledPlugin, type PluginRating } from './plugin-models';

const API = APP_CONFIG.apiUrl;

/**
 * Plugin catalog and installed plugins, shared by the Plugin Store and the dashboard:
 * installing a plugin in the store makes it available in the slots at once.
 */
@Injectable({ providedIn: 'root' })
export class PluginsStore {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  readonly catalog = signal<CatalogPlugin[] | null>(null);
  readonly catalogError = signal(false);
  /** null while loading (or for guests). */
  readonly installed = signal<InstalledPlugin[] | null>(null);
  readonly installedError = signal(false);
  /** Id of the plugin being installed or uninstalled. */
  readonly busy = signal<string | null>(null);
  /** Id of the plugin whose rating is being saved. */
  readonly rating = signal<string | null>(null);

  /** The plugin in each slot of the dashboard (null = empty slot). */
  readonly slots = computed<(InstalledPlugin | null)[]>(() => {
    const installed = this.installed() ?? [];
    return Array.from({ length: DASHBOARD_SLOTS }, (_, i) => installed.find((p) => p.slot === i) ?? null);
  });

  constructor() {
    // After login/logout the catalog changes too ("installed" flag)
    effect(() => {
      const loggedIn = this.auth.isLoggedIn();
      this.loadCatalog();
      if (loggedIn) this.loadInstalled();
      else this.installed.set(null);
    });
  }

  loadCatalog(): void {
    this.catalogError.set(false);
    this.http.get<CatalogPlugin[]>(`${API}/plugins`).subscribe({
      next: (plugins) => this.catalog.set(plugins),
      error: () => this.catalogError.set(true),
    });
  }

  loadInstalled(): void {
    this.installedError.set(false);
    this.http.get<InstalledPlugin[]>(`${API}/me/plugins`).subscribe({
      next: (plugins) => this.installed.set(plugins),
      error: () => this.installedError.set(true),
    });
  }

  install(pluginId: string): Promise<boolean> {
    return this.change(pluginId, this.http.post<InstalledPlugin[]>(`${API}/me/plugins/${pluginId}`, null));
  }

  uninstall(pluginId: string): Promise<boolean> {
    return this.change(pluginId, this.http.delete<InstalledPlugin[]>(`${API}/me/plugins/${pluginId}`));
  }

  /** Puts a plugin in a slot, or empties the slot with null. */
  async setSlot(slot: number, pluginId: string | null): Promise<boolean> {
    try {
      const installed = await firstValueFrom(
        this.http.put<InstalledPlugin[]>(`${API}/me/dashboard/slots/${slot}`, { pluginId }),
      );
      this.installed.set(installed);
      return true;
    } catch {
      return false;
    }
  }

  /** Rates an installed plugin (1-5 stars), or removes the rating with null (FR6). */
  async rate(pluginId: string, stars: number | null): Promise<boolean> {
    const url = `${API}/me/plugins/${pluginId}/rating`;
    this.rating.set(pluginId);
    try {
      const rating = await firstValueFrom(
        stars === null ? this.http.delete<PluginRating>(url) : this.http.put<PluginRating>(url, { stars }),
      );
      this.catalog.update((list) => list?.map((p) => (p.id === pluginId ? { ...p, rating } : p)) ?? null);
      return true;
    } catch {
      return false;
    } finally {
      this.rating.set(null);
    }
  }

  private async change(pluginId: string, call: Observable<InstalledPlugin[]>): Promise<boolean> {
    this.busy.set(pluginId);
    try {
      this.installed.set(await firstValueFrom(call));
      this.loadCatalog(); // installs count and "installed" flag
      return true;
    } catch {
      return false;
    } finally {
      this.busy.set(null);
    }
  }
}
