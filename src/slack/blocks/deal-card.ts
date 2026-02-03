import { KnownBlock, Button, Overflow } from '@slack/bolt';
import { format } from 'date-fns';
import { DealWithRelations, FounderInfo, DealStatus } from '../../types';

/**
 * Format a date for display
 */
function formatDate(date: Date | null): string {
  if (!date) return '—';
  return format(date, 'MMM d, yyyy');
}

/**
 * Format status for display
 */
function formatStatus(status: DealStatus): string {
  const statusMap: Record<DealStatus, string> = {
    new: 'New',
    triaging: 'Triaging',
    fast_moving: 'Fast Moving',
    blocked: 'Blocked',
    awaiting_response: 'Awaiting Response',
    awaiting_materials: 'Awaiting Materials',
    references_in_progress: 'References In Progress',
    meeting_scheduled: 'Meeting Scheduled',
    deprioritized: 'Deprioritized',
    passed: 'Passed',
  };
  return statusMap[status] || status;
}

/**
 * Format blocker reason for display
 */
function formatBlockerReason(reason: string | null): string {
  if (!reason) return '';
  const reasonMap: Record<string, string> = {
    waiting_on_times: 'Waiting on times',
    waiting_on_deck: 'Waiting on deck',
    waiting_on_dataroom: 'Waiting on dataroom',
    waiting_on_data: 'Waiting on data',
    waiting_on_internal_owner: 'Waiting on internal owner',
    waiting_on_partner_time: 'Waiting on partner time',
    waiting_on_references: 'Waiting on references',
    other: 'Other',
  };
  return reasonMap[reason] || reason;
}

/**
 * Format founders for display
 */
function formatFounders(founders: FounderInfo[]): string {
  if (!founders || founders.length === 0) return '—';
  return founders
    .slice(0, 3)
    .map((f) => {
      let line = f.name;
      if (f.title) line += ` (${f.title})`;
      const extras: string[] = [];
      if (f.notablePrior) extras.push(f.notablePrior);
      if (f.location) extras.push(f.location);
      if (extras.length > 0) line += ` – ${extras.join(' | ')}`;
      return line;
    })
    .join('\n');
}

/**
 * Build the deal intake card blocks
 */
