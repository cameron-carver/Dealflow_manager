import { WebClient } from '@slack/web-api';
import {
  startOfDay,
  endOfDay,
  subDays,
  setHours,
  setMinutes,
  format,
} from 'date-fns';
import { toZonedTime } from 'date-fns-tz';
import { logger } from '../lib/logger';
import { config } from '../config';
import { prisma } from '../lib/db';
import { dealService } from '../services/deal.service';
import { buildWeeklySummaryBlocks } from '../slack/blocks/summary';
import { SummaryCategories } from '../types';

export type SummaryRunType = 'monday' | 'friday' | 'manual';

/**
 * Generate and post weekly summary
 */
export async function generateAndPostSummary(
  client: WebClient,
  runType: SummaryRunType
): Promise<void> {
  logger.info('Starting summary generation', { runType });

  try {
    // Calculate period
    const now = new Date();
    const zonedNow = toZonedTime(now, config.timezone);

    let periodStart: Date;
    let periodEnd: Date = now;

    // Get last summary run to determine period start
    const lastRun = await prisma.summaryRun.findFirst({
      where: {
        runType: { in: ['monday', 'friday'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (lastRun) {
      periodStart = lastRun.periodEnd;
    } else {
      // Default to 3 days ago if no previous run
      periodStart = subDays(startOfDay(zonedNow), 3);
    }

    logger.info('Summary period', {
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
    });

    // Get deals for summary
    const summaryData = await dealService.getDealsForSummary(
      periodStart,
      periodEnd
    );

    // Build blocks
    const blocks = buildWeeklySummaryBlocks({
      runType,
      periodStart,
      periodEnd,
      newDeals: summaryData.newDeals as any,
      fastMoving: summaryData.fastMoving as any,
      needsOwner: summaryData.needsOwner as any,
      needsNextStep: summaryData.needsNextStep as any,
      dueSoon: summaryData.dueSoon as any,
      blocked: summaryData.blocked as any,
      stageChanges: summaryData.stageChanges as any,
    });

    // Post to Slack
    const result = await client.chat.postMessage({
      channel: config.slackSummaryChannelId,
      blocks,
      text: `Dealflow Summary — ${runType.charAt(0).toUpperCase() + runType.slice(1)} — ${format(periodEnd, 'MMMM d, yyyy')}`,
    });

    if (!result.ok) {
      throw new Error(`Failed to post summary: ${result.error}`);
    }

    // Create summary run record
    const summaryRun = await prisma.summaryRun.create({
      data: {
        runType,
        periodStart,
        periodEnd,
        postedToChannelId: config.slackSummaryChannelId,
        postedMessageTs: result.ts,
      },
    });

    // Create summary items for audit
    const categoryDeals = [
      { category: SummaryCategories.NEW, deals: summaryData.newDeals },
      { category: SummaryCategories.FAST_MOVING, deals: summaryData.fastMoving },
      { category: SummaryCategories.NEEDS_OWNER, deals: summaryData.needsOwner },
      {
        category: SummaryCategories.NEEDS_NEXT_STEP,
        deals: summaryData.needsNextStep,
      },
      { category: SummaryCategories.DUE_SOON, deals: summaryData.dueSoon },
      { category: SummaryCategories.BLOCKED, deals: summaryData.blocked },
    ];

    for (const { category, deals } of categoryDeals) {
      for (const deal of deals) {
        await prisma.summaryItem.create({
          data: {
            summaryRunId: summaryRun.id,
            dealId: deal.id,
            category,
            snapshot: {
              name: deal.organization.name,
              status: deal.status,
              stage: deal.stage,
              owner: deal.owner?.fullName || null,
              nextStep: deal.nextStepText,
              nextStepDue: deal.nextStepDueAt?.toISOString() || null,
              blocker: deal.blocker,
            },
          },
        });
      }
    }

    // Also record stage changes
    for (const sc of summaryData.stageChanges) {
      await prisma.summaryItem.create({
        data: {
          summaryRunId: summaryRun.id,
          dealId: sc.deal.id,
          category: SummaryCategories.STAGE_CHANGE,
          snapshot: {
            name: sc.deal.organization.name,
            previousStage: sc.previousStage,
            newStage: sc.newStage,
          },
        },
      });
    }

    logger.info('Summary generated and posted', {
      runType,
      summaryRunId: summaryRun.id,
      messageTs: result.ts,
      counts: {
        new: summaryData.newDeals.length,
        fastMoving: summaryData.fastMoving.length,
        needsOwner: summaryData.needsOwner.length,
        needsNextStep: summaryData.needsNextStep.length,
        dueSoon: summaryData.dueSoon.length,
        blocked: summaryData.blocked.length,
        stageChanges: summaryData.stageChanges.length,
      },
    });
  } catch (error) {
    logger.error('Error generating summary', { runType, error });
    throw error;
  }
}

/**
 * Get summary counts for a period (for API/debugging)
 */
export async function getSummaryCounts(periodStart: Date, periodEnd: Date) {
  const data = await dealService.getDealsForSummary(periodStart, periodEnd);
  return {
    new: data.newDeals.length,
    fastMoving: data.fastMoving.length,
    needsOwner: data.needsOwner.length,
    needsNextStep: data.needsNextStep.length,
    dueSoon: data.dueSoon.length,
    blocked: data.blocked.length,
    stageChanges: data.stageChanges.length,
  };
}
