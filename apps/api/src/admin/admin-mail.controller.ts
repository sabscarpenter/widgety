import { Controller, Get } from '@nestjs/common';
import { Roles } from '../auth/decorators.js';
import { mailDelivery, type MailDelivery } from '../mail.settings.js';

/** Where the credentials of the new accounts are emailed: the admin panel tells it in the form. */
@Roles('admin')
@Controller('admin/mail')
export class AdminMailController {
  @Get()
  info(): { delivery: MailDelivery } {
    return { delivery: mailDelivery() };
  }
}
