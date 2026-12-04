import { PASSWORD_RULES, generatePassword, isStrongPassword } from './password-rules';

describe('password rules (same as the realm)', () => {
  it('asks 8-64 characters with uppercase, lowercase, digit and symbol, without the username', () => {
    expect(isStrongPassword('Unit-01!purple', 'shinji')).toBe(true);
    expect(isStrongPassword('Città-di-2026', 'rei')).toBe(true); // letters of any alphabet
    expect(isStrongPassword('Ab1!', 'rei')).toBe(false);
    expect(isStrongPassword('lower-case-1', 'rei')).toBe(false);
    expect(isStrongPassword('NoSymbol123', 'rei')).toBe(false);
    expect(isStrongPassword('My-Shinji-01', 'shinji')).toBe(false);
    const failed = PASSWORD_RULES.filter((r) => !r.ok('shinji', 'shinji')).map((r) => r.id);
    expect(failed).toEqual(['length', 'upper', 'digit', 'symbol', 'username']);
  });

  it('generates passwords that always follow them', () => {
    for (let i = 0; i < 200; i++) {
      const password = generatePassword();
      expect(password).toHaveLength(12);
      expect(isStrongPassword(password, '')).toBe(true);
    }
  });
});
