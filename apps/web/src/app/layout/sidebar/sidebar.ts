import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { SystemAudio } from '../../shared/audio/system-audio';
import { PixelArt } from '../../shared/pixel/pixel-art';
import { ICON_HEART, ICON_PALETTE } from '../../shared/pixel/sprites';

interface NavItem {
  readonly path: string;
  readonly label: string;
  readonly jp: string;
}

/** Floating vertical navigation "island" on the left side. */
@Component({
  selector: 'app-sidebar',
  imports: [NgTemplateOutlet, RouterLink, RouterLinkActive, PixelArt],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sidebar {
  protected readonly iconPalette = ICON_PALETTE;
  protected readonly logoIcon = ICON_HEART;

  protected readonly mainItems: readonly NavItem[] = [
    { path: '/dashboard', label: 'Dashboard', jp: 'ダッシュボード' },
    { path: '/store', label: 'Plugin Store', jp: 'ストア' },
    { path: '/roadmap', label: 'Roadmap', jp: 'ロードマップ' },
    { path: '/admin', label: 'Admin', jp: 'かんり' },
  ];

  protected readonly accountItems: readonly NavItem[] = [
    { path: '/profile', label: 'Profile', jp: 'プロフィール' },
  ];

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
