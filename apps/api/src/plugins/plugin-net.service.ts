import { BadRequestException, BadGatewayException, ForbiddenException, GatewayTimeoutException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { DatabaseService } from '../database/database.service.js';

/** Request of a plugin (ctx.net.fetch), forwarded by the core client. */
export interface NetRequest {
  url?: unknown;
  method?: unknown;
  body?: unknown;
}

export interface NetResult {
  status: number;
  /** Parsed JSON, or text, or null (no content / redirect). */
  body: unknown;
}

/** Limits that keep the proxy small and safe. */
export const NET_LIMITS = {
  timeoutMs: 8_000,
  maxRequestBytes: 20 * 1024,
  maxResponseBytes: 1024 * 1024,
  /** Requests per minute for one user and one plugin. */
  perMinute: 30,
  /** GET answers are reused for this long (and shared by all the users of the plugin). */
  cacheMs: 60_000,
  cacheEntries: 200,
};

/**
 * Internet access for the plugins (core service, FR5-like): the plugin page cannot reach the
 * network itself (sandbox + CSP), so it asks the core, and the server makes the request:
 *
 * - only for a plugin the user installed and that is enabled;
 * - only to the hosts listed in plugins.allowed_hosts (from the plugin's manifest);
 * - only https, GET or POST, no redirects to other places, small bodies, short timeout;
 * - with a rate limit per user and plugin, and a short cache for GET answers.
 */
@Injectable()
export class PluginNetService {
  private readonly cache = new Map<string, { at: number; result: NetResult }>();
  private readonly calls = new Map<string, number[]>();

  constructor(private readonly db: DatabaseService) {}

  async fetch(user: AuthUser, pluginId: string, request: NetRequest, now: number = Date.now()): Promise<NetResult> {
    const { url, method, body } = this.check(request);
    const allowed = await this.allowedHosts(user, pluginId);
    if (!allowed.includes(url.hostname)) {
      throw new ForbiddenException(`The plugin cannot reach ${url.hostname}`);
    }

    const cacheKey = `${pluginId} ${url.href}`;
    if (method === 'GET') {
      const hit = this.cache.get(cacheKey);
      if (hit && now - hit.at < NET_LIMITS.cacheMs) return hit.result;
    }
    this.rateLimit(`${user.id} ${pluginId}`, now);

    let response: Response;
    try {
      response = await fetch(url, {
        method,
        redirect: 'manual', // a redirect could lead to a host that is not allowed
        headers: {
          Accept: 'application/json, text/plain;q=0.8',
          'User-Agent': 'Widgety/0.1 (university prototype)',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body,
        signal: AbortSignal.timeout(NET_LIMITS.timeoutMs),
      });
    } catch (error) {
      if (error instanceof Error && error.name === 'TimeoutError') throw new GatewayTimeoutException('The remote server is too slow');
      throw new BadGatewayException('The remote server is not reachable');
    }

    const result: NetResult = { status: response.status, body: await readBody(response) };
    if (method === 'GET' && response.ok) this.remember(cacheKey, result, now);
    return result;
  }

  /** Checks the request of the plugin: https URL, GET or POST, small JSON body. */
  private check(request: NetRequest): { url: URL; method: 'GET' | 'POST'; body?: string } {
    if (typeof request?.url !== 'string') throw new BadRequestException('Missing "url"');
    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      throw new BadRequestException('Invalid URL');
    }
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) {
      throw new BadRequestException('Only https:// addresses on the standard port');
    }
    const method = request.method ?? 'GET';
    if (method !== 'GET' && method !== 'POST') throw new BadRequestException('Only GET or POST');
    if (request.body === undefined) return { url, method };
    if (method !== 'POST') throw new BadRequestException('A body can be sent only with POST');
    const body = JSON.stringify(request.body);
    if (Buffer.byteLength(body) > NET_LIMITS.maxRequestBytes) throw new BadRequestException('Request body too big');
    return { url, method, body };
  }

  private async allowedHosts(user: AuthUser, pluginId: string): Promise<string[]> {
    const { rows } = await this.db.query<{ allowed_hosts: string[] }>(
      `SELECT p.allowed_hosts FROM installations i JOIN plugins p ON p.id = i.plugin_id
        WHERE i.user_id = $1 AND i.plugin_id = $2 AND p.enabled`,
      [user.id, pluginId],
    );
    if (!rows[0]) throw new ForbiddenException('Plugin not installed');
    return rows[0].allowed_hosts;
  }

  private rateLimit(key: string, now: number): void {
    const recent = (this.calls.get(key) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= NET_LIMITS.perMinute) {
      throw new HttpException('Too many requests, wait a minute', HttpStatus.TOO_MANY_REQUESTS);
    }
    recent.push(now);
    this.calls.set(key, recent);
  }

  private remember(key: string, result: NetResult, now: number): void {
    if (this.cache.size >= NET_LIMITS.cacheEntries) {
      const oldest = this.cache.keys().next().value;
      if (oldest !== undefined) this.cache.delete(oldest);
    }
    this.cache.set(key, { at: now, result });
  }
}

/** Reads at most 1 MB; JSON is parsed, anything else is returned as text. */
async function readBody(response: Response): Promise<unknown> {
  if (response.status >= 300 && response.status < 400) return null;
  const length = Number(response.headers.get('content-length') ?? 0);
  if (length > NET_LIMITS.maxResponseBytes) throw new BadGatewayException('The answer is too big');
  const text = await response.text();
  if (Buffer.byteLength(text) > NET_LIMITS.maxResponseBytes) throw new BadGatewayException('The answer is too big');
  if (!text) return null;
  if ((response.headers.get('content-type') ?? '').includes('json')) {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      return text;
    }
  }
  return text;
}
