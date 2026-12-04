import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { APP_CONFIG } from '../../core/config';
import type { CatalogPlugin } from '../../core/plugins/plugin-models';
import { StorePage } from './store';

const API = APP_CONFIG.apiUrl;
const timer: CatalogPlugin = {
  id: 'timer',
  name: 'Timer',
  description: 'A countdown timer.',
  version: '1.0.0',
  icon: '/plugins/timer/icon.svg',
  entryUrl: '/plugins/timer/index.js',
  rating: { average: 4.2, count: 5, mine: null },
  installs: 12,
  installed: false,
};

async function render(loggedIn: boolean, plugin: CatalogPlugin = timer) {
  const login = vi.fn();
  TestBed.configureTestingModule({
    imports: [StorePage],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      {
        provide: AuthService,
        useValue: { isLoggedIn: computed(() => loggedIn), isAdmin: computed(() => false), user: signal(null), login },
      },
    ],
  });
  const fixture = TestBed.createComponent(StorePage);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne(`${API}/plugins`).flush([plugin]);
  if (loggedIn) http.expectOne(`${API}/me/plugins`).flush([]);
  await fixture.whenStable();
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const open = () => {
    root.querySelector<HTMLButtonElement>('.item')!.click();
    fixture.detectChanges();
  };
  return { fixture, http, root, open, login };
}

describe('StorePage', () => {
  it('lists the catalog with version, rating and installs', async () => {
    const { root } = await render(false);
    expect(root.querySelector('.item-name')?.textContent).toBe('Timer');
    expect(root.querySelector('.item-meta')?.textContent).toContain('v1.0.0 · ★ 4.2 · 12 INST.');
    expect(root.querySelector('.details')).toBeNull();
  });

  it('opens the details window when a plugin is chosen', async () => {
    const { root, open } = await render(false);
    open();
    expect(root.querySelector('.details .exe-title')?.textContent).toBe('TIMER.EXE');
    expect(root.querySelector('.description')?.textContent).toBe('A countdown timer.');
    expect(root.querySelectorAll('.star.on')).toHaveLength(4);
  });

  it('asks guests to log in instead of installing', async () => {
    const { root, open, login } = await render(false);
    open();
    root.querySelector<HTMLButtonElement>('.actions .px-btn')!.click();
    expect(login).toHaveBeenCalled();
  });

  it('installs a plugin and refreshes the catalog', async () => {
    const { root, open, http, fixture } = await render(true);
    open();
    const button = root.querySelector<HTMLButtonElement>('.actions .px-btn')!;
    expect(button.textContent).toContain('INSTALL');
    button.click();

    http.expectOne({ method: 'POST', url: `${API}/me/plugins/timer` }).flush([
      { id: 'timer', name: 'Timer', version: '1.0.0', icon: null, entryUrl: '/plugins/timer/index.js', slot: null, installedAt: '' },
    ]);
    await fixture.whenStable();
    http.expectOne(`${API}/plugins`).flush([{ ...timer, installed: true, installs: 13 }]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(root.querySelector('.tag')?.textContent).toBe('INSTALLED');
    expect(root.querySelector('.actions')?.textContent).toContain('UNINSTALL');
    expect(root.querySelector('.hint')?.textContent).toContain('click an empty slot');
  });

  it('rates an installed plugin with the stars and shows the new average (FR6)', async () => {
    const { root, open, http, fixture } = await render(true, { ...timer, installed: true });
    open();
    const buttons = root.querySelectorAll<HTMLButtonElement>('.star-btn');
    expect(buttons).toHaveLength(5);
    expect(root.querySelector('.mine')?.textContent).toContain('CLICK A STAR');

    buttons[2].click();
    const put = http.expectOne({ method: 'PUT', url: `${API}/me/plugins/timer/rating` });
    expect(put.request.body).toEqual({ stars: 3 });
    put.flush({ average: 4, count: 6, mine: 3 });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelectorAll('.star-btn.on')).toHaveLength(3);
    expect(root.querySelector('.stats dd')?.textContent?.replace(/\s+/g, ' ').trim()).toBe('4 (6)');

    root.querySelector<HTMLButtonElement>('.clear')!.click();
    http.expectOne({ method: 'DELETE', url: `${API}/me/plugins/timer/rating` }).flush({ average: 4.2, count: 5, mine: null });
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelectorAll('.star-btn.on')).toHaveLength(0);
  });

  it('asks to install a plugin before rating it', async () => {
    const { root, open } = await render(true);
    open();
    expect(root.querySelector('.star-btn')).toBeNull();
    expect(root.querySelector('.mine')?.textContent).toContain('INSTALL IT TO RATE');
  });
});
