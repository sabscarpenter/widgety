import { Module } from '@nestjs/common';
import { RoadmapController } from './roadmap.controller.js';
import { RoadmapService } from './roadmap.service.js';

/** Roadmap of the future plugins: proposals, votes and their management. */
@Module({
  controllers: [RoadmapController],
  providers: [RoadmapService],
})
export class RoadmapModule {}
