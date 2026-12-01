/** Ruoli del realm Keycloak usati dall'app (vedi infra/keycloak/widgety-realm.json). */
export type Role = 'user' | 'admin';

/** Utente autenticato, ricavato dal token di Keycloak verificato. */
export interface AuthUser {
  /** "sub" del token: id stabile dell'utente, uguale a users.id nel nostro DB. */
  readonly id: string;
  readonly username: string;
  readonly email?: string;
  readonly roles: readonly string[];
}
