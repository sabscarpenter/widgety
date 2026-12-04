import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import type { AdminUser } from '../../../core/admin/admin-users.store';
import { isStrongPassword } from '../../../core/auth/password-rules';
import { APP_CONFIG } from '../../../core/config';
import { AdminUsersPanel } from './users-panel';

const API = APP_CONFIG.apiUrl;
const account = (over: Partial<AdminUser>): AdminUser => ({
  id: 'u1',
  username: 'mentaldora',
  role: 'user',
  suspended: false,
  lockedUntil: null,
  createdAt: '2026-11-01T10:00:00.000Z',
  firstLoginAt: '2026-11-02T10:00:00.000Z',
  avatar: 'yoruko',
  plugins: 3,
  isYou: false,
  canManage: true,
  ...over,
});
const accounts = [
  account({ id: 'a0', username: 'admin', role: 'main-admin', isYou: true, canManage: false }),
  account({ id: 'a1', username: 'rei', role: 'admin', canManage: false, firstLoginAt: null, avatar: null }),
  account({ id: 'u1' }),
];

async function render(list: AdminUser[] = accounts, delivery = 'smtp') {
  TestBed.configureTestingModule({ imports: [AdminUsersPanel], providers: [provideHttpClient(), provideHttpClientTesting()] });
  const fixture = TestBed.createComponent(AdminUsersPanel);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne(`${API}/admin/users`).flush(list);
  http.expectOne(`${API}/admin/mail`).flush({ delivery });
  await fixture.whenStable();
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const rows = () => [...root.querySelectorAll<HTMLElement>('.user')];
  const type = (selector: string, text: string) => {
    const el = root.querySelector<HTMLInputElement>(selector)!;
    el.value = text;
    el.dispatchEvent(new Event('input'));
  };
  return { fixture, http, root, settle, rows, type };
}

