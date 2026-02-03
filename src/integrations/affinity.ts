import axios, { AxiosInstance } from 'axios';
import { config } from '../config';
import { logger } from '../lib/logger';
import { prisma } from '../lib/db';
import { dealService } from '../services/deal.service';
import { EventSources, AffinityOrganization, AffinityPerson } from '../types';

/**
 * Affinity API client
 */
export class AffinityClient {
  private client: AxiosInstance;

  constructor() {
    this.client = axios.create({
      baseURL: config.affinityApiBaseUrl,
      headers: {
        Authorization: `Basic ${Buffer.from(`:${config.affinityApiKey}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
    });
  }

  /**
   * Get organization by ID
   */
  async getOrganization(orgId: string): Promise<AffinityOrganization | null> {
    try {
      const response = await this.client.get(`/organizations/${orgId}`);
      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Get person by ID
   */
  async getPerson(personId: string): Promise<AffinityPerson | null> {
    try {
      const response = await this.client.get(`/persons/${personId}`);
      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) {
        return null;
      }
      throw error;
    }
  }

  /**
   * Get list entries for a specific list
   */
  async getListEntries(
    listId: string,
    params?: { page_token?: string }
  ): Promise<{
    list_entries: Array<{
      id: number;
      entity_id: number;
      entity_type: string;
      created_at: string;
    }>;
    next_page_token?: string;
  }> {
    const response = await this.client.get(`/lists/${listId}/list-entries`, {
      params,
    });
    return response.data;
  }

  /**
   * Get organization field values
   */
  async getOrganizationFieldValues(
    orgId: string
  ): Promise<
    Array<{
      id: number;
      field_id: number;
      value: unknown;
      value_type: string;
    }>
  > {
    const response = await this.client.get(
      `/organizations/${orgId}/field-values`
    );
    return response.data;
  }

  /**
   * Search organizations by domain
   */
  async searchOrganizationsByDomain(
    domain: string
  ): Promise<AffinityOrganization[]> {
    const response = await this.client.get('/organizations', {
      params: { term: domain },
    });
    return response.data.organizations || [];
  }
}

export const affinityClient = new AffinityClient();

/**
 * Affinity Poller - polls for new pre-pipeline entries
 */
export class AffinityPoller {
  private isRunning = false;
  private intervalId: NodeJS.Timeout | null = null;

  /**
   * Start the poller
   */
  start(): void {
    if (this.isRunning) {
      logger.warn('Affinity poller already running');
      return;
    }

    if (!config.affinityApiKey || !config.affinityPrepipelineListId) {
      logger.warn('Affinity API key or list ID not configured, skipping poller');
      return;
    }

    this.isRunning = true;
    logger.info('Starting Affinity poller', {
      intervalMs: config.affinityPollIntervalMs,
      listId: config.affinityPrepipelineListId,
    });

    // Run immediately on start
    this.poll().catch((err) => logger.error('Initial poll failed', { error: err }));

    // Then run on interval
    this.intervalId = setInterval(() => {
      this.poll().catch((err) => logger.error('Poll failed', { error: err }));
    }, config.affinityPollIntervalMs);
  }

  /**
   * Stop the poller
   */
  stop(): void {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
    this.isRunning = false;
    logger.info('Affinity poller stopped');
  }

  /**
   * Execute a poll cycle
   */
  async poll(): Promise<void> {
    logger.debug('Polling Affinity for new pre-pipeline entries');

    try {
      // Get watermark from integration state
      const watermarkState = await prisma.integrationState.findUnique({
        where: { key: 'affinity_prepipeline_watermark' },
      });
      const watermark = watermarkState?.value as { lastSeen?: string } | null;
      const lastSeenTimestamp = watermark?.lastSeen
        ? new Date(watermark.lastSeen)
        : new Date(0);

      // Fetch list entries
      let pageToken: string | undefined;
      const newEntries: Array<{
        entityId: number;
        createdAt: string;
      }> = [];

      do {
        const response = await affinityClient.getListEntries(
          config.affinityPrepipelineListId!,
          pageToken ? { page_token: pageToken } : undefined
        );

        for (const entry of response.list_entries) {
          if (entry.entity_type !== 'organization') continue;

          const entryCreatedAt = new Date(entry.created_at);
          if (entryCreatedAt > lastSeenTimestamp) {
            newEntries.push({
              entityId: entry.entity_id,
              createdAt: entry.created_at,
            });
          }
        }

        pageToken = response.next_page_token;
      } while (pageToken);

      if (newEntries.length === 0) {
        logger.debug('No new pre-pipeline entries found');
        return;
      }

      logger.info(`Found ${newEntries.length} new pre-pipeline entries`);

      // Process new entries
      for (const entry of newEntries) {
        await this.processEntry(entry.entityId.toString(), entry.createdAt);
      }

      // Update watermark
      const latestTimestamp = newEntries.reduce((latest, entry) => {
        const ts = new Date(entry.createdAt);
        return ts > latest ? ts : latest;
      }, lastSeenTimestamp);

      await prisma.integrationState.upsert({
        where: { key: 'affinity_prepipeline_watermark' },
        create: {
          key: 'affinity_prepipeline_watermark',
          value: { lastSeen: latestTimestamp.toISOString() },
        },
        update: {
          value: { lastSeen: latestTimestamp.toISOString() },
        },
      });

      logger.info('Affinity poll completed', {
        processedCount: newEntries.length,
        newWatermark: latestTimestamp.toISOString(),
      });
    } catch (error) {
      logger.error('Error during Affinity poll', { error });
      throw error;
    }
  }

  /**
   * Process a single list entry
   */
  private async processEntry(
    affinityOrgId: string,
    createdAt: string
  ): Promise<void> {
    try {
      // Get organization details
      const org = await affinityClient.getOrganization(affinityOrgId);
      if (!org) {
        logger.warn('Organization not found in Affinity', { affinityOrgId });
        return;
      }

      // Get field values for additional data
      const fieldValues =
        await affinityClient.getOrganizationFieldValues(affinityOrgId);

      // Extract data from field values (this would need to be customized based on your Affinity setup)
      const source = this.extractFieldValue(fieldValues, 'Source');
      const description = this.extractFieldValue(fieldValues, 'Description');
      const sectors = this.extractFieldArrayValue(fieldValues, 'Sectors');
      const tags = this.extractFieldArrayValue(fieldValues, 'Tags');

      // Build Affinity URL
      const affinityUrl = `https://app.affinity.co/companies/${affinityOrgId}`;

      // Create/update deal
      const { deal, isNew } = await dealService.upsertDealFromAffinity({
        affinityOrgId,
        name: org.name,
        description: description || undefined,
        website: org.domain || org.domains?.[0],
        sectors: sectors || undefined,
        tags: tags || undefined,
        source: source || undefined,
        affinityUrl,
        eventSource: EventSources.AFFINITY_POLLER,
        externalEventId: `${affinityOrgId}:${createdAt}`,
      });

      if (isNew) {
        logger.info('New deal created from Affinity poller', {
          dealId: deal.id,
          name: org.name,
        });

        // Process founders/key people
        if (org.person_ids && org.person_ids.length > 0) {
          await this.processFounders(deal.organizationId, org.person_ids);
        }
      }
    } catch (error) {
      logger.error('Error processing Affinity entry', {
        affinityOrgId,
        error,
      });
    }
  }

  /**
   * Process founders from Affinity person IDs
   */
  private async processFounders(
    organizationId: string,
    personIds: number[]
  ): Promise<void> {
    const founderTitles = [
      'ceo',
      'co-founder',
      'founder',
      'cto',
      'cpo',
      'chief executive',
    ];

    for (const personId of personIds.slice(0, 10)) {
      // Limit to first 10
      try {
        const person = await affinityClient.getPerson(personId.toString());
        if (!person) continue;

        // Check if this person is a founder/executive
        const fullName = `${person.first_name} ${person.last_name}`.trim();

        // Upsert person
        const dbPerson = await prisma.person.upsert({
          where: { affinityPersonId: personId.toString() },
          create: {
            affinityPersonId: personId.toString(),
            fullName,
            email: person.primary_email || person.emails?.[0],
          },
          update: {
            fullName,
            email: person.primary_email || person.emails?.[0],
          },
        });

        // Create organization-person relationship
        await prisma.organizationPerson.upsert({
          where: {
            organizationId_personId: {
              organizationId,
              personId: dbPerson.id,
            },
          },
          create: {
            organizationId,
            personId: dbPerson.id,
            relationship: 'exec', // Default, could be refined
            isPrimary: false,
          },
          update: {},
        });
      } catch (error) {
        logger.error('Error processing person', { personId, error });
      }
    }
  }

  /**
   * Extract a single field value
   */
  private extractFieldValue(
    fieldValues: Array<{ field_id: number; value: unknown }>,
    fieldName: string
  ): string | null {
    // This is a simplified version - in reality you'd need to map field IDs to names
    // based on your Affinity field configuration
    const field = fieldValues.find(
      (f) => (f as Record<string, unknown>)['field_name'] === fieldName
    );
    return field?.value as string | null;
  }

  /**
   * Extract an array field value
   */
  private extractFieldArrayValue(
    fieldValues: Array<{ field_id: number; value: unknown }>,
    fieldName: string
  ): string[] | null {
    const value = this.extractFieldValue(fieldValues, fieldName);
    if (!value) return null;
    if (Array.isArray(value)) return value;
    return [value];
  }
}

export const affinityPoller = new AffinityPoller();

/**
 * Enrich a deal from Affinity (manual refresh)
 */
export async function enrichDealFromAffinity(dealId: string): Promise<void> {
  const deal = await prisma.deal.findUnique({
    where: { id: dealId },
    include: { organization: true },
  });

  if (!deal) {
    throw new Error(`Deal not found: ${dealId}`);
  }

  const org = await affinityClient.getOrganization(deal.organization.affinityOrgId);
  if (!org) {
    throw new Error(`Affinity organization not found: ${deal.organization.affinityOrgId}`);
  }

  // Update organization
  await prisma.organization.update({
    where: { id: deal.organizationId },
    data: {
      name: org.name,
      website: org.domain || org.domains?.[0] || deal.organization.website,
    },
  });

  logger.info('Deal enriched from Affinity', { dealId });
}
