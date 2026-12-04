import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UsersService } from '../users/users.service.js';
import type { AuthUser, Role } from './auth-user.js';
import { IS_PUBLIC_KEY, ROLES_KEY } from './decorators.js';
import { TokenVerifier } from './token-verifier.service.js';

interface AuthRequest {
  headers: { authorization?: string };
  user?: AuthUser;
}

/**
 * Guard globale: protegge TUTTI gli endpoint per impostazione predefinita (AC6).
 *
 * - `@Public()`      -> accessibile a tutti; l'utente viene riconosciuto se manda un token.
 * - nessun decoratore -> serve un token valido, altrimenti 401.
 * - `@Roles('admin')` -> serve anche il ruolo, altrimenti 403.
 *
 * Al primo accesso l'utente viene creato nella tabella "users" (just-in-time provisioning).
 * Gli utenti sospesi da un amministratore ricevono 403 su tutto ciò che richiede il login.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly verifier: TokenVerifier,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets) ?? false;
    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, targets) ?? [];

    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token = extractBearer(request.headers.authorization);

    if (!token) {
      if (isPublic) return true;
      throw new UnauthorizedException('Login required');
    }

    try {
      request.user = await this.verifier.verify(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    // Un utente sospeso dal pannello admin non può più fare niente, anche con un token ancora valido
    const { suspended } = await this.users.ensureExists(request.user);
    if (suspended) throw new ForbiddenException('Account suspended');

    if (roles.length > 0 && !roles.some((role) => request.user?.roles.includes(role))) {
      throw new ForbiddenException('Insufficient role');
    }
    return true;
  }
}

function extractBearer(header?: string): string | undefined {
  const [scheme, token] = header?.split(' ') ?? [];
  return scheme === 'Bearer' && token ? token : undefined;
}
