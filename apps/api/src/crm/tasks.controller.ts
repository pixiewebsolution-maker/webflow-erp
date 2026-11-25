import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  createTaskSchema,
  listTasksQuerySchema,
  updateTaskSchema,
  type CreateTaskInput,
  type ListTasksQuery,
  type UpdateTaskInput,
} from '@wtflo/shared';
import { CurrentMembership, PaidFeature } from '../common/decorators.js';
import type { WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { TasksService } from './tasks.service.js';

@PaidFeature()
@UseGuards(WorkspaceGuard)
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  list(@CurrentMembership() m: WorkspaceMembership, @Query({ schema: listTasksQuerySchema }) q: ListTasksQuery) {
    return this.tasks.list(m, q);
  }

  @Post()
  create(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: createTaskSchema }) body: CreateTaskInput) {
    return this.tasks.create(m, body);
  }

  @Patch(':id')
  update(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: updateTaskSchema }) body: UpdateTaskInput,
  ) {
    return this.tasks.update(m, id, body);
  }

  @HttpCode(204)
  @Delete(':id')
  async remove(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    await this.tasks.remove(m, id);
  }
}
