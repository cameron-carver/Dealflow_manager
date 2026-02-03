import cron from 'node-cron';
import { WebClient } from '@slack/web-api';
import { logger } from '../lib/logger';
import { config } from '../config';
import { generateAndPostSummary } from './summary';
import { runSlaChecks } from './sla';

let summaryJobs: cron.ScheduledTask[] = [];
let slaJob: cron.ScheduledTask | null = null;

/**
 * Start all scheduled jobs
 */
export function startScheduler(client: WebClient): void {
  logger.info('Starting job scheduler');

  // Monday summary at 9 AM
  const mondayJob = cron.schedule(
    '0 9 * * 1', // Monday at 9:00 AM
    async () => {
      logger.info('Running Monday summary job');
      try {
        await generateAndPostSummary(client, 'monday');
      } catch (error) {
        logger.error('Monday summary job failed', { error });
      }
    },
    {
      timezone: config.timezone,
    }
  );
  summaryJobs.push(mondayJob);

  // Friday summary at 9 AM
  const fridayJob = cron.schedule(
    '0 9 * * 5', // Friday at 9:00 AM
    async () => {
      logger.info('Running Friday summary job');
      try {
        await generateAndPostSummary(client, 'friday');
      } catch (error) {
        logger.error('Friday summary job failed', { error });
      }
    },
    {
      timezone: config.timezone,
    }
  );
  summaryJobs.push(fridayJob);

  // SLA checks every hour during business hours (9 AM - 6 PM, Mon-Fri)
  slaJob = cron.schedule(
    '0 9-18 * * 1-5', // Every hour from 9 AM to 6 PM, Monday to Friday
    async () => {
      logger.info('Running SLA check job');
      try {
        await runSlaChecks(client);
      } catch (error) {
        logger.error('SLA check job failed', { error });
      }
    },
    {
      timezone: config.timezone,
    }
  );

  logger.info('Scheduler started', {
    timezone: config.timezone,
    jobs: ['monday-summary', 'friday-summary', 'sla-checks'],
  });
}

/**
 * Stop all scheduled jobs
 */
export function stopScheduler(): void {
  for (const job of summaryJobs) {
    job.stop();
  }
  summaryJobs = [];

  if (slaJob) {
    slaJob.stop();
    slaJob = null;
  }

  logger.info('Scheduler stopped');
}

/**
 * Manually trigger a summary (for testing or manual runs)
 */
export async function triggerManualSummary(client: WebClient): Promise<void> {
  logger.info('Triggering manual summary');
  await generateAndPostSummary(client, 'manual');
}

/**
 * Manually trigger SLA checks (for testing)
 */
export async function triggerSlaChecks(client: WebClient): Promise<void> {
  logger.info('Triggering manual SLA checks');
  await runSlaChecks(client);
}
