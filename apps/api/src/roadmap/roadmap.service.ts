import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { DatabaseService } from '../database/database.service.js';

export type ProposalStatus = 'open' | 'closed' | 'released';

/** A proposal of a future plugin, as shown in the Roadmap (D5). */
export interface Proposal {
  id: number;
  title: string;
  description: string;
  status: ProposalStatus;
  votes: number;
  /** The current user voted for it (always false for guests). */
  voted: boolean;
  /** Set when released: the plugin in the store that came out of the proposal. */
  releasedPlugin: { id: string; name: string } | null;
  createdAt: string;
  closedAt: string | null;
}

interface ProposalRow {
  id: number;
  title: string;
  description: string;
  status: ProposalStatus;
  votes: number;
  voted: boolean;
  plugin_id: string | null;
  plugin_name: string | null;
  created_at: Date;
  closed_at: Date | null;
}

export const MAX_TITLE = 100;
export const MAX_DESCRIPTION = 500;

/**
 * Roadmap (D5, FR7, FR8): users vote the proposal they want most, the admin manages them.
 * - ONE vote per user among the open proposals: voting another one moves the vote there.
 *   It happens in a transaction that locks the user's row, so two votes sent at the same
 *   time are handled one after the other and can never leave two votes (AC7);
 * - the primary key of "votes" still makes voting twice the same proposal change nothing;
 * - votes are counted from the rows, never stored, so the results cannot drift;
 * - only open proposals accept or lose votes: closing freezes the result (those votes stay,
 *   and the user can vote again among the open ones).
 */
@Injectable()
export class RoadmapService {
  constructor(private readonly db: DatabaseService) {}

  /** All the proposals: open first (most voted first), then released, then closed. */
  async list(user?: AuthUser): Promise<Proposal[]> {
    const { rows } = await this.db.query<ProposalRow>(
      `${SELECT}
        ORDER BY CASE p.status WHEN 'open' THEN 0 WHEN 'released' THEN 1 ELSE 2 END,
                 votes DESC, p.created_at, p.id`,
      [user?.id ?? null],
    );
    return rows.map(toProposal);
  }

