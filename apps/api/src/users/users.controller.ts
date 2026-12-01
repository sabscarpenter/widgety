import { Body, Controller, Get, Patch } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { AVATARS, type Avatar } from './avatars.js';
import { UsersService, type UserProfile } from './users.service.js';

@Controller()
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** Profilo dell'utente loggato. Richiede il login (nessun @Public). */
  @Get('me')
  me(@CurrentUser() user: AuthUser): Promise<UserProfile> {
    return this.users.getProfile(user);
  }

  /** Cambia l'avatar dell'utente loggato. Body: { "avatar": "<id>" } */
  @Patch('me/avatar')
  setAvatar(
    @CurrentUser() user: AuthUser,
    @Body() body: { avatar?: unknown },
  ): Promise<UserProfile> {
    return this.users.setAvatar(user, body?.avatar as string);
  }

  /** Avatar tra cui scegliere (pubblico: è solo un elenco di immagini). */
  @Public()
  @Get('avatars')
  avatars(): readonly Avatar[] {
    return AVATARS;
  }
}
