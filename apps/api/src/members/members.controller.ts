import { Body, Controller, Delete, Get, HttpCode, Param, Patch, UseGuards } from '@nestjs/common';
import { updateMemberSchema, type UpdateMemberInput } from '@wtflo/shared';
import { CurrentMembership, Roles } from '../common/decorators.js';
import type { WorkspaceMembership } from '../common/request.js';
import { WorkspaceGuard } from '../workspaces/workspace.guard.js';
import { MembersService } from './members.service.js';

@UseGuards(WorkspaceGuard)
@Controller('members')
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  list(@CurrentMembership() m: WorkspaceMembership) {
    return this.members.list(m.workspaceId);
  }

  @Roles('OWNER', 'ADMIN')
  @HttpCode(204)
  @Patch(':id')
  async update(
    @CurrentMembership() m: WorkspaceMembership,
    @Param('id') id: string,
    @Body({ schema: updateMemberSchema }) body: UpdateMemberInput,
  ) {
    await this.members.updateRole(m, id, body);
  }

  @HttpCode(204)
  @Delete(':id')
  async remove(@CurrentMembership() m: WorkspaceMembership, @Param('id') id: string) {
    await this.members.remove(m, id);
  }
}
