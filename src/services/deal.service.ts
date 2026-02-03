import { prisma } from '../lib/db';
import { logger } from '../lib/logger';
import {
  DealStage,
  DealStatus,
  BlockerReason,
  TaskType,
  TaskStatus,
  EventTypes,
  EventSource,
  DealWithRelations,
} from '../types';

export class DealService {
  /**
   * Get a deal by ID with all relations
   */
  async getDealById(dealId: string): Promise<DealWithRelations | null> {
    const deal = await prisma.deal.findUnique({
      where: { id: dealId },
      include: {
        organization: true,
        owner: true,
        dealTeam: {
          include: { user: true },
        },
        slackThread: true,
      },
    });

    return deal as DealWithRelations | null;
  }

  /**
   * Get a deal by Affinity org ID
   */
  async getDealByAffinityOrgId(
    affinityOrgId: string
  ): Promise<DealWithRelations | null> {
    const deal = await prisma.deal.findFirst({
      where: {
        organization: { affinityOrgId },
      },
      include: {
        organization: true,
        owner: true,
        dealTeam: {
          include: { user: true },
        },
        slackThread: true,
      },
    });

    return deal as DealWithRelations | null;
  }

  /**
   * Create or update a deal from Affinity data
   */
  async upsertDealFromAffinity(data: {
    affinityOrgId: string;
    name: string;
    description?: string;
    website?: string;
    hqLocation?: string;
    sectors?: string[];
    tags?: string[];
    source?: string;
    affinityUrl?: string;
    eventSource: EventSource;
    externalEventId?: string;
  }): Promise<{ deal: DealWithRelations; isNew: boolean }> {
    // Upsert organization
    const organization = await prisma.organization.upsert({
      where: { affinityOrgId: data.affinityOrgId },
      create: {
        affinityOrgId: data.affinityOrgId,
        name: data.name,
        description: data.description,
        website: data.website,
        hqLocation: data.hqLocation,
        sectors: data.sectors || [],
        tags: data.tags || [],
      },
      update: {
        name: data.name,
        description: data.description,
        website: data.website,
        hqLocation: data.hqLocation,
        sectors: data.sectors || [],
        tags: data.tags || [],
      },
    });

    // Check if deal exists
    const existingDeal = await prisma.deal.findUnique({
      where: { organizationId: organization.id },
    });

    const isNew = !existingDeal;

    // Upsert deal
    const deal = await prisma.deal.upsert({
      where: { organizationId: organization.id },
      create: {
        organizationId: organization.id,
        stage: DealStage.pre_pipeline,
        status: DealStatus.new,
        source: data.source,
        affinityUrl: data.affinityUrl,
      },
      update: {
        source: data.source || existingDeal?.source,
        affinityUrl: data.affinityUrl || existingDeal?.affinityUrl,
      },
      include: {
        organization: true,
        owner: true,
        dealTeam: {
          include: { user: true },
        },
        slackThread: true,
      },
    });

    // Create event if new deal
    if (isNew) {
      await this.createEvent({
        dealId: deal.id,
        eventType: EventTypes.ENTERED_PRE_PIPELINE,
        eventSource: data.eventSource,
        externalEventId: data.externalEventId,
        payload: {
          affinityOrgId: data.affinityOrgId,
          name: data.name,
        },
      });

      logger.info('New deal created from Affinity', {
        dealId: deal.id,
        affinityOrgId: data.affinityOrgId,
        name: data.name,
      });
    }

    return { deal: deal as DealWithRelations, isNew };
  }

