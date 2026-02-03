import { ModalView } from '@slack/bolt';

/**
 * Build the Archive/Pass modal
 */
export function buildArchiveModal(
  dealId: string,
  companyName: string,
  channelId?: string
): ModalView {
  return {
    type: 'modal',
    callback_id: 'archive_submit',
    private_metadata: JSON.stringify({ dealId, channelId }),
    title: {
      type: 'plain_text',
      text: 'Archive / Pass',
      emoji: true,
    },
    submit: {
      type: 'plain_text',
      text: 'Confirm',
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
          text: `Archive or pass on *${companyName}*`,
        },
      },
      {
        type: 'input',
        block_id: 'disposition_block',
        element: {
          type: 'static_select',
          action_id: 'disposition_select',
          placeholder: {
            type: 'plain_text',
            text: 'Select disposition',
            emoji: true,
          },
          options: [
            {
              text: {
                type: 'plain_text',
                text: 'Pass - Not a fit',
                emoji: true,
              },
              value: 'passed',
            },
            {
              text: {
                type: 'plain_text',
                text: 'Archive - Maybe later',
                emoji: true,
              },
              value: 'archived',
            },
          ],
        },
        label: {
          type: 'plain_text',
          text: 'Disposition',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'reason_block',
        optional: true,
        element: {
          type: 'plain_text_input',
          action_id: 'reason_input',
          placeholder: {
            type: 'plain_text',
            text: 'Why are we passing/archiving?',
            emoji: true,
          },
        },
        label: {
          type: 'plain_text',
          text: 'Reason',
          emoji: true,
        },
        hint: {
          type: 'plain_text',
          text: 'Brief explanation for future reference',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'reengage_tag_block',
        optional: true,
        element: {
          type: 'plain_text_input',
          action_id: 'reengage_tag_input',
          placeholder: {
            type: 'plain_text',
            text: 'e.g., "check-back-q3-2025"',
            emoji: true,
          },
        },
        label: {
          type: 'plain_text',
          text: 'Re-engagement Tag',
          emoji: true,
        },
        hint: {
          type: 'plain_text',
          text: 'Optional tag for future re-engagement tracking',
          emoji: true,
        },
      },
    ],
  };
}
