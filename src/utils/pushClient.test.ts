import { syncDayPushSchedule } from './pushClient';

describe('syncDayPushSchedule', () => {
  it('does nothing when permission is not granted', async () => {
    await expect(syncDayPushSchedule('denied', [])).resolves.toBe(false);
    await expect(syncDayPushSchedule('default', [])).resolves.toBe(false);
    await expect(syncDayPushSchedule('unsupported', [])).resolves.toBe(false);
  });
});
