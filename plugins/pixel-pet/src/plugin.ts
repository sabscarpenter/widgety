import { definePlugin, h, type JsonValue, type PluginContext } from '@widgety/plugin-sdk';
import { artSize, petSvg } from './art';
import {
  MAX_NAME,
  NEEDS,
  SPECIES,
  adopt,
  ageDays,
  current,
  feed,
  isNight,
  mood,
  needsNow,
  play,
  readPet,
  wash,
  type Need,
  type Pet,
  type Species,
} from './engine';
import styles from './style.css?inline';

/** Storage key of the pet. */
export const KEY = 'pet';
const NOT_SAVED = '! NOT SAVED';
/** How often the needs on screen are updated. */
const TICK_MS = 20_000;

const NEED_LABEL: Record<Need, string> = { food: 'FOOD', fun: 'FUN', clean: 'CLEAN' };
const BUBBLE: Record<Need, string> = { food: 'HUNGRY!', fun: 'BORED...', clean: 'DIRTY!' };

/** Fixed places of the dirt specks (left %, bottom %): more appear as the home gets dirty. */
const DIRT = [
  [12, 8], [78, 6], [40, 10], [62, 4], [25, 5], [88, 12], [52, 7],
];

type Effect = 'feed' | 'play' | 'wash' | null;

class PetApp {
  private pet: Pet | null = null;
  private chosen: Species = 'fish';
  private confirmNew = false;
  private night = isNight(new Date());
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly box = h('div', { class: 'pp' });
  private readonly status = h('p', { class: 'w-status', role: 'status' });
  /** Parts updated by the tick without redrawing the habitat (the pet keeps moving). */
  private bars: Partial<Record<Need, HTMLElement>> = {};
  private bubble: HTMLElement | null = null;
  private petEl: HTMLElement | null = null;
  private moodEl: HTMLElement | null = null;
  private dirtEls: HTMLElement[] = [];
  private habitat: HTMLElement | null = null;

  constructor(root: HTMLElement, private readonly ctx: PluginContext) {
    root.replaceChildren(this.box);
    this.render();
  }

