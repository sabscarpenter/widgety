import { BadRequestException, NotFoundException } from '@nestjs/common';

/** Number of slots of the dashboard (the database allows slots 0-5). */
export const DASHBOARD_SLOTS = 6;

/** Same rules as the plugin contract (packages/plugin-sdk/src/protocol.ts) and the database. */
const PLUGIN_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const STORAGE_KEY = /^[A-Za-z0-9._:-]{1,100}$/;
export const MAX_VALUE_BYTES = 100 * 1024;

/** A malformed id cannot exist in the catalog: answer 404 without asking the database. */
export function checkPluginId(id: string): string {
  if (!PLUGIN_ID.test(id) || id.length > 64) throw new NotFoundException('Plugin not found');
  return id;
}

export function checkStorageKey(key: string): string {
  if (!STORAGE_KEY.test(key)) {
    throw new BadRequestException('Invalid key: use 1-100 letters, digits or . _ : -');
  }
  return key;
}

export function checkSlot(slot: number): number {
  if (!Number.isInteger(slot) || slot < 0 || slot >= DASHBOARD_SLOTS) {
    throw new BadRequestException(`Slot must be between 0 and ${DASHBOARD_SLOTS - 1}`);
  }
  return slot;
}
