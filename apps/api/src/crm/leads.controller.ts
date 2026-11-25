import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  bulkLeadsSchema,
  createLeadSchema,
  importLeadsSchema,
  LEAD_SOURCE_LABELS,
  leadDisplayName,
  listLeadsQuerySchema,
  moveLeadSchema,
  noteSchema,
  setLeadTagsSchema,
  updateLeadSchema,
  type BulkLeadsInput,
  type CreateLeadInput,
  type ImportLeadsInput,
  type ListLeadsQuery,
  type MoveLeadInput,
  type NoteInput,
  type SetLeadTagsInput,
  type UpdateLeadInput,
} from '@wtflo/shared';
import type { Response } from 'express';
import { CurrentMembership, PaidFeature, Roles } from '../common/decorators.js';
import { toCsv } from '../common/csv.js';
import type { WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { ImportsService } from './imports.service.js';
import { LeadsService } from './leads.service.js';

@UseGuards(WorkspaceGuard)
@Controller('leads')
export class LeadsController {
  constructor(
    private readonly leads: LeadsService,
    private readonly imports: ImportsService,
  ) {}

  // Static routes first, so they aren't captured by ":id".

  @Get()
  list(@CurrentMembership() m: WorkspaceMembership, @Query({ schema: listLeadsQuerySchema }) q: ListLeadsQuery) {
    return this.leads.list(m, q);
  }

  @Post()
  create(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: createLeadSchema }) body: CreateLeadInput) {
    return this.leads.create(m, body);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @PaidFeature()
  @Get('export')
  async export(
    @CurrentMembership() m: WorkspaceMembership,
    @Query({ schema: listLeadsQuerySchema }) q: ListLeadsQuery,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { leads, stages, pipelines, fields } = await this.leads.exportRows(m, q);
    const stageName = new Map(stages.map((s) => [s.id, s.name]));
    const pipelineName = new Map(pipelines.map((p) => [p.id, p.name]));
    const header = [
      'Name', 'First name', 'Last name', 'Email', 'Phone', 'Company', 'Pipeline', 'Stage', 'Owner',
      'Source', 'Score', 'Value', 'Tags', 'Created', 'Last activity',
      ...fields.map((f) => f.label),
    ];
    const rows = leads.map((l) => {
      const custom = (l.customFields ?? {}) as Record<string, unknown>;
      return [
        leadDisplayName(l), l.firstName, l.lastName, l.email, l.phone, l.company,
        pipelineName.get(l.pipelineId), stageName.get(l.stageId), l.owner?.name,
        LEAD_SOURCE_LABELS[l.source], l.score, l.value === null ? null : Number(l.value),
        l.tags.map((t) => t.tag.name).join(', '), l.createdAt, l.lastActivityAt,
        ...fields.map((f) => custom[f.key]),
      ];
    });
    const date = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="leads-${date}.csv"`);
    return toCsv(header, rows);
  }

  @HttpCode(200)
  @Post('bulk')
  bulk(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: bulkLeadsSchema }) body: BulkLeadsInput) {
    return this.leads.bulk(m, body);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('import')
  import(@CurrentMembership() m: WorkspaceMembership, @Body({ schema: importLeadsSchema }) body: ImportLeadsInput) {
    return this.imports.start(m, body);
  }

  @Get('imports/:importId')
  importStatus(@CurrentMembership() m: WorkspaceMembership, @Param('importId') importId: string) {
    return this.imports.get(m, importId);
  }

  // Single lead

  @Get(':id')
  get(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    return this.leads.get(m, id);
  }

  @Patch(':id')
  update(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: updateLeadSchema }) body: UpdateLeadInput,
  ) {
    return this.leads.update(m, id, body);
  }

  @Roles('OWNER', 'ADMIN')
  @HttpCode(204)
  @Delete(':id')
  async remove(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    await this.leads.remove(m, id);
  }

  @HttpCode(200)
  @Post(':id/move')
  move(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: moveLeadSchema }) body: MoveLeadInput,
  ) {
    return this.leads.move(m, id, body);
  }

  @Put(':id/tags')
  setTags(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: setLeadTagsSchema }) body: SetLeadTagsInput,
  ) {
    return this.leads.setTags(m, id, body.tagIds);
  }

  @PaidFeature()
  @Get(':id/activities')
  activities(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    return this.leads.activities(m, id);
  }

  @Post(':id/notes')
  addNote(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: noteSchema }) body: NoteInput,
  ) {
    return this.leads.addNote(m, id, body.body);
  }

  @Patch(':id/notes/:noteId')
  updateNote(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Param('noteId') noteId: string,
    @Body({ schema: noteSchema }) body: NoteInput,
  ) {
    return this.leads.updateNote(m, id, noteId, body.body);
  }

  @HttpCode(204)
  @Delete(':id/notes/:noteId')
  async deleteNote(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Param('noteId') noteId: string,
  ) {
    await this.leads.deleteNote(m, id, noteId);
  }
}
