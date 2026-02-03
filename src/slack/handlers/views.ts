import { App, ViewSubmitAction } from '@slack/bolt';
import { parseISO } from 'date-fns';
import { logger } from '../../lib/logger';
import { dealService } from '../../services/deal.service';
import { userService } from '../../services/user.service';
import { buildDealCardBlocks, buildThreadReplyBlocks } from '../blocks/deal-card';
import {
  DealStatus,
  DealStage,
  BlockerReason,
  TaskType,
  TaskStatus,
} from '../../types';

/**
 * Register view submission handlers on the Slack app
 */
export function registerViewHandlers(app: App): void {
  // Assign Owner submission
  app.view('assign_owner_submit', async ({ ack, body, view, client }) => {
    await ack();

    try {
      const metadata = JSON.parse(view.private_metadata);
      const dealId = metadata.dealId;
      const userId = body.user.id;

      // Extract values
      const ownerSlackId =
        view.state.values.owner_block.owner_select.selected_user!;
      const teamSlackIds =
        view.state.values.team_block.team_select.selected_users || [];
      const status =
        (view.state.values.status_block?.status_select?.selected_option
          ?.value as DealStatus) || DealStatus.triaging;

      // Get or create users
      const ownerInfo = await client.users.info({ user: ownerSlackId });
      const owner = await userService.getOrCreateFromSlack({
        slackUserId: ownerSlackId,
        email: ownerInfo.user?.profile?.email || `${ownerSlackId}@slack.local`,
        fullName:
          ownerInfo.user?.real_name || ownerInfo.user?.name || 'Unknown',
      });

      const teamUserIds: string[] = [];
      for (const slackId of teamSlackIds) {
        const info = await client.users.info({ user: slackId });
        const teamMember = await userService.getOrCreateFromSlack({
          slackUserId: slackId,
          email: info.user?.profile?.email || `${slackId}@slack.local`,
          fullName: info.user?.real_name || info.user?.name || 'Unknown',
        });
        teamUserIds.push(teamMember.id);
      }

      // Get actor user
      const actorInfo = await client.users.info({ user: userId });
      const actor = await userService.getOrCreateFromSlack({
        slackUserId: userId,
        email: actorInfo.user?.profile?.email || `${userId}@slack.local`,
        fullName: actorInfo.user?.real_name || actorInfo.user?.name || 'Unknown',
      });

      // Update deal
      const deal = await dealService.assignOwner({
        dealId,
        ownerUserId: owner.id,
        teamUserIds,
        status,
        actorUserId: actor.id,
      });

      // Update Slack card and post reply
      if (deal.slackThread) {
        await client.chat.update({
          channel: deal.slackThread.channelId,
          ts: deal.slackThread.rootMessageTs,
          blocks: buildDealCardBlocks(deal),
        });

        await client.chat.postMessage({
          channel: deal.slackThread.channelId,
          thread_ts: deal.slackThread.threadTs,
          blocks: buildThreadReplyBlocks('owner_assigned', {
            ownerSlackId,
            status,
          }),
        });
      }

      logger.info('Owner assigned via modal', { dealId, ownerUserId: owner.id });
    } catch (error) {
      logger.error('Error handling assign owner submission', { error });
    }
  });

  // Set Next Step submission
  app.view('set_next_step_submit', async ({ ack, body, view, client }) => {
    await ack();

    try {
      const metadata = JSON.parse(view.private_metadata);
      const dealId = metadata.dealId;
      const userId = body.user.id;

      // Extract values
      const nextStepText =
        view.state.values.next_step_block.next_step_input.value!;
      const dueDateStr =
        view.state.values.due_date_block.due_date_input.selected_date!;
      const dueAt = parseISO(dueDateStr);

      const blockerToggle =
        view.state.values.blocker_toggle_block?.blocker_toggle?.selected_options ||
        [];
      const isBlocked = blockerToggle.some((o) => o.value === 'blocked');

      const blockerReason = isBlocked
        ? (view.state.values.blocker_reason_block?.blocker_reason_select
            ?.selected_option?.value as BlockerReason)
        : undefined;
      const blockerNotes = isBlocked
        ? view.state.values.blocker_notes_block?.blocker_notes_input?.value
        : undefined;

      const createTaskToggle =
        view.state.values.create_task_block?.create_task_toggle
          ?.selected_options || [];
      const shouldCreateTask = createTaskToggle.some(
        (o) => o.value === 'create_task'
      );

      // Get actor
      const actorInfo = await client.users.info({ user: userId });
      const actor = await userService.getOrCreateFromSlack({
        slackUserId: userId,
        email: actorInfo.user?.profile?.email || `${userId}@slack.local`,
        fullName: actorInfo.user?.real_name || actorInfo.user?.name || 'Unknown',
      });

      // Update deal
      const deal = await dealService.setNextStep({
        dealId,
        nextStepText,
        dueAt,
        blocker: blockerReason,
        blockerNotes,
        actorUserId: actor.id,
      });

      // Create task if requested
      if (shouldCreateTask) {
        await dealService.createTask({
          dealId,
          type: TaskType.other,
          title: nextStepText,
          assigneeUserId: deal.owner?.id,
          dueAt,
          createdByUserId: actor.id,
        });
      }

      // Update Slack
      if (deal.slackThread) {
        await client.chat.update({
          channel: deal.slackThread.channelId,
          ts: deal.slackThread.rootMessageTs,
          blocks: buildDealCardBlocks(deal),
        });

        await client.chat.postMessage({
          channel: deal.slackThread.channelId,
          thread_ts: deal.slackThread.threadTs,
          blocks: buildThreadReplyBlocks('next_step_set', {
            nextStepText,
            dueAt,
          }),
        });
      }

      logger.info('Next step set via modal', { dealId, nextStepText });
    } catch (error) {
      logger.error('Error handling set next step submission', { error });
    }
  });

  // Update Status submission
  app.view('update_status_submit', async ({ ack, body, view, client }) => {
    await ack();

    try {
      const metadata = JSON.parse(view.private_metadata);
      const dealId = metadata.dealId;
      const currentStage = metadata.currentStage as DealStage;
      const userId = body.user.id;

      // Extract values
      const status = view.state.values.status_block.status_select.selected_option
        ?.value as DealStatus;

      const blockerReason =
        status === DealStatus.blocked
          ? (view.state.values.blocker_reason_block?.blocker_reason_select
              ?.selected_option?.value as BlockerReason)
          : undefined;
      const blockerNotes =
        status === DealStatus.blocked
          ? view.state.values.blocker_notes_block?.blocker_notes_input?.value
          : undefined;

      const stageChangeToggle =
        view.state.values.stage_change_block?.stage_change_toggle
          ?.selected_options || [];
      const shouldChangeStage = stageChangeToggle.some(
        (o) => o.value === 'change_stage'
      );
      const newStage = shouldChangeStage
        ? (view.state.values.new_stage_block?.new_stage_select?.selected_option
            ?.value as DealStage)
        : undefined;

      // Get actor
      const actorInfo = await client.users.info({ user: userId });
      const actor = await userService.getOrCreateFromSlack({
        slackUserId: userId,
        email: actorInfo.user?.profile?.email || `${userId}@slack.local`,
        fullName: actorInfo.user?.real_name || actorInfo.user?.name || 'Unknown',
      });

      // Get previous status for reply
      const previousDeal = await dealService.getDealById(dealId);
      const previousStatus = previousDeal?.status;

      // Update deal
      const deal = await dealService.updateStatus({
        dealId,
        status,
        stage: newStage,
        blocker: blockerReason,
        blockerNotes,
        actorUserId: actor.id,
      });

      // Update Slack
      if (deal.slackThread) {
        await client.chat.update({
          channel: deal.slackThread.channelId,
          ts: deal.slackThread.rootMessageTs,
          blocks: buildDealCardBlocks(deal),
        });

        await client.chat.postMessage({
          channel: deal.slackThread.channelId,
          thread_ts: deal.slackThread.threadTs,
          blocks: buildThreadReplyBlocks('status_changed', {
            previousStatus,
            newStatus: status,
          }),
        });
      }

      logger.info('Status updated via modal', { dealId, status });
    } catch (error) {
      logger.error('Error handling update status submission', { error });
    }
  });

  // Add Task submission
  app.view('add_task_submit', async ({ ack, body, view, client }) => {
    await ack();

    try {
      const metadata = JSON.parse(view.private_metadata);
      const dealId = metadata.dealId;
      const userId = body.user.id;

      // Extract values
      const taskType = view.state.values.task_type_block.task_type_select
        .selected_option?.value as TaskType;
      const title = view.state.values.title_block.title_input.value!;
      const assigneeSlackId =
        view.state.values.assignee_block?.assignee_select?.selected_user;
      const dueDateStr =
        view.state.values.due_date_block?.due_date_input?.selected_date;
      const dueAt = dueDateStr ? parseISO(dueDateStr) : undefined;
      const notes = view.state.values.notes_block?.notes_input?.value;

      // Get actor
      const actorInfo = await client.users.info({ user: userId });
      const actor = await userService.getOrCreateFromSlack({
        slackUserId: userId,
        email: actorInfo.user?.profile?.email || `${userId}@slack.local`,
        fullName: actorInfo.user?.real_name || actorInfo.user?.name || 'Unknown',
      });

      // Get assignee if specified
      let assigneeUserId: string | undefined;
      if (assigneeSlackId) {
        const assigneeInfo = await client.users.info({ user: assigneeSlackId });
        const assignee = await userService.getOrCreateFromSlack({
          slackUserId: assigneeSlackId,
          email:
            assigneeInfo.user?.profile?.email || `${assigneeSlackId}@slack.local`,
          fullName:
            assigneeInfo.user?.real_name || assigneeInfo.user?.name || 'Unknown',
        });
        assigneeUserId = assignee.id;
      }

      // Create task
      const task = await dealService.createTask({
        dealId,
        type: taskType,
        title,
        assigneeUserId,
        dueAt,
        notes,
        createdByUserId: actor.id,
      });

      // Get deal for Slack update
      const deal = await dealService.getDealById(dealId);
      if (deal?.slackThread) {
        await client.chat.postMessage({
          channel: deal.slackThread.channelId,
          thread_ts: deal.slackThread.threadTs,
          blocks: buildThreadReplyBlocks('task_created', {
            title,
            dueAt,
          }),
        });
      }

      logger.info('Task created via modal', { dealId, taskId: task.id, title });
    } catch (error) {
      logger.error('Error handling add task submission', { error });
    }
  });

  // Archive submission
  app.view('archive_submit', async ({ ack, body, view, client }) => {
    await ack();

    try {
      const metadata = JSON.parse(view.private_metadata);
      const dealId = metadata.dealId;
      const userId = body.user.id;

      // Extract values
      const disposition = view.state.values.disposition_block.disposition_select
        .selected_option?.value as 'passed' | 'archived';
      const reason = view.state.values.reason_block?.reason_input?.value;
      const reengagementTag =
        view.state.values.reengage_tag_block?.reengage_tag_input?.value;

      // Get actor
      const actorInfo = await client.users.info({ user: userId });
      const actor = await userService.getOrCreateFromSlack({
        slackUserId: userId,
        email: actorInfo.user?.profile?.email || `${userId}@slack.local`,
        fullName: actorInfo.user?.real_name || actorInfo.user?.name || 'Unknown',
      });

      // Archive deal
      const deal = await dealService.archiveDeal({
        dealId,
        disposition,
        reason,
        reengagementTag,
        actorUserId: actor.id,
      });

      // Update Slack
      if (deal.slackThread) {
        await client.chat.update({
          channel: deal.slackThread.channelId,
          ts: deal.slackThread.rootMessageTs,
          blocks: buildDealCardBlocks(deal),
        });

        await client.chat.postMessage({
          channel: deal.slackThread.channelId,
          thread_ts: deal.slackThread.threadTs,
          blocks: buildThreadReplyBlocks('archived', {
            disposition,
            reason,
          }),
        });
      }

      logger.info('Deal archived via modal', { dealId, disposition });
    } catch (error) {
      logger.error('Error handling archive submission', { error });
    }
  });

  // Add Note submission
  app.view('add_note_submit', async ({ ack, body, view, client }) => {
    await ack();

    try {
      const metadata = JSON.parse(view.private_metadata);
      const dealId = metadata.dealId;
      const userId = body.user.id;

      // Extract values
      const noteBody = view.state.values.note_block.note_input.value!;

      // Get actor
      const actorInfo = await client.users.info({ user: userId });
      const actor = await userService.getOrCreateFromSlack({
        slackUserId: userId,
        email: actorInfo.user?.profile?.email || `${userId}@slack.local`,
        fullName: actorInfo.user?.real_name || actorInfo.user?.name || 'Unknown',
      });

      // Add note
      await dealService.addNote({
        dealId,
        body: noteBody,
        authorUserId: actor.id,
      });

      // Post to thread
      const deal = await dealService.getDealById(dealId);
      if (deal?.slackThread) {
        await client.chat.postMessage({
          channel: deal.slackThread.channelId,
          thread_ts: deal.slackThread.threadTs,
          text: `📝 *Note added by <@${userId}>:*\n${noteBody}`,
        });
      }

      logger.info('Note added via modal', { dealId });
    } catch (error) {
      logger.error('Error handling add note submission', { error });
    }
  });
}
