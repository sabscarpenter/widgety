import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Put } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { CatalogService, type CatalogPlugin } from './catalog.service.js';
import { InstallationsService, type InstalledPlugin } from './installations.service.js';
import { checkPluginId, checkStorageKey } from './plugin-ids.js';
import { PluginDataService } from './plugin-data.service.js';
import { PluginNetService, type NetRequest, type NetResult } from './plugin-net.service.js';
import { RatingsService, type RatingSummary } from './ratings.service.js';

/**
 * Plugin endpoints. Everything under /me needs a login (global AuthGuard);
 * the catalog is public, so guests can browse the store (U1).
 */
@Controller()
export class PluginsController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly installations: InstallationsService,
    private readonly data: PluginDataService,
    private readonly net: PluginNetService,
    private readonly ratings: RatingsService,
  ) {}

  // ---------- Plugin Store ----------

  @Public()
  @Get('plugins')
  list(@CurrentUser() user?: AuthUser): Promise<CatalogPlugin[]> {
    return this.catalog.list(user);
  }

  // ---------- ratings (FR6) ----------

  /** Body: { "stars": 1-5 }. Only for an installed plugin; rating again changes the rating. */
  @Put('me/plugins/:pluginId/rating')
  rate(@CurrentUser() user: AuthUser, @Param('pluginId') pluginId: string, @Body() body: { stars?: unknown }): Promise<RatingSummary> {
    return this.ratings.rate(user, checkPluginId(pluginId), body?.stars);
  }

  @Delete('me/plugins/:pluginId/rating')
  unrate(@CurrentUser() user: AuthUser, @Param('pluginId') pluginId: string): Promise<RatingSummary> {
    return this.ratings.unrate(user, checkPluginId(pluginId));
  }

  // ---------- installed plugins and dashboard ----------

  @Get('me/plugins')
  installed(@CurrentUser() user: AuthUser): Promise<InstalledPlugin[]> {
    return this.installations.list(user);
  }

  @Post('me/plugins/:pluginId')
  install(@CurrentUser() user: AuthUser, @Param('pluginId') pluginId: string): Promise<InstalledPlugin[]> {
    return this.installations.install(user, checkPluginId(pluginId));
  }

  @Delete('me/plugins/:pluginId')
  uninstall(@CurrentUser() user: AuthUser, @Param('pluginId') pluginId: string): Promise<InstalledPlugin[]> {
    return this.installations.uninstall(user, checkPluginId(pluginId));
  }

  /** Body: { "pluginId": "timer" } to fill the slot, { "pluginId": null } to empty it. */
  @Put('me/dashboard/slots/:slot')
  setSlot(
    @CurrentUser() user: AuthUser,
    @Param('slot', ParseIntPipe) slot: number,
    @Body() body: { pluginId?: unknown },
  ): Promise<InstalledPlugin[]> {
    const pluginId = body?.pluginId ?? null;
    if (pluginId !== null && typeof pluginId !== 'string') {
      throw new BadRequestException('"pluginId" must be a string or null');
    }
    return this.installations.setSlot(user, slot, pluginId === null ? null : checkPluginId(pluginId));
  }

  // ---------- plugin storage (called by the core on behalf of a plugin) ----------

  @Get('me/plugins/:pluginId/data')
  async keys(@CurrentUser() user: AuthUser, @Param('pluginId') pluginId: string): Promise<{ keys: string[] }> {
    return { keys: await this.data.keys(user, checkPluginId(pluginId)) };
  }

  @Get('me/plugins/:pluginId/data/:key')
  async get(
    @CurrentUser() user: AuthUser,
    @Param('pluginId') pluginId: string,
    @Param('key') key: string,
  ): Promise<{ value: unknown }> {
    return { value: await this.data.get(user, checkPluginId(pluginId), checkStorageKey(key)) };
  }

  /** Body: { "value": <any JSON> } */
  @Put('me/plugins/:pluginId/data/:key')
  @HttpCode(204)
  set(
    @CurrentUser() user: AuthUser,
    @Param('pluginId') pluginId: string,
    @Param('key') key: string,
    @Body() body: { value?: unknown },
  ): Promise<void> {
    return this.data.set(user, checkPluginId(pluginId), checkStorageKey(key), body?.value);
  }

  // ---------- internet access (called by the core on behalf of a plugin) ----------

  /** Body: { "url": "https://...", "method": "GET" | "POST", "body"?: <JSON> } */
  @Post('me/plugins/:pluginId/net')
  @HttpCode(200)
  fetch(@CurrentUser() user: AuthUser, @Param('pluginId') pluginId: string, @Body() body: NetRequest): Promise<NetResult> {
    return this.net.fetch(user, checkPluginId(pluginId), body ?? {});
  }

  @Delete('me/plugins/:pluginId/data/:key')
  @HttpCode(204)
  delete(
    @CurrentUser() user: AuthUser,
    @Param('pluginId') pluginId: string,
    @Param('key') key: string,
  ): Promise<void> {
    return this.data.delete(user, checkPluginId(pluginId), checkStorageKey(key));
  }
}
