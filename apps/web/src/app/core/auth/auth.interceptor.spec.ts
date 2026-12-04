import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { firstValueFrom } from 'rxjs';
import { APP_CONFIG } from '../config';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

const API = APP_CONFIG.apiUrl;

function setup() {
  const auth = { getToken: vi.fn(async () => 'token-1'), logout: vi.fn(async () => undefined) };
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(withInterceptors([authInterceptor])),
      provideHttpClientTesting(),
      { provide: AuthService, useValue: auth },
    ],
  });
  return { auth, http: TestBed.inject(HttpClient), backend: TestBed.inject(HttpTestingController) };
}

describe('authInterceptor', () => {
  it('sends the token to our API only', async () => {
    const { http, backend } = setup();
    const call = firstValueFrom(http.get(`${API}/me`));
    await Promise.resolve();
    const req = backend.expectOne(`${API}/me`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer token-1');
    req.flush({});
    await call;
  });

  it('logs out a user suspended by an admin', async () => {
    const { http, backend, auth } = setup();
    const call = firstValueFrom(http.get(`${API}/me/plugins`)).catch((e: unknown) => e);
    await Promise.resolve();
    backend.expectOne(`${API}/me/plugins`).flush({ message: 'Account suspended' }, { status: 403, statusText: 'Forbidden' });
    await call;
    expect(auth.logout).toHaveBeenCalled();
  });

  it('does not log out on other 403s (e.g. not an admin)', async () => {
    const { http, backend, auth } = setup();
    const call = firstValueFrom(http.get(`${API}/admin/users`)).catch((e: unknown) => e);
    await Promise.resolve();
    backend.expectOne(`${API}/admin/users`).flush({ message: 'Insufficient role' }, { status: 403, statusText: 'Forbidden' });
    await call;
    expect(auth.logout).not.toHaveBeenCalled();
  });
});
