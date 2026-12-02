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
 * Plugin endpoints against the real database (needs the Docker "postgres" service and the seed).
 * Only the Keycloak token check is replaced: the token "alice" or "bob" is the user itself.
 */
const alice: AuthUser = { id: randomUUID(), username: 'e2e-alice', roles: ['user'] };
const bob: AuthUser = { id: randomUUID(), username: 'e2e-bob', roles: ['user'] };

describe('Plugins (e2e)', () => {
  let app: INestApplication<App>;
  const as = (user: AuthUser) => ({ Authorization: `Bearer ${user.username}` });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TokenVerifier)
      .useValue({
        verify: async (token: string) => {
          const user = [alice, bob].find((u) => u.username === token);
          if (!user) throw new Error('bad token');
          return user;
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    // users ON DELETE CASCADE removes their installations and plugin data too
    await app.get(DatabaseService).query('DELETE FROM users WHERE id = ANY($1)', [[alice.id, bob.id]]);
    await app.close();
  });

  it('guests can browse the catalog but not install', async () => {
    const res = await request(app.getHttpServer()).get('/plugins').expect(200);
    expect(res.body.map((p: { id: string }) => p.id)).toEqual(expect.arrayContaining(['timer', 'todo', 'flashcards']));
    await request(app.getHttpServer()).post('/me/plugins/todo').expect(401);
  });

  it('install -> slot -> data -> uninstall', async () => {
    const server = app.getHttpServer();
    await request(server).post('/me/plugins/todo').set(as(alice)).expect(201);
    await request(server).post('/me/plugins/todo').set(as(alice)).expect(201); // idempotent
    await request(server).post('/me/plugins/ghost').set(as(alice)).expect(404);

    const catalog = await request(server).get('/plugins').set(as(alice)).expect(200);
    expect(catalog.body.find((p: { id: string }) => p.id === 'todo').installed).toBe(true);

    const placed = await request(server).put('/me/dashboard/slots/2').set(as(alice)).send({ pluginId: 'todo' }).expect(200);
    expect(placed.body).toMatchObject([{ id: 'todo', slot: 2 }]);
    await request(server).put('/me/dashboard/slots/0').set(as(alice)).send({ pluginId: 'timer' }).expect(404); // not installed
    await request(server).put('/me/dashboard/slots/9').set(as(alice)).send({ pluginId: 'todo' }).expect(400);

    const items = [{ id: '1', text: 'Study', done: false }];
    await request(server).put('/me/plugins/todo/data/items').set(as(alice)).send({ value: items }).expect(204);
    const read = await request(server).get('/me/plugins/todo/data/items').set(as(alice)).expect(200);
    expect(read.body).toEqual({ value: items });
    expect((await request(server).get('/me/plugins/todo/data').set(as(alice))).body).toEqual({ keys: ['items'] });
    expect((await request(server).get('/me/plugins/todo/data/missing').set(as(alice))).body).toEqual({ value: null });

    const after = await request(server).delete('/me/plugins/todo').set(as(alice)).expect(200);
    expect(after.body).toEqual([]);
    await request(server).get('/me/plugins/todo/data/items').set(as(alice)).expect(403);
  });

  it('keeps the data of each user and each plugin separate (AC6)', async () => {
    const server = app.getHttpServer();
    await request(server).post('/me/plugins/todo').set(as(bob)).expect(201);
    await request(server).put('/me/plugins/todo/data/items').set(as(bob)).send({ value: ['bob'] }).expect(204);

    // alice installs todo again: she sees her own old data, never bob's
    await request(server).post('/me/plugins/todo').set(as(alice)).expect(201);
    const read = await request(server).get('/me/plugins/todo/data/items').set(as(alice)).expect(200);
    expect(read.body.value).toEqual([{ id: '1', text: 'Study', done: false }]);

    // bob cannot use the storage of a plugin he did not install
    await request(server).get('/me/plugins/timer/data/state').set(as(bob)).expect(403);
  });

  it('refuses bad keys and too big values', async () => {
    const server = app.getHttpServer();
    await request(server).put('/me/plugins/todo/data/a%20b').set(as(alice)).send({ value: 1 }).expect(400);
    await request(server).put('/me/plugins/todo/data/big').set(as(alice)).send({ value: 'x'.repeat(110_000) }).expect(413);
  });
});
