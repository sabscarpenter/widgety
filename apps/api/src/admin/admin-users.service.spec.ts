import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { Mailer } from '@nestjs/mail';
import type { AuthUser } from '../auth/auth-user.js';
import type { DatabaseService } from '../database/database.service.js';
import type { UsersService } from '../users/users.service.js';
import { AccountCreatedMail } from './account-created.mail.js';
import { AdminUsersService, refusal } from './admin-users.service.js';
import type { KeycloakAdminService } from './keycloak-admin.service.js';
import { passwordProblem } from './password-rules.js';

const MAIN = 'aaaaaaaa-0000-0000-0000-000000000001';
const ADMIN = 'aaaaaaaa-0000-0000-0000-000000000002';
const USER = 'aaaaaaaa-0000-0000-0000-000000000003';
const main: AuthUser = { id: MAIN, username: 'admin', roles: ['user', 'admin', 'main-admin'] };
const admin: AuthUser = { id: ADMIN, username: 'rei', roles: ['user', 'admin'] };
const STRONG = 'Eva-02!unit';
const LOCK_END = new Date(Date.now() + 15 * 60_000).toISOString();

function setup() {
  const kcUsers = [
    { id: USER, username: 'mentaldora', enabled: true, createdTimestamp: 0 },
    { id: ADMIN, username: 'rei', enabled: true },
    { id: MAIN, username: 'admin', enabled: true },
  ];
  const locked = new Set([USER]);
  const keycloak = {
    listUsers: vi.fn(async () => kcUsers),
    roleMembers: vi.fn(async (role: string) => kcUsers.filter((u) => (role === 'main-admin' ? u.id === MAIN : u.id !== USER))),
    getUser: vi.fn(async (id: string) => kcUsers.find((u) => u.id === id) ?? { id, username: 'new', enabled: true }),
    realmRoles: vi.fn(async (id: string) => (id === MAIN ? ['admin', 'main-admin'] : id === ADMIN ? ['admin'] : ['user'])),
    createUser: vi.fn(async () => 'bbbbbbbb-0000-0000-0000-000000000009'),
    addRealmRole: vi.fn(async () => undefined),
    setEnabled: vi.fn(async (id: string, enabled: boolean) => {
      kcUsers.find((u) => u.id === id)!.enabled = enabled;
    }),
    deleteUser: vi.fn(async () => undefined),
    findByUsername: vi.fn(async (username: string) => kcUsers.find((u) => u.username === username.toLowerCase())),
    loginLock: vi.fn(async (id: string) => (locked.has(id) ? { locked: true, until: LOCK_END } : { locked: false, until: null })),
    unlock: vi.fn(async (id: string) => {
      locked.delete(id);
    }),
  };
  const db = { query: vi.fn(async () => ({ rows: [{ id: USER, avatar: 'fox', created_at: new Date(0), suspended: false, plugins: 3 }] })) };
  const users = { setSuspended: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) };
  const mailer = { send: vi.fn(async () => ({ messageId: '<1@x>', accepted: [], attempts: 1 })) };
  const service = new AdminUsersService(
    keycloak as unknown as KeycloakAdminService,
    db as unknown as DatabaseService,
    users as unknown as UsersService,
    mailer as unknown as Mailer,
  );
  return { service, keycloak, users, mailer };
}

