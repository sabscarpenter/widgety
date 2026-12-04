import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { JsonValue, NetRequest, NetResponse } from '@widgety/plugin-sdk/protocol';
import { firstValueFrom, type Observable } from 'rxjs';
import { APP_CONFIG } from '../../config';
import type { PluginStorageBackend } from './plugin-bridge';

/** Plugin storage on the API: /me/plugins/:pluginId/data/:key (the user comes from the token). */
@Injectable({ providedIn: 'root' })
export class PluginDataApi implements PluginStorageBackend {
  private readonly http = inject(HttpClient);

  private url(pluginId: string, key?: string): string {
    const base = `${APP_CONFIG.apiUrl}/me/plugins/${encodeURIComponent(pluginId)}/data`;
    return key === undefined ? base : `${base}/${encodeURIComponent(key)}`;
  }

  async keys(pluginId: string): Promise<string[]> {
    return (await call(this.http.get<{ keys: string[] }>(this.url(pluginId)))).keys;
  }

  async get(pluginId: string, key: string): Promise<JsonValue | null> {
    return (await call(this.http.get<{ value: JsonValue | null }>(this.url(pluginId, key)))).value;
  }

  async set(pluginId: string, key: string, value: JsonValue): Promise<void> {
    await call(this.http.put<void>(this.url(pluginId, key), { value }));
  }

  async delete(pluginId: string, key: string): Promise<void> {
    await call(this.http.delete<void>(this.url(pluginId, key)));
  }

  /** The API makes the request for the plugin, only towards its allowed hosts. */
  fetch(pluginId: string, request: NetRequest): Promise<NetResponse> {
    return call(this.http.post<NetResponse>(`${APP_CONFIG.apiUrl}/me/plugins/${encodeURIComponent(pluginId)}/net`, request));
  }
}

/** Turns HTTP errors into short messages for the plugin (it never sees the HTTP details). */
async function call<T>(request: Observable<T>): Promise<T> {
  try {
    return await firstValueFrom(request);
  } catch (error) {
    const status = error instanceof HttpErrorResponse ? error.status : -1;
    const message =
      status === 0 ? 'Server not reachable'
      : status === 401 ? 'Login required'
      : status === 403 ? 'Not allowed for this plugin'
      : status === 413 ? 'Value too big'
      : status === 429 ? 'Too many requests, wait a minute'
      : status === 502 ? 'The remote server is not reachable'
      : status === 504 ? 'The remote server is too slow'
      : 'Request failed';
    throw new Error(message);
  }
}
