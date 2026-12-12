import { describe, expect, it } from 'vitest';
import { RAIL_CATALOG } from '../../src/data/railCatalog';
import { normalizeRailText, searchServices, searchStations } from '../../src/domain/railSearch';

const mandatory = [
  '12601', '12602', '12623', '12624', '16629', '16630', '16603', '16604',
  '16605', '16606', '16649', '16650', '16345', '16346', '16305', '16306',
  '16307', '16308', '12075', '12076', '12081', '12082', '20631', '20632',
  '20633', '20634', '12617', '12618', '12685', '12686', '22637', '22638',
  '12625', '12626', '16347', '16348',
];

describe('rail identity search', () => {
  it('contains every mandatory service number', () => {
    const numbers = new Set(RAIL_CATALOG.services.map((service) => service.number));
    for (const number of mandatory) expect(numbers.has(number), number).toBe(true);
  });

  it('resolves every valid exact number as the top identity match', () => {
    for (const number of mandatory) {
      const matches = searchServices(number);
      expect(matches[0]?.service.number, number).toBe(number);
      expect(matches[0]?.reason).toBe('exact');
    }
  });

  it('resolves partial numbers and names without silent selection', () => {
    expect(searchServices('1260').length).toBeGreaterThan(1);
    const chennai = searchServices('chennai mail');
    expect(chennai.length).toBeGreaterThan(1);
    expect(new Set(chennai.map((match) => match.service.number)).size).toBeGreaterThan(1);
  });

  it('handles curated aliases, typos, and Malayalam station names', () => {
    expect(searchServices('malbar')[0]?.service.name).toBe('Malabar Express');
    expect(searchServices('mavli')[0]?.service.name).toBe('Maveli Express');
    expect(searchServices('parsuram')[0]?.service.name).toBe('Parasuram Express');
    expect(searchServices('eranad')[0]?.service.name).toBe('Ernad Express');
    expect(searchServices('vande').length).toBeGreaterThan(1);
    expect(searchStations('കോഴിക്കോട്')[0]?.id).toBe('CLT');
    expect(searchStations('കാസർഗോഡ്')[0]?.id).toBe('KGQ');
    expect(searchStations('ekm')[0]?.id).toBe('ERS');
  });

  it('shows both Kochi stations instead of silently choosing one', () => {
    const matches = searchStations('Kochi');
    expect(matches.some((match) => match.id === 'ERS')).toBe(true);
    expect(matches.some((match) => match.id === 'ERN')).toBe(true);
  });

  it('normalizes case, spacing, and punctuation', () => {
    expect(normalizeRailText('  M.G.R.  Chennai   Ctr ')).toBe('m g r chennai ctr');
    expect(searchServices(' 12602 ')[0]?.service.number).toBe('12602');
    expect(searchStations('T.V.C')[0]?.id).toBe('TVC');
  });

  it('checks route direction and rejects reverse requests', () => {
    const forward = searchServices('', { from: 'KGQ', to: 'CLT' });
    expect(forward.some((match) => match.service.number === '12602')).toBe(true);
    const reverse = searchServices('', { from: 'CLT', to: 'KGQ' });
    expect(reverse.some((match) => match.service.number === '12602')).toBe(false);
    expect(searchServices('', { from: 'CLT', to: 'MAJN' })).toEqual([]);
  });

  it('returns no fabricated match for unrelated input', () => {
    expect(searchServices('zzzzzzzz')).toEqual([]);
    expect(searchStations('zzzzzzzz')).toEqual([]);
  });

  it('never silently substitutes a fuzzy service for an unknown exact train number', () => {
    expect(searchServices('12695 Chennai Superfast')).toEqual([]);
    expect(searchServices('99999')).toEqual([]);
  });
});
