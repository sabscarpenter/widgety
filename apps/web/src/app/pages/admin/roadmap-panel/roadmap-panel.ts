import { UpperCasePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../../../core/auth/auth.service';
import { PluginsStore } from '../../../core/plugins/plugins.store';
import { MAX_DESCRIPTION, MAX_TITLE, RoadmapStore, type Proposal } from '../../../core/roadmap/roadmap.store';

/** Time to click DELETE a second time to confirm it. */
const CONFIRM_MS = 3000;

/**
 * Admin panel, ROADMAP section (FR8): the admin adds proposals to the voting list, edits
 * them, closes or reopens the voting, links a released proposal to its plugin in the store,
 * and removes proposals (with their votes). The API checks the admin role again (AC6).
 */
@Component({
  selector: 'app-admin-roadmap',
  imports: [UpperCasePipe],
  templateUrl: './roadmap-panel.html',
  styleUrl: './roadmap-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminRoadmapPanel {
  protected readonly roadmap = inject(RoadmapStore);
  protected readonly plugins = inject(PluginsStore);
  protected readonly maxTitle = MAX_TITLE;
  protected readonly maxDescription = MAX_DESCRIPTION;

  // new proposal
  protected readonly title = signal('');
  protected readonly description = signal('');
  protected readonly creating = signal(false);
  protected readonly createError = signal(false);
  protected readonly canCreate = computed(() => this.title().trim().length > 0 && this.description().trim().length > 0);

  // one row at a time is edited or released
  protected readonly editingId = signal<number | null>(null);
  protected readonly editTitle = signal('');
  protected readonly editDescription = signal('');
  protected readonly releasingId = signal<number | null>(null);
  protected readonly releasePluginId = signal('');
  protected readonly confirmDeleteId = signal<number | null>(null);
  protected readonly actionError = signal<number | null>(null);
  private confirmTimer: ReturnType<typeof setTimeout> | undefined;

  /** Plugins of the store that no other proposal was released as. */
  protected readonly releasable = computed(() => {
    const taken = new Set((this.roadmap.proposals() ?? []).map((p) => p.releasedPlugin?.id).filter(Boolean));
    return (this.plugins.catalog() ?? []).filter((p) => !taken.has(p.id));
  });

  protected readonly counts = computed(() => {
    const list = this.roadmap.proposals() ?? [];
    return {
      open: list.filter((p) => p.status === 'open').length,
      votes: list.reduce((sum, p) => sum + p.votes, 0),
    };
  });

  constructor() {
    const auth = inject(AuthService);
    effect(() => {
      auth.isLoggedIn();
      untracked(() => this.roadmap.load());
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.confirmTimer));
  }

  protected value(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement).value;
  }

  protected async create(event: Event): Promise<void> {
    event.preventDefault();
    if (!this.canCreate() || this.creating()) return;
    this.creating.set(true);
    this.createError.set(false);
    const ok = await this.roadmap.create(this.title().trim(), this.description().trim());
    this.creating.set(false);
    if (ok) {
      this.title.set('');
      this.description.set('');
    } else {
      this.createError.set(true);
    }
  }

  protected startEdit(p: Proposal): void {
    this.closeRowForms();
    this.editingId.set(p.id);
    this.editTitle.set(p.title);
    this.editDescription.set(p.description);
  }

  protected async saveEdit(p: Proposal): Promise<void> {
    const title = this.editTitle().trim();
    const description = this.editDescription().trim();
    if (!title || !description) return;
    await this.run(p, () => this.roadmap.edit(p.id, title, description));
  }

  protected toggleStatus(p: Proposal): Promise<void> {
    this.closeRowForms();
    return this.run(p, () => this.roadmap.setStatus(p.id, p.status === 'open' ? 'closed' : 'open'));
  }

  protected startRelease(p: Proposal): void {
    this.closeRowForms();
    this.releasingId.set(p.id);
    this.releasePluginId.set(this.releasable()[0]?.id ?? '');
  }

  protected async confirmRelease(p: Proposal): Promise<void> {
    const pluginId = this.releasePluginId();
    if (!pluginId) return;
    await this.run(p, () => this.roadmap.release(p.id, pluginId));
  }

  /** First click asks to confirm, the second (within 3 s) deletes. */
  protected async remove(p: Proposal): Promise<void> {
    clearTimeout(this.confirmTimer);
    if (this.confirmDeleteId() !== p.id) {
      this.closeRowForms();
      this.confirmDeleteId.set(p.id);
      this.confirmTimer = setTimeout(() => this.confirmDeleteId.set(null), CONFIRM_MS);
      return;
    }
    this.confirmDeleteId.set(null);
    await this.run(p, () => this.roadmap.remove(p.id));
  }

  protected closeRowForms(): void {
    this.editingId.set(null);
    this.releasingId.set(null);
    this.confirmDeleteId.set(null);
    this.actionError.set(null);
  }

  private async run(p: Proposal, action: () => Promise<boolean>): Promise<void> {
    this.actionError.set(null);
    if (await action()) this.closeRowForms();
    else this.actionError.set(p.id);
  }
}
