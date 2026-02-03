import { prisma } from '../lib/db';
import { logger } from '../lib/logger';

export interface UserData {
  id: string;
  email: string;
  fullName: string;
  slackUserId: string | null;
  affinityUserId: string | null;
}

export class UserService {
  /**
   * Get user by ID
   */
  async getUserById(userId: string): Promise<UserData | null> {
    return prisma.user.findUnique({
      where: { id: userId },
    });
  }

  /**
   * Get user by Slack user ID
   */
  async getUserBySlackId(slackUserId: string): Promise<UserData | null> {
    return prisma.user.findUnique({
      where: { slackUserId },
    });
  }

  /**
   * Get user by email
   */
  async getUserByEmail(email: string): Promise<UserData | null> {
    return prisma.user.findUnique({
      where: { email },
    });
  }

  /**
   * Get or create user from Slack info
   */
  async getOrCreateFromSlack(data: {
    slackUserId: string;
    email: string;
    fullName: string;
  }): Promise<UserData> {
    // First try to find by Slack ID
    let user = await prisma.user.findUnique({
      where: { slackUserId: data.slackUserId },
    });

    if (user) {
      return user;
    }

    // Try to find by email and update with Slack ID
    user = await prisma.user.findUnique({
      where: { email: data.email },
    });

    if (user) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { slackUserId: data.slackUserId },
      });
      logger.info('Updated user with Slack ID', {
        userId: user.id,
        slackUserId: data.slackUserId,
      });
      return user;
    }

    // Create new user
    user = await prisma.user.create({
      data: {
        email: data.email,
        fullName: data.fullName,
        slackUserId: data.slackUserId,
      },
    });

    logger.info('Created new user from Slack', {
      userId: user.id,
      slackUserId: data.slackUserId,
      email: data.email,
    });

    return user;
  }

  /**
   * Get all users with Slack IDs (for selects)
   */
  async getUsersWithSlack(): Promise<UserData[]> {
    return prisma.user.findMany({
      where: {
        slackUserId: { not: null },
      },
      orderBy: { fullName: 'asc' },
    });
  }

  /**
   * Update user from Affinity data
   */
  async updateFromAffinity(data: {
    email: string;
    affinityUserId: string;
    fullName?: string;
  }): Promise<UserData | null> {
    const user = await prisma.user.findUnique({
      where: { email: data.email },
    });

    if (!user) {
      logger.warn('User not found for Affinity update', { email: data.email });
      return null;
    }

    return prisma.user.update({
      where: { id: user.id },
      data: {
        affinityUserId: data.affinityUserId,
        fullName: data.fullName || user.fullName,
      },
    });
  }
}

export const userService = new UserService();
