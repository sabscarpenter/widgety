import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { AuthService, type AuthState } from './core/auth/auth.service';
import { ProfileStore } from './core/profile/profile.store';

/** AuthService replacement: no Keycloak, the logged-in user is set by each test. */
function fakeAuth(user: AuthState | null) {
  const state = signal(user);
  return {
    user: state.asReadonly(),
    isLoggedIn: computed(() => state() !== null),
    isAdmin: computed(() => state()?.roles.includes('admin') ?? false),
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  };
}

async function renderNav(user: AuthState | null) {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: fakeAuth(user) },
      { provide: ProfileStore, useValue: { avatar: signal({ id: 'reika', name: 'REIKA.EXE' }) } },
    ],
  });
  const fixture = TestBed.createComponent(App);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  const labels = Array.from(root.querySelectorAll('.item .label')).map((el) =>
    el.textContent?.trim(),
  );
  return { fixture, root, labels };
}

describe('App', () => {
  // jsdom has no matchMedia (used by the retro background): pretend "reduced motion" is on
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('should create the app', async () => {
    const { fixture } = await renderNav(null);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('shows Login instead of Profile and hides Admin for guests', async () => {
    const { labels } = await renderNav(null);
    expect(labels).toEqual(['Dashboard', 'Plugin Store', 'Roadmap', 'Login']);
  });

  it('shows no avatar window to guests', async () => {
    const { root } = await renderNav(null);
    expect(root.querySelector('.mini-window')).toBeNull();
  });

  it('shows Profile but not Admin to registered users', async () => {
    const { labels } = await renderNav({ username: 'demo', roles: ['user'] });
    expect(labels).toEqual(['Dashboard', 'Plugin Store', 'Roadmap', 'Profile']);
  });

  it('shows Admin and Profile to administrators', async () => {
    const { labels } = await renderNav({ username: 'admin', roles: ['user', 'admin'] });
    expect(labels).toEqual(['Dashboard', 'Plugin Store', 'Roadmap', 'Admin', 'Profile']);
  });

  it('shows the avatar of the user in the sidebar window', async () => {
    const { root } = await renderNav({ username: 'mentaldora', roles: ['user'] });
    expect(root.querySelector('.mini-title')?.textContent).toContain('REIKA.EXE');
    expect(root.querySelector('.mini-girl')?.getAttribute('src')).toBe('avatars/reika.png');
  });

  it('opens the login panel next to the Login item', async () => {
    const { fixture, root } = await renderNav(null);
    expect(root.querySelector('app-login-panel')).toBeNull();

    root.querySelector<HTMLButtonElement>('button.item')!.click();
    await fixture.whenStable();

    const panel = root.querySelector('app-login-panel');
    expect(panel).not.toBeNull();
    expect(panel!.textContent).toContain('LOGIN');
    expect(panel!.textContent).toContain('SIGN UP');
  });
});
