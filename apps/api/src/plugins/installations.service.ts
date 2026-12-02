import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { DatabaseService } from '../database/database.service.js';
import { checkSlot } from './plugin-ids.js';

/** A plugin installed by the user, with the dashboard slot where it is shown. */
export interface InstalledPlugin {
  id: string;
  name: string;
  version: string;
  icon: string | null;
  entryUrl: string;
  /** 0-5, or null when the plugin is installed but not on the dashboard. */
  slot: number | null;
  installedAt: Date;
}

interface InstalledRow {
  id: string;
  name: string;
  version: string;
  icon: string | null;
  entry_url: string;
  slot: number | null;
  installed_at: Date;
}

/** Postgres error code for a UNIQUE constraint violation. */
const UNIQUE_VIOLATION = '23505';

/** Install / uninstall plugins and place them in the slots of the dashboard (FR2, FR3). */
@Injectable()
export class InstallationsService {
  constructor(private readonly db: DatabaseService) {}

  /** Installed plugins that are still enabled: disabled ones are not loaded (FR8). */
  async list(user: AuthUser): Promise<InstalledPlugin[]> {
    const { rows } = await this.db.query<InstalledRow>(
      `SELECT p.id, p.name, p.version, p.icon, p.entry_url, i.slot, i.installed_at
         FROM installations i
         JOIN plugins p ON p.id = i.plugin_id
        WHERE i.user_id = $1 AND p.enabled
        ORDER BY i.installed_at, p.id`,
      [user.id],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      version: r.version,
      icon: r.icon,
      entryUrl: r.entry_url,
      slot: r.slot,
      installedAt: r.installed_at,
    }));
  }

  /** Installs an enabled plugin. Installing it again does nothing. */
  async install(user: AuthUser, pluginId: string): Promise<InstalledPlugin[]> {
    const { rowCount } = await this.db.query('SELECT 1 FROM plugins WHERE id = $1 AND enabled', [pluginId]);
    if (!rowCount) throw new NotFoundException('Plugin not found');
    await this.db.query(
      `INSERT INTO installations (user_id, plugin_id) VALUES ($1, $2)
       ON CONFLICT (user_id, plugin_id) DO NOTHING`,
      [user.id, pluginId],
    );
    return this.list(user);
  }

  /**
   * Uninstalls a plugin: it also leaves its slot. Its saved data is kept, so it comes
   * back if the plugin is installed again.
   */
  async uninstall(user: AuthUser, pluginId: string): Promise<InstalledPlugin[]> {
    await this.db.query('DELETE FROM installations WHERE user_id = $1 AND plugin_id = $2', [user.id, pluginId]);
    return this.list(user);
  }

  /**
   * Puts an installed plugin in a slot (null empties the slot). The plugin that was in the
   * slot goes off the dashboard; if the chosen plugin was in another slot, it moves.
   */
  async setSlot(user: AuthUser, slot: number, pluginId: string | null): Promise<InstalledPlugin[]> {
    checkSlot(slot);
    try {
      await this.db.transaction(async (client) => {
        await client.query('UPDATE installations SET slot = NULL WHERE user_id = $1 AND slot = $2', [user.id, slot]);
        if (pluginId === null) return;
        const { rowCount } = await client.query(
          `UPDATE installations i SET slot = $2
             FROM plugins p
            WHERE p.id = i.plugin_id AND p.enabled AND i.user_id = $1 AND i.plugin_id = $3`,
          [user.id, slot, pluginId],
        );
        if (!rowCount) throw new NotFoundException('Plugin not installed');
      });
    } catch (error) {
      // Two changes of the same slot at the same time: the database keeps one plugin per slot
      if ((error as { code?: string }).code === UNIQUE_VIOLATION) {
        throw new ConflictException('The slot changed in the meantime, try again');
      }
      throw error;
    }
    return this.list(user);
  }
}
