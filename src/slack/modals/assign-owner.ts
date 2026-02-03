import { ModalView } from '@slack/bolt';
import { DealStatus } from '../../types';

/**
 * Build the Assign Owner modal
 */
export function buildAssignOwnerModal(
  dealId: string,
  companyName: string,
  channelId?: string
): ModalView {
  return {
    type: 'modal',
    callback_id: 'assign_owner_submit',
    private_metadata: JSON.stringify({ dealId, channelId }),
    title: {
      type: 'plain_text',
      text: 'Assign Owner',
      emoji: true,
    },
    submit: {
      type: 'plain_text',
      text: 'Assign',
      emoji: true,
    },
    close: {
      type: 'plain_text',
      text: 'Cancel',
      emoji: true,
    },
    blocks: [
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `Assign an owner for *${companyName}*`,
        },
      },
      {
        type: 'input',
        block_id: 'owner_block',
        element: {
          type: 'users_select',
          action_id: 'owner_select',
          placeholder: {
            type: 'plain_text',
            text: 'Select owner',
            emoji: true,
          },
        },
        label: {
          type: 'plain_text',
          text: 'Owner',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'team_block',
        optional: true,
        element: {
          type: 'multi_users_select',
          action_id: 'team_select',
          placeholder: {
            type: 'plain_text',
            text: 'Select team members',
            emoji: true,
          },
        },
        label: {
          type: 'plain_text',
          text: 'Team Members (optional)',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'status_block',
        optional: true,
        element: {
          type: 'static_select',
          action_id: 'status_select',
          placeholder: {
            type: 'plain_text',
            text: 'Select status',
            emoji: true,
          },
          initial_option: {
            text: { type: 'plain_text', text: 'Triaging', emoji: true },
            value: DealStatus.triaging,
          },
          options: [
            {
              text: { type: 'plain_text', text: 'New', emoji: true },
              value: DealStatus.new,
            },
            {
              text: { type: 'plain_text', text: 'Triaging', emoji: true },
              value: DealStatus.triaging,
            },
            {
              text: { type: 'plain_text', text: 'Fast Moving', emoji: true },
              value: DealStatus.fast_moving,
            },
            {
              text: { type: 'plain_text', text: 'Meeting Scheduled', emoji: true },
              value: DealStatus.meeting_scheduled,
            },
          ],
        },
        label: {
          type: 'plain_text',
          text: 'Set Status',
          emoji: true,
        },
      },
    ],
  };
}
