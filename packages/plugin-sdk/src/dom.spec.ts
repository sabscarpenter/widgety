import { h } from './dom';

describe('h', () => {
  it('builds elements with classes, properties, listeners and text children', () => {
    const onclick = vi.fn();
    const button = h('button', { class: 'w-btn', type: 'button', disabled: false, onclick }, 'SAVE', 1);
    expect(button.outerHTML).toBe('<button class="w-btn" type="button">SAVE1</button>');
    button.click();
    expect(onclick).toHaveBeenCalledOnce();
  });

  it('never parses text as HTML', () => {
    const p = h('p', {}, '<img src=x onerror=alert(1)>');
    expect(p.children).toHaveLength(0);
    expect(p.textContent).toBe('<img src=x onerror=alert(1)>');
  });

  it('sets non-string values as properties', () => {
    const input = h('input', { type: 'checkbox', checked: true, maxLength: 20 });
    expect(input.checked).toBe(true);
    expect(input.maxLength).toBe(20);
  });
});
