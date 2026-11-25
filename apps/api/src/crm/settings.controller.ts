import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import {
  createCustomFieldSchema,
  scoringRuleSchema,
  tagSchema,
  updateCustomFieldSchema,
  updateScoringRuleSchema,
  type CreateCustomFieldInput,
  type ScoringRuleInput,
  type TagInput,
  type UpdateCustomFieldInput,
  type UpdateScoringRuleInput,
} from '@wtflo/shared';
import { CurrentMembership, Roles } from '../common/decorators.js';
import type { WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { CrmSettingsService } from './settings.service.js';

@UseGuards(WorkspaceGuard)
@Controller('tags')
export class TagsController {
  constructor(private readonly settings: CrmSettingsService) {}

  @Get()
  list(@CurrentMembership() m: WorkspaceMembership) {
    return this.settings.listTags(m);
  }

  /** Anyone can create tags (agents tag leads as they work). */
  @Post()
  create(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: tagSchema }) body: TagInput) {
    return this.settings.createTag(m, body);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id')
  update(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: tagSchema.partial() }) body: Partial<TagInput>,
  ) {
    return this.settings.updateTag(m, id, body);
  }

  @Roles('OWNER', 'ADMIN')
  @HttpCode(204)
  @Delete(':id')
  async remove(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    await this.settings.deleteTag(m, id);
  }
}

@UseGuards(WorkspaceGuard)
@Controller('custom-fields')
export class CustomFieldsController {
  constructor(private readonly settings: CrmSettingsService) {}

  @Get()
  list(@CurrentMembership() m: WorkspaceMembership) {
    return this.settings.listFields(m);
  }

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: createCustomFieldSchema }) body: CreateCustomFieldInput) {
    return this.settings.createField(m, body);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id')
  update(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: updateCustomFieldSchema }) body: UpdateCustomFieldInput,
  ) {
    return this.settings.updateField(m, id, body);
  }

  @Roles('OWNER', 'ADMIN')
  @HttpCode(204)
  @Delete(':id')
  async remove(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    await this.settings.deleteField(m, id);
  }
}

@UseGuards(WorkspaceGuard)
@Controller('scoring-rules')
export class ScoringRulesController {
  constructor(private readonly settings: CrmSettingsService) {}

  @Get()
  list(@CurrentMembership() m: WorkspaceMembership) {
    return this.settings.listRules(m);
  }

  @Roles('OWNER', 'ADMIN')
  @Post()
  create(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: scoringRuleSchema }) body: ScoringRuleInput) {
    return this.settings.createRule(m, body);
  }

  @Roles('OWNER', 'ADMIN')
  @Patch(':id')
  update(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: updateScoringRuleSchema }) body: UpdateScoringRuleInput,
  ) {
    return this.settings.updateRule(m, id, body);
  }

  @Roles('OWNER', 'ADMIN')
  @HttpCode(204)
  @Delete(':id')
  async remove(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    await this.settings.deleteRule(m, id);
  }
}
