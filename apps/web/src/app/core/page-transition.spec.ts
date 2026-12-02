import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { PAGE_CLOSE_MS, PageTransition, closePage } from './page-transition';

@Component({ template: '' })
class Empty {}

describe('PageTransition', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'a', component: Empty, canDeactivate: [closePage] },
          { path: 'b', component: Empty, canDeactivate: [closePage] },
        ]),
      ],
    });
  });
  afterEach(() => vi.useRealTimers());

  it('closes the windows of the page before leaving it, then lets the new page open', async () => {
    const router = TestBed.inject(Router);
    const transition = TestBed.inject(PageTransition);
    await router.navigateByUrl('/a');
    expect(transition.closing()).toBe(false);

    const navigation = router.navigateByUrl('/b');
    await vi.advanceTimersByTimeAsync(0);
    expect(transition.closing()).toBe(true); // windows closing, still on /a
    expect(router.url).toBe('/a');

    await vi.advanceTimersByTimeAsync(PAGE_CLOSE_MS);
    await navigation;
    expect(router.url).toBe('/b');
    expect(transition.closing()).toBe(false);
  });
});
