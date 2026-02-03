import { App, BlockAction, ButtonAction, OverflowAction } from '@slack/bolt';
import { logger } from '../../lib/logger';
import { dealService } from '../../services/deal.service';
import { userService } from '../../services/user.service';
import {
  buildAssignOwnerModal,
  buildSetNextStepModal,
  buildUpdateStatusModal,
  buildAddTaskModal,
  buildArchiveModal,
  buildAddNoteModal,
} from '../modals';
import { buildDealCardBlocks, buildThreadReplyBlocks } from '../blocks/deal-card';
import { config } from '../../config';
import { enrichDealFromAffinity } from '../../integrations/affinity';
import { DealStage, DealStatus } from '../../types';

/**
 * Extract deal ID from action value
 */
function extractDealId(value: string): string {
  const match = value.match(/^(?:deal|note|founders|link|refresh|escalate|archive):(.+)$/);
  if (!match) throw new Error(`Invalid action value: ${value}`);
  return match[1];
}

/**
 * Register action handlers on the Slack app
 */
export function registerActionHandlers(app: App): void {
  // Assign Owner button
  app.action<BlockAction<ButtonAction>>('deal_assign_owner', async ({ ack, body, client }) => {
    await ack();

    try {
      const dealId = extractDealId(body.actions[0].value);
      const deal = await dealService.getDealById(dealId);
      if (!deal) {
        logger.error('Deal not found', { dealId });
        return;
      }

      await client.views.open({
        trigger_id: body.trigger_id,
        view: buildAssignOwnerModal(dealId, deal.organization.name),
      });
    } catch (error) {
      logger.error('Error opening assign owner modal', { error });
    }
  });

  // Set Next Step button
  app.action<BlockAction<ButtonAction>>('deal_set_next_step', async ({ ack, body, client }) => {
    await ack();

    try {
      const dealId = extractDealId(body.actions[0].value);
      const deal = await dealService.getDealById(dealId);
      if (!deal) {
        logger.error('Deal not found', { dealId });
        return;
      }

      await client.views.open({
        trigger_id: body.trigger_id,
        view: buildSetNextStepModal(
          dealId,
          deal.organization.name,
          deal.nextStepText || undefined,
          deal.nextStepDueAt || undefined
        ),
      });
    } catch (error) {
      logger.error('Error opening set next step modal', { error });
    }
  });

  // Update Status button
  app.action<BlockAction<ButtonAction>>('deal_update_status', async ({ ack, body, client }) => {
    await ack();

    try {
      const dealId = extractDealId(body.actions[0].value);
      const deal = await dealService.getDealById(dealId);
      if (!deal) {
        logger.error('Deal not found', { dealId });
        return;
      }

      await client.views.open({
        trigger_id: body.trigger_id,
        view: buildUpdateStatusModal(
          dealId,
          deal.organization.name,
          deal.status,
          deal.stage
        ),
      });
    } catch (error) {
      logger.error('Error opening update status modal', { error });
    }
  });

  // Add Task button
  app.action<BlockAction<ButtonAction>>('deal_add_task', async ({ ack, body, client }) => {
    await ack();

    try {
      const dealId = extractDealId(body.actions[0].value);
      const deal = await dealService.getDealById(dealId);
      if (!deal) {
        logger.error('Deal not found', { dealId });
        return;
      }

      await client.views.open({
        trigger_id: body.trigger_id,
        view: buildAddTaskModal(
          dealId,
          deal.organization.name,
          deal.owner?.slackUserId || undefined
        ),
      });
    } catch (error) {
      logger.error('Error opening add task modal', { error });
    }
  });

  // Toggle Fast Moving button
  app.action<BlockAction<ButtonAction>>('deal_toggle_fast', async ({ ack, body, client }) => {
    await ack();

    try {
      const dealId = extractDealId(body.actions[0].value);
      const userId = body.user.id;

      // Get or create user
      const userInfo = await client.users.info({ user: userId });
      const user = await userService.getOrCreateFromSlack({
        slackUserId: userId,
        email: userInfo.user?.profile?.email || `${userId}@slack.local`,
        fullName: userInfo.user?.real_name || userInfo.user?.name || 'Unknown',
      });

      const deal = await dealService.toggleFastMoving(dealId, user.id);

      // Update the deal card
      if (deal.slackThread) {
        await client.chat.update({
          channel: deal.slackThread.channelId,
          ts: deal.slackThread.rootMessageTs,
          blocks: buildDealCardBlocks(deal),
        });

        // Post thread reply
        await client.chat.postMessage({
          channel: deal.slackThread.channelId,
          thread_ts: deal.slackThread.threadTs,
          blocks: buildThreadReplyBlocks('fast_moving_toggled', {
            fastMoving: deal.fastMoving,
          }),
        });
      }
    } catch (error) {
      logger.error('Error toggling fast moving', { error });
    }
  });

  // Overflow menu
  app.action<BlockAction<OverflowAction>>('deal_overflow_menu', async ({ ack, body, client }) => {
    await ack();

    try {
      const selectedValue = body.actions[0].selected_option.value;
      const [action, dealId] = selectedValue.split(':');

      const deal = await dealService.getDealById(dealId);
      if (!deal) {
        logger.error('Deal not found', { dealId });
        return;
      }

      switch (action) {
        case 'note':
          await client.views.open({
            trigger_id: body.trigger_id,
            view: buildAddNoteModal(dealId, deal.organization.name),
          });
          break;

        case 'archive':
          await client.views.open({
            trigger_id: body.trigger_id,
            view: buildArchiveModal(dealId, deal.organization.name),
          });
          break;

        case 'refresh':
          // Refresh from Affinity
          try {
            await enrichDealFromAffinity(dealId);
            const refreshedDeal = await dealService.getDealById(dealId);
            if (refreshedDeal?.slackThread) {
              await client.chat.update({
                channel: refreshedDeal.slackThread.channelId,
                ts: refreshedDeal.slackThread.rootMessageTs,
                blocks: buildDealCardBlocks(refreshedDeal),
              });
              await client.chat.postMessage({
                channel: refreshedDeal.slackThread.channelId,
                thread_ts: refreshedDeal.slackThread.threadTs,
                text: '🔄 Deal refreshed from Affinity',
              });
            }
          } catch (error) {
            logger.error('Error refreshing from Affinity', { error });
          }
          break;

        case 'escalate':
          // Escalate to partner review
          const userId = body.user.id;
          const userInfo = await client.users.info({ user: userId });
          const user = await userService.getOrCreateFromSlack({
            slackUserId: userId,
            email: userInfo.user?.profile?.email || `${userId}@slack.local`,
            fullName: userInfo.user?.real_name || userInfo.user?.name || 'Unknown',
          });

          const escalatedDeal = await dealService.updateStatus({
            dealId,
            status: deal.status,
            stage: DealStage.partner_review,
            actorUserId: user.id,
          });

          if (escalatedDeal.slackThread) {
            await client.chat.update({
              channel: escalatedDeal.slackThread.channelId,
              ts: escalatedDeal.slackThread.rootMessageTs,
              blocks: buildDealCardBlocks(escalatedDeal),
            });
            await client.chat.postMessage({
              channel: escalatedDeal.slackThread.channelId,
              thread_ts: escalatedDeal.slackThread.threadTs,
              text: '📊 Deal escalated to Partner Review',
            });
          }
          break;

        case 'founders':
        case 'link':
          // TODO: Implement founders/link modals
          logger.info(`Action ${action} not yet implemented`);
          break;
      }
    } catch (error) {
      logger.error('Error handling overflow menu', { error });
    }
  });
}
