import { Module } from '@nestjs/common';
import { CatalogService } from './catalog.service.js';
import { InstallationsService } from './installations.service.js';
import { PluginDataService } from './plugin-data.service.js';
import { PluginsController } from './plugins.controller.js';

/** Plugin registry, installations/dashboard slots and plugin storage. */
@Module({
  controllers: [PluginsController],
  providers: [CatalogService, InstallationsService, PluginDataService],
})
export class PluginsModule {}
