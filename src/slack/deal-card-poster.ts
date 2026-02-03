import { WebClient } from '@slack/web-api';
import { logger } from '../lib/logger';
import { config } from '../config';
import { dealService } from '../services/deal.service';
import { slackThreadService } from '../services/slack-thread.service';
import { buildDealCardBlocks } from './blocks/deal-card';
import { DealWithRelations, FounderInfo } from '../types';
import { prisma } from '../lib/db';

/**
 * Service for posting and updating deal cards in Slack
 */
export class DealCardPoster {
  private client: WebClient;

  constructor(client: WebClient) {
    this.client = client;
  }

  /**
   * Post or update a deal card in Slack
   */
  async postOrUpdateDealCard(dealId: string): Promise<void> {
    const deal = await dealService.getDealById(dealId);
    if (!deal) {
      throw new Error(`Deal not found: ${dealId}`);
    }

    // Get founders for display
    const founders = await this.getFoundersForDeal(deal.organizationId);

    const existingThread = await slackThreadService.getThreadByDealId(dealId);

    if (existingThread) {
      // Update existing card
      await this.updateDealCard(deal, founders, existingThread);
    } else {
      // Post new card
      await this.postNewDealCard(deal, founders);
    }
  }

  /**
   * Post a new deal card
   */
  private async postNewDealCard(
    deal: DealWithRelations,
    founders: FounderInfo[]
  ): Promise<void> {
    const blocks = buildDealCardBlocks(deal, founders);

    // Post the root message
    const result = await this.client.chat.postMessage({
      channel: config.slackDealflowChannelId,
      blocks,
      text: `New Pre-Pipeline: ${deal.organization.name}`,
    });

    if (!result.ok || !result.ts) {
      throw new Error(`Failed to post deal card: ${result.error}`);
    }

    const messageTs = result.ts;

    // Create thread record
    await slackThreadService.upsertThread({
      dealId: deal.id,
      channelId: config.slackDealflowChannelId,
      threadTs: messageTs,
      rootMessageTs: messageTs,
    });

    // Pin the message
    try {
      await this.client.pins.add({
        channel: config.slackDealflowChannelId,
        timestamp: messageTs,
      });
    } catch (error) {
      // Pinning might fail if too many pins, log but don't fail
      logger.warn('Failed to pin deal card', { dealId: deal.id, error });
    }

    // Post initial thread message
    await this.client.chat.postMessage({
      channel: config.slackDealflowChannelId,
      thread_ts: messageTs,
      text: `🎯 *Deal thread started for ${deal.organization.name}*\n\nUse this thread to discuss this deal and track progress. The deal card above will be updated automatically as status changes.`,
    });

    logger.info('Posted new deal card to Slack', {
      dealId: deal.id,
      channelId: config.slackDealflowChannelId,
      messageTs,
    });
  }

  /**
   * Update an existing deal card
   */
  private async updateDealCard(
    deal: DealWithRelations,
    founders: FounderInfo[],
    thread: { channelId: string; rootMessageTs: string }
  ): Promise<void> {
    const blocks = buildDealCardBlocks(deal, founders);

    await this.client.chat.update({
      channel: thread.channelId,
      ts: thread.rootMessageTs,
      blocks,
      text: `Pre-Pipeline: ${deal.organization.name}`,
    });

    await slackThreadService.updateLastPosted(deal.id);

    logger.info('Updated deal card in Slack', {
      dealId: deal.id,
      channelId: thread.channelId,
      messageTs: thread.rootMessageTs,
    });
  }

  /**
   * Post a thread reply
   */
  async postThreadReply(dealId: string, text: string): Promise<void> {
    const thread = await slackThreadService.getThreadByDealId(dealId);
    if (!thread) {
      logger.warn('No thread found for deal, skipping reply', { dealId });
      return;
    }

    await this.client.chat.postMessage({
      channel: thread.channelId,
      thread_ts: thread.threadTs,
      text,
    });

    await slackThreadService.updateLastPosted(dealId);
  }

  /**
   * Get founders for a deal
   */
  private async getFoundersForDeal(
    organizationId: string
  ): Promise<FounderInfo[]> {
    const orgPeople = await prisma.organizationPerson.findMany({
      where: {
        organizationId,
        relationship: {
          in: ['founder', 'ceo', 'cto', 'co-founder', 'cpo'],
        },
      },
      include: {
        person: true,
      },
      orderBy: {
        isPrimary: 'desc',
      },
      take: 3,
    });

    return orgPeople.map((op) => ({
      name: op.person.fullName,
      title: op.person.title,
      notablePrior: null, // Would need custom field from Affinity
      location: op.person.location,
    }));
  }
}

// Factory function
let posterInstance: DealCardPoster | null = null;

export function getDealCardPoster(client: WebClient): DealCardPoster {
  if (!posterInstance) {
    posterInstance = new DealCardPoster(client);
  }
  return posterInstance;
}
