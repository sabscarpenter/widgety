import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { AccountCreatedMail } from './account-created.mail.js';
import { AdminMailController } from './admin-mail.controller.js';
import { AdminUsersController } from './admin-users.controller.js';
import { AdminUsersService } from './admin-users.service.js';
import { LoginLockController } from './login-lock.controller.js';
import { KeycloakAdminService } from './keycloak-admin.service.js';

/** Admin panel: accounts management through Keycloak, with the credentials sent by email. */
@Module({
  imports: [UsersModule],
  controllers: [AdminUsersController, AdminMailController, LoginLockController],
  providers: [AdminUsersService, KeycloakAdminService, AccountCreatedMail],
})
export class AdminModule {}