  /**
   * Assign owner to a deal
   */
  async assignOwner(data: {
    dealId: string;
    ownerUserId: string;
    teamUserIds?: string[];
    status?: DealStatus;
    actorUserId?: string;
  }): Promise<DealWithRelations> {
    const previousDeal = await prisma.deal.findUnique({
      where: { id: data.dealId },
      select: { ownerUserId: true, status: true },
    });

    const deal = await prisma.deal.update({
      where: { id: data.dealId },
      data: {
        ownerUserId: data.ownerUserId,
        status: data.status || DealStatus.triaging,
        lastTouchAt: new Date(),
      },
      include: {
        organization: true,
        owner: true,
        dealTeam: {
          include: { user: true },
        },
        slackThread: true,
      },
    });

    // Update deal team if provided
    if (data.teamUserIds && data.teamUserIds.length > 0) {
      // Remove existing team members (except owner)
      await prisma.dealTeam.deleteMany({
        where: {
          dealId: data.dealId,
          role: 'team',
        },
      });

      // Add new team members
      await prisma.dealTeam.createMany({
        data: data.teamUserIds.map((userId) => ({
          dealId: data.dealId,
          userId,
          role: 'team',
        })),
        skipDuplicates: true,
      });
    }

    // Upsert owner in deal_team
    await prisma.dealTeam.upsert({
      where: {
        dealId_userId: {
          dealId: data.dealId,
          userId: data.ownerUserId,
        },
      },
      create: {
        dealId: data.dealId,
        userId: data.ownerUserId,
        role: 'owner',
      },
      update: {
        role: 'owner',
      },
    });

    // Create event
    await this.createEvent({
      dealId: data.dealId,
      eventType: EventTypes.OWNER_ASSIGNED,
      eventSource: 'slack',
      payload: {
        previousOwnerId: previousDeal?.ownerUserId,
        newOwnerId: data.ownerUserId,
        teamUserIds: data.teamUserIds,
        actorUserId: data.actorUserId,
      },
    });

    if (data.status && data.status !== previousDeal?.status) {
      await this.createEvent({
        dealId: data.dealId,
        eventType: EventTypes.STATUS_CHANGED,
        eventSource: 'slack',
        payload: {
          previousStatus: previousDeal?.status,
          newStatus: data.status,
          actorUserId: data.actorUserId,
        },
      });
    }

    logger.info('Owner assigned to deal', {
      dealId: data.dealId,
      ownerUserId: data.ownerUserId,
    });

    return deal as DealWithRelations;
  }

  /**
   * Set next step for a deal
   */
  async setNextStep(data: {
    dealId: string;
    nextStepText: string;
    dueAt: Date;
    blocker?: BlockerReason;
    blockerNotes?: string;
    actorUserId?: string;
  }): Promise<DealWithRelations> {
    const deal = await prisma.deal.update({
      where: { id: data.dealId },
      data: {
        nextStepText: data.nextStepText,
        nextStepDueAt: data.dueAt,
        blocker: data.blocker || null,
        blockerNotes: data.blockerNotes || null,
        status: data.blocker ? DealStatus.blocked : undefined,
        lastTouchAt: new Date(),
      },
      include: {
        organization: true,
        owner: true,
        dealTeam: {
          include: { user: true },
        },
        slackThread: true,
      },
    });

    await this.createEvent({
      dealId: data.dealId,
      eventType: EventTypes.NEXT_STEP_SET,
      eventSource: 'slack',
      payload: {
        nextStepText: data.nextStepText,
        dueAt: data.dueAt.toISOString(),
        blocker: data.blocker,
        actorUserId: data.actorUserId,
      },
    });

    logger.info('Next step set for deal', {
      dealId: data.dealId,
      nextStepText: data.nextStepText,
      dueAt: data.dueAt,
    });

    return deal as DealWithRelations;
  }

