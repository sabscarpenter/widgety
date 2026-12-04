import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { APP_CONFIG } from '../../../core/config';
import type { CatalogPlugin } from '../../../core/plugins/plugin-models';
import type { Proposal } from '../../../core/roadmap/roadmap.store';
import { AdminRoadmapPanel } from './roadmap-panel';

const API = APP_CONFIG.apiUrl;
const notes: Proposal = {
  id: 7,
  title: 'Notes',
  description: 'Quick notes.',
  status: 'open',
  votes: 3,
  voted: false,
  releasedPlugin: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  closedAt: null,
};
const plugin = (id: string, name: string): CatalogPlugin => ({
  id,
  name,
  description: '',
  version: '1.0.0',
  icon: null,
  entryUrl: '',
  rating: { average: null, count: 0, mine: null },
  installs: 0,
  installed: false,
});

async function render() {
  TestBed.configureTestingModule({
    imports: [AdminRoadmapPanel],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: AuthService, useValue: { isLoggedIn: computed(() => true), isAdmin: computed(() => true), user: signal(null), login: vi.fn() } },
    ],
  });
  const fixture = TestBed.createComponent(AdminRoadmapPanel);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  await fixture.whenStable();
  http.expectOne(`${API}/plugins`).flush([plugin('todo', 'Todo'), plugin('timer', 'Timer')]);
  http.expectOne(`${API}/me/plugins`).flush([]);
  http.expectOne(`${API}/roadmap`).flush([notes]);
  await fixture.whenStable();
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const button = (text: string) => [...root.querySelectorAll<HTMLButtonElement>('.row button')].find((b) => b.textContent?.includes(text))!;
  return { fixture, http, root, settle, button };
}

function type(el: HTMLInputElement | HTMLTextAreaElement, text: string) {
  el.value = text;
  el.dispatchEvent(new Event('input'));
}

describe('AdminRoadmapPanel', () => {
  it('adds a proposal to the roadmap', async () => {
    const { root, http, settle } = await render();
    const submit = root.querySelector<HTMLButtonElement>('form button[type=submit]')!;
    expect(submit.disabled).toBe(true);
    type(root.querySelector('input[name=title]')!, '  Weather ');
    type(root.querySelector('textarea[name=description]')!, 'Forecast for your city.');
    await settle();
    submit.click();
    const req = http.expectOne({ method: 'POST', url: `${API}/admin/roadmap` });
    expect(req.request.body).toEqual({ title: 'Weather', description: 'Forecast for your city.' });
    req.flush({ ...notes, id: 8, title: 'Weather', description: 'Forecast for your city.', votes: 0 });
    await settle();
    expect(root.querySelector('.row-title')?.textContent).toBe('Weather');
    expect(root.querySelector<HTMLInputElement>('input[name=title]')!.value).toBe('');
  });

  it('closes the voting and releases a proposal as a plugin of the store', async () => {
    const { root, http, settle, button } = await render();
    button('CLOSE').click();
    const close = http.expectOne({ method: 'PATCH', url: `${API}/admin/roadmap/7/status` });
    expect(close.request.body).toEqual({ status: 'closed' });
    close.flush({ ...notes, status: 'closed' });
    await settle();
    expect(root.querySelector('.tag')?.textContent).toBe('CLOSED');

    button('RELEASE').click();
    await settle();
    root.querySelector<HTMLButtonElement>('.release .mini.primary')!.click();
    const release = http.expectOne({ method: 'POST', url: `${API}/admin/roadmap/7/release` });
    expect(release.request.body).toEqual({ pluginId: 'todo' });
    release.flush({ ...notes, status: 'released', releasedPlugin: { id: 'todo', name: 'Todo' } });
    await settle();
    expect(root.querySelector('.released')?.textContent).toContain('RELEASED AS Todo');
  });

  it('asks to confirm before deleting', async () => {
    const { root, http, settle, button } = await render();
    button('DELETE').click();
    await settle();
    http.expectNone(`${API}/admin/roadmap/7`);
    button('SURE?').click();
    http.expectOne({ method: 'DELETE', url: `${API}/admin/roadmap/7` }).flush(null);
    await settle();
    expect(root.querySelector('.row')).toBeNull();
  });
});
