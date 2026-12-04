import { Module } from '@nestjs/common';
import { MailModule } from '@nestjs/mail';
import { AdminModule } from './admin/admin.module.js';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { DatabaseModule } from './database/database.module.js';
import { mailTransport } from './mail.settings.js';
import { PluginsModule } from './plugins/plugins.module.js';
import { RoadmapModule } from './roadmap/roadmap.module.js';
import { UsersModule } from './users/users.module.js';

/** Email: the transport comes from SMTP_URL & co. (see mail.settings.ts and .env.example). */
const mail = MailModule.forRootAsync({
  useFactory: () => ({
    transport: mailTransport(),
    from: process.env['MAIL_FROM'] ?? 'Widgety <no-reply@widgety.local>',
  }),
});

@Module({
  imports: [DatabaseModule, UsersModule, AuthModule, PluginsModule, RoadmapModule, AdminModule, mail],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
