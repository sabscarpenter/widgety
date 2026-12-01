import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ProfileStore, avatarSrc } from '../../core/profile/profile.store';
import { SystemAudio } from '../../shared/audio/system-audio';
import { LoginPanel } from './login-panel/login-panel';

interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly jp: string;
}

const ADMIN_ITEM: NavItem = { path: '/admin', label: 'Admin', jp: 'かんり' };
const PROFILE_ITEM: NavItem = { path: '/profile', label: 'Profile', jp: 'プロフィール' };

/** Floating vertical navigation "island" on the left side. */
@Component({
  selector: 'app-sidebar',
  imports: [NgTemplateOutlet, RouterLink, RouterLinkActive, LoginPanel],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown.escape)': 'closeLoginPanel(true)',
    '(document:pointerdown)': 'onDocumentPointerDown($event)',
    '(window:resize)': 'closeLoginPanel()',
  },
})
export class Sidebar {
  protected readonly auth = inject(AuthService);
  /** Avatar shown in the small window of the sidebar. */
  protected readonly profile = inject(ProfileStore);
  protected readonly avatarSrc = avatarSrc;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** Admin is listed only for administrators (the page is also protected by adminGuard). */
  protected readonly mainItems = computed<readonly NavItem[]>(() => [
    { path: '/dashboard', label: 'Dashboard', jp: 'ダッシュボード' },
    { path: '/store', label: 'Plugin Store', jp: 'ストア' },
    { path: '/roadmap', label: 'Roadmap', jp: 'ロードマップ' },
    ...(this.auth.isAdmin() ? [ADMIN_ITEM] : []),
  ]);

  protected readonly accountItems: readonly NavItem[] = [PROFILE_ITEM];

  // ---------- login panel (guests only) ----------

  private readonly isle = viewChild.required<ElementRef<HTMLElement>>('isle');
  private readonly loginTrigger = viewChild<ElementRef<HTMLButtonElement>>('loginTrigger');
  private readonly loginPanel = viewChild<string, ElementRef<HTMLElement>>('loginPanel', { read: ElementRef });

  protected readonly loginOpen = signal(false);
  /** Position of the Login item, relative to the island. */
  private readonly anchorTop = signal(0);
  private readonly anchorHeight = signal(0);
  /** Top of the panel, relative to the island: its LOGIN button is level with the item. */
  protected readonly panelTop = signal(0);

  protected toggleLoginPanel(): void {
    if (this.loginOpen()) {
      this.closeLoginPanel();
      return;
    }
    const trigger = this.loginTrigger()?.nativeElement;
    if (!trigger) return;
    const triggerRect = trigger.getBoundingClientRect();
    const isleRect = this.isle().nativeElement.getBoundingClientRect();
    this.anchorTop.set(triggerRect.top - isleRect.top);
    this.anchorHeight.set(triggerRect.height);
    this.panelTop.set(this.anchorTop());
    this.loginOpen.set(true);
    // The button position is known only once the panel is rendered: then align it
    afterNextRender(() => this.centerPanel(), { injector: this.injector });
  }

  /**
   * Moves the panel so that its LOGIN button is level with the sidebar item,
   * but keeps the whole panel inside the window.
   */
  private centerPanel(): void {
    const panel = this.loginPanel()?.nativeElement;
    const button = panel?.querySelector<HTMLElement>('.px-btn.primary');
    if (!panel || !button) return;
    const margin = 16;
    const panelRect = panel.getBoundingClientRect();
    const buttonRect = button.getBoundingClientRect();
    const buttonCenter = buttonRect.top - panelRect.top + buttonRect.height / 2;
    const isleTop = this.isle().nativeElement.getBoundingClientRect().top;
    const aligned = this.anchorTop() + this.anchorHeight() / 2 - buttonCenter;
    const minTop = margin - isleTop;
    const maxTop = window.innerHeight - margin - panelRect.height - isleTop;
    this.panelTop.set(Math.max(minTop, Math.min(aligned, maxTop)));
  }

  protected closeLoginPanel(restoreFocus = false): void {
    if (!this.loginOpen()) return;
    this.loginOpen.set(false);
    if (restoreFocus) this.loginTrigger()?.nativeElement.focus();
  }

  /** Clicking anywhere outside the sidebar closes the panel. */
  protected onDocumentPointerDown(event: PointerEvent): void {
    if (!this.host.nativeElement.contains(event.target as Node)) this.closeLoginPanel();
  }

  // ---------- audio equalizer ----------

  protected readonly audio = inject(SystemAudio);

  /** Bar heights: a flat line when muted, the spectrum when audio is playing. */
  protected readonly bars = computed(() => this.audio.levels().map((level) => Math.max(0.12, level)));

  protected readonly eqLabel = computed(() => {
    switch (this.audio.state()) {
      case 'live': return 'LIVE';
      case 'connecting': return 'LINKING...';
      case 'no-audio': return 'NO AUDIO · RETRY';
      case 'unsupported': return 'NOT SUPPORTED';
      default: return 'LINK AUDIO';
    }
  });

  protected readonly eqHint = computed(() =>
    this.audio.state() === 'live'
      ? 'Stop listening to system audio'
      : 'Listen to system audio: choose "Entire screen" and enable "Share system audio"',
  );
}
