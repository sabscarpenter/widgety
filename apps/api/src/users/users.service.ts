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
  /** Id già presenti nel DB: evita una query di inserimento a ogni richiesta. */
  private readonly known = new Set<string>();

  constructor(private readonly db: DatabaseService) {}

  /** Crea la riga in "users" al primo accesso; se esiste già non fa niente. */
  async ensureExists(user: AuthUser): Promise<void> {
    if (this.known.has(user.id)) return;
    await this.db.query(
      `INSERT INTO users (id, display_name) VALUES ($1, $2)
       ON CONFLICT (id) DO NOTHING`,
      [user.id, user.username.slice(0, 50)],
    );
    this.known.add(user.id);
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
