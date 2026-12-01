import { Injectable, computed, signal } from '@angular/core';
import Keycloak from 'keycloak-js';
import { APP_CONFIG } from '../config';

export interface AuthState {
  readonly username: string;
  readonly roles: readonly string[];
}

/**
 * Collegamento con Keycloak (OpenID Connect, Authorization Code + PKCE).
 *
 * Login e registrazione avvengono sulle pagine di Keycloak: questa app non vede mai
 * la password. Dopo il login Keycloak rimanda qui con un token, che viene allegato
 * alle chiamate all'API (vedi auth.interceptor.ts).
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private keycloak?: Keycloak;
  private readonly state = signal<AuthState | null>(null);

  /** Utente loggato, oppure null se è un guest. */
  readonly user = this.state.asReadonly();
  readonly isLoggedIn = computed(() => this.state() !== null);
  readonly isAdmin = computed(() => this.state()?.roles.includes('admin') ?? false);

  /**
   * Chiamato una volta all'avvio dell'app: controlla in silenzio (iframe nascosto) se
   * l'utente ha già una sessione aperta su Keycloak, senza mostrare la pagina di login.
   * Se Keycloak non risponde, l'app parte comunque come guest.
   */
  async init(): Promise<void> {
    const keycloak = new Keycloak(APP_CONFIG.keycloak);
    this.keycloak = keycloak;
    keycloak.onAuthSuccess = keycloak.onAuthRefreshSuccess = () => this.syncState();
    keycloak.onAuthLogout = () => this.state.set(null);
    keycloak.onTokenExpired = () => void this.refresh();

    try {
      await keycloak.init({
        onLoad: 'check-sso',
        pkceMethod: 'S256',
        silentCheckSsoRedirectUri: `${location.origin}/silent-check-sso.html`,
        checkLoginIframe: false,
      });
      this.syncState();
    } catch (error) {
      console.error('Keycloak is not reachable, continuing as guest', error);
    }
  }

  /** Porta alla pagina di login di Keycloak; al ritorno si torna alla pagina attuale. */
  login(): Promise<void> {
    return this.keycloak?.login({ redirectUri: location.href }) ?? Promise.resolve();
  }

  /** Porta alla pagina di registrazione di Keycloak. */
  register(): Promise<void> {
    return this.keycloak?.register({ redirectUri: location.href }) ?? Promise.resolve();
  }

  logout(): Promise<void> {
    return this.keycloak?.logout({ redirectUri: location.origin }) ?? Promise.resolve();
  }

  /** Token valido per l'API: se sta per scadere (meno di 30 s) viene rinnovato prima. */
  async getToken(): Promise<string | undefined> {
    if (!this.keycloak?.authenticated) return undefined;
    await this.refresh();
    return this.keycloak.token;
  }

  private async refresh(): Promise<void> {
    try {
      await this.keycloak?.updateToken(30);
    } catch {
      // Sessione scaduta su Keycloak: l'utente torna guest
      this.keycloak?.clearToken();
      this.state.set(null);
    }
  }

  private syncState(): void {
    const token = this.keycloak?.tokenParsed;
    this.state.set(
      this.keycloak?.authenticated && token
        ? {
            username: (token['preferred_username'] as string | undefined) ?? token.sub ?? '',
            roles: token.realm_access?.roles ?? [],
          }
        : null,
    );
  }
}
