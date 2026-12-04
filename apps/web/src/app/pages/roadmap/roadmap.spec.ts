import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { APP_CONFIG } from '../../core/config';
import type { Proposal } from '../../core/roadmap/roadmap.store';
import { RoadmapPage } from './roadmap';

const API = APP_CONFIG.apiUrl;
const proposal = (over: Partial<Proposal>): Proposal => ({
  id: 1,
  title: 'Notes',
  description: 'Quick notes.',
  status: 'open',
  votes: 0,
  voted: false,
  releasedPlugin: null,
  createdAt: '2026-12-01T10:00:00.000Z',
  closedAt: null,
  ...over,
});
const list = [
  proposal({ id: 1, title: 'Habit Tracker', votes: 4 }),
  proposal({ id: 2, title: 'Notes', votes: 2, voted: true }),
  proposal({ id: 3, title: 'Todo', status: 'released', votes: 9, releasedPlugin: { id: 'todo', name: 'Todo' } }),
  proposal({ id: 4, title: 'Calendar', status: 'closed', votes: 1 }),
];

async function render(loggedIn: boolean) {
  const login = vi.fn();
  TestBed.configureTestingModule({
    imports: [RoadmapPage],
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      { provide: AuthService, useValue: { isLoggedIn: computed(() => loggedIn), isAdmin: computed(() => false), user: signal(null), login } },
    ],
  });
  const fixture = TestBed.createComponent(RoadmapPage);
  const http = TestBed.inject(HttpTestingController);
  fixture.detectChanges();
  await fixture.whenStable();
  http.expectOne(`${API}/roadmap`).flush(list);
  await fixture.whenStable();
  fixture.detectChanges();
  const root = fixture.nativeElement as HTMLElement;
  const rows = () => [...root.querySelectorAll<HTMLElement>('.proposal')];
  return { fixture, http, root, rows, login };
}

describe('RoadmapPage', () => {
  it('shows the proposals grouped by status, with ranks and vote bars', async () => {
    const { root, rows } = await render(true);
    expect([...root.querySelectorAll('.group-title')].map((g) => g.textContent?.trim())).toEqual([
      'VOTING OPENとうひょうちゅう',
      'RELEASEDリリースずみ',
      'CLOSEDしめきり',
    ]);
    expect(rows()[0].querySelector('.rank')?.textContent?.trim()).toBe('#1');
    expect(rows()[1].querySelector('.rank')?.textContent?.trim()).toBe('#2');
    expect(rows()[1].querySelector('.tag.mine')?.textContent).toBe('YOUR VOTE');
    // bars compared with the most voted proposal (9 votes)
    expect(rows()[2].querySelector<HTMLElement>('.fill')!.style.width).toBe('100%');
    expect(rows()[3].querySelector('.closed-note')?.textContent).toBe('VOTING CLOSED');
    expect(root.querySelector('.head-count')?.textContent).toContain('2 OPEN');
    expect(root.querySelector('.head-count')?.textContent).toContain('YOUR VOTE: NOTES');
    // no arrows or check marks: plain words
    expect(rows()[2].querySelector('.rank')?.textContent?.trim()).toBe('');
    expect(root.textContent).not.toMatch(/[▲✓→]/);
  });

  it('one vote: voting another proposal moves it, and it can be taken back', async () => {
    const { http, rows, fixture } = await render(true);
    const button = (i: number) => rows()[i].querySelector<HTMLButtonElement>('.vote-btn')!;
    expect(button(0).textContent?.trim()).toBe('MOVE VOTE');
    expect(button(1).textContent?.trim()).toBe('VOTEDUNVOTE');

    button(0).click();
    // the API answers with every proposal: the vote moved from Notes to Habit Tracker
    http.expectOne({ method: 'POST', url: `${API}/roadmap/1/vote` }).flush([
      { ...list[0], votes: 5, voted: true },
      { ...list[1], votes: 1, voted: false },
      list[2],
      list[3],
    ]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(rows()[0].querySelector('.count')?.textContent).toBe('5 VOTES');
    expect(button(0).getAttribute('aria-pressed')).toBe('true');
    expect(rows()[1].querySelector('.count')?.textContent).toBe('1 VOTE');
    expect(button(1).textContent?.trim()).toBe('MOVE VOTE');

    button(0).click();
    http.expectOne({ method: 'DELETE', url: `${API}/roadmap/1/vote` }).flush([{ ...list[0], votes: 4, voted: false }, { ...list[1], votes: 1, voted: false }, list[2], list[3]]);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(button(0).textContent?.trim()).toBe('VOTE');
    expect(button(1).textContent?.trim()).toBe('VOTE');
  });

  it('links a released proposal to its plugin in the store', async () => {
    const { rows } = await render(true);
    const link = rows()[2].querySelector<HTMLAnchorElement>('a.vote-btn')!;
    expect(link.textContent?.trim()).toBe('GET IT');
    expect(link.getAttribute('aria-label')).toBe('Get Todo in the Plugin Store');
    expect(link.getAttribute('href')).toBe('/store?plugin=todo');
  });

  it('guests see the results and a login button instead of the votes', async () => {
    const { root, login } = await render(false);
    expect(root.querySelector('.vote-btn:not(a)')).toBeNull();
    expect(root.querySelectorAll('.count')).toHaveLength(4);
    root.querySelector<HTMLButtonElement>('.guest .login')!.click();
    expect(login).toHaveBeenCalled();
  });
});
