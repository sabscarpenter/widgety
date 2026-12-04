import { definePlugin, h, type JsonValue, type PluginContext } from '@widgety/plugin-sdk';
import {
  PAGE_SIZE,
  parseSolutions,
  parseStations,
  solutionsRequest,
  solutionsUrl,
  stationsUrl,
  trainKind,
  type Filter,
  type Station,
  type Trip,
} from './lefrecce';
import styles from './style.css?inline';

/** Storage key of the last route (stations and filter), so it is ready next time. */
export const KEY = 'route';
/** Wait after the last key before asking Trenitalia for stations. */
const TYPE_DELAY_MS = 300;

type Route = { from: Station | null; to: Station | null; filter: Filter };

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'ALL' },
  { id: 'frecce', label: 'FRECCE' },
  { id: 'regional', label: 'REGIONAL' },
];

const pad = (n: number) => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const nowTime = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const euro = (n: number) => `€${n.toFixed(2)}`;

function readRoute(value: unknown): Route {
  const v = value as Partial<Route> | null;
  const station = (s: unknown) => {
    const st = s as Partial<Station> | null;
    return st && typeof st.id === 'number' && typeof st.name === 'string' ? { id: st.id, name: st.name } : null;
  };
  return {
    from: station(v?.from),
    to: station(v?.to),
    filter: v?.filter === 'frecce' || v?.filter === 'regional' ? v.filter : 'all',
  };
}

/** A station field with suggestions from Trenitalia while typing. */
class StationField {
  station: Station | null = null;
  readonly input: HTMLInputElement;
  readonly el: HTMLElement;
  private readonly list = h('ul', { class: 'suggest', role: 'listbox' });
  private timer: ReturnType<typeof setTimeout> | undefined;
  private suggestions: Station[] = [];
  private asked = 0;

  constructor(
    label: string,
    private readonly search: (query: string) => Promise<Station[]>,
    private readonly onChange: () => void,
  ) {
    this.input = h('input', {
      class: 'w-input',
      type: 'text',
      placeholder: label === 'FROM' ? 'Departure station' : 'Arrival station',
      autocomplete: 'off',
      'aria-label': `${label} station`,
      oninput: () => this.typed(),
      onkeydown: (e: Event) => {
        if ((e as KeyboardEvent).key === 'Enter' && this.suggestions[0]) {
          e.preventDefault();
          this.pick(this.suggestions[0]);
        }
      },
      onblur: () => this.close(),
    });
    this.el = h('div', { class: 'field' }, h('span', { class: 'w-label' }, label), h('div', { class: 'field-box' }, this.input, this.list));
  }

  set(station: Station | null): void {
    this.station = station;
    this.input.value = station?.name ?? '';
  }

  destroy(): void {
    clearTimeout(this.timer);
  }

  private typed(): void {
    this.station = null; // a new text is not a station until one is chosen
    clearTimeout(this.timer);
    const query = this.input.value.trim();
    if (query.length < 2) return this.close();
    this.timer = setTimeout(() => void this.lookup(query), TYPE_DELAY_MS);
  }

  private async lookup(query: string): Promise<void> {
    const ask = ++this.asked;
    let found: Station[] = [];
    try {
      found = await this.search(query);
    } catch {
      found = [];
    }
    if (ask !== this.asked || document.activeElement !== this.input) return; // an older answer, or the field was left
    this.suggestions = found;
    this.list.replaceChildren(
      ...found.map((s) =>
        h(
          'li',
          {
            role: 'option',
            // mousedown (not click): it comes before the input loses the focus
            onmousedown: (e: Event) => {
              e.preventDefault();
              this.pick(s);
            },
          },
          s.name,
        ),
      ),
    );
    this.list.classList.toggle('open', found.length > 0);
  }

  private pick(station: Station): void {
    this.set(station);
    this.close();
    this.onChange();
  }

  private close(): void {
    this.suggestions = [];
    this.list.classList.remove('open');
    this.list.replaceChildren();
  }
}

class TrainsApp {
  private route: Route = { from: null, to: null, filter: 'all' };
  private trips: Trip[] = [];
  private offset = 0;
  private busy = false;
  private readonly from: StationField;
  private readonly to: StationField;
  private readonly date = h('input', { class: 'w-input', type: 'date', 'aria-label': 'Day', value: today() });
  private readonly time = h('input', { class: 'w-input', type: 'time', 'aria-label': 'Time', value: nowTime() });
  private readonly filters = h('div', { class: 'filters', role: 'radiogroup', 'aria-label': 'Trains' });
  private readonly searchButton = h('button', { class: 'w-btn primary', type: 'submit' }, 'SEARCH');
  private readonly results = h('div', { class: 'results', 'aria-live': 'polite' });
  private readonly status = h('p', { class: 'w-status', role: 'status' });

  constructor(root: HTMLElement, private readonly ctx: PluginContext) {
    const searchStations = async (query: string) => parseStations((await ctx.net.fetch(stationsUrl(query))).body);
    this.from = new StationField('FROM', searchStations, () => this.saveRoute());
    this.to = new StationField('TO', searchStations, () => this.saveRoute());

    const form = h(
      'form',
      {
        class: 'search',
        onsubmit: (e: Event) => {
          e.preventDefault();
          void this.search(false);
        },
      },
      h(
        'div',
        { class: 'stations' },
        h('div', { class: 'station-fields' }, this.from.el, this.to.el),
        h('button', { class: 'w-btn icon swap', type: 'button', title: 'Swap stations', 'aria-label': 'Swap stations', onclick: () => this.swap() }, '⇅'),
      ),
      h('div', { class: 'when' }, this.date, this.time, this.searchButton),
      this.filters,
    );
    root.replaceChildren(
      h(
        'div',
        { class: 'tr' },
        form,
        this.results,
        h('p', { class: 'credit' }, 'DATA: TRENITALIA · INFO ONLY, TICKETS ON TRENITALIA.COM'),
        this.status,
      ),
    );
    this.renderFilters();
    this.renderResults();
  }

