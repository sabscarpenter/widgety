import { Injectable } from '@nestjs/common';
import { html, type Mailable, type MailContent } from '@nestjs/mail';

export interface AccountCreatedData {
  username: string;
  password: string;
  role: 'user' | 'admin';
  /** Username of the admin who created the account. */
  createdBy: string;
  loginUrl: string;
}

/**
 * Email sent to a new account created from the admin panel, with its credentials.
 * The password is TEMPORARY: Keycloak asks to change it at the first login, so this email
 * stops being a key to the account as soon as it is used.
 * Styles are inline (mail clients ignore <style>), with the Widgety colors.
 */
@Injectable()
export class AccountCreatedMail implements Mailable<AccountCreatedData> {
  render(d: AccountCreatedData): MailContent {
    const admin = d.role === 'admin';
    return {
      subject: admin ? 'Your Widgety admin account' : 'Your Widgety account',
      html: html`<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#050103;font-family:'Courier New',monospace;color:#ffd9de;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;border:3px solid #ff1f3d;background:#0a0205;">
      <tr>
        <td style="padding:10px 16px;background:#ff1f3d;color:#050103;font-weight:bold;letter-spacing:2px;">WIDGETY ・ ウィジェッティ</td>
      </tr>
      <tr>
        <td style="padding:24px 20px;font-size:15px;line-height:1.5;">
          <p style="margin:0 0 14px;">Hi <b>${d.username}</b>,</p>
          <p style="margin:0 0 18px;">
            <b>${d.createdBy}</b> created a Widgety ${admin ? 'ADMIN ' : ''}account for you.
            ${admin ? 'You can manage users and the roadmap from the Admin page.' : ''}
          </p>
          <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 18px;border:2px dashed #8a0f22;">
            <tr>
              <td style="padding:10px 14px;color:#ff1f3d;font-size:12px;">USERNAME</td>
              <td style="padding:10px 14px;font-size:17px;"><b>${d.username}</b></td>
            </tr>
            <tr>
              <td style="padding:10px 14px;color:#ff1f3d;font-size:12px;">PASSWORD</td>
              <td style="padding:10px 14px;font-size:17px;"><b>${d.password}</b></td>
            </tr>
          </table>
          <p style="margin:0 0 22px;color:#c27a85;">
            This password is temporary: at your first login you will choose a new one.
          </p>
          <a href="${d.loginUrl}" style="display:inline-block;padding:12px 22px;background:#ff1f3d;color:#050103;font-weight:bold;text-decoration:none;letter-spacing:1px;">LOG IN</a>
        </td>
      </tr>
      <tr>
        <td style="padding:12px 20px;border-top:2px dashed #8a0f22;font-size:12px;color:#c27a85;">
          Not expecting this email? You can ignore it.
        </td>
      </tr>
    </table>
  </body>
</html>`,
    };
  }
}
