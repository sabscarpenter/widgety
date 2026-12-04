import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { Mailer } from '@nestjs/mail';
import type { AuthUser } from '../auth/auth-user.js';
import { DatabaseService } from '../database/database.service.js';
import { mailDelivery, type MailDelivery } from '../mail.settings.js';
import { UsersService } from '../users/users.service.js';
import { AccountCreatedMail } from './account-created.mail.js';
import { KeycloakAdminService, type KeycloakUser, type LoginLock } from './keycloak-admin.service.js';
import { passwordProblem } from './password-rules.js';

export type AccountRole = 'main-admin' | 'admin' | 'user';

/** An account as shown in the admin panel. Accounts have no email. */
export interface AdminUser {
  id: string;
  username: string;
  role: AccountRole;
  suspended: boolean;
  /** Login locked by too many wrong passwords: until when (ISO); null if not locked. */
  lockedUntil: string | null;
  /** When the account was created in Keycloak. */
  createdAt: string | null;
  /** First login in the app (null: never logged in yet). */
  firstLoginAt: string | null;
  avatar: string | null;
  /** Plugins installed. */
  plugins: number;
  /** It is the admin who is asking. */
  isYou: boolean;
  /** The admin who is asking may suspend or delete it. */
  canManage: boolean;
}

/** email: only where the credentials are sent, it is not saved in the account. */
export interface NewAccount {
  username?: unknown;
  email?: unknown;
  password?: unknown;
  role?: unknown;
}

export interface CreatedAccount {
  user: AdminUser;
  emailSent: boolean;
  /** Where the email went: a real inbox, Mailpit (development) or only the log. */
  delivery: MailDelivery;
}

const NOT_LOCKED: LoginLock = { locked: false, until: null };
/** Keycloak requests at the same time when the list asks the lock of every account. */
const LOCK_REQUESTS = 8;

const USERNAME = /^[a-z0-9._-]{3,30}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Accounts management (admin panel): list, create (the credentials are emailed, the email is
 * not saved), suspend, restore, unlock, delete. Keycloak keeps the accounts (logins, passwords, roles); our DB
 * keeps the app data and the "suspended" flag that the AuthGuard checks at every request.
 *
 * Rules:
 * - any admin can see every account, create users and admins, suspend and delete users;
 * - only the MAIN admin (role "main-admin", the preloaded "admin") can suspend or delete admins;
 * - nobody can suspend or delete the main admin, and nobody can suspend or delete themselves;
 * - any admin can unlock any account locked by too many wrong passwords (it only gives the
 *   access back).
 */
@Injectable()
export class AdminUsersService {
  private readonly logger = new Logger(AdminUsersService.name);

  constructor(
    private readonly keycloak: KeycloakAdminService,
    private readonly db: DatabaseService,
    private readonly users: UsersService,
    private readonly mailer: Mailer,
  ) {}

  async list(requester: AuthUser): Promise<AdminUser[]> {
    const [accounts, admins, mainAdmins] = await Promise.all([
      this.keycloak.listUsers(),
      this.keycloak.roleMembers('admin'),
      this.keycloak.roleMembers('main-admin'),
    ]);
    const roleOf = (id: string): AccountRole =>
      mainAdmins.some((u) => u.id === id) ? 'main-admin' : admins.some((u) => u.id === id) ? 'admin' : 'user';
    const [app, locks] = await Promise.all([
      this.appData(accounts.map((u) => u.id)),
      mapLimit(accounts, LOCK_REQUESTS, (u) => this.keycloak.loginLock(u.id).catch(() => NOT_LOCKED)),
    ]);
    const order: Record<AccountRole, number> = { 'main-admin': 0, admin: 1, user: 2 };
    return accounts
      .map((u, i) => this.toAdminUser(u, roleOf(u.id), app.get(u.id), locks[i], requester))
      .sort((a, b) => order[a.role] - order[b.role] || a.username.localeCompare(b.username));
  }

  /**
   * Creates the account in Keycloak (temporary password, admin role if asked) and emails the
   * credentials to the new person; the email address is not saved anywhere. If the email
   * cannot be sent the account stays: `emailSent: false` tells the admin to give the
   * credentials in another way.
   */
  async create(requester: AuthUser, input: NewAccount): Promise<CreatedAccount> {
    const account = checkAccount(input);
    const id = await this.keycloak.createUser({ username: account.username, password: account.password });
    if (account.role === 'admin') {
      try {
        await this.keycloak.addRealmRole(id, 'admin');
      } catch (error) {
        await this.keycloak.deleteUser(id).catch(() => undefined); // no half-made admin
        throw error;
      }
    }

    let emailSent = true;
    try {
      await this.mailer.send(AccountCreatedMail, {
        to: { name: account.username, address: account.email },
        data: {
          username: account.username,
          password: account.password,
          role: account.role,
          createdBy: requester.username,
          loginUrl: process.env['WEB_ORIGIN'] ?? 'http://localhost:4200',
        },
        retry: { attempts: 2 },
      });
    } catch (error) {
      emailSent = false;
      this.logger.warn(`Account "${account.username}" created, but the email was not sent: ${String(error)}`);
    }

    const user = await this.keycloak.getUser(id);
    return { user: this.toAdminUser(user, account.role, undefined, NOT_LOCKED, requester), emailSent, delivery: mailDelivery() };
  }

