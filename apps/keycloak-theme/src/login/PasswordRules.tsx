/**
 * The password rules of the realm, the same as "passwordPolicy" in
 * infra/keycloak/widgety-realm.json: they light up while the password is typed.
 * Keycloak checks them anyway; this only shows them before the form is sent.
 * Letters and digits are counted as Keycloak counts them (any alphabet).
 */
const RULES: { id: string; label: string; ok: (password: string, username: string) => boolean }[] = [
    { id: "length", label: "8-64 CHARACTERS", ok: p => p.length >= 8 && p.length <= 64 },
    { id: "upper", label: "UPPERCASE", ok: p => /\p{Lu}/u.test(p) },
    { id: "lower", label: "LOWERCASE", ok: p => /\p{Ll}/u.test(p) },
    { id: "digit", label: "DIGIT", ok: p => /\p{Nd}/u.test(p) },
    { id: "symbol", label: "SYMBOL", ok: p => /[^\p{L}\p{Nd}]/u.test(p) },
    { id: "username", label: "NOT THE USERNAME", ok: (p, u) => !u.trim() || !p.toLowerCase().includes(u.trim().toLowerCase()) }
];

export function PasswordRules(props: { password: string; username: string; withHistory?: boolean }) {
    const { password, username, withHistory = false } = props;
    return (
        <ul className="wg-rules" aria-label="Password rules">
            {RULES.map(rule => (
                <li key={rule.id} className={password && rule.ok(password, username) ? "wg-rule-ok" : undefined}>
                    {rule.label}
                </li>
            ))}
            {/* passwordHistory(3): only Keycloak knows the old passwords, so it is a note, never lit */}
            {withHistory && <li className="wg-rule-note">NOT ONE OF THE LAST 3</li>}
        </ul>
    );
}
