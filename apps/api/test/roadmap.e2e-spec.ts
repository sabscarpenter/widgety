import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { AuthUser } from '../src/auth/auth-user.js';
import { TokenVerifier } from '../src/auth/token-verifier.service.js';
import { DatabaseService } from '../src/database/database.service.js';

/**
 * Ratings and Roadmap against the real database (needs the Docker "postgres" service and the seed).
 * The token is the username: "e2e-ann" and "e2e-ben" are users, "e2e-boss" is an admin.
 */
const ann: AuthUser = { id: randomUUID(), username: 'e2e-ann', roles: ['user'] };
const ben: AuthUser = { id: randomUUID(), username: 'e2e-ben', roles: ['user'] };
const boss: AuthUser = { id: randomUUID(), username: 'e2e-boss', roles: ['user', 'admin'] };

describe('Ratings and Roadmap (e2e)', () => {
  let app: INestApplication<App>;
  let db: DatabaseService;
  const as = (user: AuthUser) => ({ Authorization: `Bearer ${user.username}` });
  const proposals: number[] = [];

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue({
        verify: async (token: string) => {
          const user = [ann, ben, boss].find((u) => u.username === token);
          if (!user) throw new Error('bad token');
          return user;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
    db = app.get(DatabaseService);
  });

  afterAll(async () => {
    await db.query('DELETE FROM proposals WHERE id = ANY($1)', [proposals]);
    // users ON DELETE CASCADE removes their installations, ratings and votes too
    await db.query('DELETE FROM users WHERE id = ANY($1)', [[ann.id, ben.id, boss.id]]);
    await app.close();
  });

  it('rates only installed plugins, one rating per user, and keeps the average right (FR6, AC7)', async () => {
    const server = app.getHttpServer();
    const todo = async (user?: AuthUser) => {
      const res = await request(server).get('/plugins').set(user ? as(user) : {}).expect(200);
      return res.body.find((p: { id: string }) => p.id === 'todo').rating;
    };
    const before = await todo();

    await request(server).put('/me/plugins/todo/rating').send({ stars: 5 }).expect(401);
    await request(server).put('/me/plugins/todo/rating').set(as(ann)).send({ stars: 5 }).expect(403); // not installed
    await request(server).post('/me/plugins/todo').set(as(ann)).expect(201);
    await request(server).post('/me/plugins/todo').set(as(ben)).expect(201);
    await request(server).put('/me/plugins/todo/rating').set(as(ann)).send({ stars: 6 }).expect(400);
    await request(server).put('/me/plugins/ghost/rating').set(as(ann)).send({ stars: 3 }).expect(403);

    await request(server).put('/me/plugins/todo/rating').set(as(ann)).send({ stars: 2 }).expect(200);
    const changed = await request(server).put('/me/plugins/todo/rating').set(as(ann)).send({ stars: 4 }).expect(200);
    expect(changed.body).toMatchObject({ count: before.count + 1, mine: 4 }); // changed, not added twice
    await request(server).put('/me/plugins/todo/rating').set(as(ben)).send({ stars: 1 }).expect(200);

    const mine = await todo(ann);
    expect(mine.count).toBe(before.count + 2);
    expect(mine.mine).toBe(4);
    expect((await todo()).mine).toBeNull(); // guests have no rating
    const { rows } = await db.query<{ avg: number }>(`SELECT AVG(stars)::float8 AS avg FROM ratings WHERE plugin_id = 'todo'`);
    expect(mine.average).toBe(Math.round(rows[0].avg * 10) / 10);

    const removed = await request(server).delete('/me/plugins/todo/rating').set(as(ann)).expect(200);
    expect(removed.body).toMatchObject({ count: before.count + 1, mine: null });
  });

  it('only the admin manages the roadmap (FR8)', async () => {
    const server = app.getHttpServer();
    const body = { title: 'E2E Weather', description: 'Forecast for your city.' };
    await request(server).post('/admin/roadmap').send(body).expect(401);
    await request(server).post('/admin/roadmap').set(as(ann)).send(body).expect(403);
    await request(server).post('/admin/roadmap').set(as(boss)).send({ title: '' }).expect(400);
    const created = await request(server).post('/admin/roadmap').set(as(boss)).send(body).expect(201);
    proposals.push(created.body.id);
    expect(created.body).toMatchObject({ ...body, status: 'open', votes: 0, voted: false, releasedPlugin: null });
    await request(server).delete(`/admin/roadmap/${created.body.id}`).set(as(ann)).expect(403);
  });

  it('one vote per user, only while open; guests see the results (FR7, AC7)', async () => {
    const server = app.getHttpServer();
    const make = async (title: string) => {
      const res = await request(server).post('/admin/roadmap').set(as(boss)).send({ title, description: 'E2E.' }).expect(201);
      proposals.push(res.body.id);
      return res.body.id as number;
    };
    const music = await make('E2E Music');
    const games = await make('E2E Games');
    type Row = { id: number; votes: number; voted: boolean };
    const find = (list: Row[], id: number) => list.find((p) => p.id === id);

    await request(server).post(`/roadmap/${music}/vote`).expect(401);
    await request(server).post(`/roadmap/${music}/vote`).set(as(ann)).expect(200);
    const twice = await request(server).post(`/roadmap/${music}/vote`).set(as(ann)).expect(200);
    expect(find(twice.body, music)).toMatchObject({ votes: 1, voted: true });
    await request(server).post(`/roadmap/${music}/vote`).set(as(ben)).expect(200);

    // ann votes another proposal: her vote MOVES there, she never has two
    const moved = await request(server).post(`/roadmap/${games}/vote`).set(as(ann)).expect(200);
    expect(find(moved.body, music)).toMatchObject({ votes: 1, voted: false });
    expect(find(moved.body, games)).toMatchObject({ votes: 1, voted: true });

    // the same vote sent many times at once still leaves exactly one vote
    await Promise.all([music, games, music, games].map((id) => request(server).post(`/roadmap/${id}/vote`).set(as(ann))));
    const { rows } = await db.query<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM votes v JOIN proposals p ON p.id = v.proposal_id
        WHERE v.user_id = $1 AND p.status = 'open'`,
      [ann.id],
    );
    expect(rows[0].n).toBe(1);
    await request(server).post(`/roadmap/${music}/vote`).set(as(ann)).expect(200);

    const guest = await request(server).get('/roadmap').expect(200);
    expect(find(guest.body, music)).toMatchObject({ votes: 2, voted: false });

    const less = await request(server).delete(`/roadmap/${music}/vote`).set(as(ben)).expect(200);
    expect(find(less.body, music)).toMatchObject({ votes: 1, voted: false });

    const closed = await request(server).patch(`/admin/roadmap/${music}/status`).set(as(boss)).send({ status: 'closed' }).expect(200);
    expect(closed.body.closedAt).not.toBeNull();
    await request(server).post(`/roadmap/${music}/vote`).set(as(ben)).expect(409);
    await request(server).delete(`/roadmap/${music}/vote`).set(as(ann)).expect(409);
    // ann's vote stays on the closed proposal, and she can vote again among the open ones
    await request(server).post(`/roadmap/${games}/vote`).set(as(ann)).expect(200);
    const reopened = await request(server).patch(`/admin/roadmap/${music}/status`).set(as(boss)).send({ status: 'open' }).expect(200);
    expect(reopened.body).toMatchObject({ status: 'open', closedAt: null });

    await request(server).post('/roadmap/999999999/vote').set(as(ann)).expect(404);
    await request(server).post('/roadmap/99999999999/vote').set(as(ann)).expect(404);
  });

  it('releases a proposal as a plugin of the store, then deletes it with its votes', async () => {
    const server = app.getHttpServer();
    const created = await request(server).post('/admin/roadmap').set(as(boss)).send({ title: 'E2E Release', description: 'Becomes a plugin.' }).expect(201);
    const id = created.body.id as number;
    proposals.push(id);
    await request(server).post(`/roadmap/${id}/vote`).set(as(ann)).expect(200);

    const { rows } = await db.query<{ id: string }>(
      'SELECT id FROM plugins WHERE id NOT IN (SELECT released_plugin_id FROM proposals WHERE released_plugin_id IS NOT NULL) ORDER BY id LIMIT 1',
    );
    const pluginId = rows[0].id;
    await request(server).post(`/admin/roadmap/${id}/release`).set(as(boss)).send({ pluginId: 'ghost' }).expect(404);
    await request(server).post(`/admin/roadmap/${id}/release`).set(as(boss)).send({}).expect(400);
    const released = await request(server).post(`/admin/roadmap/${id}/release`).set(as(boss)).send({ pluginId }).expect(200);
    expect(released.body).toMatchObject({ status: 'released', releasedPlugin: { id: pluginId }, votes: 1 });
    await request(server).post(`/roadmap/${id}/vote`).set(as(ben)).expect(409);
    await request(server).patch(`/admin/roadmap/${id}/status`).set(as(boss)).send({ status: 'open' }).expect(409);

    await request(server).delete(`/admin/roadmap/${id}`).set(as(boss)).expect(204);
    await request(server).delete(`/admin/roadmap/${id}`).set(as(boss)).expect(404);
    const { rows: votes } = await db.query('SELECT 1 FROM votes WHERE proposal_id = $1', [id]);
    expect(votes).toHaveLength(0);
  });
});
