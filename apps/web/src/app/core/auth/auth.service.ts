import { Injectable, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import Keycloak from 'keycloak-js';
import { filter } from 'rxjs';
import { APP_CONFIG } from '../config';

/** Tempo minimo tra due controlli della sessione su Keycloak (vedi checkSession). */
const SESSION_CHECK_MS = 15_000;

export interface AuthState {
  readonly username: string;
  readonly roles: readonly string[];
}

/** Esito di un'azione fatta sulle pagine di Keycloak (es. cambio password), al ritorno nell'app. */
export interface AccountAction {
  readonly action: string;
  readonly status: 'success' | 'cancelled' | 'error';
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
  private readonly router = inject(Router);
  private lastCheck = 0;

  /** Utente loggato, oppure null se è un guest. */
  readonly user = this.state.asReadonly();
  readonly isLoggedIn = computed(() => this.state() !== null);
  readonly isAdmin = computed(() => this.state()?.roles.includes('admin') ?? false);
  /** Ultima azione chiesta a Keycloak (vedi changePassword); la pagina che la mostra la azzera. */
  readonly accountAction = signal<AccountAction | null>(null);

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
    keycloak.onActionUpdate = (status, action) => this.accountAction.set({ action: action ?? '', status });
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => void this.checkSession());

    try {
      await keycloak.init({
        onLoad: 'check-sso',
        pkceMethod: 'S256',
        silentCheckSsoRedirectUri: `${location.origin}/silent-check-sso.html`,
        checkLoginIframe: false,
      });
      this.syncState();
      this.lastCheck = Date.now();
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

  /**
   * Cambio password sulla pagina di Keycloak (azione UPDATE_PASSWORD): Keycloak chiede la
   * password attuale se il login non è recente, poi la nuova (con le regole del realm), e
   * torna al profilo; l'esito arriva in accountAction. L'app non vede mai le password.
   */
  changePassword(): Promise<void> {
    return this.keycloak?.login({ action: 'UPDATE_PASSWORD', redirectUri: `${location.origin}/profile` }) ?? Promise.resolve();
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

  /**
   * A ogni cambio di pagina (al massimo ogni 15 s) chiede a Keycloak un token nuovo. Se un
   * admin ha sospeso o eliminato l'account, Keycloak ha già chiuso le sue sessioni: il rinnovo
   * fallisce e l'utente torna guest subito, senza aspettare che il token scada (5 minuti).
   */
  private async checkSession(): Promise<void> {
    if (!this.keycloak?.authenticated || Date.now() - this.lastCheck < SESSION_CHECK_MS) return;
    this.lastCheck = Date.now();
    await this.refresh(-1);
  }

  /** minValidity: rinnova se il token scade entro tanti secondi (-1: rinnova comunque). */
  private async refresh(minValidity = 30): Promise<void> {
    try {
      await this.keycloak?.updateToken(minValidity);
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
