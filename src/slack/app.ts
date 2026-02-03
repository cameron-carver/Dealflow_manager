import { App, ExpressReceiver } from '@slack/bolt';
import { config } from '../config';
import { logger } from '../lib/logger';
import { registerActionHandlers } from './handlers/actions';
import { registerViewHandlers } from './handlers/views';
import { registerCommandHandlers } from './handlers/commands';
import { registerIngestHandlers } from './ingest';

/**
 * Create and configure the Slack Bolt app
 */
export function createSlackApp(): { app: App; receiver: ExpressReceiver } {
  // Create ExpressReceiver for custom routes
  const receiver = new ExpressReceiver({
    signingSecret: config.slackSigningSecret,
    endpoints: '/slack/events',
  });

  // Create Bolt app
  const app = new App({
    token: config.slackBotToken,
    receiver,
    // Use socket mode if app token is provided
    ...(config.slackAppToken
      ? {
          socketMode: true,
          appToken: config.slackAppToken,
        }
      : {}),
  });

  // Register all handlers
  registerActionHandlers(app);
  registerViewHandlers(app);
  registerCommandHandlers(app);
  registerIngestHandlers(app);

  // Log startup
  logger.info('Slack app configured', {
    socketMode: !!config.slackAppToken,
  });

  return { app, receiver };
}