describe('AdminUsersService', () => {
  it('lists the accounts with role, app data and what the admin may do', async () => {
    const list = await setup().service.list(admin);
    expect(list.map((u) => [u.username, u.role, u.isYou, u.canManage])).toEqual([
      ['admin', 'main-admin', false, false],
      ['rei', 'admin', true, false],
      ['mentaldora', 'user', false, true],
    ]);
    expect(list[2]).toMatchObject({ avatar: 'fox', plugins: 3, suspended: false, lockedUntil: LOCK_END });
    expect(list[0]).toMatchObject({ lockedUntil: null });
    expect(list[2]).not.toHaveProperty('email');
  });

  it('a lock that Keycloak cannot tell does not break the list', async () => {
    const { service, keycloak } = setup();
    keycloak.loginLock.mockRejectedValue(new Error('down'));
    expect((await service.list(admin)).every((u) => u.lockedUntil === null)).toBe(true);
  });

  it('only the main admin manages other admins; nobody touches the main admin or themselves', () => {
    expect(refusal(admin, USER, 'user')).toBeNull();
    expect(refusal(admin, 'x', 'admin')).toMatch(/Only the main admin/);
    expect(refusal(main, ADMIN, 'admin')).toBeNull();
    expect(refusal(main, MAIN, 'main-admin')).toMatch(/your own account/);
    expect(refusal(admin, MAIN, 'main-admin')).toMatch(/main admin cannot/);
  });

  it('creates an admin without saving the email, gives the role and emails the credentials', async () => {
    vi.stubEnv('SMTP_URL', 'smtps://smtp.gmail.com:465');
    const { service, keycloak, mailer } = setup();
    const result = await service.create(main, { username: ' Asuka ', email: 'asuka@nerv.jp', password: STRONG, role: 'admin' });
    expect(keycloak.createUser).toHaveBeenCalledWith({ username: 'asuka', password: STRONG });
    expect(keycloak.addRealmRole).toHaveBeenCalledWith('bbbbbbbb-0000-0000-0000-000000000009', 'admin');
    expect(mailer.send).toHaveBeenCalledWith(AccountCreatedMail, expect.objectContaining({
      to: { name: 'asuka', address: 'asuka@nerv.jp' },
      data: expect.objectContaining({ username: 'asuka', password: STRONG, role: 'admin', createdBy: 'admin' }),
    }));
    expect(result).toMatchObject({ emailSent: true, delivery: 'smtp', user: { role: 'admin', lockedUntil: null } });
    vi.unstubAllEnvs();
  });

  it('keeps the account when the email fails, and says it', async () => {
    const { service, mailer } = setup();
    mailer.send.mockRejectedValueOnce(new Error('SMTP down'));
    const result = await service.create(admin, { username: 'shinji', email: 's@nerv.jp', password: STRONG, role: 'user' });
    expect(result.emailSent).toBe(false);
  });

  it('checks the new account before calling Keycloak', async () => {
    const { service, keycloak } = setup();
    for (const bad of [
      { username: 'ab', email: 'a@b.it', password: STRONG, role: 'user' },
      { username: 'ok name', email: 'a@b.it', password: STRONG, role: 'user' },
      { username: 'okname', email: 'not-an-email', password: STRONG, role: 'user' },
      { username: 'okname', email: 'a@b.it', password: '1234', role: 'user' },
      { username: 'okname', email: 'a@b.it', password: 'Okname-123', role: 'user' },
      { username: 'okname', email: 'a@b.it', password: STRONG, role: 'main-admin' },
    ]) {
      await expect(service.create(admin, bad)).rejects.toThrow(BadRequestException);
    }
    expect(keycloak.createUser).not.toHaveBeenCalled();
  });

  it('unlocks a locked account, also the main admin, for any admin', async () => {
    const { service, keycloak } = setup();
    const unlocked = await service.unlock(admin, USER);
    expect(keycloak.unlock).toHaveBeenCalledWith(USER);
    expect(unlocked).toMatchObject({ username: 'mentaldora', lockedUntil: null });
    await expect(service.unlock(admin, MAIN)).resolves.toMatchObject({ role: 'main-admin' });
    await expect(service.unlock(admin, 'nope')).rejects.toThrow(BadRequestException);
  });

  it('tells the login page until when a username is locked, and nothing for the others', async () => {
    const { service, keycloak } = setup();
    await expect(service.loginLockOf('MentalDora')).resolves.toBe(LOCK_END);
    await expect(service.loginLockOf('rei')).resolves.toBeNull();
    await expect(service.loginLockOf('nobody')).resolves.toBeNull();
    // not a possible username: Keycloak is not even asked
    keycloak.findByUsername.mockClear();
    for (const bad of [undefined, '', 'a b', 'x'.repeat(256), ['rei']]) await expect(service.loginLockOf(bad)).resolves.toBeNull();
    expect(keycloak.findByUsername).not.toHaveBeenCalled();
  });

  it('suspends in Keycloak and in the app at once, and refuses what is not allowed', async () => {
    const { service, keycloak, users } = setup();
    const suspended = await service.setSuspended(admin, USER, true);
    expect(keycloak.setEnabled).toHaveBeenCalledWith(USER, false);
    expect(users.setSuspended).toHaveBeenCalledWith(USER, true);
    expect(suspended.suspended).toBe(true);
    await expect(service.setSuspended(admin, MAIN, true)).rejects.toThrow(ForbiddenException);
    await expect(service.remove(admin, ADMIN)).rejects.toThrow(ForbiddenException); // itself
    await expect(service.setSuspended(admin, USER, 'yes')).rejects.toThrow(BadRequestException);
  });

  it('deletes the account and its app data', async () => {
    const { service, keycloak, users } = setup();
    await service.remove(main, ADMIN);
    expect(keycloak.deleteUser).toHaveBeenCalledWith(ADMIN);
    expect(users.remove).toHaveBeenCalledWith(ADMIN);
  });
});

describe('passwordProblem (the rules of the realm)', () => {
  it('asks 8-64 characters with uppercase, lowercase, digit and symbol, without the username', () => {
    expect(passwordProblem('Ab1!', 'rei')).toMatch(/at least 8/);
    expect(passwordProblem(`Ab1!${'x'.repeat(61)}`, 'rei')).toMatch(/at most 64/);
    expect(passwordProblem('lower-case-1', 'rei')).toMatch(/uppercase/);
    expect(passwordProblem('UPPER-CASE-1', 'rei')).toMatch(/lowercase/);
    expect(passwordProblem('No-Digits-Here', 'rei')).toMatch(/digit/);
    expect(passwordProblem('NoSymbol123', 'rei')).toMatch(/symbol/);
    expect(passwordProblem('My-Asuka-02', 'asuka')).toMatch(/username/);
    expect(passwordProblem('Città-di-2026', 'rei')).toBeNull(); // letters of any alphabet, as Keycloak counts them
    expect(passwordProblem(STRONG, 'rei')).toBeNull();
  });
});

describe('AccountCreatedMail', () => {
  it('escapes what the admin typed', () => {
    const mail = new AccountCreatedMail().render({
      username: 'rei', password: '<b>x</b>', role: 'admin', createdBy: 'admin', loginUrl: 'http://localhost:4200',
    });
    expect(mail.subject).toBe('Your Widgety admin account');
    expect(String(mail.html)).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(String(mail.html)).toContain('href="http://localhost:4200"');
  });
});
