import { BadRequestException, ForbiddenException, HttpException } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import type { DatabaseService } from '../database/database.service.js';
import { NET_LIMITS, PluginNetService } from './plugin-net.service.js';

const user: AuthUser = { id: '00000000-0000-0000-0000-000000000001', username: 'mentaldora', roles: ['user'] };

function setup(allowed: string[] | null = ['api.example.com']) {
  const query = vi.fn(async () => ({ rows: allowed ? [{ allowed_hosts: allowed }] : [], rowCount: allowed ? 1 : 0 }));
  const remote = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }));
  vi.stubGlobal('fetch', remote);
  return { service: new PluginNetService({ query } as unknown as DatabaseService), remote };
}

afterEach(() => vi.unstubAllGlobals());

describe('PluginNetService', () => {
  it('fetches an allowed host and returns status and parsed JSON', async () => {
    const { service, remote } = setup();
    await expect(service.fetch(user, 'trains', { url: 'https://api.example.com/x' })).resolves.toEqual({ status: 200, body: { ok: true } });
    expect(remote).toHaveBeenCalledWith(new URL('https://api.example.com/x'), expect.objectContaining({ method: 'GET', redirect: 'manual' }));
  });

  it('refuses hosts that are not in the list of the plugin, and plugins not installed', async () => {
    const { service, remote } = setup();
    await expect(service.fetch(user, 'trains', { url: 'https://evil.example.org/' })).rejects.toThrow(ForbiddenException);
    await expect(setup(null).service.fetch(user, 'trains', { url: 'https://api.example.com/' })).rejects.toThrow('not installed');
    expect(remote).not.toHaveBeenCalled();
  });

  it('accepts only https, GET or POST, and small JSON bodies on POST', async () => {
    const { service } = setup();
    await expect(service.fetch(user, 'trains', { url: 'http://api.example.com/' })).rejects.toThrow(BadRequestException);
    await expect(service.fetch(user, 'trains', { url: 'https://api.example.com:8443/' })).rejects.toThrow(BadRequestException);
    await expect(service.fetch(user, 'trains', { url: 'https://api.example.com/', method: 'DELETE' })).rejects.toThrow(BadRequestException);
    await expect(service.fetch(user, 'trains', { url: 'https://api.example.com/', body: { a: 1 } })).rejects.toThrow('only with POST');
    await expect(service.fetch(user, 'trains', { url: 'https://api.example.com/', method: 'POST', body: 'x'.repeat(30_000) })).rejects.toThrow('too big');
  });

  it('sends POST bodies as JSON', async () => {
    const { service, remote } = setup();
    await service.fetch(user, 'trains', { url: 'https://api.example.com/s', method: 'POST', body: { from: 1 } });
    expect(remote).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({ method: 'POST', body: '{"from":1}' }));
  });

  it('reuses GET answers for a minute', async () => {
    const { service, remote } = setup();
    await service.fetch(user, 'trains', { url: 'https://api.example.com/x' }, 0);
    await service.fetch(user, 'trains', { url: 'https://api.example.com/x' }, 30_000);
    expect(remote).toHaveBeenCalledTimes(1);
    await service.fetch(user, 'trains', { url: 'https://api.example.com/x' }, NET_LIMITS.cacheMs + 1);
    expect(remote).toHaveBeenCalledTimes(2);
  });

  it('limits the requests per minute of one user and plugin', async () => {
    const { service } = setup();
    for (let i = 0; i < NET_LIMITS.perMinute; i++) await service.fetch(user, 'trains', { url: `https://api.example.com/${i}` }, 1000);
    await expect(service.fetch(user, 'trains', { url: 'https://api.example.com/last' }, 2000)).rejects.toThrow(HttpException);
    await expect(service.fetch(user, 'trains', { url: 'https://api.example.com/later' }, 62_000)).resolves.toBeDefined();
  });
});
