import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@wtflo/db';
import type { CreateTaskInput, ListTasksQuery, TaskResponse, UpdateTaskInput } from '@wtflo/shared';
import { isAdminRole, type WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { logActivity } from './activity.js';
import { LeadIntakeService } from './lead-intake.service.js';
import { scopedLeadWhere } from './lead-scope.js';
import { taskInclude, toTask } from './serializers.js';

@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly intake: LeadIntakeService,
  ) {}

  async list(m: WorkspaceMembership, q: ListTasksQuery): Promise<TaskResponse[]> {
    const where: Prisma.TaskWhereInput = { workspaceId: m.workspaceId };
    if (q.leadId) {
      await this.assertLeadVisible(m, q.leadId);
      where.leadId = q.leadId;
    } else if (q.scope === 'mine' || (m.role === 'AGENT' && m.workspace.agentsSeeOwnLeadsOnly)) {
      where.assigneeId = m.userId;
    }
    where.completedAt = q.status === 'open' ? null : { not: null };

    const rows = await this.prisma.tenant.task.findMany({
      where,
      include: taskInclude,
      orderBy:
        q.status === 'open'
          ? [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }]
          : [{ completedAt: 'desc' }],
      take: q.status === 'open' ? 500 : 100,
    });
    return rows.map(toTask);
  }

  async create(m: WorkspaceMembership, input: CreateTaskInput): Promise<TaskResponse> {
    const { workspaceId } = m;
    if (input.leadId) await this.assertLeadVisible(m, input.leadId);
    const assigneeId = input.assigneeId === undefined ? m.userId : input.assigneeId;
    if (assigneeId) await this.intake.assertMember(workspaceId, assigneeId);

    const task = await this.prisma.tenant.$transaction(async (tx) => {
      const t = await tx.task.create({
        data: {
          workspaceId,
          title: input.title,
          dueAt: input.dueAt ? new Date(input.dueAt) : null,
          assigneeId,
          leadId: input.leadId ?? null,
          createdById: m.userId,
        },
        include: taskInclude,
      });
      if (t.leadId) {
        await logActivity(tx, {
          workspaceId,
          leadId: t.leadId,
          actorId: m.userId,
          type: 'TASK_CREATED',
          payload: { taskId: t.id, title: t.title, dueAt: t.dueAt?.toISOString() ?? null },
        });
      }
      return t;
    });
    return toTask(task);
  }

  async update(m: WorkspaceMembership, taskId: string, input: UpdateTaskInput): Promise<TaskResponse> {
    const { workspaceId } = m;
    const task = await this.find(m, taskId);
    if (input.assigneeId) await this.intake.assertMember(workspaceId, input.assigneeId);
    if (input.leadId) await this.assertLeadVisible(m, input.leadId);

    const completing = input.completed === true && !task.completedAt;
    const updated = await this.prisma.tenant.$transaction(async (tx) => {
      const t = await tx.task.update({
        where: { id: taskId, workspaceId },
        data: {
          title: input.title,
          dueAt: input.dueAt === undefined ? undefined : input.dueAt ? new Date(input.dueAt) : null,
          assigneeId: input.assigneeId,
          leadId: input.leadId,
          completedAt: input.completed === undefined ? undefined : input.completed ? (task.completedAt ?? new Date()) : null,
        },
        include: taskInclude,
      });
      if (completing && t.leadId) {
        await logActivity(tx, {
          workspaceId,
          leadId: t.leadId,
          actorId: m.userId,
          type: 'TASK_COMPLETED',
          payload: { taskId: t.id, title: t.title },
        });
      }
      return t;
    });
    return toTask(updated);
  }

  async remove(m: WorkspaceMembership, taskId: string): Promise<void> {
    const task = await this.find(m, taskId);
    const allowed = isAdminRole(m.role) || task.createdById === m.userId || task.assigneeId === m.userId;
    if (!allowed) throw new ForbiddenException('You can only delete tasks you created or are assigned');
    await this.prisma.tenant.task.delete({ where: { id: taskId, workspaceId: m.workspaceId } });
  }

  private async find(m: WorkspaceMembership, taskId: string) {
    const task = await this.prisma.tenant.task.findFirst({ where: { id: taskId, workspaceId: m.workspaceId } });
    if (!task) throw new NotFoundException('Task not found');
    if (m.role === 'AGENT' && m.workspace.agentsSeeOwnLeadsOnly && task.assigneeId !== m.userId && task.createdById !== m.userId) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }

  private async assertLeadVisible(m: WorkspaceMembership, leadId: string) {
    const lead = await this.prisma.tenant.lead.findFirst({ where: scopedLeadWhere(m, { id: leadId }), select: { id: true } });
    if (!lead) throw new NotFoundException('Lead not found');
  }
}