  async setSuspended(requester: AuthUser, id: string, suspended: unknown): Promise<AdminUser> {
    if (typeof suspended !== 'boolean') throw new BadRequestException('"suspended" must be true or false');
    await this.manageable(requester, id);
    await this.keycloak.setEnabled(id, !suspended);
    await this.users.setSuspended(id, suspended);
    return this.account(requester, id);
  }

  /** Ends the lock of an account locked by too many wrong passwords. */
  async unlock(requester: AuthUser, id: string): Promise<AdminUser> {
    checkId(id);
    await this.keycloak.unlock(id);
    return this.account(requester, id);
  }

  /**
   * For the login page (no login needed): until when the login of this username is locked
   * by too many wrong passwords. Keycloak's page only says "invalid username or password".
   * Unknown usernames answer like unlocked ones, so they reveal nothing more.
   */
  async loginLockOf(username: unknown): Promise<string | null> {
    // any username Keycloak accepts at sign-up (at most 255 characters), not only the admin panel's ones
    const name = typeof username === 'string' ? username.trim() : '';
    if (!name || name.length > 255 || /\s/.test(name)) return null;
    const user = await this.keycloak.findByUsername(name);
    if (!user) return null;
    return (await this.keycloak.loginLock(user.id)).until;
  }

  /** Deletes the account in Keycloak and all its data in the app. */
  async remove(requester: AuthUser, id: string): Promise<void> {
    await this.manageable(requester, id);
    await this.keycloak.deleteUser(id);
    await this.users.remove(id);
  }

  // ---------- helpers ----------

  /** Checks that the requester may act on the account (403 otherwise, 404 if it does not exist). */
  private async manageable(requester: AuthUser, id: string): Promise<void> {
    checkId(id);
    await this.keycloak.getUser(id);
    const reason = refusal(requester, id, roleFrom(await this.keycloak.realmRoles(id)));
    if (reason) throw new ForbiddenException(reason);
  }

  /** One account as the panel shows it, read again after a change. */
  private async account(requester: AuthUser, id: string): Promise<AdminUser> {
    const [user, roles, lock, app] = await Promise.all([
      this.keycloak.getUser(id),
      this.keycloak.realmRoles(id),
      this.keycloak.loginLock(id).catch(() => NOT_LOCKED),
      this.appData([id]),
    ]);
    return this.toAdminUser(user, roleFrom(roles), app.get(id), lock, requester);
  }

  private async appData(ids: string[]) {
    const { rows } = await this.db.query<{ id: string; avatar: string; created_at: Date; suspended: boolean; plugins: number }>(
      `SELECT u.id, u.avatar, u.created_at, u.suspended_at IS NOT NULL AS suspended,
              (SELECT COUNT(*) FROM installations i WHERE i.user_id = u.id)::int AS plugins
         FROM users u WHERE u.id = ANY($1::uuid[])`,
      [ids],
    );
    return new Map(rows.map((r) => [r.id, r]));
  }

  private toAdminUser(
    u: KeycloakUser,
    role: AccountRole,
    app: { avatar: string; created_at: Date; plugins: number } | undefined,
    lock: LoginLock,
    requester: AuthUser,
  ): AdminUser {
    return {
      id: u.id,
      username: u.username,
      role,
      suspended: !u.enabled,
      lockedUntil: lock.until,
      createdAt: u.createdTimestamp ? new Date(u.createdTimestamp).toISOString() : null,
      firstLoginAt: app ? app.created_at.toISOString() : null,
      avatar: app?.avatar ?? null,
      plugins: app?.plugins ?? 0,
      isYou: u.id === requester.id,
      canManage: refusal(requester, u.id, role) === null,
    };
  }
}

/** Why the requester may not suspend/delete this account, or null if they may. */
export function refusal(requester: AuthUser, targetId: string, targetRole: AccountRole): string | null {
  if (targetId === requester.id) return 'You cannot suspend or delete your own account';
  if (targetRole === 'main-admin') return 'The main admin cannot be suspended or deleted';
  if (targetRole === 'admin' && !requester.roles.includes('main-admin')) {
    return 'Only the main admin can suspend or delete other admins';
  }
  return null;
}

function checkAccount(input: NewAccount): { username: string; email: string; password: string; role: 'user' | 'admin' } {
  const username = typeof input?.username === 'string' ? input.username.trim().toLowerCase() : '';
  const email = typeof input?.email === 'string' ? input.email.trim() : '';
  const password = typeof input?.password === 'string' ? input.password : '';
  const role = input?.role;
  if (!USERNAME.test(username)) throw new BadRequestException('Username: 3-30 letters, digits or . _ -');
  if (!EMAIL.test(email) || email.length > 255) throw new BadRequestException('Invalid email');
  const problem = passwordProblem(password, username);
  if (problem) throw new BadRequestException(problem);
  if (role !== 'user' && role !== 'admin') throw new BadRequestException('"role" must be "user" or "admin"');
  return { username, email, password, role };
}

function checkId(id: string): void {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new BadRequestException('Invalid user id');
}

function roleFrom(realmRoles: string[]): AccountRole {
  return realmRoles.includes('main-admin') ? 'main-admin' : realmRoles.includes('admin') ? 'admin' : 'user';
}

/** fn on every item, at most `limit` at a time; the results in the same order. */
async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
