import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { from, switchMap } from 'rxjs';
import { APP_CONFIG } from '../config';
import { AuthService } from './auth.service';

/**
 * Allega il token di Keycloak ("Authorization: Bearer ...") a ogni chiamata verso la
 * nostra API. Le chiamate verso altri indirizzi non ricevono il token.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(APP_CONFIG.apiUrl)) return next(req);

  const auth = inject(AuthService);
  return from(auth.getToken()).pipe(
    switchMap((token) =>
      next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req),
    ),
  );
};
