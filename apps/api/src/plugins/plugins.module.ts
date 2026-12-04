import { Module } from '@nestjs/common';
import { CatalogService } from './catalog.service.js';
import { InstallationsService } from './installations.service.js';
import { PluginDataService } from './plugin-data.service.js';
import { PluginNetService } from './plugin-net.service.js';
import { RatingsService } from './ratings.service.js';
import { PluginsController } from './plugins.controller.js';

/** Plugin registry, ratings, installations/dashboard slots, plugin storage and internet access. */
@Module({
  controllers: [PluginsController],
  providers: [CatalogService, InstallationsService, PluginDataService, PluginNetService, RatingsService],
})
export class PluginsModule {}