  /**
   * Update deal status
   */
  async updateStatus(data: {
    dealId: string;
    status: DealStatus;
    stage?: DealStage;
    blocker?: BlockerReason;
    blockerNotes?: string;
    actorUserId?: string;
  }): Promise<DealWithRelations> {
    const previousDeal = await prisma.deal.findUnique({
      where: { id: data.dealId },
      select: { stage: true, status: true, blocker: true },
    });

    const updateData: Record<string, unknown> = {
      status: data.status,
      lastTouchAt: new Date(),
    };

    if (data.stage) {
      updateData.stage = data.stage;
    }

    if (data.status === DealStatus.blocked) {
      updateData.blocker = data.blocker || BlockerReason.other;
      updateData.blockerNotes = data.blockerNotes;
    } else if (previousDeal?.blocker) {
      // Clear blocker if status is no longer blocked
      updateData.blocker = null;
      updateData.blockerNotes = null;
    }

    const deal = await prisma.deal.update({
      where: { id: data.dealId },
      data: updateData,
      include: {
        organization: true,
        owner: true,
        dealTeam: {
          include: { user: true },
        },
        slackThread: true,
      },
    });

    // Create status change event
    await this.createEvent({
      dealId: data.dealId,
      eventType: EventTypes.STATUS_CHANGED,
      eventSource: 'slack',
      payload: {
        previousStatus: previousDeal?.status,
        newStatus: data.status,
        actorUserId: data.actorUserId,
      },
    });

    // Create stage change event if applicable
    if (data.stage && data.stage !== previousDeal?.stage) {
      await this.createEvent({
        dealId: data.dealId,
        eventType: EventTypes.STAGE_CHANGED,
        eventSource: 'slack',
        payload: {
          previousStage: previousDeal?.stage,
          newStage: data.stage,
          actorUserId: data.actorUserId,
        },
      });
    }

    // Create blocker events if applicable
    if (data.status === DealStatus.blocked && !previousDeal?.blocker) {
      await this.createEvent({
        dealId: data.dealId,
        eventType: EventTypes.BLOCKER_SET,
        eventSource: 'slack',
        payload: {
          blockerReason: data.blocker,
          blockerNotes: data.blockerNotes,
          actorUserId: data.actorUserId,
        },
      });
    } else if (data.status !== DealStatus.blocked && previousDeal?.blocker) {
      await this.createEvent({
        dealId: data.dealId,
        eventType: EventTypes.BLOCKER_CLEARED,
        eventSource: 'slack',
        payload: {
          previousBlocker: previousDeal.blocker,
          actorUserId: data.actorUserId,
        },
      });
    }

    logger.info('Deal status updated', {
      dealId: data.dealId,
      status: data.status,
      stage: data.stage,
    });

    return deal as DealWithRelations;
  }

  /**
   * Toggle fast-moving status
   */
  async toggleFastMoving(
    dealId: string,
    actorUserId?: string
  ): Promise<DealWithRelations> {
    const currentDeal = await prisma.deal.findUnique({
      where: { id: dealId },
      select: { fastMoving: true },
    });

    const deal = await prisma.deal.update({
      where: { id: dealId },
      data: {
        fastMoving: !currentDeal?.fastMoving,
        status: !currentDeal?.fastMoving
          ? DealStatus.fast_moving
          : DealStatus.triaging,
        lastTouchAt: new Date(),
      },
      include: {
        organization: true,
        owner: true,
        dealTeam: {
          include: { user: true },
        },
        slackThread: true,
      },
    });

    await this.createEvent({
      dealId,
      eventType: EventTypes.FAST_MOVING_TOGGLED,
      eventSource: 'slack',
      payload: {
        previousValue: currentDeal?.fastMoving,
        newValue: deal.fastMoving,
        actorUserId,
      },
    });

    logger.info('Deal fast-moving toggled', {
      dealId,
      fastMoving: deal.fastMoving,
    });

    return deal as DealWithRelations;
  }

  /**
   * Archive or pass on a deal
   */
  async archiveDeal(data: {
    dealId: string;
    disposition: 'passed' | 'archived';
    reason?: string;
    reengagementTag?: string;
    actorUserId?: string;
  }): Promise<DealWithRelations> {
    const deal = await prisma.deal.update({
      where: { id: data.dealId },
      data: {
        stage: DealStage.archived,
        status:
          data.disposition === 'passed'
            ? DealStatus.passed
            : DealStatus.deprioritized,
        lastTouchAt: new Date(),
      },
      include: {
        organization: true,
        owner: true,
        dealTeam: {
          include: { user: true },
        },
        slackThread: true,
      },
    });

    // Add tag if provided
    if (data.reengagementTag) {
      await prisma.organization.update({
        where: { id: deal.organizationId },
        data: {
          tags: {
            push: data.reengagementTag,
          },
        },
      });
    }

    await this.createEvent({
      dealId: data.dealId,
      eventType:
        data.disposition === 'passed'
          ? EventTypes.DEAL_PASSED
          : EventTypes.DEAL_ARCHIVED,
      eventSource: 'slack',
      payload: {
        disposition: data.disposition,
        reason: data.reason,
        reengagementTag: data.reengagementTag,
        actorUserId: data.actorUserId,
      },
    });

    logger.info('Deal archived', {
      dealId: data.dealId,
      disposition: data.disposition,
    });

    return deal as DealWithRelations;
  }

