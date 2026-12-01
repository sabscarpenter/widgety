import { BadRequestException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import type { DatabaseService } from '../database/database.service.js';
import { UsersService } from './users.service.js';

const user: AuthUser = { id: '00000000-0000-0000-0000-000000000001', username: 'mentaldora', roles: ['user'] };

function setup() {
  const query = vi.fn(async (sql: string) =>
    sql.startsWith('SELECT')
      ? { rows: [{ id: user.id, display_name: 'mentaldora', avatar: 'yoruko', created_at: new Date() }] }
      : { rows: [] },
  );
  const service = new UsersService({ query } as unknown as DatabaseService);
  return { service, query };
}

describe('UsersService.setAvatar', () => {
  it('saves a known avatar', async () => {
    const { service, query } = setup();
    await service.setAvatar(user, 'reika');
    expect(query).toHaveBeenCalledWith(expect.stringContaining('UPDATE users SET avatar'), [
      'reika',
      user.id,
    ]);
  });

  it('rejects unknown avatars without touching the database', async () => {
    const { service, query } = setup();
    await expect(service.setAvatar(user, 'default')).rejects.toThrow(BadRequestException);
    await expect(service.setAvatar(user, undefined as unknown as string)).rejects.toThrow(
      BadRequestException,
    );
    expect(query).not.toHaveBeenCalled();
  });
});
