/**
 * Avatars a user can pick. The id is saved in users.avatar; the image is in the
 * web app at apps/web/public/avatars/<id>.png.
 *
 * To add an avatar: put the image in apps/web/public/avatars/ and add a line here.
 */
export interface Avatar {
  readonly id: string;
  readonly name: string;
}

/** The first one is the default for new users (see users.avatar in the database). */
export const AVATARS: readonly Avatar[] = [
  { id: 'yoruko', name: 'YORUKO.EXE' }, // goth girl with the bat plush
  { id: 'natsumi', name: 'NATSUMI.EXE' }, // sailor uniform, peace sign
  { id: 'reika', name: 'REIKA.EXE' }, // cyborg with bubble gum
  { id: 'amane', name: 'AMANE.EXE' }, // angel with halo
];

export function isAvatarId(value: unknown): value is string {
  return typeof value === 'string' && AVATARS.some((avatar) => avatar.id === value);
}
