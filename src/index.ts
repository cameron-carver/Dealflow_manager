import express from 'express';
import { config } from './config';
import { logger } from './lib/logger';
import { connectDatabase, disconnectDatabase } from './lib/db';
import { createSlackApp } from './slack/app';
import { createApiRouter } from './api/routes';
import { startScheduler, stopScheduler } from './jobs/scheduler';
import { affinityPoller } from './integrations/affinity';

async function main() {
  logger.info('Starting Dealflow Ops Hub', {
    nodeEnv: config.nodeEnv,
    port: config.port,
  });

  // Connect to database
  await connectDatabase();

  // Create Slack app
  const { app: slackApp, receiver } = createSlackApp();

  // Get Express app from receiver
  const expressApp = receiver.app;

  // Add JSON body parser for API routes
  expressApp.use(express.json());

  // Mount API routes
  const apiRouter = createApiRouter(slackApp.client);
  expressApp.use('/api', apiRouter);

  // Start Slack app
  await slackApp.start();
  logger.info('Slack app started');

  // Start scheduler
  startScheduler(slackApp.client);

  // Start Affinity poller if configured
  if (config.affinityApiKey && config.affinityPrepipelineListId) {
    affinityPoller.start();
  }

  logger.info(`Dealflow Ops Hub is running on port ${config.port}`);

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down gracefully`);

    // Stop scheduler
    stopScheduler();

    // Stop Affinity poller
    affinityPoller.stop();

    // Disconnect database
    await disconnectDatabase();

    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((error) => {
  logger.error('Failed to start application', { error });
  process.exit(1);
});
