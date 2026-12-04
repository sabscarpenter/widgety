import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { type Observable, firstValueFrom } from 'rxjs';
import { APP_CONFIG } from '../config';

const API = APP_CONFIG.apiUrl;

export type AccountRole = 'main-admin' | 'admin' | 'user';

/** Response of GET /admin/users: an account as the admin panel shows it (accounts have no email). */
export interface AdminUser {
  id: string;
  username: string;
  role: AccountRole;
  suspended: boolean;
  /** Login locked by too many wrong passwords: until when (ISO); null if not locked. */
  lockedUntil: string | null;
  createdAt: string | null;
  /** First login in the app; null = never logged in. */
  firstLoginAt: string | null;
  avatar: string | null;
  plugins: number;
  isYou: boolean;
  /** The current admin may suspend or delete it. */
  canManage: boolean;
}

/** email: only where the credentials are sent; the API does not save it. */
export interface NewAccount {
  username: string;
  email: string;
  password: string;
  role: 'user' | 'admin';
}

/**
 * Where the API sends the emails: a real inbox ("smtp"), Mailpit, the fake inbox of
 * development on http://localhost:8025 ("mailpit"), or only its log ("log").
 */
export type MailDelivery = 'smtp' | 'mailpit' | 'log';

/** Result of an action: ok, or the message of the API to show. */
export type ActionResult = { ok: true } | { ok: false; message: string };
export type CreateResult = { ok: true; emailSent: boolean; delivery: MailDelivery } | { ok: false; message: string };

/** Accounts of the admin panel (USERS section). Keycloak keeps them; the API talks to it. */
@Injectable({ providedIn: 'root' })
export class AdminUsersStore {
  private readonly http = inject(HttpClient);

  /** null while loading. */
  readonly users = signal<AdminUser[] | null>(null);
  readonly loadError = signal(false);
  /** Id of the account being changed. */
  readonly busy = signal<string | null>(null);
  /** Where the credentials go (null until known). */
  readonly delivery = signal<MailDelivery | null>(null);

  load(): void {
    this.loadError.set(false);
    this.http.get<AdminUser[]>(`${API}/admin/users`).subscribe({
      next: (users) => this.users.set(users),
      error: () => this.loadError.set(true),
    });
    this.http.get<{ delivery: MailDelivery }>(`${API}/admin/mail`).subscribe({
      next: ({ delivery }) => this.delivery.set(delivery),
      error: () => this.delivery.set(null),
    });
  }

  /** Creates the account; the API emails the credentials (the address is not saved). */
  async create(account: NewAccount): Promise<CreateResult> {
    try {
      const { user, emailSent, delivery } = await firstValueFrom(
        this.http.post<{ user: AdminUser; emailSent: boolean; delivery: MailDelivery }>(`${API}/admin/users`, account),
      );
      this.users.update((list) => [...(list ?? []), user]);
      return { ok: true, emailSent, delivery };
    } catch (error) {
      return { ok: false, message: messageOf(error) };
    }
  }

  async setSuspended(user: AdminUser, suspended: boolean): Promise<ActionResult> {
    return this.change(user, this.http.patch<AdminUser>(`${API}/admin/users/${user.id}`, { suspended }));
  }

  /** Ends the lock of an account locked by too many wrong passwords. */
  async unlock(user: AdminUser): Promise<ActionResult> {
    return this.change(user, this.http.delete<AdminUser>(`${API}/admin/users/${user.id}/lock`));
  }

  /** Sends a change of one account and puts the updated account in the list. */
  private async change(user: AdminUser, request: Observable<AdminUser>): Promise<ActionResult> {
    this.busy.set(user.id);
    try {
      const updated = await firstValueFrom(request);
      this.users.update((list) => list?.map((u) => (u.id === user.id ? updated : u)) ?? null);
      return { ok: true };
    } catch (error) {
      return { ok: false, message: messageOf(error) };
    } finally {
      this.busy.set(null);
    }
  }

  async remove(user: AdminUser): Promise<ActionResult> {
    this.busy.set(user.id);
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/admin/users/${user.id}`));
      this.users.update((list) => list?.filter((u) => u.id !== user.id) ?? null);
      return { ok: true };
    } catch (error) {
      return { ok: false, message: messageOf(error) };
    } finally {
      this.busy.set(null);
    }
  }
}

/** The message of a Nest error ({ message }), or a generic one. */
function messageOf(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const message = (error.error as { message?: unknown } | null)?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
    if (error.status === 0) return 'The server is not reachable';
  }
  return 'Something went wrong, try again';
}
