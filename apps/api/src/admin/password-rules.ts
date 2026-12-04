/**
 * The password rules of the realm: the same as "passwordPolicy" in
 * infra/keycloak/widgety-realm.json (and in update-realm.sh). Keycloak enforces them anyway;
 * checking them here first gives the admin panel a clear message for each rule.
 * Letters and digits are counted as Keycloak counts them (any alphabet, e.g. "à" is lowercase).
 */
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 64;

/** The first rule the password breaks, or null if it is fine. */
export function passwordProblem(password: string, username: string): string | null {
  if (password.length < PASSWORD_MIN) return `Password: at least ${PASSWORD_MIN} characters`;
  if (password.length > PASSWORD_MAX) return `Password: at most ${PASSWORD_MAX} characters`;
  if (!/\p{Lu}/u.test(password)) return 'Password: add an uppercase letter';
  if (!/\p{Ll}/u.test(password)) return 'Password: add a lowercase letter';
  if (!/\p{Nd}/u.test(password)) return 'Password: add a digit';
  if (!/[^\p{L}\p{Nd}]/u.test(password)) return 'Password: add a symbol, e.g. ! ? # @';
  if (username && password.toLowerCase().includes(username.toLowerCase())) {
    return 'Password: it must not contain the username';
  }
  return null;
}
