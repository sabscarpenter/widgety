import { BadGatewayException, BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

/** A user as Keycloak gives it (only the fields we use). */
export interface KeycloakUser {
  id: string;
  username: string;
  enabled: boolean;
  createdTimestamp?: number;
}

/** Lock after too many wrong passwords (brute force detection of the realm). */
export interface LoginLock {
  locked: boolean;
  /** When the lock ends (ISO), if locked. */
  until: string | null;
}

/**
 * Client of the Keycloak Admin REST API, used by the admin panel to list, create, suspend,
 * unlock and delete accounts. Passwords and logins stay in Keycloak: the API never stores them.
 *
 * It signs in as the confidential client "widgety-api" (client credentials): its service
 * account may only manage the users of the "widgety" realm (realm-management roles
 * view-users, query-users, manage-users, view-realm), not the realm settings.
 */
@Injectable()
export class KeycloakAdminService {
  private token?: { value: string; expiresAt: number };

  async listUsers(): Promise<KeycloakUser[]> {
    const users = await this.call<KeycloakUser[]>('GET', '/users?first=0&max=1000&briefRepresentation=true');
    return users.filter((u) => !u.username.startsWith('service-account-'));
  }

  /** Users with a realm role given directly, e.g. "admin". */
  async roleMembers(role: string): Promise<KeycloakUser[]> {
    return this.call<KeycloakUser[]>('GET', `/roles/${encodeURIComponent(role)}/users?first=0&max=1000`);
  }

  /** The account with exactly this username, if any (Keycloak keeps usernames in lowercase). */
  async findByUsername(username: string): Promise<KeycloakUser | undefined> {
    const query = new URLSearchParams({ username: username.toLowerCase(), exact: 'true', briefRepresentation: 'true' });
    const users = await this.call<KeycloakUser[]>('GET', `/users?${query}`);
    return users.find((u) => u.username === username.toLowerCase());
  }

  async getUser(id: string): Promise<KeycloakUser> {
    return this.call<KeycloakUser>('GET', `/users/${encodeURIComponent(id)}`);
  }

  async realmRoles(id: string): Promise<string[]> {
    const roles = await this.call<{ name: string }[]>('GET', `/users/${encodeURIComponent(id)}/role-mappings/realm`);
    return roles.map((r) => r.name);
  }

  /**
   * Creates an enabled account with a TEMPORARY password: at the first login Keycloak asks
   * to choose a new one. The default roles (role "user") are added by Keycloak.
   * No email: accounts do not have one (it is only used to send the credentials).
   */
  async createUser(input: { username: string; password: string }): Promise<string> {
    const location = await this.call<string>('POST', '/users', {
      username: input.username,
      enabled: true,
      credentials: [{ type: 'password', value: input.password, temporary: true }],
    });
    const id = location.split('/').pop();
    if (!id) throw new BadGatewayException('Keycloak did not return the new user');
    return id;
  }

  async addRealmRole(id: string, role: string): Promise<void> {
    const representation = await this.call<{ id: string; name: string }>('GET', `/roles/${encodeURIComponent(role)}`);
    await this.call('POST', `/users/${encodeURIComponent(id)}/role-mappings/realm`, [representation]);
  }

  /** Disabled: Keycloak refuses the login; logout ends the sessions, so no new tokens. */
  async setEnabled(id: string, enabled: boolean): Promise<void> {
    await this.call('PUT', `/users/${encodeURIComponent(id)}`, { enabled });
    if (!enabled) await this.call('POST', `/users/${encodeURIComponent(id)}/logout`);
  }

  async deleteUser(id: string): Promise<void> {
    await this.call('DELETE', `/users/${encodeURIComponent(id)}`);
  }

  /** Is the login locked by too many wrong passwords, and until when. */
  async loginLock(id: string): Promise<LoginLock> {
    const status = await this.call<{ disabled?: boolean; failedLoginNotBefore?: number }>(
      'GET',
      `/attack-detection/brute-force/users/${encodeURIComponent(id)}`,
    );
    const until = status.failedLoginNotBefore ? status.failedLoginNotBefore * 1000 : 0;
    const locked = status.disabled === true && until > Date.now();
    return { locked, until: locked ? new Date(until).toISOString() : null };
  }

  /** Ends the lock and clears the count of wrong passwords. */
  async unlock(id: string): Promise<void> {
    await this.call('DELETE', `/attack-detection/brute-force/users/${encodeURIComponent(id)}`);
  }

  // ---------- HTTP ----------

  /** Calls the Admin API of the realm. A 201 answers with the Location header (the new id). */
  private async call<T = void>(method: string, path: string, body?: unknown): Promise<T> {
    const response = await this.send(method, path, body);
    if (response.status === 201) return (response.headers.get('location') ?? '') as T;
    if (response.status === 204) return undefined as T;
    if (response.ok) return (await response.json()) as T;

    const error = (await response.json().catch(() => ({}))) as {
      errorMessage?: string;
      error_description?: string;
      error?: string;
    };
    // error_description: the readable text, e.g. "Invalid password: minimum length 8."
    const message = error.errorMessage ?? error.error_description ?? error.error ?? `Keycloak answered ${response.status}`;
    if (response.status === 404) throw new NotFoundException('User not found');
    if (response.status === 409) throw new ConflictException('This username is already taken');
    if (response.status === 400) throw new BadRequestException(message);
    throw new BadGatewayException(`User service error: ${message}`);
  }

  private async send(method: string, path: string, body?: unknown, retry = true): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(`${adminBaseUrl()}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${await this.accessToken()}`,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new BadGatewayException('The user service (Keycloak) is not reachable');
    }
    // token expired or revoked in the meantime: get a new one, once
    if (response.status === 401 && retry) {
      this.token = undefined;
      return this.send(method, path, body, false);
    }
    return response;
  }

  /** Token of the service account, kept until 30 s before it expires. */
  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) return this.token.value;
    let response: Response;
    try {
      response = await fetch(`${requireEnv('KEYCLOAK_INTERNAL_URL')}/protocol/openid-connect/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: process.env['KEYCLOAK_API_CLIENT_ID'] ?? 'widgety-api',
          client_secret: requireEnv('KEYCLOAK_API_CLIENT_SECRET'),
        }),
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new BadGatewayException('The user service (Keycloak) is not reachable');
    }
    if (!response.ok) throw new BadGatewayException('The API cannot sign in to Keycloak (client "widgety-api")');
    const { access_token, expires_in } = (await response.json()) as { access_token: string; expires_in: number };
    this.token = { value: access_token, expiresAt: Date.now() + (expires_in - 30) * 1000 };
    return access_token;
  }
}

/** http://keycloak:8080/realms/widgety -> http://keycloak:8080/admin/realms/widgety */
function adminBaseUrl(): string {
  const realm = new URL(requireEnv('KEYCLOAK_INTERNAL_URL'));
  return `${realm.origin}/admin${realm.pathname.replace(/\/$/, '')}`;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
