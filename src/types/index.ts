import {
  DealStage,
  DealStatus,
  TaskType,
  TaskStatus,
  BlockerReason,
} from '@prisma/client';

// Re-export Prisma enums for convenience
export { DealStage, DealStatus, TaskType, TaskStatus, BlockerReason };

// Event types for deal_events table
export const EventTypes = {
  ENTERED_PRE_PIPELINE: 'entered_pre_pipeline',
  STATUS_CHANGED: 'status_changed',
  STAGE_CHANGED: 'stage_changed',
  OWNER_ASSIGNED: 'owner_assigned',
  TEAM_UPDATED: 'team_updated',
  NEXT_STEP_SET: 'next_step_set',
  TASK_CREATED: 'task_created',
  TASK_UPDATED: 'task_updated',
  TASK_COMPLETED: 'task_completed',
  NOTE_ADDED: 'note_added',
  BLOCKER_SET: 'blocker_set',
  BLOCKER_CLEARED: 'blocker_cleared',
  FAST_MOVING_TOGGLED: 'fast_moving_toggled',
  DEAL_ARCHIVED: 'deal_archived',
  DEAL_PASSED: 'deal_passed',
} as const;

export type EventType = (typeof EventTypes)[keyof typeof EventTypes];

// Event sources
export const EventSources = {
  AFFINITY_WEBHOOK: 'affinity_webhook',
  AFFINITY_POLLER: 'affinity_poller',
  SLACK: 'slack',
  SYSTEM: 'system',
  API: 'api',
} as const;

export type EventSource = (typeof EventSources)[keyof typeof EventSources];

// Summary categories
export const SummaryCategories = {
  NEW: 'new',
  FAST_MOVING: 'fast_moving',
  NEEDS_OWNER: 'needs_owner',
  NEEDS_NEXT_STEP: 'needs_next_step',
  DUE_SOON: 'due_soon',
  OVERDUE: 'overdue',
  BLOCKED: 'blocked',
  STAGE_CHANGE: 'stage_change',
} as const;

export type SummaryCategory =
  (typeof SummaryCategories)[keyof typeof SummaryCategories];

// Affinity types
export interface AffinityOrganization {
  id: number;
  name: string;
  domain?: string;
  domains?: string[];
  global?: boolean;
  person_ids?: number[];
  fields?: AffinityField[];
}

export interface AffinityPerson {
  id: number;
  first_name: string;
  last_name: string;
  primary_email?: string;
  emails?: string[];
  organization_ids?: number[];
  fields?: AffinityField[];
}

export interface AffinityField {
  id: number;
  name: string;
  value: unknown;
  value_type: string;
}

export interface AffinityListEntry {
  id: number;
  list_id: number;
  entity_id: number;
  entity_type: string;
  created_at: string;
  creator_id?: number;
  fields?: AffinityField[];
}

// Deal with full relations
export interface DealWithRelations {
  id: string;
  organization: {
    id: string;
    affinityOrgId: string;
    name: string;
    website: string | null;
    description: string | null;
    hqLocation: string | null;
    sectors: string[];
    tags: string[];
  };
  stage: DealStage;
  status: DealStatus;
  source: string | null;
  affinityUrl: string | null;
  owner: {
    id: string;
    fullName: string;
    slackUserId: string | null;
  } | null;
  dealTeam: Array<{
    user: {
      id: string;
      fullName: string;
      slackUserId: string | null;
    };
    role: string;
  }>;
  fastMoving: boolean;
  lastTouchAt: Date | null;
  nextStepText: string | null;
  nextStepDueAt: Date | null;
  blocker: BlockerReason | null;
  blockerNotes: string | null;
  slackThread: {
    channelId: string;
    threadTs: string;
    rootMessageTs: string;
  } | null;
  createdAt: Date;
  updatedAt: Date;
}

// Founder info for display
export interface FounderInfo {
  name: string;
  title: string | null;
  notablePrior: string | null;
  location: string | null;
}

// Slack modal submission payloads
export interface AssignOwnerPayload {
  dealId: string;
  ownerSlackUserId: string;
  teamMemberSlackUserIds?: string[];
  status?: DealStatus;
}

export interface SetNextStepPayload {
  dealId: string;
  nextStepText: string;
  dueAt: Date;
  link?: string;
  setBlocker?: boolean;
  blockerReason?: BlockerReason;
  blockerNotes?: string;
  createTask?: boolean;
}

export interface UpdateStatusPayload {
  dealId: string;
  status: DealStatus;
  blockerReason?: BlockerReason;
  blockerNotes?: string;
  unblockTargetDate?: Date;
  changeStage?: boolean;
  newStage?: DealStage;
}

export interface AddTaskPayload {
  dealId: string;
  type: TaskType;
  title: string;
  assigneeSlackUserId?: string;
  dueAt?: Date;
  notes?: string;
}

export interface ArchivePayload {
  dealId: string;
  disposition: 'passed' | 'archived';
  reason?: string;
  reengagementTag?: string;
}
