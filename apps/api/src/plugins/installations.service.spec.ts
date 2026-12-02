import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import type { DatabaseService } from '../database/database.service.js';
import { InstallationsService } from './installations.service.js';
import { checkPluginId, checkStorageKey } from './plugin-ids.js';

const user: AuthUser = { id: '00000000-0000-0000-0000-000000000001', username: 'mentaldora', roles: ['user'] };

/** Fake database: `rowCount` decides how many rows the UPDATE/SELECT 1 queries touch. */
function setup({ rowCount = 1, failWith }: { rowCount?: number; failWith?: { code: string } } = {}) {
  const queries: { sql: string; params: unknown[] }[] = [];
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    queries.push({ sql, params });
    if (failWith && sql.startsWith('UPDATE installations i')) throw failWith;
    return { rowCount, rows: [] };
  });
  const db = {
    query,
    transaction: async (work: (client: { query: typeof query }) => Promise<unknown>) => work({ query }),
  };
  return { service: new InstallationsService(db as unknown as DatabaseService), queries };
}

describe('InstallationsService.setSlot', () => {
  it('empties the slot, then puts the plugin there, in one transaction', async () => {
    const { service, queries } = setup();
    await service.setSlot(user, 2, 'timer');
    expect(queries[0]).toEqual({ sql: expect.stringContaining('SET slot = NULL'), params: [user.id, 2] });
    expect(queries[1]).toEqual({ sql: expect.stringContaining('SET slot = $2'), params: [user.id, 2, 'timer'] });
  });

  it('only empties the slot when pluginId is null', async () => {
    const { service, queries } = setup();
    await service.setSlot(user, 0, null);
    expect(queries.filter((q) => q.sql.startsWith('UPDATE'))).toHaveLength(1);
  });

  it('refuses plugins that are not installed', async () => {
    const { service } = setup({ rowCount: 0 });
    await expect(service.setSlot(user, 1, 'todo')).rejects.toThrow(NotFoundException);
  });

  it('refuses slots outside 0-5', async () => {
    const { service, queries } = setup();
    await expect(service.setSlot(user, 6, 'todo')).rejects.toThrow(BadRequestException);
    await expect(service.setSlot(user, -1, 'todo')).rejects.toThrow(BadRequestException);
    expect(queries).toEqual([]);
  });

  it('turns a concurrent change of the same slot into 409 Conflict', async () => {
    const { service } = setup({ failWith: { code: '23505' } });
    await expect(service.setSlot(user, 1, 'todo')).rejects.toThrow(ConflictException);
  });
});

describe('InstallationsService.install', () => {
  it('refuses plugins missing from the catalog or disabled', async () => {
    const { service, queries } = setup({ rowCount: 0 });
    await expect(service.install(user, 'ghost')).rejects.toThrow(NotFoundException);
    expect(queries.some((q) => q.sql.includes('INSERT'))).toBe(false);
  });

  it('is idempotent (ON CONFLICT DO NOTHING)', async () => {
    const { service, queries } = setup();
    await service.install(user, 'todo');
    expect(queries[1].sql).toContain('ON CONFLICT (user_id, plugin_id) DO NOTHING');
  });
});

describe('id and key checks', () => {
  it('accept slugs and storage keys of the contract only', () => {
    expect(checkPluginId('text-tools')).toBe('text-tools');
    expect(() => checkPluginId('../etc')).toThrow(NotFoundException);
    expect(checkStorageKey('deck:abc_1')).toBe('deck:abc_1');
    expect(() => checkStorageKey('a b')).toThrow(BadRequestException);
  });
});
