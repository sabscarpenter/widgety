import { LogMailTransport, SmtpTransport } from '@nestjs/mail';
import { mailDelivery, mailTransport } from './mail.settings.js';

describe('mail settings', () => {
  it('tells where the emails go', () => {
    expect(mailDelivery({})).toBe('log');
    expect(mailDelivery({ SMTP_URL: 'smtp://mailpit:1025' })).toBe('mailpit');
    expect(mailDelivery({ SMTP_URL: 'smtp://localhost:1025' })).toBe('mailpit');
    expect(mailDelivery({ SMTP_URL: 'smtps://smtp.gmail.com:465' })).toBe('smtp');
  });

  it('uses SMTP only when a server is set', () => {
    expect(mailTransport({})).toBeInstanceOf(LogMailTransport);
    expect(
      mailTransport({ SMTP_URL: 'smtps://smtp.gmail.com:465', SMTP_USER: 'me@gmail.com', SMTP_PASSWORD: 'abcd efgh ijkl mnop' }),
    ).toBeInstanceOf(SmtpTransport);
  });
});
