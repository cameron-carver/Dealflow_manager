import { ModalView } from '@slack/bolt';
import { addBusinessDays, format } from 'date-fns';
import { BlockerReason } from '../../types';

/**
 * Build the Set Next Step modal
 */
export function buildSetNextStepModal(
  dealId: string,
  companyName: string,
  currentNextStep?: string,
  currentDueDate?: Date,
  channelId?: string
): ModalView {
  const defaultDueDate = addBusinessDays(new Date(), 3);

  return {
    type: 'modal',
    callback_id: 'set_next_step_submit',
    private_metadata: JSON.stringify({ dealId, channelId }),
    title: {
      type: 'plain_text',
      text: 'Set Next Step',
      emoji: true,
    },
    submit: {
      type: 'plain_text',
      text: 'Save',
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
          text: `Set the next step for *${companyName}*`,
        },
      },
      {
        type: 'input',
        block_id: 'next_step_block',
        element: {
          type: 'plain_text_input',
          action_id: 'next_step_input',
          placeholder: {
            type: 'plain_text',
            text: 'e.g., Schedule intro call with founders',
            emoji: true,
          },
          initial_value: currentNextStep || '',
        },
        label: {
          type: 'plain_text',
          text: 'Next Step',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'due_date_block',
        element: {
          type: 'datepicker',
          action_id: 'due_date_input',
          placeholder: {
            type: 'plain_text',
            text: 'Select due date',
            emoji: true,
          },
          initial_date: currentDueDate
            ? format(currentDueDate, 'yyyy-MM-dd')
            : format(defaultDueDate, 'yyyy-MM-dd'),
        },
        label: {
          type: 'plain_text',
          text: 'Due Date',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'link_block',
        optional: true,
        element: {
          type: 'url_text_input',
          action_id: 'link_input',
          placeholder: {
            type: 'plain_text',
            text: 'https://...',
            emoji: true,
          },
        },
        label: {
          type: 'plain_text',
          text: 'Link (deck/dataroom)',
          emoji: true,
        },
      },
      {
        type: 'divider',
      },
      {
        type: 'input',
        block_id: 'blocker_toggle_block',
        optional: true,
        element: {
          type: 'checkboxes',
          action_id: 'blocker_toggle',
          options: [
            {
              text: {
                type: 'plain_text',
                text: 'This deal is blocked',
                emoji: true,
              },
              value: 'blocked',
            },
          ],
        },
        label: {
          type: 'plain_text',
          text: 'Blocker',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'blocker_reason_block',
        optional: true,
        element: {
          type: 'static_select',
          action_id: 'blocker_reason_select',
          placeholder: {
            type: 'plain_text',
            text: 'Select reason',
            emoji: true,
          },
          options: [
            {
              text: { type: 'plain_text', text: 'Waiting on times', emoji: true },
              value: BlockerReason.waiting_on_times,
            },
            {
              text: { type: 'plain_text', text: 'Waiting on deck', emoji: true },
              value: BlockerReason.waiting_on_deck,
            },
            {
              text: { type: 'plain_text', text: 'Waiting on dataroom', emoji: true },
              value: BlockerReason.waiting_on_dataroom,
            },
            {
              text: { type: 'plain_text', text: 'Waiting on data', emoji: true },
              value: BlockerReason.waiting_on_data,
            },
            {
              text: {
                type: 'plain_text',
                text: 'Waiting on internal owner',
                emoji: true,
              },
              value: BlockerReason.waiting_on_internal_owner,
            },
            {
              text: {
                type: 'plain_text',
                text: 'Waiting on partner time',
                emoji: true,
              },
              value: BlockerReason.waiting_on_partner_time,
            },
            {
              text: {
                type: 'plain_text',
                text: 'Waiting on references',
                emoji: true,
              },
              value: BlockerReason.waiting_on_references,
            },
            {
              text: { type: 'plain_text', text: 'Other', emoji: true },
              value: BlockerReason.other,
            },
          ],
        },
        label: {
          type: 'plain_text',
          text: 'Blocker Reason',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'blocker_notes_block',
        optional: true,
        element: {
          type: 'plain_text_input',
          action_id: 'blocker_notes_input',
          placeholder: {
            type: 'plain_text',
            text: 'Additional details about the blocker',
            emoji: true,
          },
        },
        label: {
          type: 'plain_text',
          text: 'Blocker Notes',
          emoji: true,
        },
      },
      {
        type: 'divider',
      },
      {
        type: 'input',
        block_id: 'create_task_block',
        optional: true,
        element: {
          type: 'checkboxes',
          action_id: 'create_task_toggle',
          options: [
            {
              text: {
                type: 'plain_text',
                text: 'Create task from this next step',
                emoji: true,
              },
              value: 'create_task',
            },
          ],
        },
        label: {
          type: 'plain_text',
          text: 'Task',
          emoji: true,
        },
      },
    ],
  };
}
