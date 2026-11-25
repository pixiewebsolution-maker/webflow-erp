import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '@wtflo/db';
import {
  DEFAULT_WEEKLY_HOURS,
  type AvailabilityResponse,
  type TimeInterval,
  type UpdateAvailabilityInput,
  type WeeklyHours,
} from '@wtflo/shared';
import { isAdminRole, type WorkspaceMembership } from '../common/request.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { HostAvailability } from './slots.js';

@Injectable()
export class AvailabilityService {
  constructor(private readonly prisma: PrismaService) {}

  /** Working hours of a member. Members without a saved schedule get Mon–Fri 9–5 in their timezone. */
  async get(workspaceId: string, userId: string): Promise<AvailabilityResponse> {
    const schedule = await this.prisma.tenant.availabilitySchedule.findFirst({
      where: { workspaceId, userId },
      include: { overrides: { orderBy: { date: 'asc' } } },
    });
    if (schedule) {
      return {
        userId,
        timezone: schedule.timezone,
        weeklyHours: schedule.weeklyHours as unknown as WeeklyHours,
        overrides: schedule.overrides.map((o) => ({ date: o.date, intervals: o.intervals as unknown as TimeInterval[] })),
      };
    }
    return { userId, timezone: await this.defaultTimezone(workspaceId, userId), weeklyHours: DEFAULT_WEEKLY_HOURS, overrides: [] };
  }

  async update(
    actor: WorkspaceMembership,
    userId: string,
    input: UpdateAvailabilityInput,
  ): Promise<AvailabilityResponse> {
    if (userId !== actor.userId && !isAdminRole(actor.role)) {
      throw new ForbiddenException("Only owners and admins can change someone else's hours");
    }
    const { workspaceId } = actor;
    const member = await this.prisma.membership.findUnique({ where: { workspaceId_userId: { workspaceId, userId } } });
    if (!member) throw new ForbiddenException('That person is not a member of this workspace');

    await this.prisma.tenant.$transaction(async (tx) => {
      const schedule = await tx.availabilitySchedule.upsert({
        where: { workspaceId_userId: { workspaceId, userId }, workspaceId },
        create: {
          workspaceId,
          userId,
          timezone: input.timezone,
          weeklyHours: input.weeklyHours as unknown as Prisma.InputJsonValue,
        },
        update: { timezone: input.timezone, weeklyHours: input.weeklyHours as unknown as Prisma.InputJsonValue },
      });
      await tx.dateOverride.deleteMany({ where: { workspaceId, scheduleId: schedule.id } });
      const unique = new Map((input.overrides ?? []).map((o) => [o.date, o.intervals]));
      if (unique.size) {
        await tx.dateOverride.createMany({
          data: [...unique].map(([date, intervals]) => ({
            workspaceId,
            scheduleId: schedule.id,
            date,
            intervals: intervals as unknown as Prisma.InputJsonValue,
          })),
        });
      }
    });
    return this.get(workspaceId, userId);
  }

  /** Hours of several hosts, ready for the slot engine (busy times are added by the caller). */
  async forHosts(workspaceId: string, userIds: string[]): Promise<Omit<HostAvailability, 'busy'>[]> {
    return Promise.all(
      userIds.map(async (userId) => {
        const a = await this.get(workspaceId, userId);
        return {
          userId,
          timezone: a.timezone,
          weeklyHours: a.weeklyHours,
          overrides: new Map(a.overrides.map((o) => [o.date, o.intervals])),
        };
      }),
    );
  }

  private async defaultTimezone(workspaceId: string, userId: string): Promise<string> {
    const [user, workspace] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } }),
      this.prisma.workspace.findUnique({ where: { id: workspaceId }, select: { timezone: true } }),
    ]);
    return user?.timezone && user.timezone !== 'UTC' ? user.timezone : (workspace?.timezone ?? 'UTC');
  }
}
