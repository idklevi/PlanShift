import type { Change, Plan, Proposal } from './schemas';
import { formatDuration, formatRange, formatTime } from './time';
import { optionsFor } from './planner';

export interface Explanation {
  headline: string;
  facts: string[];
  perChange: { activityId: string; text: string }[];
  preserved: string[];
  uncertainty: string[];
  nextAction: string | null;
}

const REASON_TEXT: Record<string, string> = {
  moved_to_fit: 'to fit around what changed',
  moved_earlier: 'to an earlier time',
  extended_by_report: 'because you reported it is taking longer',
  shortened_to_fit: 'because there is not enough time for the full length',
  kept_as_planned: 'kept at its planned time',
  delayed_report: 'moved by the delay you reported',
  missed_reported: 'marked as missed, not completed',
  cancelled_by_report: 'marked cancelled because you reported it',
  new_commitment: 'added because something new came up',
  deferred_for_lighter_day: 'left off to keep today lighter',
  deferred_to_keep_day_feasible: 'left unscheduled because it did not fit',
  resource_alternative: 'switched to the alternative you saved',
  capacity_exceeded: 'outside the time you have available today',
  dependency_blocked: 'blocked until what it depends on is resolved',
  overlap_unresolved: 'still overlaps something else',
  resource_unknown: 'because you do not know when it will be available again',
  removed: 'removed from the plan',
  scheduled: 'scheduled for the first time',
  location_changed: 'at the new place you reported',
  other_reported: 'kept, with the change you reported noted',
};

function timeText(interval: { start: number; end: number } | null, tz: string): string {
  return interval ? formatRange(interval, tz) : 'unscheduled';
}

function changeTitle(c: Change): string {
  return c.after?.title ?? c.before?.title ?? 'Activity';
}

/** Plain-language summary shown under the review headline. */
export function recommendationReason(proposal: Proposal): string {
  const changed = proposal.changes.filter((c) => c.kind !== 'unchanged' && c.kind !== 'conflict');
  const conflicts = proposal.changes.filter((c) => c.kind === 'conflict');
  const fixedKept = proposal.changes.filter(
    (c) => c.kind === 'unchanged' && (c.after?.flexibility === 'fixed' || c.after?.locked),
  );

  if (proposal.status === 'infeasible') {
    if (conflicts.length > 0) {
      const names = conflicts.slice(0, 2).map(changeTitle);
      return `${names.join(' and ')} ${names.length === 1 ? 'is' : 'are'} double-booked. No automatic change can fix that without moving a fixed commitment.`;
    }
    return 'No automatic change can make this valid without moving one of your fixed commitments.';
  }
  if (changed.length === 0 && proposal.unresolved.length > 0) {
    return 'No activity has a workable time yet. Choose one of the options below.';
  }
  if (changed.length === 0) return 'Nothing needs to move. The current plan still fits.';
  if (changed.length === 1) {
    const c = changed[0];
    return `Only ${changeTitle(c)} changes. ${fixedKept.length > 0 ? `${fixedKept.slice(0, 2).map(changeTitle).join(' and ')} ${fixedKept.length === 1 ? 'stays' : 'stay'} unchanged.` : 'Everything else stays as it is.'}`;
  }
  return `It changes ${changed.length} activities and keeps ${fixedKept.length} fixed ${fixedKept.length === 1 ? 'commitment' : 'commitments'} unchanged.`;
}

