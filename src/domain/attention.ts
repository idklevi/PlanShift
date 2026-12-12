import type {
  Activity,
  Category,
  CheckinResponse,
  DisruptionKind,
  Plan,
  Status,
  TransportDetails,
  TransportMode,
} from './schemas';

/**
 * Attention is derived, never persisted as a second source of truth.
 * The clock can raise a question; only the person can change an activity.
 */
export type AttentionKind =
  | 'transport-cancelled'
  | 'transport-diverted'
  | 'transport-delayed'
  | 'transport-missed'
  | 'transport-board'
  | 'transport-arrival'
  | 'transport-catch'
  | 'activity-start'
  | 'activity-progress'
  | 'activity-overdue'
  | 'deadline-soon'
  | 'appointment-soon';

export type AttentionActionKind = 'status' | 'recovery' | 'focus' | 'snooze' | 'dismiss';

export interface AttentionAction {
  id: string;
  label: string;
  kind: AttentionActionKind;
  response?: CheckinResponse;
  status?: Status;
  disruption?: DisruptionKind;
  primary?: boolean;
}

export interface AttentionItem {
  /** Stable while the question stays the same; used to deduplicate prompts. */
  id: string;
  activityId: string;
  kind: AttentionKind;
  urgency: number;
  title: string;
  message: string;
  actions: AttentionAction[];
}

export interface ContextAction {
  id: string;
  label: string;
  kind: 'status' | 'recovery' | 'focus' | 'transport';
  status?: Status;
  disruption?: DisruptionKind;
}