describe('AdminUsersPanel', () => {
  it('lists every account with role, state and what the admin may do', async () => {
    const { root, rows } = await render();
    expect(root.querySelector('.head-count')?.textContent).toContain('3 ACCOUNTS · 2 ADMINS · 0 SUSPENDED');
    expect(rows()[0].textContent).toContain('MAIN ADMIN');
    expect(rows()[0].textContent).toContain('YOU');
    expect(rows()[1].querySelector('.meta')?.textContent).toContain('NEVER LOGGED IN');
    expect(rows()[2].querySelector('.meta')?.textContent).toContain('JOINED 02.11.2026 · 3 PLUGINS');
    // only the accounts the API allows get the buttons
    expect(rows().map((r) => r.querySelectorAll('.actions .mini').length)).toEqual([0, 0, 2]);
  });

  it('shows no email: accounts do not have one', async () => {
    const { root } = await render();
    expect(root.querySelector('.user .email')).toBeNull();
    expect(root.querySelector('.search')?.getAttribute('placeholder')).toBe('Search by username');
  });

  it('searches by username', async () => {
    const { rows, type, settle } = await render();
    type('.search', 'REI');
    await settle();
    expect(rows().map((r) => r.querySelector('.name')?.textContent)).toEqual(['rei']);
  });

  it('lights the password rules while typing and creates only with a strong password', async () => {
    const { root, settle, type } = await render();
    const submit = root.querySelector<HTMLButtonElement>('form button[type=submit]')!;
    const lit = () => [...root.querySelectorAll('.rules li.ok')].map((li) => li.textContent?.trim());
    expect(lit()).toEqual([]);
    type('input[name=username]', 'asuka');
    type('input[name=email]', 'asuka@nerv.jp');
    type('input[name=password]', 'asuka123');
    await settle();
    expect(lit()).toEqual(['8-64 CHARACTERS', 'LOWERCASE', 'DIGIT']);
    expect(submit.disabled).toBe(true);
    type('input[name=password]', 'Unit-02!red');
    await settle();
    expect(lit()).toHaveLength(6);
    expect(submit.disabled).toBe(false);
  });

  it('creates an admin with a generated password and says the credentials were emailed', async () => {
    const { root, http, settle, type } = await render();
    const submit = root.querySelector<HTMLButtonElement>('form button[type=submit]')!;
    root.querySelectorAll<HTMLButtonElement>('.roles .mini')[1].click();
    type('input[name=username]', 'Asuka');
    type('input[name=email]', 'asuka@nerv.jp');
    root.querySelector<HTMLButtonElement>('.password .mini')!.click(); // GENERATE
    await settle();
    const password = root.querySelector<HTMLInputElement>('input[name=password]')!.value;
    expect(password).toHaveLength(12);
    expect(isStrongPassword(password, 'asuka')).toBe(true);

    submit.click();
    const req = http.expectOne({ method: 'POST', url: `${API}/admin/users` });
    expect(req.request.body).toEqual({ username: 'asuka', email: 'asuka@nerv.jp', password, role: 'admin' });
    req.flush({ user: account({ id: 'n1', username: 'asuka', role: 'admin' }), emailSent: true, delivery: 'smtp' });
    await settle();
    expect(root.querySelector('form .status')?.textContent).toContain('ADMIN ASUKA CREATED · CREDENTIALS SENT TO ASUKA@NERV.JP');
    expect(root.querySelectorAll('.user')).toHaveLength(4);
  });

  it('in development says that the email is in Mailpit, not in the real inbox', async () => {
    const { root, http, settle, type } = await render(accounts, 'mailpit');
    expect(root.querySelector('.dev-mail')?.textContent).toContain('MAILPIT · LOCALHOST:8025');
    type('input[name=username]', 'toji');
    type('input[name=email]', 'toji@nerv.jp');
    type('input[name=password]', 'Unit-03!black');
    await settle();
    root.querySelector<HTMLButtonElement>('form button[type=submit]')!.click();
    http.expectOne(`${API}/admin/users`).flush({ user: account({ id: 'n2', username: 'toji' }), emailSent: true, delivery: 'mailpit' });
    await settle();
    expect(root.querySelector('form .status')?.textContent).toContain('DEV MODE: THE EMAIL IS IN MAILPIT');
  });

  it('shows the error of the API (e.g. username taken)', async () => {
    const { root, http, settle, type } = await render();
    type('input[name=username]', 'rei');
    type('input[name=email]', 'rei@nerv.jp');
    type('input[name=password]', 'Unit-00!blue');
    await settle();
    root.querySelector<HTMLButtonElement>('form button[type=submit]')!.click();
    http.expectOne(`${API}/admin/users`).flush({ message: 'This username is already taken' }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect(root.querySelector('form .status.error')?.textContent).toBe('! THIS USERNAME IS ALREADY TAKEN');
  });

  it('unlocks an account locked by wrong passwords, also one the admin cannot manage', async () => {
    const until = '2026-12-04T15:30:00.000Z';
    const { http, settle, rows } = await render([account({ id: 'a1', username: 'rei', role: 'admin', canManage: false, lockedUntil: until })]);
    expect(rows()[0].querySelector('.tag.lock')?.textContent).toBe('LOCKED');
    expect(rows()[0].querySelector('.lock-line')?.textContent).toContain('LOGIN LOCKED UNTIL');
    const buttons = rows()[0].querySelectorAll<HTMLButtonElement>('.actions .mini');
    expect([...buttons].map((b) => b.textContent?.trim())).toEqual(['UNLOCK']);
    buttons[0].click();
    http.expectOne({ method: 'DELETE', url: `${API}/admin/users/a1/lock` }).flush(account({ id: 'a1', username: 'rei', role: 'admin', canManage: false }));
    await settle();
    expect(rows()[0].querySelector('.tag.lock')).toBeNull();
    expect(rows()[0].querySelector('.actions')).toBeNull();
  });

  it('suspends, and deletes after a confirmation', async () => {
    const { http, settle, rows } = await render();
    const buttons = () => rows()[2].querySelectorAll<HTMLButtonElement>('.actions .mini');
    buttons()[0].click();
    const patch = http.expectOne({ method: 'PATCH', url: `${API}/admin/users/u1` });
    expect(patch.request.body).toEqual({ suspended: true });
    patch.flush(account({ id: 'u1', suspended: true }));
    await settle();
    expect(rows()[2].classList).toContain('suspended');
    expect(buttons()[0].textContent?.trim()).toBe('RESTORE');

    buttons()[1].click();
    await settle();
    http.expectNone(`${API}/admin/users/u1`);
    expect(buttons()[1].textContent?.trim()).toBe('SURE?');
    buttons()[1].click();
    http.expectOne({ method: 'DELETE', url: `${API}/admin/users/u1` }).flush(null);
    await settle();
    expect(rows()).toHaveLength(2);
  });
});
