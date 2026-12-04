import { BadRequestException, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { DatabaseService } from '../database/database.service.js';
import { isAvatarId } from './avatars.js';

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  roles: readonly string[];
  createdAt: Date;
}

interface UserRow {
  id: string;
  display_name: string;
  avatar: string;
  created_at: Date;
}

@Injectable()
export class UsersService {
  /**
   * Utenti già presenti nel DB -> sospeso sì/no: evita una query a ogni richiesta.
   * Il pannello admin aggiorna questa cache quando sospende, riattiva o elimina qualcuno
   * (setSuspended / remove), così l'effetto è immediato.
   */
  private readonly known = new Map<string, boolean>();

  constructor(private readonly db: DatabaseService) {}

  /**
   * Crea la riga in "users" al primo accesso (se esiste già non la cambia) e dice se
   * l'utente è sospeso da un amministratore.
   */
  async ensureExists(user: AuthUser): Promise<{ suspended: boolean }> {
    const cached = this.known.get(user.id);
    if (cached !== undefined) return { suspended: cached };
    await this.db.query(
      `INSERT INTO users (id, display_name) VALUES ($1, $2)
       ON CONFLICT (id) DO NOTHING`,
      [user.id, user.username.slice(0, 50)],
    );
    const { rows } = await this.db.query<{ suspended: boolean }>(
      'SELECT suspended_at IS NOT NULL AS suspended FROM users WHERE id = $1',
      [user.id],
    );
    const suspended = rows[0]?.suspended ?? false;
    this.known.set(user.id, suspended);
    return { suspended };
  }

  /** Sospende o riattiva l'utente nel nostro DB (se ha già fatto un accesso). */
  async setSuspended(id: string, suspended: boolean): Promise<void> {
    await this.db.query(
      `UPDATE users SET suspended_at = CASE WHEN $2 THEN COALESCE(suspended_at, now()) END, updated_at = now()
        WHERE id = $1`,
      [id, suspended],
    );
    if (this.known.has(id)) this.known.set(id, suspended);
  }

  /**
   * Elimina l'utente e tutti i suoi dati (installazioni, dati dei plugin, voti, rating: ON DELETE CASCADE).
   * Il suo token resta valido ancora qualche minuto: in cache risulta bloccato, così una sua
   * richiesta non ricrea una riga vuota e l'app lo fa uscire (403 come per i sospesi).
   */
  async remove(id: string): Promise<void> {
    await this.db.query('DELETE FROM users WHERE id = $1', [id]);
    this.known.set(id, true);
  }

  /** Profilo dell'app (dal nostro DB) unito ai dati di Keycloak (username, ruoli). */
  async getProfile(user: AuthUser): Promise<UserProfile> {
    const { rows } = await this.db.query<UserRow>(
      'SELECT id, display_name, avatar, created_at FROM users WHERE id = $1',
      [user.id],
    );
    const row = rows[0];
    if (!row) throw new Error(`User ${user.id} not found`);
    return {
      id: row.id,
      username: user.username,
      displayName: row.display_name,
      avatar: row.avatar,
      roles: user.roles,
      createdAt: row.created_at,
    };
  }

  /** Cambia l'avatar dell'utente; l'id deve essere uno di quelli in avatars.ts. */
  async setAvatar(user: AuthUser, avatar: string): Promise<UserProfile> {
    if (!isAvatarId(avatar)) {
      throw new BadRequestException(`Unknown avatar: ${String(avatar)}`);
    }
    await this.db.query('UPDATE users SET avatar = $1, updated_at = now() WHERE id = $2', [
      avatar,
      user.id,
    ]);
    return this.getProfile(user);
  }
}
