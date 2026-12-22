import { describe, expect, it } from 'vitest';
import { mergeLeadMaps } from './lead-persistence';

describe('mergeLeadMaps', () => {
  it('keeps a newer locally cached lead when the remote copy is stale', () => {
    const merged = mergeLeadMaps(
      { lead1: { updatedAt: '2026-12-22T09:00:00.000Z', calls: [] } },
      { lead1: { updatedAt: '2026-12-22T09:05:00.000Z', calls: [{ outcome: 'no_answer' }] } }
    );

    expect(merged.lead1.calls).toEqual([{ outcome: 'no_answer' }]);
  });

  it('keeps the remote lead when it is newer than the cache', () => {
    const merged = mergeLeadMaps(
      { lead1: { updatedAt: '2026-12-22T09:05:00.000Z', calls: [{ outcome: 'answered' }] } },
      { lead1: { updatedAt: '2026-12-22T09:00:00.000Z', calls: [] } }
    );

    expect(merged.lead1.calls).toEqual([{ outcome: 'answered' }]);
  });

  it('does not restore cached leads missing from the remote collection', () => {
    const merged = mergeLeadMaps(
      {},
      { deletedLead: { updatedAt: '2026-12-22T09:00:00.000Z' } }
    );

    expect(merged).toEqual({});
  });
});
