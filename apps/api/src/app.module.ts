import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { DatabaseModule } from './database/database.module.js';
import { PluginsModule } from './plugins/plugins.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [DatabaseModule, UsersModule, AuthModule, PluginsModule],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