export function explainProposal(proposal: Proposal, tz: string): Explanation {
  const changed = proposal.changes.filter((c) => c.kind !== 'unchanged' && c.kind !== 'conflict');
  const conflicts = proposal.changes.filter((c) => c.kind === 'conflict').length;
  const moved = changed.filter((c) => c.kind === 'move').length;
  const extended = changed.filter((c) => c.kind === 'extend').length;
  const shortened = changed.filter((c) => c.kind === 'shorten').length;
  const deferred = changed.filter((c) => c.kind === 'defer').length;
  const cancelled = changed.filter((c) => c.kind === 'cancel').length;
  const added = changed.filter((c) => c.kind === 'add').length;
  const replaced = changed.filter((c) => c.kind === 'replace').length;

  const facts: string[] = [];
  if (moved) facts.push(`${moved} ${moved === 1 ? 'activity moves' : 'activities move'}`);
  if (extended) facts.push(`${extended} ${extended === 1 ? 'activity takes longer' : 'activities take longer'}`);
  if (shortened) facts.push(`${shortened} ${shortened === 1 ? 'activity is' : 'activities are'} shorter`);
  if (deferred) facts.push(`${deferred} ${deferred === 1 ? 'activity is' : 'activities are'} left off for now`);
  if (cancelled) facts.push(`${cancelled} ${cancelled === 1 ? 'activity is' : 'activities are'} marked cancelled or missed`);
  if (added) facts.push(`${added} new ${added === 1 ? 'commitment is' : 'commitments are'} added`);
  if (replaced) facts.push(`${replaced} ${replaced === 1 ? 'activity uses' : 'activities use'} an approved alternative`);
  if (conflicts) facts.push(`${conflicts} ${conflicts === 1 ? 'commitment still overlaps' : 'commitments still overlap'}`);
  if (facts.length === 0) facts.push('Nothing needs to move');

  const perChange: { activityId: string; text: string }[] = [];
  for (const c of proposal.changes) {
    if (c.kind === 'unchanged') continue;
    const after = c.after;
    const before = c.before;
    const title = after?.title ?? before?.title ?? 'Activity';
    const reason = REASON_TEXT[c.reasonCode] ?? 'changed';
    let text: string;
    switch (c.kind) {
      case 'move':
        text = `${title} moves from ${timeText(before?.scheduled ?? null, tz)} to ${timeText(after?.scheduled ?? null, tz)}, ${reason}.`;
        break;
      case 'extend': {
        const beforeMin = before?.scheduled ? Math.round((before.scheduled.end - before.scheduled.start) / 60000) : 0;
        const afterMin = after?.scheduled ? Math.round((after.scheduled.end - after.scheduled.start) / 60000) : 0;
        const extra = Math.max(0, afterMin - beforeMin);
        text = `${title} now ends at ${after?.scheduled ? formatTime(after.scheduled.end, tz) : 'a later time'}, ${formatDuration(extra)} later than planned. Its planned work length stays ${formatDuration(before?.durationMin ?? beforeMin)}; the extra time is the overrun you reported.`;
        break;
      }
      case 'shorten': {
        const beforeMin = before?.scheduled ? Math.round((before.scheduled.end - before.scheduled.start) / 60000) : 0;
        const afterMin = after?.scheduled ? Math.round((after.scheduled.end - after.scheduled.start) / 60000) : 0;
        text = `${title} is shortened from ${formatDuration(beforeMin)} to ${formatDuration(afterMin)}, ${reason}.`;
        break;
      }
      case 'defer':
        text = `${title} is left off the schedule for now (${timeText(before?.scheduled ?? null, tz)} becomes free), ${reason}.`;
        break;
      case 'cancel':
        text = `${title} is ${after?.status === 'skipped' ? 'marked missed, not completed' : 'marked cancelled'}, ${reason}.`;
        break;
      case 'add':
        text = `${title} is added at ${timeText(after?.scheduled ?? null, tz)}, ${reason}.`;
        break;
      case 'replace':
        text = `${title} now uses the saved alternative, ${reason}.`;
        break;
      case 'conflict':
        text = `${title} still overlaps another commitment. This needs your decision.`;
        break;
      default:
        text = `${title} changed.`;
    }
    perChange.push({ activityId: c.activityId, text });
  }

  const preserved = proposal.changes
    .filter((c) => c.kind === 'unchanged')
    .slice(0, 12)
    .map((c) => c.after?.title ?? c.before?.title ?? 'Activity');

  const uncertainty: string[] = [];
  for (const u of proposal.unresolved) {
    const a = proposal.candidate.activities.find((x) => x.id === u.activityId);
    const label = a?.title ?? 'An activity';
    const reasonText: Record<string, string> = {
      fixed_conflict: 'collides with a protected commitment',
      deadline_impossible: 'cannot finish before its deadline',
      resource_unavailable: 'needs something that is not available',
      resource_unknown: 'needs something that is not available, and you do not know when it returns',
      dependency_blocked: 'is waiting on something else',
      capacity_exceeded: 'does not fit in the time you have left',
      travel_time_unknown: 'needs travel time that is not known',
      no_valid_window: 'has no workable time today',
      duration_too_long: 'is too long for the gaps left',
      user_deferred: 'is left off for now',
      activity_missing: 'no longer exists',
    };
    uncertainty.push(`${label} ${reasonText[u.reason] ?? 'could not be placed'}. Options: ${optionsFor(u.reason).join('; ')}.`);
  }

  let headline: string;
  if (proposal.status === 'infeasible') {
    headline = proposal.hardViolations.some((v) => /overlap/i.test(v))
      ? 'These commitments overlap.'
      : 'This change cannot be made safe automatically.';
  } else if (proposal.status === 'partial') {
    const names = proposal.unresolved
      .map((u) => proposal.candidate.activities.find((a) => a.id === u.activityId)?.title)
      .filter((x): x is string => Boolean(x));
    headline = names.length > 0
      ? `Most of your day can stay. ${names.slice(0, 2).join(' and ')} still ${names.length === 1 ? 'needs' : 'need'} a time.`
      : 'Most of your day can stay. One item still needs a decision.';
  } else if (changed.length === 0) {
    headline = 'Nothing needs to change. Your plan still works.';
  } else if (changed.length === 1) {
    headline = 'Only one thing needs to change.';
  } else {
    headline = 'Your day can be adjusted. Your fixed commitments stay put.';
  }

  const next = proposal.nextActionId
    ? proposal.candidate.activities.find((a) => a.id === proposal.nextActionId)?.title ?? null
    : null;

  return { headline, facts, perChange, preserved, uncertainty, nextAction: next };
}

export function summarizeChanges(plan: Plan, changes: Change[]): string {
  const n = changes.filter((c) => c.kind !== 'unchanged').length;
  if (n === 0) return 'No activities changed';
  return `${n} of ${plan.activities.length} activities changed`;
}
