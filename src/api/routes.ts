import { Router, Request, Response } from 'express';
import { WebClient } from '@slack/web-api';
import { logger } from '../lib/logger';
import { dealService } from '../services/deal.service';
import { getDealCardPoster } from '../slack/deal-card-poster';
import { generateAndPostSummary } from '../jobs/summary';
import { runSlaChecks } from '../jobs/sla';
import { EventSources } from '../types';

export function createApiRouter(slackClient: WebClient): Router {
  const router = Router();

  /**
   * Health check endpoint
   */
  router.get('/health', (req: Request, res: Response) => {
    res.json({ status: 'ok', timestamp: new Date().toISOString() });
  });

  /**
   * Ingest from Affinity (webhook or external trigger)
   * POST /api/ingest/affinity
   */
  router.post('/ingest/affinity', async (req: Request, res: Response) => {
    try {
      const { affinity_org_id, occurred_at, external_event_id, raw_payload } =
        req.body;

      if (!affinity_org_id) {
        res.status(400).json({ error: 'affinity_org_id is required' });
        return;
      }

      logger.info('Received Affinity ingest request', { affinity_org_id });

      // Extract data from raw payload if provided
      const name = raw_payload?.name || `Company ${affinity_org_id}`;
      const description = raw_payload?.description;
      const website = raw_payload?.domain;
      const source = raw_payload?.source;

      // Upsert deal
      const { deal, isNew } = await dealService.upsertDealFromAffinity({
        affinityOrgId: affinity_org_id,
        name,
        description,
        website,
        source,
        affinityUrl: `https://app.affinity.co/companies/${affinity_org_id}`,
        eventSource: EventSources.AFFINITY_WEBHOOK,
        externalEventId:
          external_event_id || `${affinity_org_id}:${occurred_at || Date.now()}`,
      });

      // Post deal card if new
      if (isNew) {
        const poster = getDealCardPoster(slackClient);
        await poster.postOrUpdateDealCard(deal.id);
      }

      res.json({
        success: true,
        deal_id: deal.id,
        is_new: isNew,
      });
    } catch (error) {
      logger.error('Error in Affinity ingest', { error });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Get deal by ID
   * GET /api/deals/:id
   */
  router.get('/deals/:id', async (req: Request, res: Response) => {
    try {
      const deal = await dealService.getDealById(req.params.id);
      if (!deal) {
        res.status(404).json({ error: 'Deal not found' });
        return;
      }
      res.json(deal);
    } catch (error) {
      logger.error('Error fetching deal', { error, dealId: req.params.id });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Get deal by Affinity org ID
   * GET /api/deals/affinity/:affinityOrgId
   */
  router.get(
    '/deals/affinity/:affinityOrgId',
    async (req: Request, res: Response) => {
      try {
        const deal = await dealService.getDealByAffinityOrgId(
          req.params.affinityOrgId
        );
        if (!deal) {
          res.status(404).json({ error: 'Deal not found' });
          return;
        }
        res.json(deal);
      } catch (error) {
        logger.error('Error fetching deal by Affinity ID', {
          error,
          affinityOrgId: req.params.affinityOrgId,
        });
        res.status(500).json({ error: 'Internal server error' });
      }
    }
  );

  /**
   * Trigger weekly summary manually
   * POST /api/jobs/weekly-summary
   */
  router.post('/jobs/weekly-summary', async (req: Request, res: Response) => {
    try {
      const runType = (req.query.type as 'monday' | 'friday' | 'manual') || 'manual';

      logger.info('Triggering manual summary', { runType });
      await generateAndPostSummary(slackClient, runType);

      res.json({ success: true, runType });
    } catch (error) {
      logger.error('Error triggering summary', { error });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Trigger SLA checks manually
   * POST /api/jobs/sla-checks
   */
  router.post('/jobs/sla-checks', async (req: Request, res: Response) => {
    try {
      logger.info('Triggering manual SLA checks');
      await runSlaChecks(slackClient);

      res.json({ success: true });
    } catch (error) {
      logger.error('Error triggering SLA checks', { error });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Get deals needing attention (for dashboard/monitoring)
   * GET /api/deals/attention
   */
  router.get('/deals/attention', async (req: Request, res: Response) => {
    try {
      const deals = await dealService.getDealsNeedingAttention();
      res.json({
        needsOwner: deals.needsOwner.length,
        needsNextStep: deals.needsNextStep.length,
        overdue: deals.overdue.length,
        blockedTooLong: deals.blockedTooLong.length,
        details: {
          needsOwner: deals.needsOwner.map((d) => ({
            id: d.id,
            name: d.organization.name,
            createdAt: d.createdAt,
          })),
          needsNextStep: deals.needsNextStep.map((d) => ({
            id: d.id,
            name: d.organization.name,
            owner: d.owner?.fullName,
          })),
          overdue: deals.overdue.map((d) => ({
            id: d.id,
            name: d.organization.name,
            owner: d.owner?.fullName,
            nextStepDueAt: d.nextStepDueAt,
          })),
          blockedTooLong: deals.blockedTooLong.map((d) => ({
            id: d.id,
            name: d.organization.name,
            owner: d.owner?.fullName,
            blocker: d.blocker,
          })),
        },
      });
    } catch (error) {
      logger.error('Error fetching deals needing attention', { error });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  /**
   * Refresh deal card in Slack
   * POST /api/deals/:id/refresh-card
   */
  router.post('/deals/:id/refresh-card', async (req: Request, res: Response) => {
    try {
      const dealId = req.params.id;
      const deal = await dealService.getDealById(dealId);

      if (!deal) {
        res.status(404).json({ error: 'Deal not found' });
        return;
      }

      const poster = getDealCardPoster(slackClient);
      await poster.postOrUpdateDealCard(dealId);

      res.json({ success: true });
    } catch (error) {
      logger.error('Error refreshing deal card', {
        error,
        dealId: req.params.id,
      });
      res.status(500).json({ error: 'Internal server error' });
    }
  });

  return router;
}
