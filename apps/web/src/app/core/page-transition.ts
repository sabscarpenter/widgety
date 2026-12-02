import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import {
  NavigationCancel,
  NavigationEnd,
  NavigationError,
  NavigationSkipped,
  Router,
  type CanDeactivateFn,
} from '@angular/router';

/** Length of the closing animation of the windows (styles.scss, px-window-close). */
export const PAGE_CLOSE_MS = 200;

/**
 * Closing animation between sections: before leaving a page, all its windows close
 * (class .page-closing on <main>), then the new page opens its own windows.
 */
@Injectable({ providedIn: 'root' })
export class PageTransition {
  readonly closing = signal(false);

  constructor() {
    // The class is removed when the navigation is over (or did not happen):
    // the new page is already in place, so the old one never shows up again.
    const sub = inject(Router).events.subscribe((event) => {
      if (
        event instanceof NavigationEnd ||
        event instanceof NavigationCancel ||
        event instanceof NavigationError ||
        event instanceof NavigationSkipped
      ) {
        this.closing.set(false);
      }
    });
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());
  }

  /** Closes the windows of the current page; resolves when the animation is over. */
  close(): Promise<true> {
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return Promise.resolve(true);
    }
    this.closing.set(true);
    return new Promise((resolve) => setTimeout(() => resolve(true), PAGE_CLOSE_MS));
  }
}

/** Route guard: plays the closing animation before leaving the page. */
export const closePage: CanDeactivateFn<unknown> = () => inject(PageTransition).close();