  /**
   * Gives the user's vote to an open proposal, taking it away from the open proposal that
   * had it. Returns all the proposals: two of them changed.
   */
  async vote(user: AuthUser, id: number): Promise<Proposal[]> {
    await this.db.transaction(async (client) => {
      // the user's row is locked until the end: their votes are handled one at a time
      await client.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [user.id]);
      // FOR SHARE: the proposal cannot be closed while the vote is being given
      const { rows } = await client.query<{ status: ProposalStatus }>(
        'SELECT status FROM proposals WHERE id = $1 FOR SHARE',
        [id],
      );
      if (!rows[0]) throw notFound();
      if (rows[0].status !== 'open') throw closed();
      await client.query(
        `DELETE FROM votes v USING proposals p
          WHERE v.proposal_id = p.id AND p.status = 'open' AND v.user_id = $1 AND v.proposal_id <> $2`,
        [user.id, id],
      );
      await client.query(
        'INSERT INTO votes (user_id, proposal_id) VALUES ($1, $2) ON CONFLICT (user_id, proposal_id) DO NOTHING',
        [user.id, id],
      );
    });
    return this.list(user);
  }

  /** Takes the vote back (only while the proposal is open). Returns all the proposals. */
  async unvote(user: AuthUser, id: number): Promise<Proposal[]> {
    await this.assertOpen(id);
    await this.db.query(
      `DELETE FROM votes v USING proposals p
        WHERE v.proposal_id = p.id AND p.id = $2 AND p.status = 'open' AND v.user_id = $1`,
      [user.id, id],
    );
    return this.list(user);
  }

  // ---------- admin (FR8) ----------

  async create(input: { title?: unknown; description?: unknown }, user: AuthUser): Promise<Proposal> {
    const { title, description } = checkText(input);
    const { rows } = await this.db.query<{ id: number }>(
      'INSERT INTO proposals (title, description) VALUES ($1, $2) RETURNING id',
      [title, description],
    );
    return this.get(rows[0].id, user);
  }

  async update(id: number, input: { title?: unknown; description?: unknown }, user: AuthUser): Promise<Proposal> {
    const { title, description } = checkText(input);
    const { rowCount } = await this.db.query('UPDATE proposals SET title = $2, description = $3 WHERE id = $1', [id, title, description]);
    if (!rowCount) throw notFound();
    return this.get(id, user);
  }

  /** Opens or closes the voting. A released proposal stays released. */
  async setStatus(id: number, status: unknown, user: AuthUser): Promise<Proposal> {
    if (status !== 'open' && status !== 'closed') throw new BadRequestException('"status" must be "open" or "closed"');
    const { rowCount } = await this.db.query(
      `UPDATE proposals
          SET status = $2::proposal_status,
              closed_at = CASE WHEN $2 = 'closed' THEN COALESCE(closed_at, now()) END
        WHERE id = $1 AND status <> 'released'`,
      [id, status],
    );
    if (!rowCount) await this.assertNotReleased(id);
    return this.get(id, user);
  }

  /** The proposal became a plugin of the store: it links to it and the voting ends. */
  async release(id: number, pluginId: string, user: AuthUser): Promise<Proposal> {
    try {
      const { rowCount } = await this.db.query(
        `UPDATE proposals
            SET status = 'released', released_plugin_id = $2, closed_at = COALESCE(closed_at, now())
          WHERE id = $1 AND status <> 'released'
            AND EXISTS (SELECT 1 FROM plugins WHERE id = $2)`,
        [id, pluginId],
      );
      if (!rowCount) {
        await this.assertNotReleased(id);
        throw new NotFoundException(`Plugin "${pluginId}" not found`);
      }
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException(`Another proposal is already released as "${pluginId}"`);
      }
      throw error;
    }
    return this.get(id, user);
  }

  /** Deletes the proposal with its votes (ON DELETE CASCADE). */
  async remove(id: number): Promise<void> {
    const { rowCount } = await this.db.query('DELETE FROM proposals WHERE id = $1', [id]);
    if (!rowCount) throw notFound();
  }

  // ---------- helpers ----------

  private async get(id: number, user?: AuthUser): Promise<Proposal> {
    const { rows } = await this.db.query<ProposalRow>(`${SELECT} WHERE p.id = $2`, [user?.id ?? null, id]);
    if (!rows[0]) throw notFound();
    return toProposal(rows[0]);
  }

  private async status(id: number): Promise<ProposalStatus> {
    const { rows } = await this.db.query<{ status: ProposalStatus }>('SELECT status FROM proposals WHERE id = $1', [id]);
    if (!rows[0]) throw notFound();
    return rows[0].status;
  }

  private async assertOpen(id: number): Promise<void> {
    if ((await this.status(id)) !== 'open') throw closed();
  }

  private async assertNotReleased(id: number): Promise<void> {
    if ((await this.status(id)) === 'released') throw new ConflictException('The proposal is already released');
  }
}

const SELECT = `
  SELECT p.id, p.title, p.description, p.status, p.created_at, p.closed_at,
         (SELECT COUNT(*) FROM votes v WHERE v.proposal_id = p.id)::int AS votes,
         EXISTS (SELECT 1 FROM votes mine WHERE mine.proposal_id = p.id AND mine.user_id = $1) AS voted,
         pl.id AS plugin_id, pl.name AS plugin_name
    FROM proposals p
    LEFT JOIN plugins pl ON pl.id = p.released_plugin_id`;

function toProposal(r: ProposalRow): Proposal {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    status: r.status,
    votes: r.votes,
    voted: r.voted,
    releasedPlugin: r.plugin_id ? { id: r.plugin_id, name: r.plugin_name ?? r.plugin_id } : null,
    createdAt: r.created_at.toISOString(),
    closedAt: r.closed_at ? r.closed_at.toISOString() : null,
  };
}

function checkText(input: { title?: unknown; description?: unknown }): { title: string; description: string } {
  const title = typeof input?.title === 'string' ? input.title.trim() : '';
  const description = typeof input?.description === 'string' ? input.description.trim() : '';
  if (!title || title.length > MAX_TITLE) throw new BadRequestException(`"title" must be 1-${MAX_TITLE} characters`);
  if (!description || description.length > MAX_DESCRIPTION) {
    throw new BadRequestException(`"description" must be 1-${MAX_DESCRIPTION} characters`);
  }
  return { title, description };
}

const notFound = () => new NotFoundException('Proposal not found');
const closed = () => new ConflictException('The voting for this proposal is closed');
