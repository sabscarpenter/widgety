import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Roles } from '../auth/decorators.js';
import { AdminUsersService, type AdminUser, type CreatedAccount, type NewAccount } from './admin-users.service.js';

/** Accounts management of the admin panel: every endpoint needs the admin role (AC6). */
@Roles('admin')
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly accounts: AdminUsersService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<AdminUser[]> {
    return this.accounts.list(user);
  }

  /**
   * Body: { username, email, password, role: "user" | "admin" }. The credentials go to the
   * email, which is not saved; the password must follow the rules of the realm.
   */
  @Post()
  create(@CurrentUser() user: AuthUser, @Body() body: NewAccount): Promise<CreatedAccount> {
    return this.accounts.create(user, body ?? {});
  }

  /** Body: { "suspended": true | false } */
  @Patch(':id')
  setSuspended(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() body: { suspended?: unknown }): Promise<AdminUser> {
    return this.accounts.setSuspended(user, id, body?.suspended);
  }

  /** Unlocks an account locked by too many wrong passwords. */
  @Delete(':id/lock')
  unlock(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<AdminUser> {
    return this.accounts.unlock(user, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    return this.accounts.remove(user, id);
  }
}
