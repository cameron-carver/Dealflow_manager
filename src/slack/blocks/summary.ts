import { KnownBlock } from '@slack/bolt';
import { format } from 'date-fns';
import { DealWithRelations } from '../../types';

/**
 * Format a deal line for summary
 */
function formatDealLine(
  deal: DealWithRelations,
  includeFounders = false
): string {
  const parts: string[] = [];

  // Company name with description
  let line = `• *${deal.organization.name}*`;
  if (deal.organization.description) {
    const shortDesc =
      deal.organization.description.length > 50
        ? deal.organization.description.substring(0, 50) + '...'
        : deal.organization.description;
    line += ` — ${shortDesc}`;
  }

  parts.push(line);

  // Owner
  parts.push(`Owner: ${deal.owner?.fullName || 'Unassigned'}`);

  // Next step
  if (deal.nextStepText) {
    const dueText = deal.nextStepDueAt
      ? ` (due ${format(deal.nextStepDueAt, 'MMM d')})`
      : '';
    parts.push(`Next: ${deal.nextStepText}${dueText}`);
  }

  // Links
  const links: string[] = [];
  if (deal.affinityUrl) {
    links.push(`<${deal.affinityUrl}|Affinity>`);
  }
  if (deal.slackThread) {
    const threadLink = `https://slack.com/archives/${deal.slackThread.channelId}/p${deal.slackThread.threadTs.replace('.', '')}`;
    links.push(`<${threadLink}|Thread>`);
  }
  if (links.length > 0) {
    parts.push(links.join(' | '));
  }

  return parts.join(' | ');
}

/**
 * Build weekly summary blocks
 */
export function buildWeeklySummaryBlocks(data: {
  runType: 'monday' | 'friday' | 'manual';
  periodStart: Date;
  periodEnd: Date;
  newDeals: DealWithRelations[];
  fastMoving: DealWithRelations[];
  needsOwner: DealWithRelations[];
  needsNextStep: DealWithRelations[];
  dueSoon: DealWithRelations[];
  blocked: DealWithRelations[];
  stageChanges: Array<{
    deal: DealWithRelations;
    previousStage: string;
    newStage: string;
  }>;
}): KnownBlock[] {
  const blocks: KnownBlock[] = [];
  const dayName = data.runType === 'monday' ? 'Monday' : data.runType === 'friday' ? 'Friday' : 'Manual';
  const dateStr = format(data.periodEnd, 'MMMM d, yyyy');

  // Header
  blocks.push({
    type: 'header',
    text: {
      type: 'plain_text',
      text: `📈 Dealflow Summary — ${dayName} — ${dateStr}`,
      emoji: true,
    },
  });

  // Quick stats
  const totalActive =
    data.newDeals.length +
    data.fastMoving.length +
    data.needsOwner.length +
    data.needsNextStep.length;
  blocks.push({
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `*New:* ${data.newDeals.length} | *Fast-moving:* ${data.fastMoving.length} | *Needs attention:* ${data.needsOwner.length + data.needsNextStep.length} | *Blocked:* ${data.blocked.length}`,
      },
    ],
  });

  blocks.push({ type: 'divider' });

  // New in Pre-Pipeline
  if (data.newDeals.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*🆕 New in Pre-Pipeline (${data.newDeals.length})*`,
      },
    });
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: data.newDeals.map((d) => formatDealLine(d, true)).join('\n'),
      },
    });
    blocks.push({ type: 'divider' });
  }

  // Fast-moving
  if (data.fastMoving.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*🔥 Fast-Moving (${data.fastMoving.length})*`,
      },
    });
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: data.fastMoving.map((d) => formatDealLine(d)).join('\n'),
      },
    });
    blocks.push({ type: 'divider' });
  }

  // Needs Owner
  if (data.needsOwner.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*👤 Needs Owner (${data.needsOwner.length})*`,
      },
    });
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: data.needsOwner.map((d) => formatDealLine(d)).join('\n'),
      },
    });
    blocks.push({ type: 'divider' });
  }

  // Needs Next Step
  if (data.needsNextStep.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*📋 Needs Next Step (${data.needsNextStep.length})*`,
      },
    });
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: data.needsNextStep.map((d) => formatDealLine(d)).join('\n'),
      },
    });
    blocks.push({ type: 'divider' });
  }

  // Due Soon / Overdue
  if (data.dueSoon.length > 0) {
    const now = new Date();
    const overdue = data.dueSoon.filter(
      (d) => d.nextStepDueAt && d.nextStepDueAt < now
    );
    const dueSoonOnly = data.dueSoon.filter(
      (d) => !d.nextStepDueAt || d.nextStepDueAt >= now
    );

    if (overdue.length > 0) {
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*⚠️ Overdue (${overdue.length})*`,
        },
      });
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: overdue.map((d) => formatDealLine(d)).join('\n'),
        },
      });
    }

    if (dueSoonOnly.length > 0) {
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*⏰ Due Soon (${dueSoonOnly.length})*`,
        },
      });
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: dueSoonOnly.map((d) => formatDealLine(d)).join('\n'),
        },
      });
    }
    blocks.push({ type: 'divider' });
  }

  // Blocked
  if (data.blocked.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*🚫 Blocked (${data.blocked.length})*`,
      },
    });
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: data.blocked
          .map((d) => {
            let line = formatDealLine(d);
            if (d.blocker) {
              line += ` | Blocker: ${d.blocker.replace(/_/g, ' ')}`;
            }
            return line;
          })
          .join('\n'),
      },
    });
    blocks.push({ type: 'divider' });
  }

  // Stage Changes
  if (data.stageChanges.length > 0) {
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*📊 Stage Changes (${data.stageChanges.length})*`,
      },
    });
    blocks.push({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: data.stageChanges
          .map(
            (sc) =>
              `• *${sc.deal.organization.name}*: ${sc.previousStage.replace(/_/g, ' ')} → ${sc.newStage.replace(/_/g, ' ')}`
          )
          .join('\n'),
      },
    });
    blocks.push({ type: 'divider' });
  }

  // Footer
  blocks.push({
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `Coverage: ${format(data.periodStart, 'MMM d, h:mm a')} → ${format(data.periodEnd, 'MMM d, h:mm a')}`,
      },
    ],
  });

  return blocks;
}

/**
 * Build SLA reminder blocks
 */
export function buildSlaReminderBlocks(
  type: 'needs_owner' | 'needs_next_step' | 'overdue' | 'blocked_too_long',
  deals: DealWithRelations[]
): KnownBlock[] {
  const blocks: KnownBlock[] = [];

  const headers: Record<string, string> = {
    needs_owner: '👤 These deals need an owner assigned:',
    needs_next_step: '📋 These deals need a next step set:',
    overdue: '⚠️ These deals have overdue next steps:',
    blocked_too_long: '🚫 These deals have been blocked for >7 days:',
  };

  blocks.push({
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: headers[type],
    },
  });

  blocks.push({
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: deals.map((d) => formatDealLine(d)).join('\n'),
    },
  });

  return blocks;
}
