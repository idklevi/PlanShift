import type { Activity, Plan, Status } from '../domain/schemas';
import { ActivityCard } from './ActivityCard';

interface TimelineProps {
  plan: Plan;
  now: number;
  conflictIds: Set<string>;
  onStatus: (id: string, status: Status) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleLock: (id: string) => void;
  hour12?: boolean;
}

interface Group {
  id: string;
  title: string;
  hint?: string;
  activities: Activity[];
  collapsed?: boolean;
}

function sortByTime(list: Activity[]): Activity[] {
  return [...list].sort((a, b) => {
    const ax = a.scheduled?.start ?? Number.MAX_SAFE_INTEGER;
    const bx = b.scheduled?.start ?? Number.MAX_SAFE_INTEGER;
    return ax - bx || a.title.localeCompare(b.title);
  });
}

export function Timeline({ plan, now, conflictIds, onStatus, onEdit, onDelete, onToggleLock, hour12 = false }: TimelineProps) {
  const active = plan.activities.filter((a) => a.status !== 'cancelled' && a.status !== 'skipped');
  const completed = plan.activities.filter((a) => a.status === 'completed');
  const closed = plan.activities.filter((a) => a.status === 'cancelled' || a.status === 'skipped');
  const inProgress = active.filter((a) => a.status === 'in-progress');
  const current = active.filter(
    (a) => a.status === 'planned' && a.scheduled !== null && now >= a.scheduled.start && now < a.scheduled.end,
  );
  const upcoming = active.filter(
    (a) =>
      a.status === 'planned' &&
      a.scheduled !== null &&
      a.scheduled.start > now &&
      !current.some((c) => c.id === a.id),
  );
  const pastUnconfirmed = active.filter(
    (a) => a.status === 'planned' && a.scheduled !== null && a.scheduled.end <= now && !current.some((c) => c.id === a.id),
  );
  const needsDecision = active.filter((a) => a.status === 'deferred' || a.scheduled === null);

  const groups: Group[] = [
    { id: 'now', title: 'Now', activities: sortByTime([...inProgress, ...current]) },
    { id: 'upcoming', title: 'Upcoming', activities: sortByTime(upcoming) },
    { id: 'past', title: 'Earlier — not marked done', hint: 'PlanShift does not assume these happened. Mark them if you want.', activities: sortByTime(pastUnconfirmed) },
    { id: 'decision', title: 'Not scheduled', hint: 'These need a decision, or can simply stay off today.', activities: sortByTime(needsDecision) },
    { id: 'completed', title: 'Completed', activities: sortByTime(completed), collapsed: completed.length > 0 },
    { id: 'closed', title: 'Cancelled or missed', activities: sortByTime(closed), collapsed: closed.length > 0 },
  ];

  return (
    <div className="stack">
      {groups
        .filter((g) => g.activities.length > 0)
        .map((g) => {
          const body = (
            <div className="timeline-group">
              {g.activities.map((a) => (
                <ActivityCard
                  key={a.id}
                  activity={a}
                  plan={plan}
                  now={now}
                  current={g.id === 'now'}
                  conflict={conflictIds.has(a.id)}
                  hour12={hour12}
                  onStatus={(status) => onStatus(a.id, status)}
                  onEdit={() => onEdit(a.id)}
                  onDelete={() => onDelete(a.id)}
                  onToggleLock={() => onToggleLock(a.id)}
                />
              ))}
            </div>
          );
          if (g.collapsed) {
            return (
              <details key={g.id} className="stack-sm">
                <summary className="timeline-heading" style={{ cursor: 'pointer', minHeight: 44 }}>
                  {g.title} ({g.activities.length})
                </summary>
                {body}
              </details>
            );
          }
          return (
            <section key={g.id} aria-labelledby={`group-${g.id}`} className="stack-sm">
              <h2 id={`group-${g.id}`} className="timeline-heading">
                {g.title}
                {g.id === 'past' || g.id === 'decision' ? <span className="chip">{g.activities.length}</span> : null}
              </h2>
              {g.hint ? <p className="faint">{g.hint}</p> : null}
              {body}
            </section>
          );
        })}
    </div>
  );
}
