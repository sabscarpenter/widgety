import { BadRequestException, ForbiddenException, Injectable, PayloadTooLargeException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { DatabaseService } from '../database/database.service.js';
import { MAX_VALUE_BYTES } from './plugin-ids.js';

/**
 * Storage of the plugins (FR5, AC6): every row belongs to (user, plugin, key).
 *
 * - the user comes from the verified token, never from the request;
 * - the plugin id is added by the core, which knows which iframe sent the request;
 * - a plugin can be used only if the user installed it and it is enabled.
 * The core never reads "value": its format is decided by the plugin.
 */
@Injectable()
export class PluginDataService {
  constructor(private readonly db: DatabaseService) {}

  async keys(user: AuthUser, pluginId: string): Promise<string[]> {
    await this.assertInstalled(user, pluginId);
    const { rows } = await this.db.query<{ key: string }>(
      'SELECT key FROM plugin_data WHERE user_id = $1 AND plugin_id = $2 ORDER BY key',
      [user.id, pluginId],
    );
    return rows.map((r) => r.key);
  }

  /** The saved value, or null if there is none. */
  async get(user: AuthUser, pluginId: string, key: string): Promise<unknown> {
    await this.assertInstalled(user, pluginId);
    const { rows } = await this.db.query<{ value: unknown }>(
      'SELECT value FROM plugin_data WHERE user_id = $1 AND plugin_id = $2 AND key = $3',
      [user.id, pluginId, key],
    );
    return rows[0]?.value ?? null;
  }

  async set(user: AuthUser, pluginId: string, key: string, value: unknown): Promise<void> {
    const json = toJson(value);
    await this.assertInstalled(user, pluginId);
    await this.db.query(
      `INSERT INTO plugin_data (user_id, plugin_id, key, value) VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (user_id, plugin_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [user.id, pluginId, key, json],
    );
  }

  async delete(user: AuthUser, pluginId: string, key: string): Promise<void> {
    await this.assertInstalled(user, pluginId);
    await this.db.query('DELETE FROM plugin_data WHERE user_id = $1 AND plugin_id = $2 AND key = $3', [
      user.id,
      pluginId,
      key,
    ]);
  }

  private async assertInstalled(user: AuthUser, pluginId: string): Promise<void> {
    const { rowCount } = await this.db.query(
      `SELECT 1 FROM installations i JOIN plugins p ON p.id = i.plugin_id
        WHERE i.user_id = $1 AND i.plugin_id = $2 AND p.enabled`,
      [user.id, pluginId],
    );
    if (!rowCount) throw new ForbiddenException('Plugin not installed');
  }
}

/**
 * JSON text of the value, checked before it reaches the database.
 * Passed as text and cast to jsonb: "pg" would turn JS arrays into Postgres arrays.
 */
function toJson(value: unknown): string {
  if (value === undefined) throw new BadRequestException('Missing "value"');
  const json = JSON.stringify(value);
  if (Buffer.byteLength(json) > MAX_VALUE_BYTES) {
    throw new PayloadTooLargeException(`Value too big (max ${MAX_VALUE_BYTES} bytes)`);
  }
  return json;
}
