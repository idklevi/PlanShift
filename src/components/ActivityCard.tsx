import { useEffect, useRef, useState } from 'react';
import type { Activity, Plan, Status } from '../domain/schemas';
import { formatDuration, formatRange } from '../domain/time';
import { Icon } from './Icon';

export interface ActivityCardProps {
  activity: Activity;
  plan: Plan;
  now: number;
  current?: boolean;
  onStatus: (status: Status) => void;
  onEdit: () => void;
  onDelete: () => void;
  onToggleLock: () => void;
  conflict?: boolean;
  hour12?: boolean;
}

export function statusLabel(a: Activity): string {
  switch (a.status) {
    case 'completed':
      return 'Completed';
    case 'in-progress':
      return 'In progress';
    case 'cancelled':
      return 'Cancelled';
    case 'skipped':
      return 'Missed';
    case 'deferred':
      return 'Not scheduled';
    default:
      return 'Planned';
  }
}

export function ActivityCard({ activity: a, plan, now, current, onStatus, onEdit, onDelete, onToggleLock, conflict, hour12 = false }: ActivityCardProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node) && !buttonRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const done = a.status === 'completed';
  const closed = a.status === 'cancelled' || a.status === 'skipped';
  const timeText = a.scheduled ? formatRange(a.scheduled, plan.timeZone, hour12) : 'Not scheduled';
  const duration = a.status === 'completed' && a.actualStart !== null && a.actualEnd !== null
    ? Math.round((a.actualEnd - a.actualStart) / 60000)
    : a.remainingMin || a.durationMin;

  const act = (fn: () => void) => () => {
    setMenuOpen(false);
    fn();
  };

  return (
    <article
      className="activity"
      data-status={a.status}
      data-current={current ? 'true' : 'false'}
      aria-label={`${a.title}, ${timeText}, ${statusLabel(a)}`}
    >
      <div className="activity-time">
        {a.scheduled ? formatRange(a.scheduled, plan.timeZone, hour12).replace('–', '\n–') : '—'}
        <div className="faint">{done && a.actualStart && a.actualEnd ? `${duration} min actual` : formatDuration(duration)}</div>
      </div>
      <div className="activity-main">
        <div className="activity-title">{a.title}</div>
        {a.notes ? <div className="activity-note">{a.notes}</div> : null}
        <div className="row" style={{ gap: 6 }}>
          {a.priority === 'essential' ? <span className="chip chip-essential">Essential</span> : null}
          {a.flexibility === 'fixed' ? <span className="chip chip-fixed">Fixed time</span> : null}
          {a.flexibility === 'flexible' ? <span className="chip">Flexible</span> : null}
          {a.flexibility === 'anytime' ? <span className="chip">Anytime</span> : null}
          {a.locked ? (
            <span className="chip">
              <Icon name="lock" width={12} height={12} aria-hidden="true" /> Protected
            </span>
          ) : null}
          {a.status !== 'planned' ? <span className={`chip chip-${a.status}`}>{statusLabel(a)}</span> : null}
          {conflict ? <span className="chip chip-conflict">Overlaps</span> : null}
          {a.canShorten ? <span className="chip">Can be shorter</span> : null}
        </div>
      </div>
      <div className="activity-actions">
        {!done && !closed ? (
          <button
            type="button"
            className="icon-btn"
            onClick={() => onStatus('completed')}
            aria-label={`Mark “${a.title}” complete`}
            title="Mark complete"
          >
            <Icon name="check" />
          </button>
        ) : null}
        <button
          ref={buttonRef}
          type="button"
          className="icon-btn"
          aria-label={`More actions for “${a.title}”`}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <Icon name="more" />
        </button>
      </div>
      {menuOpen ? (
        <div className="menu" role="menu" ref={menuRef} aria-label={`Actions for ${a.title}`}>
          {!done && a.status !== 'in-progress' && !closed ? (
            <button type="button" role="menuitem" onClick={act(() => onStatus('in-progress'))}>
              Start now
            </button>
          ) : null}
          {a.status === 'in-progress' ? (
            <button type="button" role="menuitem" onClick={act(() => onStatus('planned'))}>
              Pause (keep remaining time)
            </button>
          ) : null}
          {!done && !closed ? (
            <button type="button" role="menuitem" onClick={act(() => onStatus('completed'))}>
              Mark complete
            </button>
          ) : null}
          <button type="button" role="menuitem" onClick={act(onEdit)}>
            Edit
          </button>
          {!done && !closed ? (
            <button type="button" role="menuitem" onClick={act(() => onStatus('skipped'))}>
              Mark as missed
            </button>
          ) : null}
          {!done && !closed ? (
            <button type="button" role="menuitem" onClick={act(() => onStatus('cancelled'))}>
              Cancel
            </button>
          ) : null}
          {!done && !closed ? (
            <button type="button" role="menuitem" onClick={act(() => onStatus('deferred'))}>
              Leave off today
            </button>
          ) : null}
          {!done && !closed ? (
            <button type="button" role="menuitem" onClick={act(onToggleLock)}>
              {a.locked ? 'Unprotect (allow moving)' : 'Protect from moving'}
            </button>
          ) : null}
          <button type="button" role="menuitem" className="menu-danger" onClick={act(onDelete)}>
            Delete…
          </button>
        </div>
      ) : null}
      <span className="visually-hidden">Planned for {timeText}. Current time {formatRange({ start: now, end: now + 60000 }, plan.timeZone)}.</span>
    </article>
  );
}