  async load(): Promise<void> {
    try {
      this.route = readRoute(await this.ctx.storage.get(KEY));
    } catch {
      this.setStatus('! OFFLINE');
    }
    this.from.set(this.route.from);
    this.to.set(this.route.to);
    this.renderFilters();
  }

  destroy(): void {
    this.from.destroy();
    this.to.destroy();
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
  }

  private saveRoute(): void {
    this.route = { from: this.from.station, to: this.to.station, filter: this.route.filter };
    this.ctx.storage.set(KEY, this.route as unknown as JsonValue).catch(() => this.setStatus('! NOT SAVED'));
  }

  private swap(): void {
    const from = this.from.station;
    this.from.set(this.to.station);
    this.to.set(from);
    this.saveRoute();
  }

  /** Asks Trenitalia for the trains; `more` loads the next page. */
  async search(more: boolean): Promise<void> {
    const from = this.from.station;
    const to = this.to.station;
    if (!from || !to) return this.setStatus('! CHOOSE BOTH STATIONS FROM THE LIST');
    if (from.id === to.id) return this.setStatus('! DEPARTURE AND ARRIVAL ARE THE SAME');
    if (this.busy) return;
    this.busy = true;
    this.setStatus(more ? 'LOADING...' : 'SEARCHING...');
    this.searchButton.disabled = true;
    const offset = more ? this.offset + PAGE_SIZE : 0;
    try {
      const answer = await this.ctx.net.fetch(solutionsUrl, {
        method: 'POST',
        body: solutionsRequest(from.id, to.id, `${this.date.value || today()}T${this.time.value || '00:00'}`, this.route.filter, offset),
      });
      if (answer.status !== 200) throw new Error(`Trenitalia answered ${answer.status}`);
      const trips = parseSolutions(answer.body);
      this.trips = more ? [...this.trips, ...trips] : trips;
      this.offset = offset;
      this.setStatus(this.trips.length ? '' : 'NO TRAINS FOUND');
      this.renderResults(trips.length === PAGE_SIZE);
    } catch (error) {
      this.setStatus(`! ${error instanceof Error ? error.message.toUpperCase() : 'TRENITALIA NOT REACHABLE'}`);
    } finally {
      this.busy = false;
      this.searchButton.disabled = false;
    }
  }

  // ---------- view ----------

  private renderFilters(): void {
    this.filters.replaceChildren(
      ...FILTERS.map((f) =>
        h(
          'button',
          {
            class: `w-btn${f.id === this.route.filter ? ' active' : ''}`,
            type: 'button',
            role: 'radio',
            'aria-checked': String(f.id === this.route.filter),
            onclick: () => {
              this.route = { ...this.route, filter: f.id };
              this.renderFilters();
              this.saveRoute();
              if (this.trips.length) void this.search(false);
            },
          },
          f.label,
        ),
      ),
    );
  }

  private renderResults(hasMore = false): void {
    if (this.trips.length === 0) {
      this.results.replaceChildren(h('p', { class: 'empty' }, h('span', { class: 'w-label' }, 'WHERE TO?'), h('span', { class: 'w-jp' }, 'どこへいく？')));
      return;
    }
    let lastDate = '';
    const rows: HTMLElement[] = [];
    for (const trip of this.trips) {
      if (trip.date !== lastDate) {
        lastDate = trip.date;
        rows.push(h('li', { class: 'day' }, new Date(`${trip.date}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).toUpperCase()));
      }
      rows.push(this.tripRow(trip));
    }
    this.results.replaceChildren(
      h('ul', { class: 'trips' }, ...rows),
      hasMore ? h('button', { class: 'w-btn more', type: 'button', onclick: () => void this.search(true) }, 'LATER TRAINS') : '',
    );
  }

  private tripRow(trip: Trip): HTMLElement {
    const availability = { available: 'AVAILABLE', 'sold-out': 'SOLD OUT', unavailable: 'NOT ON SALE' }[trip.availability];
    return h(
      'li',
      { class: `trip ${trip.availability}` },
      h(
        'div',
        { class: 'times' },
        h('span', { class: 'hour' }, trip.departure),
        h('span', { class: 'arrow' }, '→'),
        h('span', { class: 'hour' }, trip.arrival, trip.nextDay ? h('sup', {}, '+1') : ''),
        h('span', { class: 'duration' }, trip.duration),
      ),
      h(
        'div',
        { class: 'info' },
        h('span', { class: 'badges' }, ...trip.trains.map((t) => h('span', { class: `badge ${trainKind(t.acronym)}`, title: t.category }, `${t.acronym} ${t.number}`))),
        h('span', { class: 'meta' }, trip.changes === 0 ? 'DIRECT' : `${trip.changes} CHANGE${trip.changes > 1 ? 'S' : ''}`),
        h('span', { class: 'avail' }, trip.price !== null && trip.availability === 'available' ? `FROM ${euro(trip.price)}` : availability),
      ),
    );
  }
}

let app: TrainsApp | undefined;

export default definePlugin({
  styles,
  async mount(root, ctx) {
    app = new TrainsApp(root, ctx);
    await app.load();
  },
  unmount() {
    app?.destroy();
    app = undefined;
  },
});
