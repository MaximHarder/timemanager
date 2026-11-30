/**
 * calculateEndTime — planned future breaks must shift projected end.
 */
import { calculateEndTime } from './timeUtils';
import { Break } from '../interfaces/break';

describe('calculateEndTime', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2025-11-05T08:00:00'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('includes not-yet-started start/end breaks in projected end', () => {
    const startTime = new Date('2025-11-05T07:46:00');
    const breaks: Break[] = [
      {
        start: new Date('2025-11-05T09:00:00'),
        end: new Date('2025-11-05T09:15:00'),
        duration: 15,
      },
      {
        start: new Date('2025-11-05T12:00:00'),
        end: new Date('2025-11-05T12:30:00'),
        duration: 30,
      },
    ];

    const endTime = calculateEndTime(startTime, breaks, 480, 0, 'running');

    // 07:46 + 8h work + 45m future breaks = 16:31
    expect(endTime).toBe(
      new Date('2025-11-05T16:31:00').toLocaleTimeString('de-DE', {
        hour: '2-digit',
        minute: '2-digit',
      })
    );
  });
});
