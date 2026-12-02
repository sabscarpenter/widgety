type Child = Node | string | number | false | null | undefined;

type Props = {
  class?: string;
  text?: string;
  /** Event listeners: { onclick: () => ... } */
  [key: `on${string}`]: ((event: Event) => void) | undefined;
} & Record<string, unknown>;

/**
 * Tiny helper to build DOM elements without innerHTML (text is never parsed as HTML).
 *
 *   h('button', { class: 'w-btn', onclick: save }, 'SAVE')
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = String(value);
    else if (key === 'text') el.textContent = String(value);
    else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2), value as EventListener);
    } else if (key in el && typeof value !== 'string') {
      (el as unknown as Record<string, unknown>)[key] = value;
    } else {
      el.setAttribute(key, value === true ? '' : String(value));
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

/** Short random id for items saved by plugins (cards, tasks...). */
export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
