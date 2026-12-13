import { describe, expect, it } from 'vitest';
import { makePlan, NOW } from '../fixtures/build';
import { deriveAttention } from '../../src/domain/attention';
import { newActivity } from '../../src/domain/factory';
import { searchServices } from '../../src/domain/railSearch';
import type { TransportDetails } from '../../src/domain/schemas';
import {
  canonicalizeTransportIdentity,
  resolveTrainIdentity,
  serviceForExactNumber,
  trainIdentityLabel,
} from '../../src/domain/trainIdentity';

function train(overrides: Partial<TransportDetails> = {}): TransportDetails {
  return {
    mode: 'train',
    from: { code: 'KGQ', name: 'Kasaragod' },
    to: { code: 'CLT', name: 'Kozhikode' },
    serviceNumber: '12602',
    serviceName: 'Malabar Express',
    scheduledDeparture: NOW + 60_000,
    scheduledArrival: NOW + 120_000,
    status: 'scheduled',
    provenance: 'manual',
    ...overrides,
  };
}

describe('railway identity integrity', () => {
  it('binds exact numbers to the current catalog identity', () => {
    expect(serviceForExactNumber('12602')?.name).toBe('Chennai Mail');
    expect(resolveTrainIdentity('12602', 'Malabar Express')).toMatchObject({
      number: '12602',
      name: 'Chennai Mail',
      verified: true,
    });
    expect(trainIdentityLabel('12602', 'Malabar Express')).toBe('12602 · Chennai Mail');
    expect(serviceForExactNumber('16629')?.name).toBe('Malabar Express');
    expect(serviceForExactNumber('16630')?.name).toBe('Malabar Express');
  });

  it('never lets a name alias or fuzzy name search rewrite an explicit number', () => {
    const exact = searchServices('12602');
    const conflicting = searchServices('12602 Malabar Express');
    expect(exact[0]?.service).toMatchObject({ number: '12602', name: 'Chennai Mail' });
    expect(conflicting[0]?.service).toMatchObject({ number: '12602', name: 'Chennai Mail' });
    expect(searchServices('malbar')[0]?.service.number).toBe('16629');
    expect(searchServices('malbar')[0]?.service.name).toBe('Malabar Express');
  });

  it('discloses a recorded-name conflict instead of presenting it as current', () => {
    const resolved = resolveTrainIdentity('12602', 'Malabar Express');
    expect(resolved.conflict).toBe('Recorded name “Malabar Express” does not match verified train 12602. Showing “Chennai Mail”.');
    const canonical = canonicalizeTransportIdentity(train());
    expect(canonical.serviceName).toBe('Chennai Mail');
    expect(canonical.serviceIdentityNote).toContain('verified train 12602');
    expect(trainIdentityLabel(canonical.serviceNumber, canonical.serviceName)).not.toContain('Malabar');
  });

  it('accepts a historical alias as input but stores and shows the current name', () => {
    const oldDirectionName = canonicalizeTransportIdentity(train({ serviceName: 'Mangalore Mail' }));
    expect(oldDirectionName.serviceName).toBe('Chennai Mail');
    expect(oldDirectionName.serviceIdentityNote).toBeUndefined();
  });

  it('preserves an unverified custom name for an unknown number without claiming a match', () => {
    const unknown = resolveTrainIdentity('99999', 'Special Examination Train');
    expect(unknown).toMatchObject({ number: '99999', name: 'Special Examination Train', verified: false });
    expect(unknown.conflict).toBeUndefined();
    expect(trainIdentityLabel('99999', 'Special Examination Train')).toBe('99999 · Special Examination Train');
  });

  it('canonicalizes at activity creation so the saved journey retains the correct name', () => {
    const plan = makePlan();
    const activity = newActivity(plan, {
      title: '12602 Train: Kasaragod → Kozhikode',
      category: 'travel',
      transport: train(),
      durationMin: 60,
    }, NOW, 'identity-1');
    expect(activity.transport?.serviceName).toBe('Chennai Mail');
    expect(activity.transport?.serviceIdentityNote).toContain('Malabar Express');
  });

  it('uses the same verified identity in derived check-in wording', () => {
    const plan = makePlan();
    const activity = newActivity(plan, {
      title: '12602 Train: Kasaragod → Kozhikode',
      category: 'travel',
      transport: train({ scheduledDeparture: NOW - 60_000, scheduledArrival: NOW - 30_000 }),
      durationMin: 60,
    }, NOW, 'identity-2');
    plan.activities.push(activity);
    const attention = deriveAttention(plan, NOW);
    const text = attention.map((item) => item.title).join(' ');
    expect(text).toContain('12602 Chennai Mail');
    expect(text).not.toContain('Malabar');
  });
});