  /**
   * Create a task for a deal
   */
  async createTask(data: {
    dealId: string;
    type: TaskType;
    title: string;
    assigneeUserId?: string;
    dueAt?: Date;
    notes?: string;
    createdByUserId?: string;
  }): Promise<{
    id: string;
    type: TaskType;
    title: string;
    status: TaskStatus;
    dueAt: Date | null;
  }> {
    const task = await prisma.dealTask.create({
      data: {
        dealId: data.dealId,
        type: data.type,
        title: data.title,
        assignedToUserId: data.assigneeUserId,
        dueAt: data.dueAt,
        notes: data.notes,
        createdByUserId: data.createdByUserId,
      },
    });

    await this.createEvent({
      dealId: data.dealId,
      eventType: EventTypes.TASK_CREATED,
      eventSource: 'slack',
      payload: {
        taskId: task.id,
        type: data.type,
        title: data.title,
        assigneeUserId: data.assigneeUserId,
        dueAt: data.dueAt?.toISOString(),
        createdByUserId: data.createdByUserId,
      },
    });

    logger.info('Task created', {
      dealId: data.dealId,
      taskId: task.id,
      type: data.type,
    });

    return task;
  }

  /**
   * Add a note to a deal
   */
  async addNote(data: {
    dealId: string;
    body: string;
    authorUserId?: string;
  }): Promise<{ id: string; body: string; createdAt: Date }> {
    const note = await prisma.dealNote.create({
      data: {
        dealId: data.dealId,
        body: data.body,
        authorUserId: data.authorUserId,
      },
    });

    await this.createEvent({
      dealId: data.dealId,
      eventType: EventTypes.NOTE_ADDED,
      eventSource: 'slack',
      payload: {
        noteId: note.id,
        authorUserId: data.authorUserId,
      },
    });

    return note;
  }

  /**
   * Get deals needing attention for SLA checks
   */
  async getDealsNeedingAttention(): Promise<{
    needsOwner: DealWithRelations[];
    needsNextStep: DealWithRelations[];
    overdue: DealWithRelations[];
    blockedTooLong: DealWithRelations[];
  }> {
    const now = new Date();
    const fourHoursAgo = new Date(now.getTime() - 4 * 60 * 60 * 1000);
    const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const [needsOwner, needsNextStep, overdue, blockedTooLong] =
      await Promise.all([
        // Deals without owner, created more than 4 hours ago
        prisma.deal.findMany({
          where: {
            stage: DealStage.pre_pipeline,
            ownerUserId: null,
            createdAt: { lt: fourHoursAgo },
          },
          include: {
            organization: true,
            owner: true,
            dealTeam: { include: { user: true } },
            slackThread: true,
          },
        }),

        // Deals without next step, created more than 24 hours ago
        prisma.deal.findMany({
          where: {
            stage: DealStage.pre_pipeline,
            OR: [{ nextStepText: null }, { nextStepDueAt: null }],
            createdAt: { lt: twentyFourHoursAgo },
            status: { notIn: [DealStatus.passed, DealStatus.deprioritized] },
          },
          include: {
            organization: true,
            owner: true,
            dealTeam: { include: { user: true } },
            slackThread: true,
          },
        }),

        // Deals with overdue next step
        prisma.deal.findMany({
          where: {
            stage: DealStage.pre_pipeline,
            nextStepDueAt: { lt: now },
            status: { notIn: [DealStatus.passed, DealStatus.deprioritized] },
          },
          include: {
            organization: true,
            owner: true,
            dealTeam: { include: { user: true } },
            slackThread: true,
          },
        }),

        // Deals blocked for more than 7 days
        prisma.deal.findMany({
          where: {
            stage: DealStage.pre_pipeline,
            status: DealStatus.blocked,
            updatedAt: { lt: sevenDaysAgo },
          },
          include: {
            organization: true,
            owner: true,
            dealTeam: { include: { user: true } },
            slackThread: true,
          },
        }),
      ]);

    return {
      needsOwner: needsOwner as DealWithRelations[],
      needsNextStep: needsNextStep as DealWithRelations[],
      overdue: overdue as DealWithRelations[],
      blockedTooLong: blockedTooLong as DealWithRelations[],
    };
  }

