import { CONTRACT_VERSION } from './protocol';

/**
 * plugin.json – how a plugin describes itself to the core (plugin registry).
 * Lives in the root folder of every plugin.
 */
export interface PluginManifest {
  /** Stable slug, also the id in the catalog: lowercase letters, digits and dashes. */
  id: string;
  name: string;
  /** Semantic version, e.g. "1.0.0". */
  version: string;
  description: string;
  /** Contract version the plugin was written for. */
  contractVersion: number;
  /** Bundle loaded by the core, relative to the plugin folder on the plugin server. */
  entry: string;
  /** Icon shown in the store and on the dashboard, relative to the plugin folder. */
  icon: string;
  /** Optional: what the plugin needs from the core, e.g. the hosts it can reach with ctx.net. */
  permissions?: { hosts?: string[] };
}

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const FILE = /^[A-Za-z0-9._-]+$/;

/** Problems found in a manifest; an empty list means it is valid. */
export function validateManifest(value: unknown): string[] {
  if (typeof value !== 'object' || value === null) return ['the manifest must be a JSON object'];
  const m = value as Record<string, unknown>;
  const errors: string[] = [];
  const text = (key: string, max: number) => {
    const v = m[key];
    if (typeof v !== 'string' || v.trim() === '' || v.length > max) {
      errors.push(`"${key}" must be a non-empty string of at most ${max} characters`);
    }
  };

  if (typeof m['id'] !== 'string' || !ID.test(m['id']) || m['id'].length > 64) {
    errors.push('"id" must be a slug like "my-plugin" (max 64 characters)');
  }
  text('name', 100);
  text('description', 500);
  if (typeof m['version'] !== 'string' || !SEMVER.test(m['version'])) {
    errors.push('"version" must look like "1.0.0"');
  }
  if (m['contractVersion'] !== CONTRACT_VERSION) {
    errors.push(`"contractVersion" must be ${CONTRACT_VERSION}`);
  }
  for (const key of ['entry', 'icon']) {
    if (typeof m[key] !== 'string' || !FILE.test(m[key])) {
      errors.push(`"${key}" must be a file name inside the plugin folder`);
    }
  }
  const permissions = m['permissions'];
  if (permissions !== undefined) {
    const hosts = (permissions as { hosts?: unknown } | null)?.hosts;
    const hostOk = (h: unknown) => typeof h === 'string' && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h);
    if (typeof permissions !== 'object' || permissions === null || (hosts !== undefined && (!Array.isArray(hosts) || !hosts.every(hostOk)))) {
      errors.push('"permissions.hosts" must be a list of host names, e.g. ["api.example.com"]');
    }
  }
  return errors;
}
