import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { DatabaseService } from '../database/database.service.js';

/** Rating of a plugin as shown in the store: average, number of ratings and the user's own. */
export interface RatingSummary {
  average: number | null;
  count: number;
  mine: number | null;
}

/**
 * Ratings (FR6, AC7): 1-5 stars, only for a plugin the user installed.
 * One rating per user and plugin is guaranteed by the primary key of "ratings": rating again
 * updates the same row, also when two requests arrive at the same time.
 * The average is always computed from the rows (never stored), so it cannot drift.
 */
@Injectable()
export class RatingsService {
  constructor(private readonly db: DatabaseService) {}

  async rate(user: AuthUser, pluginId: string, stars: unknown): Promise<RatingSummary> {
    if (typeof stars !== 'number' || !Number.isInteger(stars) || stars < 1 || stars > 5) {
      throw new BadRequestException('"stars" must be a whole number from 1 to 5');
    }
    // one statement: rated only if installed and enabled, inserted or updated atomically
    const { rowCount } = await this.db.query(
      `INSERT INTO ratings (user_id, plugin_id, stars)
       SELECT $1::uuid, $2::varchar, $3::smallint
        WHERE EXISTS (SELECT 1 FROM installations i JOIN plugins p ON p.id = i.plugin_id
                       WHERE i.user_id = $1 AND i.plugin_id = $2 AND p.enabled)
       ON CONFLICT (user_id, plugin_id) DO UPDATE SET stars = EXCLUDED.stars, updated_at = now()`,
      [user.id, pluginId, stars],
    );
    if (!rowCount) throw new ForbiddenException('Install the plugin to rate it');
    return this.summary(user, pluginId);
  }

  /** Removes the user's rating (no error if there is none). */
  async unrate(user: AuthUser, pluginId: string): Promise<RatingSummary> {
    await this.db.query('DELETE FROM ratings WHERE user_id = $1 AND plugin_id = $2', [user.id, pluginId]);
    return this.summary(user, pluginId);
  }

  async summary(user: AuthUser, pluginId: string): Promise<RatingSummary> {
    const { rows } = await this.db.query<{ average: number | null; count: number; mine: number | null }>(
      `SELECT AVG(stars)::float8 AS average, COUNT(*)::int AS count,
              MAX(stars) FILTER (WHERE user_id = $1)::int AS mine
         FROM ratings WHERE plugin_id = $2`,
      [user.id, pluginId],
    );
    const row = rows[0] ?? { average: null, count: 0, mine: null };
    return { average: row.average === null ? null : Math.round(row.average * 10) / 10, count: row.count, mine: row.mine };
  }
}
