import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthUser, Role } from './auth-user.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const ROLES_KEY = 'roles';

/**
 * Endpoint accessibile anche ai guest (senza login), es. catalogo e roadmap.
 * Se la richiesta ha comunque un token valido, l'utente viene riconosciuto lo stesso.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Endpoint riservato a chi ha almeno uno dei ruoli indicati, es. `@Roles('admin')`. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Inietta l'utente autenticato nel metodo del controller: `me(@CurrentUser() user: AuthUser)`. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | undefined =>
    ctx.switchToHttp().getRequest<{ user?: AuthUser }>().user,
);
