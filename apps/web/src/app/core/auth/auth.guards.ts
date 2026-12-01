import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

/**
 * Protezioni delle pagine lato client: nascondono le pagine a chi non può vederle.
 * La vera protezione dei dati è sul server (AuthGuard dell'API), queste servono
 * solo a non mostrare pagine inutili.
 */

/** Pagina riservata agli utenti loggati. */
export const loggedInGuard: CanActivateFn = () =>
  inject(AuthService).isLoggedIn() || inject(Router).parseUrl('/dashboard');

/** Pagina riservata agli amministratori. */
export const adminGuard: CanActivateFn = () =>
  inject(AuthService).isAdmin() || inject(Router).parseUrl('/dashboard');
