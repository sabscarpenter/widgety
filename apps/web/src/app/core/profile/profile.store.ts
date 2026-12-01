import { HttpClient } from '@angular/common/http';
import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { APP_CONFIG } from '../config';

/** Response of GET /me on the API. */
export interface UserProfile {
  id: string;
  username: string;
  avatar: string;
  roles: string[];
  createdAt: string;
}

/** Response of GET /avatars: the image is public/avatars/<id>.png. */
export interface Avatar {
  id: string;
  name: string;
}

/** Avatar of guests and of new users (same default as the database). */
export const DEFAULT_AVATAR: Avatar = { id: 'yoruko', name: 'YORUKO.EXE' };

export function avatarSrc(id: string): string {
  return `avatars/${id}.png`;
}

/**
 * Profile of the logged-in user, shared by the profile page and the sidebar window:
 * when the avatar changes, both update at once.
 */
@Injectable({ providedIn: 'root' })
export class ProfileStore {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  readonly profile = signal<UserProfile | null>(null);
  readonly loadError = signal(false);
  readonly avatars = signal<Avatar[]>([]);

  /** Avatar to show: the user's one, or the default for guests. */
  readonly avatar = computed<Avatar>(() => {
    const id = this.profile()?.avatar ?? DEFAULT_AVATAR.id;
    return this.avatars().find((a) => a.id === id) ?? { ...DEFAULT_AVATAR, id };
  });

  constructor() {
    this.http.get<Avatar[]>(`${APP_CONFIG.apiUrl}/avatars`).subscribe({
      next: (avatars) => this.avatars.set(avatars),
    });

    // Load the profile after login, forget it after logout
    effect(() => {
      if (this.auth.isLoggedIn()) {
        this.reload();
      } else {
        this.profile.set(null);
      }
    });
  }

  reload(): void {
    this.loadError.set(false);
    this.http.get<UserProfile>(`${APP_CONFIG.apiUrl}/me`).subscribe({
      next: (profile) => this.profile.set(profile),
      error: () => this.loadError.set(true),
    });
  }

  /** Saves the chosen avatar; completes with true on success. */
  setAvatar(id: string, done: (ok: boolean) => void): void {
    this.http.patch<UserProfile>(`${APP_CONFIG.apiUrl}/me/avatar`, { avatar: id }).subscribe({
      next: (profile) => {
        this.profile.set(profile);
        done(true);
      },
      error: () => done(false),
    });
  }
}
