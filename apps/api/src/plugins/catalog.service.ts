import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { DatabaseService } from '../database/database.service.js';

/** A plugin as shown in the Plugin Store (FR3). */
export interface CatalogPlugin {
  id: string;
  name: string;
  description: string;
  version: string;
  /** Relative to the plugin server, e.g. "/plugins/timer/icon.svg". */
  icon: string | null;
  /** Bundle loaded by the core, relative to the plugin server. */
  entryUrl: string;
  /** mine: the stars given by the current user (null for guests or if not rated). */
  rating: { average: number | null; count: number; mine: number | null };
  installs: number;
  /** Installed by the current user (always false for guests). */
  installed: boolean;
}

interface CatalogRow {
  id: string;
  name: string;
  description: string;
  version: string;
  icon: string | null;
  entry_url: string;
  rating_avg: number | null;
  rating_count: number;
  my_rating: number | null;
  installs: number;
  installed: boolean;
}

/** Plugin registry: the catalog of the plugins that can be installed. */
@Injectable()
export class CatalogService {
  constructor(private readonly db: DatabaseService) {}

  /** Enabled plugins, with average rating, number of installations and "installed" for the user. */
  async list(user?: AuthUser): Promise<CatalogPlugin[]> {
    const { rows } = await this.db.query<CatalogRow>(
      `SELECT p.id, p.name, p.description, p.version, p.icon, p.entry_url,
              r.avg::float8                         AS rating_avg,
              COALESCE(r.count, 0)::int             AS rating_count,
              (SELECT stars FROM ratings mr WHERE mr.plugin_id = p.id AND mr.user_id = $1)::int AS my_rating,
              COALESCE(i.count, 0)::int             AS installs,
              EXISTS (SELECT 1 FROM installations mine
                      WHERE mine.plugin_id = p.id AND mine.user_id = $1) AS installed
         FROM plugins p
         LEFT JOIN (SELECT plugin_id, AVG(stars) AS avg, COUNT(*) AS count
                      FROM ratings GROUP BY plugin_id) r ON r.plugin_id = p.id
         LEFT JOIN (SELECT plugin_id, COUNT(*) AS count
                      FROM installations GROUP BY plugin_id) i ON i.plugin_id = p.id
        WHERE p.enabled
        ORDER BY p.name`,
      [user?.id ?? null],
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      version: r.version,
      icon: r.icon,
      entryUrl: r.entry_url,
      rating: { average: r.rating_avg === null ? null : Math.round(r.rating_avg * 10) / 10, count: r.rating_count, mine: r.my_rating },
      installs: r.installs,
      installed: r.installed,
    }));
  }
}