  /**
   * Get deals for weekly summary
   */
  async getDealsForSummary(periodStart: Date, periodEnd: Date) {
    const now = new Date();
    const twoDaysFromNow = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);

    const [
      newDeals,
      fastMoving,
      needsOwner,
      needsNextStep,
      dueSoon,
      blocked,
      stageChanges,
    ] = await Promise.all([
      // New in pre-pipeline during period
      prisma.deal.findMany({
        where: {
          stage: DealStage.pre_pipeline,
          createdAt: { gte: periodStart, lt: periodEnd },
        },
        include: {
          organization: {
            include: {
              organizationPeople: {
                include: { person: true },
                where: {
                  relationship: {
                    in: ['founder', 'ceo', 'cto', 'co-founder'],
                  },
                },
              },
            },
          },
          owner: true,
          dealTeam: { include: { user: true } },
          slackThread: true,
        },
      }),

      // Fast-moving deals
      prisma.deal.findMany({
        where: {
          stage: DealStage.pre_pipeline,
          fastMoving: true,
          status: { notIn: [DealStatus.passed, DealStatus.deprioritized] },
        },
        include: {
          organization: true,
          owner: true,
          dealTeam: { include: { user: true } },
          slackThread: true,
        },
      }),

      // Needs owner
      prisma.deal.findMany({
        where: {
          stage: DealStage.pre_pipeline,
          ownerUserId: null,
          status: { notIn: [DealStatus.passed, DealStatus.deprioritized] },
        },
        include: {
          organization: true,
          owner: true,
          dealTeam: { include: { user: true } },
          slackThread: true,
        },
      }),

      // Needs next step
      prisma.deal.findMany({
        where: {
          stage: DealStage.pre_pipeline,
          OR: [{ nextStepText: null }, { nextStepDueAt: null }],
          status: { notIn: [DealStatus.passed, DealStatus.deprioritized] },
        },
        include: {
          organization: true,
          owner: true,
          dealTeam: { include: { user: true } },
          slackThread: true,
        },
      }),

      // Due soon or overdue
      prisma.deal.findMany({
        where: {
          stage: DealStage.pre_pipeline,
          nextStepDueAt: { lte: twoDaysFromNow },
          status: { notIn: [DealStatus.passed, DealStatus.deprioritized] },
        },
        include: {
          organization: true,
          owner: true,
          dealTeam: { include: { user: true } },
          slackThread: true,
        },
      }),

      // Blocked
      prisma.deal.findMany({
        where: {
          stage: DealStage.pre_pipeline,
          OR: [{ status: DealStatus.blocked }, { blocker: { not: null } }],
        },
        include: {
          organization: true,
          owner: true,
          dealTeam: { include: { user: true } },
          slackThread: true,
        },
      }),

      // Stage changes during period (via events)
      prisma.dealEvent.findMany({
        where: {
          eventType: EventTypes.STAGE_CHANGED,
          occurredAt: { gte: periodStart, lt: periodEnd },
        },
        include: {
          deal: {
            include: {
              organization: true,
              owner: true,
              dealTeam: { include: { user: true } },
              slackThread: true,
            },
          },
        },
      }),
    ]);

    return {
      newDeals,
      fastMoving,
      needsOwner,
      needsNextStep,
      dueSoon,
      blocked,
      stageChanges: stageChanges.map((e) => ({
        deal: e.deal,
        previousStage: (e.payload as Record<string, unknown>)
          .previousStage as string,
        newStage: (e.payload as Record<string, unknown>).newStage as string,
      })),
    };
  }

  /**
   * Create a deal event (private helper)
   */
  private async createEvent(data: {
    dealId: string;
    eventType: string;
    eventSource: string;
    externalEventId?: string;
    payload?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await prisma.dealEvent.create({
        data: {
          dealId: data.dealId,
          eventType: data.eventType,
          eventSource: data.eventSource,
          externalEventId: data.externalEventId,
          payload: data.payload || {},
          occurredAt: new Date(),
        },
      });
    } catch (error) {
      // Handle duplicate event (idempotency)
      if ((error as { code?: string }).code === 'P2002') {
        logger.debug('Duplicate event ignored', {
          dealId: data.dealId,
          eventType: data.eventType,
          externalEventId: data.externalEventId,
        });
        return;
      }
      throw error;
    }
  }
}

export const dealService = new DealService();
