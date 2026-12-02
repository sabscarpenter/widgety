import { validateManifest } from './manifest';
import { createMockContext } from './testing/mock';
import { isInitMessage, isPluginToCoreMessage, isStorageKey, jsonByteLength, MESSAGE_TAG } from './protocol';

describe('protocol guards', () => {
  it('accept only well-formed plugin messages', () => {
    expect(isPluginToCoreMessage({ kind: 'mounted' })).toBe(true);
    expect(isPluginToCoreMessage({ kind: 'error', message: 'x' })).toBe(true);
    expect(isPluginToCoreMessage({ kind: 'request', id: 1, method: 'storage.keys', params: {} })).toBe(true);
    expect(isPluginToCoreMessage({ kind: 'request', id: 1, method: 'users.list', params: {} })).toBe(false);
    expect(isPluginToCoreMessage({ kind: 'request', id: 'x', method: 'storage.keys', params: {} })).toBe(false);
    expect(isPluginToCoreMessage('mounted')).toBe(false);
    expect(isInitMessage({ tag: MESSAGE_TAG, type: 'init', context: { contractVersion: 1, pluginId: 'a' } })).toBe(true);
    expect(isInitMessage({ tag: 'other', type: 'init', context: { contractVersion: 1, pluginId: 'a' } })).toBe(false);
  });

  it('checks keys and JSON sizes', () => {
    expect(isStorageKey('deck:spanish_1')).toBe(true);
    expect(isStorageKey('a/b')).toBe(false);
    expect(isStorageKey('x'.repeat(101))).toBe(false);
    expect(jsonByteLength({ a: 'è' })).toBe(10);
    expect(jsonByteLength(undefined)).toBe(-1);
  });
});

describe('validateManifest', () => {
  const valid = {
    id: 'todo',
    name: 'To-do List',
    version: '1.0.0',
    description: 'Tasks',
    contractVersion: 1,
    entry: 'index.js',
    icon: 'icon.svg',
  };

  it('accepts a valid manifest', () => {
    expect(validateManifest(valid)).toEqual([]);
  });

  it('lists every problem', () => {
    const errors = validateManifest({ ...valid, id: 'To Do', version: '1', contractVersion: 2, entry: '../x.js' });
    expect(errors).toHaveLength(4);
  });
});

describe('createMockContext', () => {
  it('stores copies of the values and applies the same rules as the core', async () => {
    const ctx = createMockContext({ data: { a: [1] } });
    const value = (await ctx.storage.get<number[]>('a'))!;
    value.push(2);
    expect(ctx.data.get('a')).toEqual([1]);
    await ctx.storage.set('b', { ok: true });
    expect(await ctx.storage.keys()).toEqual(['a', 'b']);
    await expect(ctx.storage.set('bad key', 1)).rejects.toThrow();
    ctx.failing = true;
    await expect(ctx.storage.get('a')).rejects.toThrow('Storage not available');
  });
});
