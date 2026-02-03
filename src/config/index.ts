import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const configSchema = z.object({
  // Database
  databaseUrl: z.string(),

  // Slack
  slackBotToken: z.string(),
  slackSigningSecret: z.string(),
  slackAppToken: z.string().optional(),
  slackDealflowChannelId: z.string(),
  slackSummaryChannelId: z.string(),
  slackWorkspaceId: z.string(),

  // Affinity
  affinityApiKey: z.string().optional(),
  affinityApiBaseUrl: z.string().default('https://api.affinity.co'),
  affinityPrepipelineListId: z.string().optional(),

  // Application
  port: z.coerce.number().default(3000),
  nodeEnv: z.enum(['development', 'production', 'test']).default('development'),
  timezone: z.string().default('America/New_York'),

  // Polling
  affinityPollIntervalMs: z.coerce.number().default(300000), // 5 minutes

  // SLA Thresholds
  slaOwnerMissingHours: z.coerce.number().default(4),
  slaNextStepMissingHours: z.coerce.number().default(24),
  slaBlockedDays: z.coerce.number().default(7),
});

export type Config = z.infer<typeof configSchema>;

function loadConfig(): Config {
  const result = configSchema.safeParse({
    databaseUrl: process.env.DATABASE_URL,
    slackBotToken: process.env.SLACK_BOT_TOKEN,
    slackSigningSecret: process.env.SLACK_SIGNING_SECRET,
    slackAppToken: process.env.SLACK_APP_TOKEN,
    slackDealflowChannelId: process.env.SLACK_DEALFLOW_CHANNEL_ID,
    slackSummaryChannelId: process.env.SLACK_SUMMARY_CHANNEL_ID,
    slackWorkspaceId: process.env.SLACK_WORKSPACE_ID,
    affinityApiKey: process.env.AFFINITY_API_KEY,
    affinityApiBaseUrl: process.env.AFFINITY_API_BASE_URL,
    affinityPrepipelineListId: process.env.AFFINITY_PREPIPELINE_LIST_ID,
    port: process.env.PORT,
    nodeEnv: process.env.NODE_ENV,
    timezone: process.env.TIMEZONE,
    affinityPollIntervalMs: process.env.AFFINITY_POLL_INTERVAL_MS,
    slaOwnerMissingHours: process.env.SLA_OWNER_MISSING_HOURS,
    slaNextStepMissingHours: process.env.SLA_NEXT_STEP_MISSING_HOURS,
    slaBlockedDays: process.env.SLA_BLOCKED_DAYS,
  });

  if (!result.success) {
    console.error('Configuration validation failed:', result.error.format());
    throw new Error('Invalid configuration');
  }

  return result.data;
}

export const config = loadConfig();
