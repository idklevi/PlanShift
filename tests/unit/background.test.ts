import { describe, expect, it } from 'vitest';
import { snapshotForBackground } from '../../src/app/background';
import type { Plan } from '../../src/domain/schemas';

function activity(id: string, start: number, status = 'planned', extra: Record<string, unknown> = {}) {
  return {
    id,
    title: `Activity ${id}`,
    status,
    category: 'work',
    scheduled: { start, end: start + 60 * 60 * 1000 },
    notes: 'private note must not enter the snapshot',
    ...extra,
  };
}

describe('background check-in snapshot', () => {
  it('keeps only upcoming unfinished activities and caps the snapshot at eight', () => {
    const now = Date.UTC(2026, 11, 12, 12);
    const activities = Array.from({ length: 12 }, (_, i) => activity(String(i), now + i * 15 * 60 * 1000));
    activities.push(activity('done', now + 60_000, 'completed'));
    activities.push(activity('skipped', now + 60_000, 'skipped'));
    activities.push(activity('old', now - 2 * 60 * 60 * 1000));
    const plan = { activities } as unknown as Plan;
    const snapshot = snapshotForBackground(plan, now);
    expect(snapshot.checkins).toHaveLength(8);
    expect(snapshot.checkins.map((c) => c.id)).not.toContain('done');
    expect(snapshot.checkins.map((c) => c.id)).not.toContain('skipped');
    expect(snapshot.checkins.map((c) => c.id)).not.toContain('old');
    expect(Object.keys(snapshot.checkins[0]).sort()).toEqual(['end', 'id', 'kind', 'start', 'title']);
    expect(JSON.stringify(snapshot)).not.toContain('private note');
  });

  it('returns an empty, safe snapshot without a plan', () => {
    expect(snapshotForBackground(null).checkins).toEqual([]);
  });
});
