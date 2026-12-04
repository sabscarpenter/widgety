import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import type { DatabaseService } from '../database/database.service.js';
import { RoadmapService } from './roadmap.service.js';

const user: AuthUser = { id: '00000000-0000-0000-0000-000000000001', username: 'mentaldora', roles: ['user'] };
const row = (over: object = {}) => ({
  id: 1,
  title: 'Notes',
  description: 'Quick notes.',
  status: 'open',
  votes: 2,
  voted: true,
  plugin_id: null,
  plugin_name: null,
  created_at: new Date('2026-12-01T10:00:00Z'),
  closed_at: null,
  ...over,
});

/** A fake database: each query answers with the first matching rule. */
function setup(rules: [RegExp, { rowCount?: number; rows?: object[] } | Error][]) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    const rule = rules.find(([re]) => re.test(sql));
    if (rule?.[1] instanceof Error) throw rule[1];
    return { rowCount: rule?.[1].rowCount ?? 0, rows: rule?.[1].rows ?? [] };
  });
  // transaction(): the same fake, as the client of the transaction
  const transaction = vi.fn(async (work: (client: { query: typeof query }) => Promise<unknown>) => work({ query }));
  return { service: new RoadmapService({ query, transaction } as unknown as DatabaseService), query };
}

describe('RoadmapService', () => {
  it('lists the proposals with votes, own vote and released plugin', async () => {
    const { service, query } = setup([[/SELECT p\.id/, { rows: [row(), row({ id: 2, status: 'released', voted: false, plugin_id: 'todo', plugin_name: 'Todo' })] }]]);
    const list = await service.list(user);
    expect(list[0]).toEqual({
      id: 1, title: 'Notes', description: 'Quick notes.', status: 'open', votes: 2, voted: true,
      releasedPlugin: null, createdAt: '2026-12-01T10:00:00.000Z', closedAt: null,
    });
    expect(list[1].releasedPlugin).toEqual({ id: 'todo', name: 'Todo' });
    expect(query.mock.calls[0][1]).toEqual([user.id]);
    await service.list();
    expect(query.mock.calls[1][1]).toEqual([null]); // guests: voted is always false
  });

  it('one vote per user: voting moves the vote from the other open proposal, in one locked transaction', async () => {
    const { service, query } = setup([
      [/SELECT status FROM proposals WHERE id = \$1 FOR SHARE/, { rows: [{ status: 'open' }] }],
      [/SELECT p\.id/, { rows: [row({ id: 1, voted: false, votes: 1 }), row({ id: 2, voted: true, votes: 3 })] }],
    ]);
    const list = await service.vote(user, 2);
    expect(list.map((p) => [p.id, p.voted])).toEqual([[1, false], [2, true]]);
    const sqls = query.mock.calls.map(([sql]) => sql.replace(/\s+/g, ' ').trim());
    expect(sqls[0]).toBe('SELECT 1 FROM users WHERE id = $1 FOR UPDATE'); // first: lock the user
    expect(sqls[2]).toContain("p.status = 'open' AND v.user_id = $1 AND v.proposal_id <> $2"); // old vote away
    expect(sqls[3]).toContain('ON CONFLICT (user_id, proposal_id) DO NOTHING'); // voting twice: nothing
    expect(query.mock.calls[2][1]).toEqual([user.id, 2]);
  });

  it('refuses votes on closed or missing proposals', async () => {
    const closed = setup([[/SELECT status/, { rows: [{ status: 'closed' }] }]]);
    await expect(closed.service.vote(user, 1)).rejects.toThrow(ConflictException);
    await expect(closed.service.unvote(user, 1)).rejects.toThrow(ConflictException);
    expect(closed.query.mock.calls.some(([sql]) => sql.startsWith('INSERT') || sql.startsWith('DELETE'))).toBe(false);
    const missing = setup([[/SELECT status/, { rows: [] }]]);
    await expect(missing.service.vote(user, 9)).rejects.toThrow(NotFoundException);
  });

  it('checks title and description', async () => {
    const { service, query } = setup([]);
    for (const input of [{}, { title: ' ', description: 'x' }, { title: 'x'.repeat(101), description: 'x' }, { title: 'x', description: 'y'.repeat(501) }]) {
      await expect(service.create(input, user)).rejects.toThrow(BadRequestException);
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('opens and closes the voting, but never a released proposal', async () => {
    const { service } = setup([[/UPDATE proposals/, { rowCount: 0 }], [/SELECT status/, { rows: [{ status: 'released' }] }]]);
    await expect(service.setStatus(1, 'closed', user)).rejects.toThrow(ConflictException);
    await expect(service.setStatus(1, 'released', user)).rejects.toThrow(BadRequestException);
  });

  it('releases a proposal as a plugin of the store, once per plugin', async () => {
    const ok = setup([[/UPDATE proposals/, { rowCount: 1 }], [/SELECT p\.id/, { rows: [row({ status: 'released', plugin_id: 'todo', plugin_name: 'Todo' })] }]]);
    await expect(ok.service.release(1, 'todo', user)).resolves.toMatchObject({ status: 'released', releasedPlugin: { id: 'todo' } });
    const noPlugin = setup([[/UPDATE proposals/, { rowCount: 0 }], [/SELECT status/, { rows: [{ status: 'open' }] }]]);
    await expect(noPlugin.service.release(1, 'ghost', user)).rejects.toThrow('Plugin "ghost" not found');
    const taken = setup([[/UPDATE proposals/, Object.assign(new Error('duplicate'), { code: '23505' })]]);
    await expect(taken.service.release(2, 'todo', user)).rejects.toThrow(ConflictException);
  });
});
