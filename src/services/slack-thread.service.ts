import { prisma } from '../lib/db';
import { logger } from '../lib/logger';
import { config } from '../config';

export interface SlackThreadData {
  id: string;
  dealId: string;
  workspaceId: string;
  channelId: string;
  threadTs: string;
  rootMessageTs: string;
  lastPostedAt: Date | null;
}

export class SlackThreadService {
  /**
   * Get thread by deal ID
   */
  async getThreadByDealId(dealId: string): Promise<SlackThreadData | null> {
    return prisma.slackThread.findUnique({
      where: { dealId },
    });
  }

  /**
   * Get thread by channel and thread timestamp
   */
  async getThreadByChannelAndTs(
    channelId: string,
    threadTs: string
  ): Promise<SlackThreadData | null> {
    return prisma.slackThread.findFirst({
      where: {
        channelId,
        threadTs,
      },
    });
  }

  /**
   * Get deal ID from thread context
   */
  async getDealIdFromThread(
    channelId: string,
    threadTs: string
  ): Promise<string | null> {
    const thread = await this.getThreadByChannelAndTs(channelId, threadTs);
    return thread?.dealId || null;
  }

  /**
   * Create or update a slack thread record
   */
  async upsertThread(data: {
    dealId: string;
    channelId: string;
    threadTs: string;
    rootMessageTs: string;
  }): Promise<SlackThreadData> {
    const thread = await prisma.slackThread.upsert({
      where: { dealId: data.dealId },
      create: {
        dealId: data.dealId,
        workspaceId: config.slackWorkspaceId,
        channelId: data.channelId,
        threadTs: data.threadTs,
        rootMessageTs: data.rootMessageTs,
        lastPostedAt: new Date(),
      },
      update: {
        channelId: data.channelId,
        threadTs: data.threadTs,
        rootMessageTs: data.rootMessageTs,
        lastPostedAt: new Date(),
      },
    });

    logger.debug('Slack thread upserted', {
      dealId: data.dealId,
      channelId: data.channelId,
      threadTs: data.threadTs,
    });

    return thread;
  }

  /**
   * Update last posted timestamp
   */
  async updateLastPosted(dealId: string): Promise<void> {
    await prisma.slackThread.update({
      where: { dealId },
      data: { lastPostedAt: new Date() },
    });
  }
}

export const slackThreadService = new SlackThreadService();
