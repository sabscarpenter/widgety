import { APP_CONFIG } from '../config';

/** Number of slots of the dashboard (same as the API and the database). */
export const DASHBOARD_SLOTS = 6;

/** Response of GET /plugins: a plugin of the Plugin Store. */
export interface CatalogPlugin {
  id: string;
  name: string;
  description: string;
  version: string;
  icon: string | null;
  entryUrl: string;
  rating: PluginRating;
  installs: number;
  installed: boolean;
}

/** Average rating, number of ratings and the stars given by the current user (null if none). */
export interface PluginRating {
  average: number | null;
  count: number;
  mine: number | null;
}

/** Response of GET /me/plugins: a plugin installed by the user. */
export interface InstalledPlugin {
  id: string;
  name: string;
  version: string;
  icon: string | null;
  entryUrl: string;
  slot: number | null;
  installedAt: string;
}

/** Full address of a file on the plugin server (bundle or icon). */
export function pluginAssetUrl(path: string): string {
  return new URL(path, APP_CONFIG.pluginBaseUrl).href;
}

/** "todo" -> "TODO.EXE": name shown in the window bars, like ASUKA.EXE. */
export function exeName(pluginId: string): string {
  return `${pluginId.toUpperCase()}.EXE`;
}
