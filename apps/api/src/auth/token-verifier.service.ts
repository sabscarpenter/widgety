import { Injectable } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { AuthUser } from './auth-user.js';

interface KeycloakClaims extends JWTPayload {
  preferred_username?: string;
  email?: string;
  azp?: string;
  realm_access?: { roles?: string[] };
}

/**
 * Verifica gli access token (JWT) emessi da Keycloak.
 *
 * - La firma è controllata con le chiavi pubbliche del realm (JWKS), scaricate una volta
 *   e tenute in cache: non serve chiamare Keycloak a ogni richiesta.
 * - L'"issuer" deve essere il nostro realm e "azp" il client della web app.
 * - La scadenza ("exp") è controllata da jose.
 */
@Injectable()
export class TokenVerifier {
  private jwks?: ReturnType<typeof createRemoteJWKSet>;

  async verify(token: string): Promise<AuthUser> {
    const { payload } = await jwtVerify<KeycloakClaims>(token, this.keySet(), {
      issuer: requireEnv('KEYCLOAK_ISSUER'),
    });

    const clientId = process.env['KEYCLOAK_CLIENT_ID'] ?? 'widgety-web';
    if (payload.azp !== clientId) {
      throw new Error(`Token issued for another client: ${payload.azp}`);
    }
    if (!payload.sub) {
      throw new Error('Token without subject');
    }

    return {
      id: payload.sub,
      username: payload.preferred_username ?? payload.sub,
      email: payload.email,
      roles: payload.realm_access?.roles ?? [],
    };
  }

  /** Le chiavi si scaricano dall'indirizzo interno di Keycloak (rete Docker). */
  private keySet() {
    this.jwks ??= createRemoteJWKSet(
      new URL(`${requireEnv('KEYCLOAK_INTERNAL_URL')}/protocol/openid-connect/certs`),
    );
    return this.jwks;
  }
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
