import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { AuthUser } from '../src/auth/auth-user.js';
import { TokenVerifier } from '../src/auth/token-verifier.service.js';
import { KeycloakAdminService } from '../src/admin/keycloak-admin.service.js';
import { DatabaseService } from '../src/database/database.service.js';

/**
 * Admin panel against the REAL Keycloak and database (Docker services keycloak and postgres).
 * Only the token check is replaced (token = username) and the emails stay in memory.
 * The accounts created here are deleted at the end.
 */
const boss: AuthUser = { id: randomUUID(), username: 'e2e-boss', roles: ['user', 'admin', 'main-admin'] };
const helper: AuthUser = { id: randomUUID(), username: 'e2e-helper', roles: ['user', 'admin'] };
const plain: AuthUser = { id: randomUUID(), username: 'e2e-plain', roles: ['user'] };
const suffix = Date.now().toString(36);
/** Follows the realm rules: 8+ characters, upper and lower case, digit, symbol. */
const STRONG = 'Eva-00!unit';

/** A login with a wrong password, as the login page does (client admin-cli, password grant). */
async function wrongLogin(username: string): Promise<void> {
  await fetch(`${process.env['KEYCLOAK_INTERNAL_URL']}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'password', client_id: 'admin-cli', username, password: 'Wrong-pass-1' }),
  });
}

describe('Admin users (e2e)', () => {
  let app: INestApplication<App>;
  const mailbox = new InMemoryMailTransport();
  const created: string[] = [];
  const as = (user: AuthUser) => ({ Authorization: `Bearer ${user.username}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue({
        verify: async (token: string) => {
          const found = [boss, helper, plain].find((u) => u.username === token);
          if (found) return found;
          throw new Error('bad token');
        },
      })
      .overrideProvider(MailTransport)
      .useValue(mailbox)
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    const keycloak = app.get(KeycloakAdminService);
    for (const id of created) await keycloak.deleteUser(id).catch(() => undefined);
    // the fake requesters exist only in our DB (the guard created their rows)
    await app.get(DatabaseService).query('DELETE FROM users WHERE id = ANY($1)', [[boss.id, helper.id, plain.id, ...created]]);
    await app.close();
  });

  it('is only for admins', async () => {
    await request(app.getHttpServer()).get('/admin/users').expect(401);
    await request(app.getHttpServer()).get('/admin/users').set(as(plain)).expect(403);
    await request(app.getHttpServer()).get('/admin/mail').set(as(plain)).expect(403);
    const mail = await request(app.getHttpServer()).get('/admin/mail').set(as(helper)).expect(200);
    expect(['smtp', 'mailpit', 'log']).toContain(mail.body.delivery);
  });

  it('creates an admin in Keycloak without an email, and emails the credentials; refuses duplicates', async () => {
    const server = app.getHttpServer();
    const username = `e2e-rei-${suffix}`;
    const res = await request(server)
      .post('/admin/users')
      .set(as(helper))
      .send({ username, email: `${username}@nerv.test`, password: STRONG, role: 'admin' })
      .expect(201);
    created.push(res.body.user.id);
    expect(res.body).toMatchObject({ emailSent: true, user: { username, role: 'admin', suspended: false, lockedUntil: null } });
    expect(res.body.user).not.toHaveProperty('email');
    // the address was only used to send the email: Keycloak has no email for the account
    const stored = (await app.get(KeycloakAdminService).getUser(res.body.user.id)) as { email?: string };
    expect(stored.email).toBeUndefined();

    const mail = mailbox.assertSent({ to: `${username}@nerv.test` });
    expect(mail.subject).toBe('Your Widgety admin account');
    expect(mail.html).toContain('Eva-00!unit');

    const list = await request(server).get('/admin/users').set(as(helper)).expect(200);
    expect(list.body.find((u: { id: string }) => u.id === res.body.user.id)).toMatchObject({ role: 'admin', canManage: false });
    expect(list.body.find((u: { username: string }) => u.username === 'admin')).toMatchObject({ role: 'main-admin', canManage: false });

    await request(server)
      .post('/admin/users')
      .set(as(helper))
      .send({ username, email: `other-${suffix}@nerv.test`, password: STRONG, role: 'user' })
      .expect(409);
  });

  it('asks a strong password, and Keycloak enforces the same rules', async () => {
    const server = app.getHttpServer();
    const weak = await request(server)
      .post('/admin/users')
      .set(as(helper))
      .send({ username: `e2e-weak-${suffix}`, email: 'weak@nerv.test', password: 'password1', role: 'user' })
      .expect(400);
    expect(weak.body.message).toBe('Password: add an uppercase letter');
    // straight to Keycloak, without our check: the realm policy refuses it too, with its own text
    await expect(
      app.get(KeycloakAdminService).createUser({ username: `e2e-weak-${suffix}`, password: 'password1' }),
    ).rejects.toThrow(/Invalid password/);
  });

  it('shows the accounts locked by wrong passwords and unlocks them', async () => {
    const server = app.getHttpServer();
    const username = `e2e-kaji-${suffix}`;
    const res = await request(server).post('/admin/users').set(as(helper))
      .send({ username, email: `${username}@nerv.test`, password: STRONG, role: 'user' }).expect(201);
    created.push(res.body.user.id);

    // 3 wrong passwords, a little more than 1 s apart (faster ones are a bot: another, shorter lock)
    for (let i = 0; i < 3; i++) {
      await wrongLogin(username);
      await new Promise((r) => setTimeout(r, 1100));
    }
    const find = async () =>
      ((await request(server).get('/admin/users').set(as(helper)).expect(200)).body as { id: string; lockedUntil: string | null }[])
        .find((u) => u.id === res.body.user.id)!;
    const locked = await find();
    const minutes = (Date.parse(locked.lockedUntil!) - Date.now()) / 60_000;
    expect(minutes).toBeGreaterThan(13);
    expect(minutes).toBeLessThanOrEqual(15);

    // the login page asks it without a login, with the username as typed
    const asked = await request(server).get('/login-lock').query({ username: username.toUpperCase() }).expect(200);
    expect(asked.body).toEqual({ lockedUntil: locked.lockedUntil });
    await request(server).get('/login-lock').query({ username: `nobody-${suffix}` }).expect(200, { lockedUntil: null });

    await request(server).delete(`/admin/users/${res.body.user.id}/lock`).set(as(plain)).expect(403);
    const unlocked = await request(server).delete(`/admin/users/${res.body.user.id}/lock`).set(as(helper)).expect(200);
    expect(unlocked.body).toMatchObject({ username, lockedUntil: null });
    expect((await find()).lockedUntil).toBeNull();
    await request(server).get('/login-lock').query({ username }).expect(200, { lockedUntil: null });
  }, 20_000);

  it('suspends, restores and deletes a user; only the main admin does it to admins', async () => {
    const server = app.getHttpServer();
    const make = async (name: string, role: string) => {
      const username = `e2e-${name}-${suffix}`;
      const res = await request(server).post('/admin/users').set(as(boss))
        .send({ username, email: `${username}@nerv.test`, password: STRONG, role }).expect(201);
      created.push(res.body.user.id);
      return res.body.user.id as string;
    };
    const user = await make('toji', 'user');
    const otherAdmin = await make('misato', 'admin');

    const off = await request(server).patch(`/admin/users/${user}`).set(as(helper)).send({ suspended: true }).expect(200);
    expect(off.body).toMatchObject({ suspended: true });
    const on = await request(server).patch(`/admin/users/${user}`).set(as(helper)).send({ suspended: false }).expect(200);
    expect(on.body).toMatchObject({ suspended: false });

    await request(server).patch(`/admin/users/${otherAdmin}`).set(as(helper)).send({ suspended: true }).expect(403);
    await request(server).patch(`/admin/users/${otherAdmin}`).set(as(boss)).send({ suspended: true }).expect(200);

    await request(server).delete(`/admin/users/${user}`).set(as(helper)).expect(204);
    await request(server).delete(`/admin/users/${user}`).set(as(helper)).expect(404);
    await request(server).delete(`/admin/users/${otherAdmin}`).set(as(boss)).expect(204);
  });
});
