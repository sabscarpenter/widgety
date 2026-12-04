import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { PageHeader } from '../../shared/page-header/page-header';
import { AdminRoadmapPanel } from './roadmap-panel/roadmap-panel';
import { AdminUsersPanel } from './users-panel/users-panel';

type Section = 'users' | 'roadmap';

/**
 * Admin panel (FR8), only for administrators (adminGuard; the API checks the role again):
 * - USERS: every account, create users and admins (credentials by email), suspend, delete;
 * - ROADMAP: the voting list, add / edit / close / release / remove proposals.
 */
@Component({
  selector: 'app-admin-page',
  imports: [PageHeader, AdminUsersPanel, AdminRoadmapPanel],
  templateUrl: './admin.html',
  styleUrl: './admin.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminPage {
  protected readonly section = signal<Section>('users');
  protected readonly sections: { id: Section; label: string; jp: string }[] = [
    { id: 'users', label: 'USERS', jp: 'ユーザー' },
    { id: 'roadmap', label: 'ROADMAP', jp: 'ロードマップ' },
  ];
}
