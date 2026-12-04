import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom, type Observable } from 'rxjs';
import { APP_CONFIG } from '../config';

const API = APP_CONFIG.apiUrl;

export type ProposalStatus = 'open' | 'closed' | 'released';

/** Response of GET /roadmap: a proposal of a future plugin (D5). */
export interface Proposal {
  id: number;
  title: string;
  description: string;
  status: ProposalStatus;
  votes: number;
  /** The current user voted for it. */
  voted: boolean;
  /** The plugin of the store that came out of the proposal, once released. */
  releasedPlugin: { id: string; name: string } | null;
  createdAt: string;
  closedAt: string | null;
}

export const MAX_TITLE = 100;
export const MAX_DESCRIPTION = 500;

/**
 * Roadmap proposals, shared by the Roadmap page (votes, FR7) and the Admin page (management, FR8).
 * The answers of the API replace the proposal in the list, so the votes are always the real ones.
 */
@Injectable({ providedIn: 'root' })
export class RoadmapStore {
  private readonly http = inject(HttpClient);

  /** null while loading. */
  readonly proposals = signal<Proposal[] | null>(null);
  readonly loadError = signal(false);
  /** Id of the proposal being changed (vote or admin action). */
  readonly busy = signal<number | null>(null);

  /** The most votes of a proposal: the full length of the vote bars. */
  readonly maxVotes = computed(() => Math.max(1, ...(this.proposals() ?? []).map((p) => p.votes)));

  /** Loads the proposals in the order of the API: open ones first, most voted first. */
  load(): void {
    this.loadError.set(false);
    this.http.get<Proposal[]>(`${API}/roadmap`).subscribe({
      next: (list) => this.proposals.set(list),
      error: () => this.loadError.set(true),
    });
  }

  /**
   * Live results: new votes of the others, without moving the proposals already on screen
   * (a proposal jumping under the mouse would get the wrong vote). New ones go on top.
   */
  refresh(): void {
    this.http.get<Proposal[]>(`${API}/roadmap`).subscribe({
      next: (fresh) => this.merge(fresh),
      error: () => {}, // keep what is on screen, the next refresh will try again
    });
  }

  /** The open proposal that has the user's vote (each user has ONE vote). */
  readonly myVote = computed(() => this.proposals()?.find((p) => p.status === 'open' && p.voted) ?? null);

  /**
   * Gives the user's vote to a proposal (it moves away from the one that had it), or takes
   * it back. The API answers with all the proposals: two of them may have changed.
   */
  async toggleVote(p: Proposal): Promise<boolean> {
    const url = `${API}/roadmap/${p.id}/vote`;
    this.busy.set(p.id);
    try {
      this.merge(await firstValueFrom(p.voted ? this.http.delete<Proposal[]>(url) : this.http.post<Proposal[]>(url, null)));
      return true;
    } catch {
      this.load(); // e.g. closed in the meantime: show the real state
      return false;
    } finally {
      this.busy.set(null);
    }
  }

  /** New values, same order on screen; new proposals go on top. */
  private merge(fresh: Proposal[]): void {
    const byId = new Map(fresh.map((p) => [p.id, p]));
    const shown = this.proposals() ?? [];
    const kept = shown.filter((p) => byId.has(p.id)).map((p) => byId.get(p.id)!);
    const added = fresh.filter((p) => !shown.some((s) => s.id === p.id));
    this.proposals.set([...added, ...kept]);
  }

  // ---------- admin ----------

  async create(title: string, description: string): Promise<boolean> {
    try {
      const created = await firstValueFrom(this.http.post<Proposal>(`${API}/admin/roadmap`, { title, description }));
      this.proposals.update((list) => [created, ...(list ?? [])]);
      return true;
    } catch {
      return false;
    }
  }

  edit(id: number, title: string, description: string): Promise<boolean> {
    return this.change(id, this.http.patch<Proposal>(`${API}/admin/roadmap/${id}`, { title, description }));
  }

  setStatus(id: number, status: 'open' | 'closed'): Promise<boolean> {
    return this.change(id, this.http.patch<Proposal>(`${API}/admin/roadmap/${id}/status`, { status }));
  }

  release(id: number, pluginId: string): Promise<boolean> {
    return this.change(id, this.http.post<Proposal>(`${API}/admin/roadmap/${id}/release`, { pluginId }));
  }

  async remove(id: number): Promise<boolean> {
    this.busy.set(id);
    try {
      await firstValueFrom(this.http.delete<void>(`${API}/admin/roadmap/${id}`));
      this.proposals.update((list) => list?.filter((p) => p.id !== id) ?? null);
      return true;
    } catch {
      return false;
    } finally {
      this.busy.set(null);
    }
  }

  private async change(id: number, call: Observable<Proposal>): Promise<boolean> {
    this.busy.set(id);
    try {
      const updated = await firstValueFrom(call);
      this.proposals.update((list) => list?.map((p) => (p.id === id ? updated : p)) ?? null);
      return true;
    } catch {
      this.load(); // e.g. closed in the meantime: show the real state
      return false;
    } finally {
      this.busy.set(null);
    }
  }
}
