import { milestonesFingerprint, syncDayPushSchedule } from './pushClient';

describe('syncDayPushSchedule', () => {
  it('does nothing when permission is not granted', async () => {
    await expect(syncDayPushSchedule('denied', [])).resolves.toBe(false);
    await expect(syncDayPushSchedule('default', [])).resolves.toBe(false);
    await expect(syncDayPushSchedule('unsupported', [])).resolves.toBe(false);
  });

  it('builds a stable milestones fingerprint', () => {
    expect(
      milestonesFingerprint([
        { id: 'a', fireAtISO: '2025-11-05T10:00:00.000Z', type: 'planned_end' },
      ])
    ).toBe('a|2025-11-05T10:00:00.000Z|planned_end');
  });
});