export const CHECKIN_LABELS: Record<CheckinResponse, string> = {
  'on-my-way': 'On my way',
  waiting: 'Waiting',
  boarded: 'Boarded',
  arrived: 'Arrived',
  missed: 'I missed it',
  delayed: 'Delayed',
  'still-working': 'Still working',
  completed: 'Done',
  starting: 'Starting now',
  skipped: 'Not doing it',
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

function minutes(n: number): number {
  return n * MINUTE;
}

function titleOf(a: Activity): string {
  return a.title.length > 70 ? `${a.title.slice(0, 67)}…` : a.title;
}

function effectiveDeparture(t: TransportDetails): number | null {
  return t.actualDeparture ?? t.expectedDeparture ?? t.scheduledDeparture ?? null;
}

function effectiveArrival(t: TransportDetails): number | null {
  return t.actualArrival ?? t.expectedArrival ?? t.scheduledArrival ?? null;
}

function isOpen(a: Activity): boolean {
  return a.status !== 'completed' && a.status !== 'skipped' && a.status !== 'cancelled' && a.status !== 'deferred';
}

function dismissedRecently(a: Activity, kind: AttentionKind, now: number): boolean {
  const at = a.checkin?.dismissedAt;
  return Boolean(at && now - at < minutes(90));
}

function snoozed(a: Activity, now: number): boolean {
  const until = a.checkin?.snoozedUntil;
  return Boolean(until && until > now);
}

function kindFromTitle(title: string): 'meeting' | 'assignment' | 'appointment' | 'personal' | 'task' {
  const t = title.toLowerCase();
  if (/\b(meeting|lecture|class|call|interview|standup|presentation|seminar|viva)\b/.test(t)) return 'meeting';
  if (/\b(assignment|homework|project|study|revision|exam|thesis|report|reading)\b/.test(t)) return 'assignment';
  if (/\b(appointment|doctor|dentist|clinic|hospital|bank|interview|admission)\b/.test(t)) return 'appointment';
  if (/\b(lunch|dinner|breakfast|walk|gym|family|friend|personal|shower|rest)\b/.test(t)) return 'personal';
  return 'task';
}

function transportNoun(mode: TransportMode): string {
  switch (mode) {
    case 'train':
      return 'train';
    case 'metro':
      return 'metro';
    case 'bus':
      return 'bus';
    case 'water-metro':
      return 'ferry';
    case 'walk':
      return 'walk';
    case 'road':
      return 'ride';
    default:
      return 'journey';
  }
}

function serviceText(t: TransportDetails): string {
  const name = t.serviceName && t.serviceName !== t.serviceNumber ? t.serviceName : null;
  const label = [t.serviceNumber, name].filter(Boolean).join(' ');
  return label ? `${label} ` : '';
}

/** Category-aware wording and actions. This is reusable, not per-activity code. */
export function contextActions(a: Activity): ContextAction[] {
  if (!isOpen(a)) return [];
  const kind = kindFromTitle(a.title);
  const actions: ContextAction[] = [];
  if (a.transport) {
    if (a.status !== 'in-progress') actions.push({ id: 'on-way', label: 'I’m on my way', kind: 'status', status: 'in-progress' });
    actions.push({ id: 'missed', label: 'I missed it', kind: 'recovery', disruption: 'missed' });
    actions.push({ id: 'delayed', label: 'It is delayed', kind: 'recovery', disruption: 'delay' });
  } else if (kind === 'meeting') {
    actions.push({ id: 'join', label: a.status === 'in-progress' ? 'Finish meeting' : 'Join / start', kind: 'status', status: a.status === 'in-progress' ? 'completed' : 'in-progress' });
    actions.push({ id: 'moved', label: 'It moved or ran late', kind: 'recovery', disruption: 'delay' });
  } else if (kind === 'assignment') {
    actions.push({ id: 'work', label: a.status === 'in-progress' ? 'Mark progress done' : 'Start working', kind: 'status', status: a.status === 'in-progress' ? 'completed' : 'in-progress' });
    actions.push({ id: 'more-time', label: 'I need more time', kind: 'recovery', disruption: 'overrun' });
  } else if (kind === 'appointment') {
    actions.push({ id: 'attended', label: 'Mark attended', kind: 'status', status: 'completed' });
    actions.push({ id: 'late', label: 'I’m running late', kind: 'recovery', disruption: 'delay' });
  } else if (kind === 'personal') {
    actions.push({ id: 'start', label: a.status === 'in-progress' ? 'Mark done' : 'Start', kind: 'status', status: a.status === 'in-progress' ? 'completed' : 'in-progress' });
    actions.push({ id: 'skip', label: 'Skip for now', kind: 'status', status: 'skipped' });
  } else {
    actions.push({ id: 'start', label: a.status === 'in-progress' ? 'Mark done' : 'Start', kind: 'status', status: a.status === 'in-progress' ? 'completed' : 'in-progress' });
    actions.push({ id: 'reschedule', label: 'Reschedule', kind: 'recovery', disruption: 'rescheduled' });
  }
  actions.push({ id: 'one-step', label: 'Open One-Step', kind: 'focus' });
  return actions;
}

function transportAttention(a: Activity, now: number, reduced = false): AttentionItem | null {
  const t = a.transport;
  if (!t || snoozed(a, now)) return null;
  const dep = effectiveDeparture(t);
  const arr = effectiveArrival(t);
  const noun = transportNoun(t.mode);
  const destination = t.to.name;
  const service = serviceText(t);
  const place = `${service}${noun} to ${destination}`.replace(/\s+/g, ' ').trim();
  const check = a.checkin?.response;

  if (t.status === 'cancelled' && !dismissedRecently(a, 'transport-cancelled', now)) {
    return {
      id: `${a.id}:cancelled`,
      activityId: a.id,
      kind: 'transport-cancelled',
      urgency: 100,
      title: `Your ${place} is cancelled`,
      message: 'This is a provider or manual report, not a guess. PlanShift can look for a replacement, but will not invent a service.',
      actions: [
        { id: 'find', label: 'Find another way', kind: 'recovery', disruption: 'cancelled', primary: true },
        { id: 'dismiss', label: 'Keep the day as it is', kind: 'dismiss' },
      ],
    };
  }

  if ((t.status === 'diverted' || t.status === 'skipped-station') && !dismissedRecently(a, 'transport-diverted', now)) {
    return {
      id: `${a.id}:diverted`,
      activityId: a.id,
      kind: 'transport-diverted',
      urgency: 98,
      title: `Your ${place} no longer serves this plan`,
      message: 'The reported route changed. Check the platform or official enquiry before travelling; PlanShift cannot promise an alternative.',
      actions: [
        { id: 'find', label: 'Review alternatives', kind: 'recovery', disruption: 'cancelled', primary: true },
        { id: 'dismiss', label: 'I will check at the station', kind: 'dismiss' },
      ],
    };
  }

  if (check === 'missed' && !dismissedRecently(a, 'transport-missed', now)) {
    return {
      id: `${a.id}:missed-confirmed`,
      activityId: a.id,
      kind: 'transport-missed',
      urgency: 100,
      title: `You reported missing the ${place}`,
      message: 'Nothing has been moved yet. Find a real alternative, or keep the rest of the day and decide later.',
      actions: [
        { id: 'find', label: 'Find a real alternative', kind: 'recovery', disruption: 'missed', primary: true },
        { id: 'dismiss', label: 'Not now', kind: 'dismiss' },
      ],
    };
  }

  if (t.status === 'delayed' && (t.delayMin ?? 0) >= 10 && dep && now >= dep - 3 * HOUR && now <= dep + 20 * MINUTE && check !== 'boarded' && check !== 'missed') {
    if (!dismissedRecently(a, 'transport-delayed', now)) {
      const delay = t.delayMin ? ` by about ${t.delayMin} min` : '';
      return {
        id: `${a.id}:delayed:${t.delayMin ?? 'unknown'}`,
        activityId: a.id,
        kind: 'transport-delayed',
        urgency: 84,
        title: `Your ${place} is delayed${delay}`,
        message: 'The expected time comes from the current report. It can change again; PlanShift has not moved anything.',
        actions: [
          { id: 'waiting', label: 'I’m still waiting', kind: 'status', response: 'waiting', primary: true },
          { id: 'on-way', label: 'I’m on my way', kind: 'status', response: 'on-my-way' },
          { id: 'boarded', label: 'I’m already aboard', kind: 'status', response: 'boarded' },
          { id: 'missed', label: 'I can’t catch it', kind: 'recovery', disruption: 'missed' },
          { id: 'unknown', label: 'I’m not sure when it will arrive', kind: 'recovery', disruption: 'delay' },
          { id: 'alternatives', label: 'Show my other options', kind: 'recovery', disruption: 'delay' },
          { id: 'snooze', label: 'Answer later', kind: 'snooze' },
        ],
      };
    }
  }

  if (check === 'boarded' && arr && now >= arr - 10 * MINUTE && now <= arr + 90 * MINUTE) {
    if (!dismissedRecently(a, 'transport-arrival', now)) {
      return {
        id: `${a.id}:arrival`,
        activityId: a.id,
        kind: 'transport-arrival',
        urgency: 68,
        title: `Has the ${place} reached ${destination}?`,
        message: 'Marking arrival lets PlanShift check what comes next. It will not mark later activities done.',
        actions: [
          { id: 'arrived', label: 'Yes, I’ve arrived', kind: 'status', response: 'arrived', status: 'completed', primary: true },
          { id: 'late', label: 'Not yet — it is late', kind: 'recovery', disruption: 'delay' },
          { id: 'snooze', label: 'Ask me in 15 min', kind: 'snooze' },
        ],
      };
    }
  }

  // Ask about boarding at the natural moment, then once more just after departure.
  const beforeWindow = (check === 'on-my-way' || check === 'waiting') ? 20 : reduced ? 35 : 90;
  if (dep && check !== 'boarded' && check !== 'missed' && check !== 'arrived') {
    if (now >= dep - minutes(beforeWindow) && now <= dep + minutes(20)) {
      const boardingQuestion = check === 'on-my-way' || check === 'waiting';
      if (!dismissedRecently(a, 'transport-board', now)) {
        return {
          id: `${a.id}:board:${boardingQuestion ? 'ready' : 'catch'}`,
          activityId: a.id,
          kind: 'transport-board',
          urgency: 92,
          title: boardingQuestion ? 'Were you able to board your train?' : `Are you on your way for the ${place}?`,
          message: boardingQuestion
            ? 'Tell PlanShift what is actually happening. The departure time alone will not change your status.'
            : 'Scheduled departure is shown on the card. Times may change; check the station display.',
          actions: boardingQuestion
            ? [
                { id: 'boarded', label: 'Yes, I boarded.', kind: 'status', response: 'boarded', primary: true },
                { id: 'missed', label: 'I missed it.', kind: 'recovery', disruption: 'missed' },
                { id: 'waiting', label: 'I’m still waiting.', kind: 'status', response: 'waiting' },
                { id: 'on-way', label: 'I’m on my way.', kind: 'status', response: 'on-my-way' },
                { id: 'delayed', label: 'It is delayed.', kind: 'recovery', disruption: 'delay' },
                { id: 'snooze', label: 'Answer later.', kind: 'snooze' },
              ]
            : [
                { id: 'boarded', label: 'Yes, I boarded.', kind: 'status', response: 'boarded', primary: true },
                { id: 'missed', label: 'I missed it.', kind: 'recovery', disruption: 'missed' },
                { id: 'waiting', label: 'I’m still waiting.', kind: 'status', response: 'waiting' },
                { id: 'on-way', label: 'I’m on my way.', kind: 'status', response: 'on-my-way' },
                { id: 'delayed', label: 'It is delayed.', kind: 'recovery', disruption: 'delay' },
                { id: 'snooze', label: 'Answer later.', kind: 'snooze' },
              ],
        };
      }
    }
    if (now > dep + minutes(20) && now <= dep + minutes(4 * 60) && !dismissedRecently(a, 'transport-catch', now)) {
      return {
        id: `${a.id}:catch`,
        activityId: a.id,
        kind: 'transport-catch',
        urgency: 90,
        title: 'Were you able to board your train?',
        message: 'PlanShift has not marked it missed. A late departure does not prove you caught it either.',
        actions: [
          { id: 'boarded', label: 'Yes, I boarded.', kind: 'status', response: 'boarded', primary: true },
          { id: 'missed', label: 'I missed it.', kind: 'recovery', disruption: 'missed' },
          { id: 'waiting', label: 'I’m still waiting.', kind: 'status', response: 'waiting' },
          { id: 'on-way', label: 'I’m on my way.', kind: 'status', response: 'on-my-way' },
          { id: 'delayed', label: 'It is delayed.', kind: 'recovery', disruption: 'delay' },
          { id: 'snooze', label: 'Answer later.', kind: 'snooze' },
        ],
      };
    }
  }
  return null;
}

function genericAttention(a: Activity, now: number, reduced = false): AttentionItem | null {
  if (snoozed(a, now)) return null;
  const kind = kindFromTitle(a.title);
  const start = a.scheduled?.start ?? null;
  const end = a.scheduled?.end ?? (a.status === 'in-progress' && a.actualStart ? a.actualStart + a.remainingMin * MINUTE : null);

  if (a.status === 'in-progress' && end && now >= end + 10 * MINUTE && now <= end + 6 * HOUR) {
    if (dismissedRecently(a, 'activity-progress', now)) return null;
    const late = Math.round((now - end) / MINUTE);
    return {
      id: `${a.id}:progress`,
      activityId: a.id,
      kind: 'activity-progress',
      urgency: late > 60 ? 78 : 66,
      title: kind === 'assignment' ? 'Is the work still going?' : `Still working on “${titleOf(a)}”?`,
      message: `It was expected to finish ${late < 60 ? `${late} min` : `${Math.round(late / 60)} hr`} ago. You can finish, take more time, or stop for now.`,
      actions: [
        { id: 'done', label: 'Done', kind: 'status', response: 'completed', status: 'completed', primary: true },
        { id: 'more', label: 'I need more time', kind: 'recovery', disruption: 'overrun' },
        { id: 'skip', label: 'Stop for now', kind: 'status', response: 'skipped', status: 'skipped' },
        { id: 'snooze', label: 'Ask me later', kind: 'snooze' },
      ],
    };
  }

  if (a.status === 'planned' && start && now >= start - (reduced ? 5 : 10) * MINUTE && now <= start + 20 * MINUTE) {
    if (dismissedRecently(a, 'activity-start', now)) return null;
    const late = now > start + 5 * MINUTE;
    const noun = kind === 'meeting' ? 'meeting' : kind === 'appointment' ? 'appointment' : 'activity';
    return {
      id: `${a.id}:start`,
      activityId: a.id,
      kind: 'activity-start',
      urgency: kind === 'meeting' || kind === 'appointment' ? 86 : 62,
      title: late ? `Has the ${noun} started?` : kind === 'meeting' ? 'Is your meeting starting?' : `Ready to start “${titleOf(a)}”?`,
      message: 'Nothing changes until you answer. Starting early or leaving it for later are both allowed.',
      actions: [
        { id: 'start', label: kind === 'meeting' ? 'Join / start' : 'Start now', kind: 'status', response: 'starting', status: 'in-progress', primary: true },
        { id: 'done', label: 'Already done', kind: 'status', response: 'completed', status: 'completed' },
        { id: 'skip', label: 'Not doing it now', kind: 'status', response: 'skipped', status: 'skipped' },
        { id: 'snooze', label: 'Ask me in 10 min', kind: 'snooze' },
      ],
    };
  }

  if (a.status === 'planned' && end && now > end + 25 * MINUTE && now <= end + 6 * HOUR) {
    if (dismissedRecently(a, 'activity-overdue', now)) return null;
    return {
      id: `${a.id}:overdue`,
      activityId: a.id,
      kind: 'activity-overdue',
      urgency: a.priority === 'essential' ? 82 : 58,
      title: `What happened with “${titleOf(a)}”?`,
      message: 'Its planned time has passed, but it is not a failure. Mark it done, leave it, or make a new plan.',
      actions: [
        { id: 'done', label: 'It’s done', kind: 'status', response: 'completed', status: 'completed', primary: true },
        { id: 'skip', label: 'Not doing it', kind: 'status', response: 'skipped', status: 'skipped' },
        { id: 'reschedule', label: 'Find another time', kind: 'recovery', disruption: 'rescheduled' },
        { id: 'snooze', label: 'Ask me later', kind: 'snooze' },
      ],
    };
  }

  if (a.deadline && a.deadline > now && a.deadline <= now + 90 * MINUTE && a.status !== 'completed') {
    if (dismissedRecently(a, 'deadline-soon', now)) return null;
    const left = Math.max(1, Math.round((a.deadline - now) / MINUTE));
    return {
      id: `${a.id}:deadline`,
      activityId: a.id,
      kind: 'deadline-soon',
      urgency: a.priority === 'essential' ? 88 : 64,
      title: `“${titleOf(a)}” is due in ${left} min`,
      message: 'This deadline is protected from automatic moves. You can finish it or ask PlanShift to find a feasible window.',
      actions: [
        { id: 'start', label: 'Work on it now', kind: 'status', response: 'starting', status: 'in-progress', primary: true },
        { id: 'done', label: 'Mark done', kind: 'status', response: 'completed', status: 'completed' },
        { id: 'reschedule', label: 'Review the deadline', kind: 'recovery', disruption: 'rescheduled' },
      ],
    };
  }
  return null;
}

export function attentionFor(a: Activity, now: number, reduced = false): AttentionItem | null {
  if (!isOpen(a)) return null;
  return transportAttention(a, now, reduced) ?? genericAttention(a, now, reduced);
}

/** All current questions, highest urgency first. The UI renders only the first. */
export function deriveAttention(plan: Plan, now: number): AttentionItem[] {
  const reduced = plan.preferences.reducedCheckins === true;
  return plan.activities
    .map((a) => attentionFor(a, now, reduced))
    .filter((x): x is AttentionItem => x !== null)
    .sort((a, b) => b.urgency - a.urgency || a.id.localeCompare(b.id));
}

export function primaryAttention(plan: Plan, now: number): AttentionItem | null {
  return deriveAttention(plan, now)[0] ?? null;
}

/**
 * A journey whose scheduled departure has passed still needs an explicit
 * answer, even when another activity is the highest-urgency prompt or the
 * normal boarding window has closed. Time passing is never treated as proof
 * that the person missed the train.
 */
export function unansweredTransportAttention(plan: Plan, now: number, excludeActivityId?: string): AttentionItem | null {
  const candidates = plan.activities
    .filter((activity) => {
      if (!activity.transport || !isOpen(activity) || activity.id === excludeActivityId) return false;
      if (snoozed(activity, now)) return false;
      const response = activity.checkin?.response;
      if (response === 'boarded' || response === 'missed' || response === 'arrived') return false;
      const departure = effectiveDeparture(activity.transport);
      return departure !== null && now >= departure && now <= departure + minutes(6 * HOUR);
    })
    .sort((a, b) => (effectiveDeparture(a.transport!) ?? 0) - (effectiveDeparture(b.transport!) ?? 0));
  const activity = candidates[0];
  if (!activity?.transport) return null;
  const transport = activity.transport;
  const noun = transportNoun(transport.mode);
  const service = serviceText(transport);
  const place = `${service}${noun} to ${transport.to.name}`.replace(/\s+/g, ' ').trim();
  return {
    id: `${activity.id}:follow-up`,
    activityId: activity.id,
    kind: 'transport-catch',
    urgency: 90,
    title: `What happened with your ${place}?`,
    message: 'The scheduled departure has passed. That does not prove you missed it. Tell PlanShift what is actually happening; nothing changes until you approve a new plan.',
    actions: [
      { id: 'boarded', label: 'I boarded.', kind: 'status', response: 'boarded', primary: true },
      { id: 'missed', label: 'I missed it.', kind: 'recovery', disruption: 'missed' },
      { id: 'waiting', label: 'I’m still waiting.', kind: 'status', response: 'waiting' },
      { id: 'delayed', label: 'It is delayed.', kind: 'recovery', disruption: 'delay' },
      { id: 'snooze', label: 'Answer later.', kind: 'snooze' },
    ],
  };
}

export function categoryLabel(category: Category): string {
  switch (category) {
    case 'study':
      return 'Study';
    case 'work':
      return 'Work';
    case 'travel':
      return 'Travel';
    case 'health':
      return 'Health';
    case 'social':
      return 'Social';
    case 'rest':
      return 'Rest';
    case 'personal':
      return 'Personal';
    default:
      return 'Other';
  }
}

export function transportFreshness(t: TransportDetails, now: number): { label: string; stale: boolean } {
  if (t.provenance === 'manual') return { label: 'Entered by you', stale: false };
  if (t.provenance === 'synthetic') return { label: 'Example data', stale: false };
  if (t.provenance === 'official-static') return { label: 'Official timetable — not live', stale: Boolean(t.stale) };
  if (!t.fetchedAt) return { label: 'Cached — time unknown', stale: true };
  const ageMin = Math.max(0, Math.round((now - t.fetchedAt) / MINUTE));
  const stale = Boolean(t.validUntil && t.validUntil < now) || ageMin > 30;
  const age = ageMin < 1 ? 'just now' : ageMin < 60 ? `${ageMin} min ago` : `${Math.round(ageMin / 60)} hr ago`;
  return {
    label: `${t.provenance === 'cached-provider' ? 'Cached' : 'Provider'} · ${age}${stale ? ' · may be out of date' : ''}`,
    stale,
  };
}
