import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { APP_CONFIG } from '../../core/config';
import { AuthService } from '../../core/auth/auth.service';
import { ProfilePage } from './profile';

const API = APP_CONFIG.apiUrl;
const profile = {
  id: 'u1',
  username: 'mentaldora',
  avatar: 'yoruko',
  roles: ['user'],
  createdAt: '2026-12-01T10:00:00Z',
};
const avatars = [
  { id: 'yoruko', name: 'YORUKO.EXE' },
  { id: 'reika', name: 'REIKA.EXE' },
];

async function render() {
  TestBed.configureTestingModule({
    imports: [ProfilePage],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: AuthService,
        useValue: {
          isLoggedIn: computed(() => true),
          isAdmin: computed(() => false),
          user: signal(null),
          logout: vi.fn(),
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(ProfilePage);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges(); // runs the store's effect that loads /me
  http.expectOne(`${API}/me`).flush(profile);
  http.expectOne(`${API}/avatars`).flush(avatars);
  await fixture.whenStable();
  return { fixture, http, root: fixture.nativeElement as HTMLElement };
}

describe('ProfilePage', () => {
  it('shows user, role and since (no name) and the current avatar', async () => {
    const { root } = await render();
    const keys = Array.from(root.querySelectorAll('dt')).map((el) => el.textContent?.trim());
    expect(keys).toEqual(['USER', 'ROLE', 'SINCE']);
    expect(root.querySelector('dd')?.textContent).toContain('mentaldora');
    expect(root.querySelector<HTMLImageElement>('.avatar-img')?.getAttribute('src')).toBe(
      'avatars/yoruko.png',
    );
    expect(root.querySelector('.bar-title')?.textContent).toContain('YORUKO.EXE');
  });

  it('opens the picker and saves the chosen avatar', async () => {
    const { fixture, http, root } = await render();
    expect(root.querySelector('.picker')).toBeNull();

    root.querySelector<HTMLButtonElement>('.change')!.click();
    await fixture.whenStable();
    const options = root.querySelectorAll<HTMLButtonElement>('.option');
    expect(options.length).toBe(2);
    expect(options[0].classList).toContain('selected');

    options[1].click();
    const req = http.expectOne(`${API}/me/avatar`);
    expect(req.request.method).toBe('PATCH');
    expect(req.request.body).toEqual({ avatar: 'reika' });
    req.flush({ ...profile, avatar: 'reika' });
    await fixture.whenStable();

    expect(root.querySelector<HTMLImageElement>('.avatar-img')?.getAttribute('src')).toBe(
      'avatars/reika.png',
    );
    expect(root.querySelector('.bar-title')?.textContent).toContain('REIKA.EXE');
    http.verify();
  });
});
