import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import type { DatabaseService } from '../database/database.service.js';
import { RatingsService } from './ratings.service.js';

const user: AuthUser = { id: '00000000-0000-0000-0000-000000000001', username: 'mentaldora', roles: ['user'] };

function setup(installed = true) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) =>
    sql.startsWith('INSERT')
      ? { rowCount: installed ? 1 : 0, rows: [] }
      : { rowCount: 1, rows: [{ average: 4.333, count: 3, mine: 5 }] },
  );
  return { service: new RatingsService({ query } as unknown as DatabaseService), query };
}

describe('RatingsService', () => {
  it('rates with an upsert limited to installed plugins, and returns the new average', async () => {
    const { service, query } = setup();
    await expect(service.rate(user, 'todo', 5)).resolves.toEqual({ average: 4.3, count: 3, mine: 5 });
    const [sql, params] = query.mock.calls[0];
    expect(sql).toContain('WHERE EXISTS (SELECT 1 FROM installations');
    expect(sql).toContain('ON CONFLICT (user_id, plugin_id) DO UPDATE');
    expect(params).toEqual([user.id, 'todo', 5]);
  });

  it('refuses plugins the user did not install', async () => {
    await expect(setup(false).service.rate(user, 'todo', 3)).rejects.toThrow(ForbiddenException);
  });

  it('accepts only whole stars from 1 to 5', async () => {
    const { service, query } = setup();
    for (const stars of [0, 6, 2.5, '4', undefined]) {
      await expect(service.rate(user, 'todo', stars)).rejects.toThrow(BadRequestException);
    }
    expect(query).not.toHaveBeenCalled();
  });

  it('removes the user rating', async () => {
    const { service, query } = setup();
    await service.unrate(user, 'todo');
    expect(query.mock.calls[0]).toEqual(['DELETE FROM ratings WHERE user_id = $1 AND plugin_id = $2', [user.id, 'todo']]);
  });
});
