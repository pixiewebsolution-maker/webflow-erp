import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  boardQuerySchema,
  createPipelineSchema,
  deleteStageSchema,
  reorderStagesSchema,
  stageInputSchema,
  updatePipelineSchema,
  updateStageSchema,
  type BoardQuery,
  type CreatePipelineInput,
  type DeleteStageInput,
  type ReorderStagesInput,
  type StageInput,
  type UpdatePipelineInput,
  type UpdateStageInput,
} from '@wtflo/shared';
import { CurrentMembership, Roles } from '../common/decorators.js';
import type { WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { LeadsService } from './leads.service.js';
import { PipelinesService } from './pipelines.service.js';

@UseGuards(WorkspaceGuard)
@Controller('pipelines')
export class PipelinesController {
  constructor(
    private readonly pipelines: PipelinesService,
    private readonly leads: LeadsService,
  ) {}

  @Get()
  list(@CurrentMembership() m: WorkspaceMembership) {
    return this.pipelines.list(m);
  }

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: createPipelineSchema }) body: CreatePipelineInput) {
    return this.pipelines.create(m, body);
  }

  @Get(':id/board')
  board(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Query({ schema: boardQuerySchema }) query: BoardQuery,
  ) {
    return this.leads.board(m, id, query);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id')
  update(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: updatePipelineSchema }) body: UpdatePipelineInput,
  ) {
    return this.pipelines.update(m, id, body);
  }

  @Roles('OWNER', 'ADMIN')
  @HttpCode(204)
  @Delete(':id')
  async remove(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    await this.pipelines.remove(m, id);
  }

  @Roles('OWNER', 'ADMIN')
  @Post(':id/stages')
  addStage(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: stageInputSchema }) body: StageInput,
  ) {
    return this.pipelines.addStage(m, id, body);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/stages/order')
  reorder(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: reorderStagesSchema }) body: ReorderStagesInput,
  ) {
    return this.pipelines.reorderStages(m, id, body.stageIds);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id/stages/:stageId')
  updateStage(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Param('stageId') stageId: string,
    @Body({ schema: updateStageSchema }) body: UpdateStageInput,
  ) {
    return this.pipelines.updateStage(m, id, stageId, body);
  }

  @Roles('OWNER', 'ADMIN')
  @HttpCode(204)
  @Delete(':id/stages/:stageId')
  async removeStage(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Param('stageId') stageId: string,
    @Body({ schema: deleteStageSchema }) body: DeleteStageInput,
  ) {
    await this.pipelines.removeStage(m, id, stageId, body ?? {});
  }
}
