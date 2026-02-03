import { ModalView } from '@slack/bolt';
import { addBusinessDays, format } from 'date-fns';
import { TaskType } from '../../types';

/**
 * Get default due date based on task type
 */
function getDefaultDueDate(taskType?: TaskType): Date {
  const now = new Date();
  switch (taskType) {
    case TaskType.schedule_next_call:
      return addBusinessDays(now, 2);
    case TaskType.send_diligence_request:
      return addBusinessDays(now, 1);
    case TaskType.request_deck:
    case TaskType.request_dataroom:
      return addBusinessDays(now, 3);
    case TaskType.review_materials:
      return addBusinessDays(now, 2);
    case TaskType.reference_checks:
      return addBusinessDays(now, 5);
    case TaskType.customer_calls:
      return addBusinessDays(now, 7);
    case TaskType.internal_debrief:
      return addBusinessDays(now, 1);
    case TaskType.partner_sync:
      return addBusinessDays(now, 2);
    default:
      return addBusinessDays(now, 3);
  }
}

/**
 * Build the Add Task modal
 */
export function buildAddTaskModal(
  dealId: string,
  companyName: string,
  defaultAssigneeSlackId?: string,
  channelId?: string
): ModalView {
  const defaultDueDate = getDefaultDueDate();

  return {
    type: 'modal',
    callback_id: 'add_task_submit',
    private_metadata: JSON.stringify({ dealId, channelId }),
    title: {
      type: 'plain_text',
      text: 'Add Task',
      emoji: true,
    },
    submit: {
      type: 'plain_text',
      text: 'Create',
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
          text: `Add a task for *${companyName}*`,
        },
      },
      {
        type: 'input',
        block_id: 'task_type_block',
        element: {
          type: 'static_select',
          action_id: 'task_type_select',
          placeholder: {
            type: 'plain_text',
            text: 'Select task type',
            emoji: true,
          },
          options: [
            {
              text: {
                type: 'plain_text',
                text: 'Schedule Next Call',
                emoji: true,
              },
              value: TaskType.schedule_next_call,
            },
            {
              text: {
                type: 'plain_text',
                text: 'Send Diligence Request',
                emoji: true,
              },
              value: TaskType.send_diligence_request,
            },
            {
              text: { type: 'plain_text', text: 'Request Deck', emoji: true },
              value: TaskType.request_deck,
            },
            {
              text: { type: 'plain_text', text: 'Request Dataroom', emoji: true },
              value: TaskType.request_dataroom,
            },
            {
              text: { type: 'plain_text', text: 'Review Materials', emoji: true },
              value: TaskType.review_materials,
            },
            {
              text: { type: 'plain_text', text: 'Reference Checks', emoji: true },
              value: TaskType.reference_checks,
            },
            {
              text: { type: 'plain_text', text: 'Customer Calls', emoji: true },
              value: TaskType.customer_calls,
            },
            {
              text: { type: 'plain_text', text: 'Internal Debrief', emoji: true },
              value: TaskType.internal_debrief,
            },
            {
              text: { type: 'plain_text', text: 'Partner Sync', emoji: true },
              value: TaskType.partner_sync,
            },
            {
              text: {
                type: 'plain_text',
                text: 'Update Affinity Fields',
                emoji: true,
              },
              value: TaskType.update_affinity_fields,
            },
            {
              text: { type: 'plain_text', text: 'Other', emoji: true },
              value: TaskType.other,
            },
          ],
        },
        label: {
          type: 'plain_text',
          text: 'Task Type',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'title_block',
        element: {
          type: 'plain_text_input',
          action_id: 'title_input',
          placeholder: {
            type: 'plain_text',
            text: 'e.g., Schedule call with CEO for intro',
            emoji: true,
          },
        },
        label: {
          type: 'plain_text',
          text: 'Title',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'assignee_block',
        optional: true,
        element: {
          type: 'users_select',
          action_id: 'assignee_select',
          placeholder: {
            type: 'plain_text',
            text: 'Select assignee (defaults to deal owner)',
            emoji: true,
          },
          ...(defaultAssigneeSlackId
            ? { initial_user: defaultAssigneeSlackId }
            : {}),
        },
        label: {
          type: 'plain_text',
          text: 'Assignee',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'due_date_block',
        optional: true,
        element: {
          type: 'datepicker',
          action_id: 'due_date_input',
          placeholder: {
            type: 'plain_text',
            text: 'Select due date',
            emoji: true,
          },
          initial_date: format(defaultDueDate, 'yyyy-MM-dd'),
        },
        label: {
          type: 'plain_text',
          text: 'Due Date',
          emoji: true,
        },
      },
      {
        type: 'input',
        block_id: 'notes_block',
        optional: true,
        element: {
          type: 'plain_text_input',
          action_id: 'notes_input',
          multiline: true,
          placeholder: {
            type: 'plain_text',
            text: 'Additional notes or context',
            emoji: true,
          },
        },
        label: {
          type: 'plain_text',
          text: 'Notes',
          emoji: true,
        },
      },
    ],
  };
}