  async load(): Promise<void> {
    try {
      this.pet = readPet(await this.ctx.storage.get(KEY));
    } catch {
      this.setStatus('! OFFLINE: NOT SAVED');
    }
    this.render();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  destroy(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  /** Adopting a pet or saying goodbye: the whole view changes. */
  private save(pet: Pet | null): void {
    this.pet = pet;
    this.confirmNew = false;
    this.render();
    this.store();
  }

  /**
   * FEED, PLAY or CLEAN: only the needs and the effect are updated, the habitat is not drawn
   * again, so the pet goes on moving from where it is.
   */
  private care(next: Pet, effect: Exclude<Effect, null>): void {
    this.pet = next;
    this.refresh();
    this.playEffect(effect);
    this.store();
  }

  private store(): void {
    this.ctx.storage.set(KEY, this.pet as unknown as JsonValue).then(
      () => this.status.textContent === NOT_SAVED && this.setStatus(''),
      () => this.setStatus(NOT_SAVED),
    );
  }

  private setStatus(text: string): void {
    this.status.textContent = text;
  }

  /** Every few seconds: needs and mood on screen follow the time; day/night changes redraw. */
  private tick(): void {
    if (isNight(new Date()) !== this.night) {
      this.night = !this.night;
      this.render();
      return;
    }
    this.refresh();
  }

  // ---------- view ----------

  private render(): void {
    this.night = isNight(new Date());
    this.box.replaceChildren(...(this.pet ? this.petView() : this.chooseView()), this.status);
    this.refresh();
  }

  /**
   * Adds the effect of an action on top of the running scene: food falling, hearts or a
   * cleaning wave with sparkles, and a short animation of the pet (chomp or jump). Every
   * piece removes itself when its animation ends.
   */
  private playEffect(effect: Exclude<Effect, null>): void {
    const pet = this.petEl;
    const habitat = this.habitat;
    if (!pet || !habitat) return;
    // a new click replaces the effect still running
    habitat.querySelectorAll('.fx').forEach((el) => el.remove());
    const pieces =
      effect === 'feed'
        ? [1, 2, 3].map((i) => ({ parent: pet, el: h('span', { class: `fx food f${i}` }) }))
        : effect === 'play'
          ? [1, 2, 3].map((i) => ({ parent: pet, el: h('span', { class: `fx heart h${i}` }) }))
          : [
              { parent: habitat, el: h('span', { class: 'fx wash-wave' }) },
              ...[1, 2, 3, 4, 5].map((i) => ({ parent: habitat, el: h('span', { class: `fx sparkle s${i}` }) })),
            ];
    for (const { parent, el } of pieces) {
      el.addEventListener('animationend', () => el.remove(), { once: true });
      parent.append(el);
    }
    // chomp / jump: only the sprite, the pet keeps swimming or hopping around
    const sprite = pet.querySelector<HTMLElement>('.sprite');
    if (!sprite || effect === 'wash') return;
    const cls = effect === 'feed' ? 'chomp' : 'jump';
    sprite.classList.remove('chomp', 'jump');
    void sprite.offsetWidth; // restart the effect if it was already running
    sprite.classList.add(cls);
    const end = (e: AnimationEvent) => {
      if (e.animationName !== cls) return;
      sprite.classList.remove(cls);
      sprite.removeEventListener('animationend', end);
    };
    sprite.addEventListener('animationend', end);
  }

  /** Updates bars, mood, bubble and dirt from the current needs. */
  private refresh(): void {
    if (!this.pet) return;
    const p = current(this.pet);
    for (const need of NEEDS) {
      const bar = this.bars[need];
      if (!bar) continue;
      const on = Math.ceil(p[need] / 10);
      [...bar.children].forEach((seg, i) => seg.classList.toggle('on', i < on));
      bar.classList.toggle('low', p[need] < 30);
      bar.setAttribute('aria-valuenow', String(Math.round(p[need])));
    }
    const m = mood(p);
    this.petEl?.setAttribute('data-mood', m);
    if (this.moodEl) this.moodEl.textContent = m.toUpperCase();
    const need = needsNow(p)[0];
    if (this.bubble) {
      this.bubble.textContent = this.night ? 'Z z z' : need ? BUBBLE[need] : '';
      this.bubble.classList.toggle('show', this.night || !!need);
    }
    const specks = p.clean < 20 ? 7 : p.clean < 45 ? 4 : p.clean < 70 ? 2 : 0;
    this.dirtEls.forEach((d, i) => d.classList.toggle('show', i < specks));
    this.habitat?.style.setProperty('--murk', String((100 - p.clean) / 220));
  }

  private petView(): HTMLElement[] {
    const pet = this.pet!;
    const species = SPECIES[pet.species];
    const { w, h: rows } = artSize(pet.species);

    // habitat with its decorations, the dirt and the pet
    const decor = {
      fish: () => [
        h('span', { class: 'weed w1' }),
        h('span', { class: 'weed w2' }),
        h('span', { class: 'weed w3' }),
        ...[1, 2, 3, 4].map((i) => h('span', { class: `bubble b${i}` })),
        h('span', { class: 'ground' }),
      ],
      bunny: () => [
        h('span', { class: `sky-light ${this.night ? 'moon' : 'sun'}` }),
        h('span', { class: 'ground' }),
        ...[1, 2, 3, 4, 5].map((i) => h('span', { class: `flower f${i}` })),
      ],
      chick: () => [h('span', { class: 'fence' }), h('span', { class: 'ground' }), h('span', { class: 'nest' })],
    }[pet.species]();

    this.dirtEls = DIRT.map(([left, bottom]) => {
      const d = h('span', { class: 'dirt' });
      d.style.left = `${left}%`;
      d.style.bottom = `${bottom}%`;
      return d;
    });

    this.bubble = h('span', { class: 'bubble-text', 'aria-live': 'polite' });
    const sprite = h('span', { class: 'sprite' }, petSvg(pet.species));
    sprite.style.setProperty('--w', String(w));
    sprite.style.setProperty('--h', String(rows));
    this.petEl = h(
      'span',
      { class: `pet ${pet.species}${this.night ? ' asleep' : ''}`, role: 'img', 'aria-label': `${pet.name} the ${species.label.toLowerCase()}` },
      this.bubble,
      h('span', { class: 'mover' }, sprite),
    );
    this.habitat = h(
      'div',
      { class: `habitat ${pet.species}${this.night ? ' night' : ''}` },
      ...decor,
      ...this.dirtEls,
      this.petEl,
    );

    // needs
    this.bars = {};
    const needRows = NEEDS.map((need) => {
      const bar = h('span', { class: 'bar', role: 'meter', 'aria-label': NEED_LABEL[need], 'aria-valuemin': '0', 'aria-valuemax': '100' });
      for (let i = 0; i < 10; i++) bar.append(h('i'));
      this.bars[need] = bar;
      return h('div', { class: 'need' }, h('span', { class: 'w-label' }, NEED_LABEL[need]), bar);
    });
    this.moodEl = h('span', { class: 'mood' });

    return [
      h(
        'div',
        { class: 'top' },
        h('span', { class: 'name' }, pet.name),
        h('span', { class: 'w-jp' }, species.jp),
        h('span', { class: 'w-label age' }, `DAY ${ageDays(pet)}`),
        h(
          'button',
          {
            class: `w-btn new${this.confirmNew ? ' active' : ''}`,
            type: 'button',
            title: 'Say goodbye and adopt a new pet',
            onclick: () => {
              if (this.confirmNew) this.save(null);
              else {
                // only the button changes: the pet does not stop
                this.confirmNew = true;
                const button = this.box.querySelector<HTMLElement>('.top .new');
                button?.classList.add('active');
                if (button) button.textContent = 'SURE?';
              }
            },
          },
          this.confirmNew ? 'SURE?' : 'NEW',
        ),
      ),
      this.habitat,
      h('div', { class: 'needs' }, ...needRows, h('div', { class: 'need mood-row' }, h('span', { class: 'w-label' }, 'MOOD'), this.moodEl)),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'w-btn primary', type: 'button', onclick: () => this.care(feed(this.pet!), 'feed') }, 'FEED'),
        h('button', { class: 'w-btn primary', type: 'button', disabled: this.night, title: this.night ? 'Sleeping...' : '', onclick: () => this.care(play(this.pet!), 'play') }, 'PLAY'),
        h('button', { class: 'w-btn primary', type: 'button', onclick: () => this.care(wash(this.pet!), 'wash') }, 'CLEAN'),
      ),
    ];
  }

  /** First screen: choose the pet and its name. */
  private chooseView(): HTMLElement[] {
    this.bars = {};
    this.bubble = null;
    this.petEl = null;
    this.moodEl = null;
    this.dirtEls = [];
    this.habitat = null;
    const name = h('input', { class: 'w-input', type: 'text', maxLength: MAX_NAME, placeholder: SPECIES[this.chosen].defaultName, 'aria-label': 'Name' });
    const options = (Object.keys(SPECIES) as Species[]).map((species) => {
      const sprite = h('span', { class: 'sprite' }, petSvg(species));
      const { w, h: rows } = artSize(species);
      sprite.style.setProperty('--w', String(w));
      sprite.style.setProperty('--h', String(rows));
      return h(
        'button',
        {
          class: `choice${species === this.chosen ? ' selected' : ''}`,
          type: 'button',
          role: 'radio',
          'aria-checked': String(species === this.chosen),
          onclick: () => {
            this.chosen = species;
            this.render();
          },
        },
        h('span', { class: `mini habitat ${species}` }, h('span', { class: 'ground' }), sprite),
        h('span', { class: 'w-label' }, SPECIES[species].label),
        h('span', { class: 'w-jp' }, SPECIES[species].home),
      );
    });
    return [
      h('div', { class: 'choose-head' }, h('span', { class: 'w-label' }, 'ADOPT A PET'), h('span', { class: 'w-jp' }, 'ペットをえらぶ')),
      h('div', { class: 'choices', role: 'radiogroup', 'aria-label': 'Pet' }, ...options),
      h(
        'form',
        {
          class: 'adopt',
          onsubmit: (e: Event) => {
            e.preventDefault();
            this.save(adopt(this.chosen, name.value));
          },
        },
        name,
        h('button', { class: 'w-btn primary', type: 'submit' }, 'ADOPT'),
      ),
    ];
  }
}

let app: PetApp | undefined;

export default definePlugin({
  styles,
  async mount(root, ctx) {
    app = new PetApp(root, ctx);
    await app.load();
  },
  unmount() {
    app?.destroy();
    app = undefined;
  },
});
