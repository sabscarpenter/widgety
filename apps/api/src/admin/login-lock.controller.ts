import { Controller, Get, Query } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { AdminUsersService } from './admin-users.service.js';

/**
 * Asked by the Keycloak login page (theme apps/keycloak-theme) after a failed login:
 * if the account is locked by too many wrong passwords, the page says so and until when.
 */
@Public()
@Controller('login-lock')
export class LoginLockController {
  constructor(private readonly accounts: AdminUsersService) {}

  @Get()
  async lock(@Query('username') username: unknown): Promise<{ lockedUntil: string | null }> {
    return { lockedUntil: await this.accounts.loginLockOf(username) };
  }
}
