import { WebClient } from '@slack/web-api';
import { logger } from '../lib/logger';
import { config } from '../config';
import { dealService } from '../services/deal.service';
import { slackThreadService } from '../services/slack-thread.service';
import { buildSlaReminderBlocks } from '../slack/blocks/summary';
import { DealWithRelations } from '../types';

/**
 * Check and post SLA reminders
 */
export async function runSlaChecks(client: WebClient): Promise<void> {
  logger.info('Running SLA checks');

  try {
    const dealsNeedingAttention = await dealService.getDealsNeedingAttention();

    // Owner missing > 4 hours
    if (dealsNeedingAttention.needsOwner.length > 0) {
      await postSlaReminder(
        client,
        'needs_owner',
        dealsNeedingAttention.needsOwner
      );
    }

    // Next step missing > 24 hours
    if (dealsNeedingAttention.needsNextStep.length > 0) {
      await notifyDealOwners(
        client,
        'needs_next_step',
        dealsNeedingAttention.needsNextStep
      );
    }

    // Overdue next steps
    if (dealsNeedingAttention.overdue.length > 0) {
      await notifyDealOwners(client, 'overdue', dealsNeedingAttention.overdue);
    }

    // Blocked > 7 days
    if (dealsNeedingAttention.blockedTooLong.length > 0) {
      await notifyDealOwners(
        client,
        'blocked_too_long',
        dealsNeedingAttention.blockedTooLong
      );
    }

    logger.info('SLA checks completed', {
      needsOwner: dealsNeedingAttention.needsOwner.length,
      needsNextStep: dealsNeedingAttention.needsNextStep.length,
      overdue: dealsNeedingAttention.overdue.length,
      blockedTooLong: dealsNeedingAttention.blockedTooLong.length,
    });
  } catch (error) {
    logger.error('Error running SLA checks', { error });
    throw error;
  }
}

/**
 * Post SLA reminder to channel
 */
async function postSlaReminder(
  client: WebClient,
  type: 'needs_owner' | 'needs_next_step' | 'overdue' | 'blocked_too_long',
  deals: DealWithRelations[]
): Promise<void> {
  if (deals.length === 0) return;

  const blocks = buildSlaReminderBlocks(type, deals);

  await client.chat.postMessage({
    channel: config.slackDealflowChannelId,
    blocks,
    text: `SLA Alert: ${deals.length} deals need attention`,
  });

  logger.info('Posted SLA reminder to channel', {
    type,
    dealCount: deals.length,
  });
}

/**
 * Notify deal owners in their deal threads
 */
async function notifyDealOwners(
  client: WebClient,
  type: 'needs_next_step' | 'overdue' | 'blocked_too_long',
  deals: DealWithRelations[]
): Promise<void> {
  for (const deal of deals) {
    const thread = await slackThreadService.getThreadByDealId(deal.id);
    if (!thread) continue;

    let message: string;
    const ownerMention = deal.owner?.slackUserId
      ? `<@${deal.owner.slackUserId}>`
      : 'Owner';

    switch (type) {
      case 'needs_next_step':
        message = `⚠️ ${ownerMention}: This deal needs a next step set. Please update the deal card.`;
        break;
      case 'overdue':
        message = `⏰ ${ownerMention}: The next step for this deal is overdue. Please update or complete the action.`;
        break;
      case 'blocked_too_long':
        message = `🚫 ${ownerMention}: This deal has been blocked for more than 7 days. Please refresh the status or consider archiving.`;
        break;
    }

    try {
      await client.chat.postMessage({
        channel: thread.channelId,
        thread_ts: thread.threadTs,
        text: message,
      });

      logger.debug('Posted SLA reminder to thread', {
        dealId: deal.id,
        type,
      });
    } catch (error) {
      logger.error('Error posting SLA reminder to thread', {
        dealId: deal.id,
        error,
      });
    }
  }
}
