import { App } from '@slack/bolt';
import { logger } from '../../lib/logger';
import { slackThreadService } from '../../services/slack-thread.service';
import { dealService } from '../../services/deal.service';
import { userService } from '../../services/user.service';
import {
  buildAssignOwnerModal,
  buildSetNextStepModal,
  buildAddTaskModal,
  buildArchiveModal,
} from '../modals';
import { buildDealCardBlocks } from '../blocks/deal-card';
import { enrichDealFromAffinity } from '../../integrations/affinity';

/**
 * Register slash command handlers
 */
export function registerCommandHandlers(app: App): void {
  // Main /dealflow command
  app.command('/dealflow', async ({ command, ack, respond, client }) => {
    await ack();

    const args = command.text.trim().split(/\s+/);
    const subcommand = args[0]?.toLowerCase() || 'help';

    // Check if command is in a thread
    const threadTs = command.thread_ts;
    const channelId = command.channel_id;

    try {
      switch (subcommand) {
        case 'help': {
          await respond({
            text: `*Dealflow Commands*
Available commands (run inside a deal thread):

• \`/dealflow help\` - Show this help message
• \`/dealflow refresh\` - Refresh deal data from Affinity
• \`/dealflow next\` - Set the next step for this deal
• \`/dealflow task\` - Add a task to this deal
• \`/dealflow owner\` - Assign an owner to this deal
• \`/dealflow archive\` - Archive or pass on this deal
• \`/dealflow status\` - Show current deal status

*Note:* Most commands must be run inside a deal thread.`,
            response_type: 'ephemeral',
          });
          break;
        }

        case 'refresh': {
          if (!threadTs) {
            await respond({
              text: 'This command must be run inside a deal thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const dealId = await slackThreadService.getDealIdFromThread(
            channelId,
            threadTs
          );
          if (!dealId) {
            await respond({
              text: 'Could not find a deal associated with this thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          await respond({
            text: '🔄 Refreshing deal from Affinity...',
            response_type: 'ephemeral',
          });

          try {
            await enrichDealFromAffinity(dealId);
            const deal = await dealService.getDealById(dealId);
            if (deal?.slackThread) {
              await client.chat.update({
                channel: deal.slackThread.channelId,
                ts: deal.slackThread.rootMessageTs,
                blocks: buildDealCardBlocks(deal),
              });
              await client.chat.postMessage({
                channel: deal.slackThread.channelId,
                thread_ts: deal.slackThread.threadTs,
                text: '🔄 Deal refreshed from Affinity',
              });
            }
          } catch (error) {
            await respond({
              text: `Error refreshing deal: ${error}`,
              response_type: 'ephemeral',
            });
          }
          break;
        }

        case 'next': {
          if (!threadTs) {
            await respond({
              text: 'This command must be run inside a deal thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const dealId = await slackThreadService.getDealIdFromThread(
            channelId,
            threadTs
          );
          if (!dealId) {
            await respond({
              text: 'Could not find a deal associated with this thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const deal = await dealService.getDealById(dealId);
          if (!deal) {
            await respond({
              text: 'Deal not found.',
              response_type: 'ephemeral',
            });
            return;
          }

          await client.views.open({
            trigger_id: command.trigger_id,
            view: buildSetNextStepModal(
              dealId,
              deal.organization.name,
              deal.nextStepText || undefined,
              deal.nextStepDueAt || undefined
            ),
          });
          break;
        }

        case 'task': {
          if (!threadTs) {
            await respond({
              text: 'This command must be run inside a deal thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const dealId = await slackThreadService.getDealIdFromThread(
            channelId,
            threadTs
          );
          if (!dealId) {
            await respond({
              text: 'Could not find a deal associated with this thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const deal = await dealService.getDealById(dealId);
          if (!deal) {
            await respond({
              text: 'Deal not found.',
              response_type: 'ephemeral',
            });
            return;
          }

          await client.views.open({
            trigger_id: command.trigger_id,
            view: buildAddTaskModal(
              dealId,
              deal.organization.name,
              deal.owner?.slackUserId || undefined
            ),
          });
          break;
        }

        case 'owner': {
          if (!threadTs) {
            await respond({
              text: 'This command must be run inside a deal thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const dealId = await slackThreadService.getDealIdFromThread(
            channelId,
            threadTs
          );
          if (!dealId) {
            await respond({
              text: 'Could not find a deal associated with this thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const deal = await dealService.getDealById(dealId);
          if (!deal) {
            await respond({
              text: 'Deal not found.',
              response_type: 'ephemeral',
            });
            return;
          }

          await client.views.open({
            trigger_id: command.trigger_id,
            view: buildAssignOwnerModal(dealId, deal.organization.name),
          });
          break;
        }

        case 'archive': {
          if (!threadTs) {
            await respond({
              text: 'This command must be run inside a deal thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const dealId = await slackThreadService.getDealIdFromThread(
            channelId,
            threadTs
          );
          if (!dealId) {
            await respond({
              text: 'Could not find a deal associated with this thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const deal = await dealService.getDealById(dealId);
          if (!deal) {
            await respond({
              text: 'Deal not found.',
              response_type: 'ephemeral',
            });
            return;
          }

          await client.views.open({
            trigger_id: command.trigger_id,
            view: buildArchiveModal(dealId, deal.organization.name),
          });
          break;
        }

        case 'status': {
          if (!threadTs) {
            await respond({
              text: 'This command must be run inside a deal thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const dealId = await slackThreadService.getDealIdFromThread(
            channelId,
            threadTs
          );
          if (!dealId) {
            await respond({
              text: 'Could not find a deal associated with this thread.',
              response_type: 'ephemeral',
            });
            return;
          }

          const deal = await dealService.getDealById(dealId);
          if (!deal) {
            await respond({
              text: 'Deal not found.',
              response_type: 'ephemeral',
            });
            return;
          }

          const statusText = `*${deal.organization.name}*
• *Stage:* ${deal.stage.replace(/_/g, ' ')}
• *Status:* ${deal.status.replace(/_/g, ' ')}
• *Owner:* ${deal.owner?.fullName || 'Unassigned'}
• *Fast-moving:* ${deal.fastMoving ? 'Yes' : 'No'}
• *Next step:* ${deal.nextStepText || 'Not set'}
• *Due:* ${deal.nextStepDueAt ? deal.nextStepDueAt.toLocaleDateString() : 'N/A'}
${deal.blocker ? `• *Blocker:* ${deal.blocker.replace(/_/g, ' ')}` : ''}`;

          await respond({
            text: statusText,
            response_type: 'ephemeral',
          });
          break;
        }

        default:
          await respond({
            text: `Unknown command: \`${subcommand}\`. Use \`/dealflow help\` for available commands.`,
            response_type: 'ephemeral',
          });
      }
    } catch (error) {
      logger.error('Error handling /dealflow command', { error, subcommand });
      await respond({
        text: `An error occurred: ${error}`,
        response_type: 'ephemeral',
      });
    }
  });
}
