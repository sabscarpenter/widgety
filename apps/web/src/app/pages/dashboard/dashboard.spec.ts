import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { APP_CONFIG } from '../../core/config';
import type { InstalledPlugin } from '../../core/plugins/plugin-models';
import { DashboardPage } from './dashboard';

const API = APP_CONFIG.apiUrl;
const plugin = (id: string, slot: number | null): InstalledPlugin => ({
  id,
  name: id.toUpperCase(),
  version: '1.0.0',
  icon: `/plugins/${id}/icon.svg`,
  entryUrl: `/plugins/${id}/index.js`,
  slot,
  installedAt: '2026-12-02T10:00:00Z',
});

async function render(loggedIn: boolean, installed: InstalledPlugin[] = []) {
  TestBed.configureTestingModule({
    imports: [DashboardPage],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      {
        provide: AuthService,
        useValue: { isLoggedIn: computed(() => loggedIn), isAdmin: computed(() => false), user: signal(null), login: vi.fn() },
      },
    ],
  });
  const fixture = TestBed.createComponent(DashboardPage);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  http.expectOne(`${API}/plugins`).flush([]);
  if (loggedIn) http.expectOne(`${API}/me/plugins`).flush(installed);
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, http, root: fixture.nativeElement as HTMLElement };
}

describe('DashboardPage', () => {
  it('shows 6 locked slots to guests', async () => {
    const { root } = await render(false);
    expect(root.querySelectorAll('.slot')).toHaveLength(6);
    expect(root.querySelectorAll('.locked')).toHaveLength(6);
    expect(root.querySelector('app-plugin-frame')).toBeNull();
  });

  it('shows the installed plugins in their slots, in a sandboxed iframe', async () => {
    const { root } = await render(true, [plugin('timer', 2), plugin('todo', 5)]);
    const titles = [...root.querySelectorAll('.bar-title')].map((el) => el.textContent?.trim());
    expect(titles).toEqual(['SLOT_01.EXE', 'SLOT_02.EXE', 'TIMER.EXE', 'SLOT_04.EXE', 'SLOT_05.EXE', 'TODO.EXE']);
    // a filled slot has only the X button (no "change plugin" button)
    expect([...root.querySelectorAll('.bar-btn')].map((b) => b.textContent)).toEqual(['×', '×']);
    const iframe = root.querySelector('iframe')!;
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts allow-forms'); // never allow-same-origin
    expect(iframe.srcdoc).toContain('http://localhost:4300/plugins/timer/index.js');
  });

  it('chooses a plugin for an empty slot', async () => {
    const { root, fixture, http } = await render(true, [plugin('timer', 2), plugin('todo', null)]);
    root.querySelector<HTMLButtonElement>('.insert')!.click();
    fixture.detectChanges();

    const options = [...root.querySelectorAll<HTMLButtonElement>('.option')];
    expect(options.map((o) => o.querySelector('.option-name')?.textContent)).toEqual(['TIMER', 'TODO']);
    expect(options[0].querySelector('.option-tag')?.textContent).toContain('SLOT 3');

    options[1].click();
    const req = http.expectOne(`${API}/me/dashboard/slots/0`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ pluginId: 'todo' });
    req.flush([plugin('timer', 2), plugin('todo', 0)]);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(root.querySelector('.bar-title')?.textContent?.trim()).toBe('TODO.EXE');
    // insert animation over the slot while the plugin starts
    expect(root.querySelector('.slot-glow')?.classList).toContain('booting');
    expect(root.querySelector('.boot .boot-text')?.textContent).toContain('INSERTING TODO.EXE');
  });

  it('suggests the store when nothing is installed', async () => {
    const { root, fixture } = await render(true, []);
    root.querySelector<HTMLButtonElement>('.insert')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.picker')?.textContent).toContain('NO PLUGINS INSTALLED YET');
    expect(root.querySelector('a[href="/store"]')).not.toBeNull();
  });
});
