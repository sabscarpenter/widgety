/**
 * The password rules of the realm: the same as "passwordPolicy" in
 * infra/keycloak/widgety-realm.json. Keycloak enforces them; here they light up while the
 * admin types a password, and GENERATE always follows them.
 * Letters and digits are counted as Keycloak counts them (any alphabet).
 */
export interface PasswordRule {
  readonly id: string;
  readonly label: string;
  readonly ok: (password: string, username: string) => boolean;
}

export const PASSWORD_RULES: readonly PasswordRule[] = [
  { id: 'length', label: '8-64 CHARACTERS', ok: (p) => p.length >= 8 && p.length <= 64 },
  { id: 'upper', label: 'UPPERCASE', ok: (p) => /\p{Lu}/u.test(p) },
  { id: 'lower', label: 'LOWERCASE', ok: (p) => /\p{Ll}/u.test(p) },
  { id: 'digit', label: 'DIGIT', ok: (p) => /\p{Nd}/u.test(p) },
  { id: 'symbol', label: 'SYMBOL', ok: (p) => /[^\p{L}\p{Nd}]/u.test(p) },
  { id: 'username', label: 'NOT THE USERNAME', ok: (p, u) => !u.trim() || !p.toLowerCase().includes(u.trim().toLowerCase()) },
];

export function isStrongPassword(password: string, username: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.ok(password, username));
}

// Characters that cannot be confused (no 0/O, 1/l/I) and symbols easy to type.
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnpqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!#%&*?@+=-';

/** A random password of 12 characters with at least one of each kind. */
export function generatePassword(): string {
  const all = UPPER + LOWER + DIGITS + SYMBOLS;
  const pick = (chars: string) => chars[randomBelow(chars.length)];
  const chars = [pick(UPPER), pick(LOWER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < 12) chars.push(pick(all));
  // shuffle (Fisher-Yates), so the kinds are not always in the same places
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomBelow(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/** A random integer in [0, n), from the browser's secure generator. */
function randomBelow(n: number): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] % n;
}
