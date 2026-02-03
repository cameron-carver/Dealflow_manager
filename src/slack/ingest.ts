import { App } from '@slack/bolt';
import { logger } from '../lib/logger';
import { config } from '../config';
import { dealService } from '../services/deal.service';
import { getDealCardPoster } from './deal-card-poster';
import { EventSources } from '../types';

/**
 * URL patterns to extract Affinity org ID
 */
const AFFINITY_URL_PATTERNS = [
  /affinity\.co\/companies\/(\d+)/,
  /affinity\.co\/organizations\/(\d+)/,
  /app\.affinity\.co\/companies\/(\d+)/,
  /app\.affinity\.co\/organizations\/(\d+)/,
];

/**
 * Extract Affinity org ID from text
 */
function extractAffinityOrgId(text: string): string | null {
  for (const pattern of AFFINITY_URL_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      return match[1];
    }
  }
  return null;
}

/**
 * Extract company name from message (simple heuristic)
 */
function extractCompanyName(text: string): string | null {
  // Try to find a company name pattern like "Company: XYZ" or "New deal: XYZ"
  const patterns = [
    /company:\s*([^\n|]+)/i,
    /new deal:\s*([^\n|]+)/i,
    /deal:\s*([^\n|]+)/i,
    /^\*?([^:|\n*]+)\*?(?:\s*[-|])/,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      return match[1].trim();
    }
  }

  return null;
}

/**
 * Register Slack message listener for deal intake
 */
export function registerIngestHandlers(app: App): void {
  // Listen for messages in the dealflow channel that contain Affinity URLs
  app.message(async ({ message, client }) => {
    // Only process messages in the dealflow channel
    if (message.channel !== config.slackDealflowChannelId) {
      return;
    }

    // Skip bot messages and thread replies
    if (
      'subtype' in message ||
      'thread_ts' in message ||
      'bot_id' in message
    ) {
      return;
    }

    const text = 'text' in message ? message.text : '';
    if (!text) return;

    // Check for Affinity URL
    const affinityOrgId = extractAffinityOrgId(text);
    if (!affinityOrgId) {
      return;
    }

    logger.info('Detected Affinity URL in message', {
      affinityOrgId,
      channelId: message.channel,
      messageTs: message.ts,
    });

    try {
      // Check if deal already exists
      const existingDeal = await dealService.getDealByAffinityOrgId(affinityOrgId);
      if (existingDeal) {
        logger.info('Deal already exists, skipping', {
          dealId: existingDeal.id,
          affinityOrgId,
        });
        return;
      }

      // Extract company name from message or use placeholder
      const companyName = extractCompanyName(text) || `Company ${affinityOrgId}`;

      // Extract source info if present
      let source: string | undefined;
      const sourceMatch = text.match(/source:\s*([^\n|]+)/i);
      if (sourceMatch) {
        source = sourceMatch[1].trim();
      }

      // Build Affinity URL
      const affinityUrl = `https://app.affinity.co/companies/${affinityOrgId}`;

      // Create the deal
      const { deal, isNew } = await dealService.upsertDealFromAffinity({
        affinityOrgId,
        name: companyName,
        source,
        affinityUrl,
        eventSource: EventSources.SLACK,
        externalEventId: `${message.channel}:${message.ts}`,
      });

      if (isNew) {
        // Post deal card
        const poster = getDealCardPoster(client);
        await poster.postOrUpdateDealCard(deal.id);

        logger.info('Deal created from Slack message', {
          dealId: deal.id,
          affinityOrgId,
          companyName,
        });

        // React to original message to confirm processing
        try {
          await client.reactions.add({
            channel: message.channel,
            timestamp: message.ts,
            name: 'white_check_mark',
          });
        } catch (error) {
          // Ignore reaction errors
        }
      }
    } catch (error) {
      logger.error('Error processing ingest message', {
        affinityOrgId,
        error,
      });

      // React with error emoji
      try {
        await client.reactions.add({
          channel: message.channel,
          timestamp: message.ts,
          name: 'x',
        });
      } catch (e) {
        // Ignore reaction errors
      }
    }
  });

  logger.info('Slack ingest handlers registered');
}
