import { ForbiddenException, UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UsersService } from '../users/users.service.js';
import { AuthGuard } from './auth.guard.js';
import type { AuthUser } from './auth-user.js';
import { IS_PUBLIC_KEY, ROLES_KEY } from './decorators.js';
import type { TokenVerifier } from './token-verifier.service.js';

const demo: AuthUser = { id: 'u1', username: 'demo', roles: ['user'] };
const admin: AuthUser = { id: 'u2', username: 'admin', roles: ['user', 'admin'] };

function setup(meta: { isPublic?: boolean; roles?: string[] }, verified?: AuthUser) {
  const reflector = {
    getAllAndOverride: vi.fn((key: string) =>
      key === IS_PUBLIC_KEY ? meta.isPublic : key === ROLES_KEY ? meta.roles : undefined,
    ),
  } as unknown as Reflector;
  const verifier = {
    verify: vi.fn(async () => {
      if (!verified) throw new Error('bad token');
      return verified;
    }),
  } as unknown as TokenVerifier;
  const ensureExists = vi.fn(async () => ({ suspended: verified?.username === 'suspended' }));
  const users = { ensureExists } as unknown as UsersService;
  return { guard: new AuthGuard(reflector, verifier, users), ensureExists };
}

function contextWith(authorization?: string) {
  const request: { headers: { authorization?: string }; user?: AuthUser } = {
    headers: { authorization },
  };
  const context = {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { context, request };
}

describe('AuthGuard', () => {
  it('lets guests reach public endpoints', async () => {
    const { guard } = setup({ isPublic: true });
    await expect(guard.canActivate(contextWith().context)).resolves.toBe(true);
  });

  it('rejects requests without a token on protected endpoints', async () => {
    const { guard } = setup({});
    await expect(guard.canActivate(contextWith().context)).rejects.toThrow(UnauthorizedException);
  });

  it('rejects invalid tokens', async () => {
    const { guard } = setup({});
    await expect(guard.canActivate(contextWith('Bearer xxx').context)).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('attaches the user and creates it in the database', async () => {
    const { guard, ensureExists } = setup({}, demo);
    const { context, request } = contextWith('Bearer good');
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual(demo);
    expect(ensureExists).toHaveBeenCalledWith(demo);
  });

  it('forbids admin endpoints to users without the admin role', async () => {
    const { guard } = setup({ roles: ['admin'] }, demo);
    await expect(guard.canActivate(contextWith('Bearer good').context)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('allows admin endpoints to admins', async () => {
    const { guard } = setup({ roles: ['admin'] }, admin);
    await expect(guard.canActivate(contextWith('Bearer good').context)).resolves.toBe(true);
  });

  it('blocks suspended users at once, even with a token that is still valid', async () => {
    const { guard } = setup({}, { id: 'u3', username: 'suspended', roles: ['user'] });
    await expect(guard.canActivate(contextWith('Bearer good').context)).rejects.toThrow('Account suspended');
  });
});
