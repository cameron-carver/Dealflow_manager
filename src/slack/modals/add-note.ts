import { ModalView } from '@slack/bolt';

/**
 * Build the Add Note modal
 */
export function buildAddNoteModal(
  dealId: string,
  companyName: string,
  channelId?: string
): ModalView {
  return {
    type: 'modal',
    callback_id: 'add_note_submit',
    private_metadata: JSON.stringify({ dealId, channelId }),
    title: {
      type: 'plain_text',
      text: 'Add Note',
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
          text: `Add a note for *${companyName}*`,
        },
      },
      {
        type: 'input',
        block_id: 'note_block',
        element: {
          type: 'plain_text_input',
          action_id: 'note_input',
          multiline: true,
          placeholder: {
            type: 'plain_text',
            text: 'Enter your note here...',
            emoji: true,
          },
        },
        label: {
          type: 'plain_text',
          text: 'Note',
          emoji: true,
        },
      },
    ],
  };
}