export function buildDealCardBlocks(
  deal: DealWithRelations,
  founders?: FounderInfo[]
): KnownBlock[] {
  const org = deal.organization;
  const owner = deal.owner;
  const teamNames =
    deal.dealTeam
      ?.filter((dt) => dt.role !== 'owner')
      .map((dt) => dt.user.fullName)
      .join(', ') || '—';

  const emoji = deal.fastMoving ? '🔥' : '🆕';
  const stageDisplay =
    deal.stage === 'pre_pipeline' ? 'Pre-Pipeline' : deal.stage;

  const blocks: KnownBlock[] = [
    // Header
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `${emoji} Pre-Pipeline: ${org.name}`,
        emoji: true,
      },
    },
    // Context line
    {
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `*Owner:* ${owner?.fullName || 'Unassigned'}  |  *Team:* ${teamNames}  |  *Stage:* ${stageDisplay}  |  *Status:* ${formatStatus(deal.status)}`,
        },
      ],
    },
    // Key fields
    {
      type: 'section',
      fields: [
        {
          type: 'mrkdwn',
          text: `*What they do*\n${org.description || '—'}`,
        },
        {
          type: 'mrkdwn',
          text: `*Source*\n${deal.source || '—'}`,
        },
        {
          type: 'mrkdwn',
          text: `*Founders*\n${formatFounders(founders || [])}`,
        },
        {
          type: 'mrkdwn',
          text: `*Fit tags*\n${org.tags?.join('; ') || org.sectors?.join('; ') || '—'}`,
        },
      ],
    },
  ];

  // Next step block
  let nextStepText = `*Next step:* ${deal.nextStepText || 'Not set'}\n*Due:* ${formatDate(deal.nextStepDueAt)}`;
  if (deal.blocker) {
    nextStepText += `\n*Blocker:* ${formatBlockerReason(deal.blocker)}${deal.blockerNotes ? ` — ${deal.blockerNotes}` : ''}`;
  }

  blocks.push({
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: nextStepText,
    },
  });

  // Affinity link if available
  if (deal.affinityUrl) {
    blocks.push({
      type: 'context',
      elements: [
        {
          type: 'mrkdwn',
          text: `<${deal.affinityUrl}|View in Affinity>`,
        },
      ],
    });
  }

  // Primary actions
  const primaryButtons: Button[] = [
    {
      type: 'button',
      text: { type: 'plain_text', text: 'Assign owner', emoji: true },
      action_id: 'deal_assign_owner',
      value: `deal:${deal.id}`,
    },
    {
      type: 'button',
      text: { type: 'plain_text', text: 'Set next step', emoji: true },
      action_id: 'deal_set_next_step',
      value: `deal:${deal.id}`,
    },
    {
      type: 'button',
      text: { type: 'plain_text', text: 'Update status', emoji: true },
      action_id: 'deal_update_status',
      value: `deal:${deal.id}`,
    },
    {
      type: 'button',
      text: { type: 'plain_text', text: 'Add task', emoji: true },
      action_id: 'deal_add_task',
      value: `deal:${deal.id}`,
    },
    {
      type: 'button',
      text: {
        type: 'plain_text',
        text: deal.fastMoving ? 'Unmark fast-moving' : 'Mark fast-moving',
        emoji: true,
      },
      action_id: 'deal_toggle_fast',
      value: `deal:${deal.id}`,
    },
  ];

  blocks.push({
    type: 'actions',
    elements: primaryButtons,
  });

  // Secondary actions (overflow menu)
  const overflowMenu: Overflow = {
    type: 'overflow',
    action_id: 'deal_overflow_menu',
    options: [
      {
        text: { type: 'plain_text', text: 'Add note', emoji: true },
        value: `note:${deal.id}`,
      },
      {
        text: { type: 'plain_text', text: 'Add/edit founders', emoji: true },
        value: `founders:${deal.id}`,
      },
      {
        text: { type: 'plain_text', text: 'Link deck/dataroom', emoji: true },
        value: `link:${deal.id}`,
      },
      {
        text: { type: 'plain_text', text: 'Refresh from Affinity', emoji: true },
        value: `refresh:${deal.id}`,
      },
      {
        text: {
          type: 'plain_text',
          text: 'Escalate to Partner Review',
          emoji: true,
        },
        value: `escalate:${deal.id}`,
      },
      {
        text: { type: 'plain_text', text: 'Archive / Pass', emoji: true },
        value: `archive:${deal.id}`,
      },
    ],
  };

  blocks.push({
    type: 'actions',
    elements: [overflowMenu],
  });

  return blocks;
}

/**
 * Build a thread reply message for status updates
 */
export function buildThreadReplyBlocks(
  messageType:
    | 'owner_assigned'
    | 'next_step_set'
    | 'status_changed'
    | 'task_created'
    | 'fast_moving_toggled'
    | 'archived',
  data: Record<string, unknown>
): KnownBlock[] {
  const blocks: KnownBlock[] = [];

  switch (messageType) {
    case 'owner_assigned':
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `✅ *Owner assigned* to <@${data.ownerSlackId}>. Status: ${formatStatus(data.status as DealStatus)}.`,
        },
      });
      break;

    case 'next_step_set':
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `🗓 *Next step set:* ${data.nextStepText}\n*Due:* ${formatDate(data.dueAt as Date | null)}`,
        },
      });
      break;

    case 'status_changed':
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `📊 *Status updated:* ${formatStatus(data.previousStatus as DealStatus)} → ${formatStatus(data.newStatus as DealStatus)}`,
        },
      });
      break;

    case 'task_created':
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `📌 *Task created:* ${data.title}${data.dueAt ? ` (due ${formatDate(data.dueAt as Date)})` : ''}`,
        },
      });
      break;

    case 'fast_moving_toggled':
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: data.fastMoving
            ? `🔥 *Marked as fast-moving*`
            : `✓ *Unmarked as fast-moving*`,
        },
      });
      break;

    case 'archived':
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `📁 *Deal ${data.disposition}*${data.reason ? `: ${data.reason}` : ''}`,
        },
      });
      break;
  }

  return blocks;
}
