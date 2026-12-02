import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateManifest } from '../manifest';
import type { WidgetyPlugin } from '../plugin';
import { CONTRACT_VERSION } from '../protocol';
import { createMockContext } from './mock';

/**
 * Shared contract tests (AC5): every plugin runs them in its own test suite.
 * A plugin that does not pass them should not be enabled in the catalog.
 *
 *   describePluginContract({ plugin, manifest });
 */
export function describePluginContract({ plugin, manifest }: { plugin: WidgetyPlugin; manifest: unknown }): void {
  const name = (manifest as { id?: string } | null)?.id ?? 'plugin';

  describe(`${name} – plugin contract v${CONTRACT_VERSION}`, () => {
    let root: HTMLElement;

    const mount = async (ctx = createMockContext({ pluginId: name })) => {
      root = document.createElement('div');
      document.body.append(root);
      await plugin.mount(root, ctx);
      await ctx.flush();
      return ctx;
    };

    afterEach(() => {
      plugin.unmount?.();
      root?.remove();
      vi.useRealTimers();
    });

    it('has a valid plugin.json', () => {
      expect(validateManifest(manifest)).toEqual([]);
    });

    it('implements mount (and unmount, if present, is a function)', () => {
      expect(typeof plugin.mount).toBe('function');
      if (plugin.unmount !== undefined) expect(typeof plugin.unmount).toBe('function');
      if (plugin.styles !== undefined) expect(typeof plugin.styles).toBe('string');
    });

    it('draws something when there is no saved data', async () => {
      await mount();
      expect(root.childElementCount).toBeGreaterThan(0);
    });

    it('stays usable when the storage is not available', async () => {
      const ctx = createMockContext({ pluginId: name });
      ctx.failing = true;
      await expect(mount(ctx)).resolves.toBeDefined();
      expect(root.childElementCount).toBeGreaterThan(0);
    });

    it('stops all its timers on unmount', async () => {
      vi.useFakeTimers();
      await mount();
      plugin.unmount?.();
      expect(vi.getTimerCount()).toBe(0);
    });

    it('can be mounted again after unmount', async () => {
      await mount();
      plugin.unmount?.();
      root.remove();
      await mount();
      expect(root.childElementCount).toBeGreaterThan(0);
    });
  });
}
