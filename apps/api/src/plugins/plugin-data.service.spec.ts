import { BadRequestException, ForbiddenException, PayloadTooLargeException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import type { DatabaseService } from '../database/database.service.js';
import { MAX_VALUE_BYTES } from './plugin-ids.js';
import { PluginDataService } from './plugin-data.service.js';

const user: AuthUser = { id: '00000000-0000-0000-0000-000000000001', username: 'mentaldora', roles: ['user'] };

function setup({ installed = true, rows = [] as unknown[] } = {}) {
  const query = vi.fn(async (sql: string) =>
    sql.includes('FROM installations') ? { rowCount: installed ? 1 : 0, rows: [] } : { rowCount: rows.length, rows },
  );
  return { service: new PluginDataService({ query } as unknown as DatabaseService), query };
}

describe('PluginDataService', () => {
  it('refuses plugins the user did not install, without touching the data', async () => {
    const { service, query } = setup({ installed: false });
    await expect(service.get(user, 'todo', 'items')).rejects.toThrow(ForbiddenException);
    await expect(service.set(user, 'todo', 'items', [])).rejects.toThrow(ForbiddenException);
    await expect(service.keys(user, 'todo')).rejects.toThrow(ForbiddenException);
    expect(query.mock.calls.every(([sql]) => !sql.includes('plugin_data'))).toBe(true);
  });

  it('always scopes the data by user and plugin', async () => {
    const { service, query } = setup({ rows: [{ value: { a: 1 } }] });
    await expect(service.get(user, 'todo', 'items')).resolves.toEqual({ a: 1 });
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('plugin_data'), [user.id, 'todo', 'items']);
  });

  it('returns null for a missing key', async () => {
    const { service } = setup({ rows: [] });
    await expect(service.get(user, 'todo', 'nothing')).resolves.toBeNull();
  });

  it('saves the value as JSON text (arrays included)', async () => {
    const { service, query } = setup();
    await service.set(user, 'todo', 'items', [{ id: '1' }]);
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('$4::jsonb'), [user.id, 'todo', 'items', '[{"id":"1"}]']);
  });

  it('refuses missing and too big values before checking the installation', async () => {
    const { service, query } = setup();
    await expect(service.set(user, 'todo', 'items', undefined)).rejects.toThrow(BadRequestException);
    await expect(service.set(user, 'todo', 'items', 'x'.repeat(MAX_VALUE_BYTES))).rejects.toThrow(
      PayloadTooLargeException,
    );
    expect(query).not.toHaveBeenCalled();
  });
});
