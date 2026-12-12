import type { Activity, DisruptionKind, Plan } from './schemas';
import { wallToEpoch } from './time';

export interface OfflineInterpretation {
  kind: DisruptionKind;
  targetIds: string[];
  delayMin: number | null;
  durationUnknown: boolean;
  resourceId: string | null;
  unavailableUntil: number | null;
  summary: string;
  missing: string[];
  confidence: 'high' | 'low';
}

function durationMinutes(text: string): number | null {
  const m = text.match(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/);
  if (!m) return null;
  const value = Number(m[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = m[2];
  return Math.round(/^h/.test(unit) ? value * 60 : value);
}

function wallTimeFrom(text: string): { hhmm: string; afterNoon: boolean } | null {
  const m = text.match(/\b(?:until|by|at|from)\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
  if (!m) return null;
  let hour = Number(m[1]);
  const minute = Number(m[2] ?? '0');
  const suffix = m[3];
  if (suffix === 'pm' && hour < 12) hour += 12;
  if (suffix === 'am' && hour === 12) hour = 0;
  if (hour > 23 || minute > 59) return null;
  return { hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`, afterNoon: suffix === 'pm' };
}

/** Longest title mentioned in the text wins; ambiguity is reported, never guessed. */
function matchActivities(text: string, plan: Plan): Activity[] {
  const lower = text.toLowerCase();
  const candidates = plan.activities.filter((a) => {
    const title = a.title.toLowerCase();
    return title.length >= 3 && lower.includes(title);
  });
  if (candidates.length > 1) {
    const longest = Math.max(...candidates.map((a) => a.title.length));
    return candidates.filter((a) => a.title.length === longest);
  }
  return candidates;
}

function matchResource(text: string, plan: Plan): string | null {
  const lower = text.toLowerCase();
  const found = plan.resources.filter((r) => lower.includes(r.name.toLowerCase()));
  return found.length === 1 ? found[0].id : null;
}

/**
 * Deliberately small: only clear, common phrases. Uncertain text returns null
 * so the guided flow opens instead of inventing an interpretation.
 */
export function interpretOffline(text: string, plan: Plan): OfflineInterpretation | null {
  const raw = text.trim();
  if (raw.length < 4) return null;
  const lower = raw.toLowerCase();
  const targets = matchActivities(raw, plan);
  const target = targets.length === 1 ? targets[0] : null;
  const minutes = durationMinutes(lower);
  const time = wallTimeFrom(lower);
  const missing: string[] = [];

  if (/\b(cancel(?:led|ed)?|call(?:ed)? off|no longer happening)\b/.test(lower)) {
    if (!target) missing.push('Which activity was cancelled?');
    return {
      kind: 'cancelled',
      targetIds: target ? [target.id] : [],
      delayMin: null,
      durationUnknown: false,
      resourceId: null,
      unavailableUntil: null,
      summary: target ? `${target.title} was cancelled.` : 'Something was cancelled.',
      missing,
      confidence: target ? 'high' : 'low',
    };
  }

  if (/\b(not available|unavailable|water is off|no water|power is out|internet is down|is off)\b/.test(lower)) {
    const resourceId = matchResource(raw, plan);
    if (!resourceId) missing.push('Which thing is unavailable?');
    const until = time ? wallToEpoch(plan.localDate, time.hhmm, plan.timeZone).epoch : null;
    if (!time) missing.push('When will it be available again? (or say that you do not know)');
    return {
      kind: 'resource-unavailable',
      targetIds: [],
      delayMin: null,
      durationUnknown: false,
      resourceId,
      unavailableUntil: until,
      summary: resourceId
        ? `${plan.resources.find((r) => r.id === resourceId)?.name ?? 'A resource'} is unavailable${time ? ` until ${time.hhmm}` : ''}.`
        : 'Something you need is unavailable.',
      missing,
      confidence: resourceId ? 'high' : 'low',
    };
  }

  if (/\b(late|delayed|delay|longer|over|overrun|running behind)\b/.test(lower)) {
    const kind: DisruptionKind = /\b(longer|over|overrun|taking)\b/.test(lower) ? 'overrun' : 'delay';
    if (!target) missing.push('Which activity is affected?');
    if (minutes === null) missing.push('How many minutes?');
    return {
      kind,
      targetIds: target ? [target.id] : [],
      delayMin: minutes,
      durationUnknown: minutes === null,
      resourceId: null,
      unavailableUntil: null,
      summary:
        target && minutes !== null
          ? kind === 'overrun'
            ? `${target.title} is taking ${minutes} minutes longer.`
            : `${target.title} starts ${minutes} minutes late.`
          : 'Something is taking longer or starting later.',
      missing,
      confidence: target && minutes !== null ? 'high' : 'low',
    };
  }

  if (/\b(new (meeting|appointment|commitment|task)|something came up|someone needs me)\b/.test(lower)) {
    missing.push('What is it, when does it start, and how long does it take?');
    return {
      kind: 'new-commitment',
      targetIds: [],
      delayMin: null,
      durationUnknown: false,
      resourceId: null,
      unavailableUntil: null,
      summary: 'Something new came up.',
      missing,
      confidence: 'low',
    };
  }

  if (/\b(need to stop|stop early|lighter day|less today|fewer things)\b/.test(lower)) {
    if (!time) missing.push('When do you want to stop?');
    return {
      kind: 'reduced-capacity',
      targetIds: [],
      delayMin: null,
      durationUnknown: false,
      resourceId: null,
      unavailableUntil: null,
      summary: time ? `You want to stop by ${time.hhmm}.` : 'You want a lighter day.',
      missing,
      confidence: time ? 'high' : 'low',
    };
  }

  return null;
}
