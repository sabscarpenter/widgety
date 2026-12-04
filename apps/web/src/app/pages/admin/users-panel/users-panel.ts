import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { AdminUsersStore, type AdminUser, type MailDelivery } from '../../../core/admin/admin-users.store';
import { PASSWORD_RULES, generatePassword, isStrongPassword } from '../../../core/auth/password-rules';
import { avatarSrc } from '../../../core/profile/profile.store';

/** Time to click DELETE a second time to confirm it. */
const CONFIRM_MS = 3000;

const ROLE_LABEL: Record<AdminUser['role'], string> = { 'main-admin': 'MAIN ADMIN', admin: 'ADMIN', user: 'USER' };

/**
 * Admin panel, USERS section: every account of Widgety, with search; admins create users
 * and other admins (the credentials are emailed to them; accounts have no email), suspend,
 * restore, unlock and delete accounts. What each admin may do is decided by the API
 * (canManage): only the main admin acts on other admins, and nobody on the main admin or on
 * themselves. UNLOCK (login locked by wrong passwords) is there for every locked account.
 */
@Component({
  selector: 'app-admin-users',
  imports: [DatePipe],
  templateUrl: './users-panel.html',
  styleUrl: './users-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminUsersPanel {
  protected readonly store = inject(AdminUsersStore);
  protected readonly avatarSrc = avatarSrc;
  protected readonly roleLabel = ROLE_LABEL;

  // new account
  protected readonly role = signal<'user' | 'admin'>('user');
  protected readonly username = signal('');
  protected readonly email = signal('');
  protected readonly password = signal('');
  protected readonly creating = signal(false);
  protected readonly result = signal<{ kind: 'ok' | 'warn' | 'error'; text: string } | null>(null);
  /** The message after CREATE: on short screens the form scrolls, so it is brought into view. */
  private readonly resultLine = viewChild<ElementRef<HTMLElement>>('resultLine');
  private readonly injector = inject(Injector);
  /** The rules of the password, lit while typing (none while it is empty). */
  protected readonly rules = computed(() =>
    PASSWORD_RULES.map((rule) => ({
      id: rule.id,
      label: rule.label,
      ok: this.password() !== '' && rule.ok(this.password(), this.username()),
    })),
  );
  protected readonly canCreate = computed(
    () =>
      this.username().trim().length >= 3 &&
      isStrongPassword(this.password(), this.username()) &&
      this.email().includes('@'),
  );

  // list
  protected readonly query = signal('');
  protected readonly confirmDeleteId = signal<string | null>(null);
  protected readonly rowError = signal<{ id: string; text: string } | null>(null);
  private confirmTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const users = this.store.users() ?? [];
    return q ? users.filter((u) => u.username.includes(q)) : users;
  });

  protected readonly counts = computed(() => {
    const users = this.store.users() ?? [];
    return {
      all: users.length,
      admins: users.filter((u) => u.role !== 'user').length,
      suspended: users.filter((u) => u.suspended).length,
    };
  });

  constructor() {
    this.store.load();
    inject(DestroyRef).onDestroy(() => clearTimeout(this.confirmTimer));
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  /** A random password that follows the rules (12 characters, easy to read and to type). */
  protected generate(): void {
    this.password.set(generatePassword());
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.canCreate() || this.creating()) return;
    this.creating.set(true);
    this.result.set(null);
    const username = this.username().trim().toLowerCase();
    const email = this.email().trim();
    const role = this.role();
    const done = await this.store.create({ username, email, password: this.password(), role });
    this.creating.set(false);
    if (!done.ok) {
      this.showResult({ kind: 'error', text: `! ${done.message.toUpperCase()}` });
      return;
    }
    const created = `${role === 'admin' ? 'ADMIN' : 'USER'} ${username.toUpperCase()} CREATED`;
    this.showResult(
      done.emailSent
        ? sentText(created, email, done.delivery)
        : { kind: 'warn', text: `${created}, BUT THE EMAIL WAS NOT SENT: GIVE THE CREDENTIALS YOURSELF` },
    );
    this.username.set('');
    this.email.set('');
    this.password.set('');
  }

  private showResult(result: { kind: 'ok' | 'warn' | 'error'; text: string }): void {
    this.result.set(result);
    afterNextRender(() => this.resultLine()?.nativeElement.scrollIntoView?.({ block: 'nearest' }), { injector: this.injector });
  }

  protected async toggleSuspend(user: AdminUser): Promise<void> {
    this.closeConfirm();
    this.rowError.set(null);
    const done = await this.store.setSuspended(user, !user.suspended);
    if (!done.ok) this.rowError.set({ id: user.id, text: done.message });
  }

  protected async unlock(user: AdminUser): Promise<void> {
    this.closeConfirm();
    this.rowError.set(null);
    const done = await this.store.unlock(user);
    if (!done.ok) this.rowError.set({ id: user.id, text: done.message });
  }

  /** First click asks to confirm, the second (within 3 s) deletes. */
  protected async remove(user: AdminUser): Promise<void> {
    this.rowError.set(null);
    if (this.confirmDeleteId() !== user.id) {
      clearTimeout(this.confirmTimer);
      this.confirmDeleteId.set(user.id);
      this.confirmTimer = setTimeout(() => this.confirmDeleteId.set(null), CONFIRM_MS);
      return;
    }
    this.closeConfirm();
    const done = await this.store.remove(user);
    if (!done.ok) this.rowError.set({ id: user.id, text: done.message });
  }

  private closeConfirm(): void {
    clearTimeout(this.confirmTimer);
    this.confirmDeleteId.set(null);
  }
}

/** The message after the email went out: where it really went. */
function sentText(created: string, email: string, delivery: MailDelivery): { kind: 'ok' | 'warn'; text: string } {
  switch (delivery) {
    case 'smtp':
      return { kind: 'ok', text: `${created} · CREDENTIALS SENT TO ${email.toUpperCase()}` };
    case 'mailpit':
      return { kind: 'ok', text: `${created} · DEV MODE: THE EMAIL IS IN MAILPIT (LOCALHOST:8025), NOT IN THE REAL INBOX` };
    case 'log':
      return { kind: 'warn', text: `${created} · NO MAIL SERVER: THE EMAIL IS ONLY IN THE API LOG, GIVE THE CREDENTIALS YOURSELF` };
  }
}
