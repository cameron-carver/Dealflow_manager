import { ModalView } from '@slack/bolt';
import { DealStatus, DealStage, BlockerReason } from '../../types';

/**
 * Build the Update Status modal
 */
export function buildUpdateStatusModal(
  dealId: string,
  companyName: string,
  currentStatus?: DealStatus,
  currentStage?: DealStage,
  channelId?: string
): ModalView {
  const statusOptions = [
    { text: 'New', value: DealStatus.new },
    { text: 'Triaging', value: DealStatus.triaging },
    { text: 'Fast Moving', value: DealStatus.fast_moving },
    { text: 'Blocked', value: DealStatus.blocked },
    { text: 'Awaiting Response', value: DealStatus.awaiting_response },
    { text: 'Awaiting Materials', value: DealStatus.awaiting_materials },
    { text: 'References In Progress', value: DealStatus.references_in_progress },
    { text: 'Meeting Scheduled', value: DealStatus.meeting_scheduled },
    { text: 'Deprioritized', value: DealStatus.deprioritized },
    { text: 'Passed', value: DealStatus.passed },
  ];

  const stageOptions = [
    { text: 'Pre-Pipeline', value: DealStage.pre_pipeline },
    { text: 'Pipeline', value: DealStage.pipeline },
    { text: 'Partner Review', value: DealStage.partner_review },
    { text: 'Diligence', value: DealStage.diligence },
    { text: 'IC', value: DealStage.ic },
    { text: 'Term Sheet', value: DealStage.term_sheet },
    { text: 'Closed Won', value: DealStage.closed_won },
    { text: 'Closed Lost', value: DealStage.closed_lost },
    { text: 'Archived', value: DealStage.archived },
  ];

  const currentStatusOption = currentStatus
    ? statusOptions.find((o) => o.value === currentStatus)
    : statusOptions[0];

  return {
    type: 'modal',
    callback_id: 'update_status_submit',
    private_metadata: JSON.stringify({ dealId, currentStage, channelId }),
    title: {
      type: 'plain_text',
      text: 'Update Status',
      emoji: true,
    },
    submit: {
      type: 'plain_text',
      text: 'Update',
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
          text: `Update status for *${companyName}*`,
        },
      },
      {
        type: 'input',
        block_id: 'status_block',
        element: {
          type: 'static_select',
          action_id: 'status_select',
          placeholder: {
            type: 'plain_text',
            text: 'Select status',
            emoji: true,
          },
          initial_option: currentStatusOption
            ? {
                text: {
                  type: 'plain_text',
                  text: currentStatusOption.text,
                  emoji: true,
                },
                value: currentStatusOption.value,
              }
            : undefined,
          options: statusOptions.map((o) => ({
            text: { type: 'plain_text', text: o.text, emoji: true },
            value: o.value,
          })),
        },
        label: {
          type: 'plain_text',
          text: 'Status',
          emoji: true,
        },
      },
      {
        type: 'divider',
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: '*If blocked:*',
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
            text: 'Select blocker reason',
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
            text: 'Additional details',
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
        type: 'input',
        block_id: 'unblock_date_block',
        optional: true,
        element: {
          type: 'datepicker',
          action_id: 'unblock_date_input',
          placeholder: {
            type: 'plain_text',
            text: 'Target unblock date',
            emoji: true,
          },
        },
        label: {
          type: 'plain_text',
          text: 'Target Unblock Date',
          emoji: true,
        },
      },
      {
        type: 'divider',
      },
      {
        type: 'input',
        block_id: 'stage_change_block',
        optional: true,
        element: {
          type: 'checkboxes',
          action_id: 'stage_change_toggle',
          options: [
            {
              text: {
                type: 'plain_text',
                text: 'Also change stage',
                emoji: true,
              },
              value: 'change_stage',
            },
          ],
        },
        label: {
          type: 'plain_text',
          text: 'Stage Change',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'new_stage_block',
        optional: true,
        element: {
          type: 'static_select',
          action_id: 'new_stage_select',
          placeholder: {
            type: 'plain_text',
            text: 'Select new stage',
            emoji: true,
          },
          options: stageOptions.map((o) => ({
            text: { type: 'plain_text', text: o.text, emoji: true },
            value: o.value,
          })),
        },
        label: {
          type: 'plain_text',
          text: 'New Stage',
          emoji: true,
        },
      },
    ],
  };
}
