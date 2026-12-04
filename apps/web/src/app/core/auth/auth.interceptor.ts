import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { APP_CONFIG } from '../config';
import { AuthService } from './auth.service';

/** Answer of the API to a user suspended by an administrator (see AuthGuard in the API). */
const SUSPENDED = 'Account suspended';

/**
 * Allega il token di Keycloak ("Authorization: Bearer ...") a ogni chiamata verso la
 * nostra API. Le chiamate verso altri indirizzi non ricevono il token.
 *
 * Se un amministratore sospende l'utente mentre usa l'app, l'API risponde 403
 * "Account suspended": l'utente viene disconnesso subito (e Keycloak non lo fa rientrare).
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(APP_CONFIG.apiUrl)) return next(req);

  const auth = inject(AuthService);
  return from(auth.getToken()).pipe(
    switchMap((token) =>
      next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req),
    ),
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 403 &&
        (error.error as { message?: unknown } | null)?.message === SUSPENDED
      ) {
        void auth.logout();
      }
      return throwError(() => error);
    }),
  );
};
