import { LogMailTransport, SmtpTransport, type MailTransport } from '@nestjs/mail';

/**
 * Where the emails go (only the credentials of the accounts created in the admin panel):
 * - "smtp":    a real mail server, e.g. Gmail: they reach the real inboxes;
 * - "mailpit": Mailpit, the fake inbox of development (http://localhost:8025): nothing leaves the PC;
 * - "log":     no SMTP_URL: they are only written in the API log.
 */
export type MailDelivery = 'smtp' | 'mailpit' | 'log';

type Env = Record<string, string | undefined>;

export function mailDelivery(env: Env = process.env): MailDelivery {
  const url = env['SMTP_URL'];
  if (!url) return 'log';
  try {
    const { hostname, port } = new URL(url);
    return hostname === 'mailpit' || port === '1025' ? 'mailpit' : 'smtp';
  } catch {
    return 'smtp';
  }
}

/**
 * The transport from the environment (see .env.example):
 * SMTP_URL (server), SMTP_USER and SMTP_PASSWORD (login, kept out of the URL so they need no
 * percent-encoding), SMTP_STARTTLS (required | opportunistic | never).
 */
export function mailTransport(env: Env = process.env): MailTransport {
  const url = env['SMTP_URL'];
  if (!url) return new LogMailTransport();
  const user = env['SMTP_USER'];
  const startTls = env['SMTP_STARTTLS'];
  return new SmtpTransport({
    url,
    auth: user ? { user, pass: appPassword(env['SMTP_PASSWORD'] ?? '') } : undefined,
    startTls: startTls === 'never' || startTls === 'opportunistic' ? startTls : 'required',
    timeouts: { connect: '10s', greeting: '10s', command: '20s' },
  });
}

/** Google shows its app passwords in groups ("abcd efgh ijkl mnop"): the spaces are not part of it. */
function appPassword(password: string): string {
  return /^[a-z]{4}( [a-z]{4}){3}$/i.test(password.trim()) ? password.replace(/\s+/g, '') : password;
}
