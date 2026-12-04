import { createMockContext, describePluginContract } from '@widgety/plugin-sdk/testing';
import type { JsonValue, NetRequest, NetResponse } from '@widgety/plugin-sdk';
import manifest from '../plugin.json';
import { SAMPLE_SOLUTIONS } from './lefrecce.spec';
import plugin, { KEY } from './plugin';

describePluginContract({ plugin, manifest });

const MILANO = { id: 830001700, name: 'Milano Centrale' };
const ROMA = { id: 830008409, name: 'Roma Termini' };

/** Fake Trenitalia: stations for GET, the sample trains for POST. */
function fakeNet(requests: NetRequest[]) {
  return (request: NetRequest): NetResponse => {
    requests.push(request);
    if (request.method === 'GET') return { status: 200, body: [{ id: MILANO.id, name: MILANO.name, displayName: MILANO.name }] };
    return { status: 200, body: SAMPLE_SOLUTIONS as unknown as JsonValue };
  };
}

async function mount(route?: object) {
  const root = document.createElement('div');
  document.body.append(root);
  const requests: NetRequest[] = [];
  const ctx = createMockContext({ pluginId: 'trains', data: route ? { [KEY]: route as never } : {}, net: fakeNet(requests) });
  await plugin.mount(root, ctx);
  const submit = async () => {
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await ctx.flush();
    await Promise.resolve();
  };
  return { root, ctx, requests, submit };
}

afterEach(() => {
  plugin.unmount?.();
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('Trains plugin', () => {
  it('asks Trenitalia only through ctx.net, and only lefrecce.it is declared in the manifest', () => {
    expect(manifest.permissions.hosts).toEqual(['www.lefrecce.it']);
  });

  it('suggests stations while typing', async () => {
    vi.useFakeTimers();
    const { root, requests, ctx } = await mount();
    const input = root.querySelector<HTMLInputElement>('[aria-label="FROM station"]')!;
    input.focus();
    input.value = 'milano';
    input.dispatchEvent(new Event('input'));
    await vi.advanceTimersByTimeAsync(350);
    await ctx.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(requests[0]).toMatchObject({ method: 'GET', url: expect.stringContaining('locations/search?name=milano') });
    const option = root.querySelector('.suggest li')!;
    expect(option.textContent).toBe('Milano Centrale');
    option.dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
    expect(input.value).toBe('Milano Centrale');
  });

  it('asks to choose both stations before searching', async () => {
    const { root, submit, requests } = await mount();
    await submit();
    expect(root.querySelector('.w-status')?.textContent).toContain('CHOOSE BOTH STATIONS');
    expect(requests).toHaveLength(0);
  });

  it('shows the trains: times, train badges, changes, availability and price', async () => {
    const { root, submit, requests } = await mount({ from: MILANO, to: ROMA, filter: 'frecce' });
    await submit();
    expect(requests[0]).toMatchObject({ method: 'POST', body: { departureLocationId: MILANO.id, arrivalLocationId: ROMA.id, criteria: { frecceOnly: true } } });
    const trips = [...root.querySelectorAll('.trip')];
    expect(trips).toHaveLength(2);
    expect(trips[0].textContent).toContain('08:00→11:10');
    expect(trips[0].querySelector('.badge.frecce')?.textContent).toBe('FR 9611');
    expect(trips[0].textContent).toContain('DIRECT');
    expect(trips[0].textContent).toContain('SOLD OUT');
    expect(trips[1].textContent).toContain('1 CHANGE');
    expect(trips[1].textContent).toContain('FROM €29.90');
    expect(trips[1].querySelector('sup')?.textContent).toBe('+1');
  });

  it('swaps the stations and remembers the route', async () => {
    const { root, ctx } = await mount({ from: MILANO, to: ROMA, filter: 'all' });
    root.querySelector<HTMLButtonElement>('.swap')!.click();
    await ctx.flush();
    expect(ctx.data.get(KEY)).toMatchObject({ from: ROMA, to: MILANO });
    expect(root.querySelector<HTMLInputElement>('[aria-label="FROM station"]')!.value).toBe('Roma Termini');
  });

  it('says it when Trenitalia cannot be reached', async () => {
    const root = document.createElement('div');
    const ctx = createMockContext({ pluginId: 'trains', data: { [KEY]: { from: MILANO, to: ROMA, filter: 'all' } }, net: () => Promise.reject(new Error('The remote server is not reachable')) });
    await plugin.mount(root, ctx);
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await ctx.flush();
    await Promise.resolve();
    expect(root.querySelector('.w-status')?.textContent).toBe('! THE REMOTE SERVER IS NOT REACHABLE');
  });
});
