import { UpperCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { RoadmapStore, type Proposal } from '../../core/roadmap/roadmap.store';
import { PageHeader } from '../../shared/page-header/page-header';

/** How often the results are refreshed while the page is open (live results). */
const REFRESH_MS = 15_000;

/**
 * Roadmap (D5, FR7): the proposed future plugins and their votes. Everybody sees the results;
 * each logged user has ONE vote: voting another proposal moves it, and it can be taken back
 * while the voting is open.
 * Released proposals lead to their plugin in the store.
 */
@Component({
  selector: 'app-roadmap-page',
  imports: [PageHeader, RouterLink, UpperCasePipe],
  templateUrl: './roadmap.html',
  styleUrl: './roadmap.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RoadmapPage {
  protected readonly auth = inject(AuthService);
  protected readonly roadmap = inject(RoadmapStore);
  protected readonly voteError = signal(false);

  protected readonly groups = computed(() => {
    const list = this.roadmap.proposals() ?? [];
    return [
      { status: 'open', title: 'VOTING OPEN', jp: 'とうひょうちゅう', items: list.filter((p) => p.status === 'open') },
      { status: 'released', title: 'RELEASED', jp: 'リリースずみ', items: list.filter((p) => p.status === 'released') },
      { status: 'closed', title: 'CLOSED', jp: 'しめきり', items: list.filter((p) => p.status === 'closed') },
    ].filter((g) => g.items.length > 0);
  });

  protected readonly openCount = computed(() => this.roadmap.proposals()?.filter((p) => p.status === 'open').length ?? 0);

  constructor() {
    // "voted" depends on the user: load again after login/logout
    effect(() => {
      this.auth.isLoggedIn();
      untracked(() => this.roadmap.load());
    });
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') this.roadmap.refresh();
    }, REFRESH_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  /** Position among the open proposals by votes (same votes, same position). */
  protected rank(p: Proposal): number {
    return 1 + (this.roadmap.proposals() ?? []).filter((o) => o.status === 'open' && o.votes > p.votes).length;
  }

  /** Length of the vote bar, compared with the most voted proposal. */
  protected barWidth(p: Proposal): number {
    return Math.round((p.votes / this.roadmap.maxVotes()) * 100);
  }

  protected async toggleVote(p: Proposal): Promise<void> {
    this.voteError.set(false);
    this.voteError.set(!(await this.roadmap.toggleVote(p)));
  }
}
