import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Public, Roles } from '../auth/decorators.js';
import { checkPluginId } from '../plugins/plugin-ids.js';
import { RoadmapService, type Proposal } from './roadmap.service.js';

/** Ids are postgres integers: anything outside is simply not a proposal. */
class ProposalIdPipe {
  transform(id: number): number {
    if (id < 1 || id > 2_147_483_647) throw new NotFoundException('Proposal not found');
    return id;
  }
}

/**
 * Roadmap endpoints: everyone sees the proposals and the results (U1), logged users vote (FR7, one vote each),
 * only the admin manages the proposals (FR8).
 */
@Controller()
export class RoadmapController {
  constructor(private readonly roadmap: RoadmapService) {}

  @Public()
  @Get('roadmap')
  list(@CurrentUser() user?: AuthUser): Promise<Proposal[]> {
    return this.roadmap.list(user);
  }

  /** Each user has ONE vote: voting another proposal moves it. Answers with all the proposals. */
  @Post('roadmap/:id/vote')
  @HttpCode(200)
  vote(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe, ProposalIdPipe) id: number): Promise<Proposal[]> {
    return this.roadmap.vote(user, id);
  }

  @Delete('roadmap/:id/vote')
  unvote(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe, ProposalIdPipe) id: number): Promise<Proposal[]> {
    return this.roadmap.unvote(user, id);
  }

  // ---------- admin ----------

  /** Body: { "title": "...", "description": "..." } */
  @Roles('admin')
  @Post('admin/roadmap')
  create(@CurrentUser() user: AuthUser, @Body() body: { title?: unknown; description?: unknown }): Promise<Proposal> {
    return this.roadmap.create(body ?? {}, user);
  }

  /** Body: { "title": "...", "description": "..." } */
  @Roles('admin')
  @Patch('admin/roadmap/:id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseIntPipe, ProposalIdPipe) id: number,
    @Body() body: { title?: unknown; description?: unknown },
  ): Promise<Proposal> {
    return this.roadmap.update(id, body ?? {}, user);
  }

  /** Body: { "status": "open" | "closed" } */
  @Roles('admin')
  @Patch('admin/roadmap/:id/status')
  setStatus(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe, ProposalIdPipe) id: number, @Body() body: { status?: unknown }): Promise<Proposal> {
    return this.roadmap.setStatus(id, body?.status, user);
  }

  /** Body: { "pluginId": "habits" } — the plugin of the store that came out of the proposal. */
  @Roles('admin')
  @Post('admin/roadmap/:id/release')
  @HttpCode(200)
  release(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe, ProposalIdPipe) id: number, @Body() body: { pluginId?: unknown }): Promise<Proposal> {
    if (typeof body?.pluginId !== 'string') throw new BadRequestException('"pluginId" is required');
    return this.roadmap.release(id, checkPluginId(body.pluginId), user);
  }

  @Roles('admin')
  @Delete('admin/roadmap/:id')
  @HttpCode(204)
  remove(@Param('id', ParseIntPipe, ProposalIdPipe) id: number): Promise<void> {
    return this.roadmap.remove(id);
  }
}
