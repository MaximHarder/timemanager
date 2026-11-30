import {
  formatClockTime,
  formatClockTimeFromMinutes,
  formatTimeInputValue,
} from './timeUtils';

describe('formatClockTime helpers', () => {
  it('formats a Date with the environment locale', () => {
    const date = new Date(2025, 10, 5, 16, 31, 0);
    expect(formatClockTime(date)).toBe(
      date.toLocaleTimeString(
        typeof navigator !== 'undefined' ? navigator.language : undefined,
        { hour: '2-digit', minute: '2-digit' }
      )
    );
  });

  it('formats minutes-of-day via formatClockTime', () => {
    expect(formatClockTimeFromMinutes(16 * 60 + 31)).toBe(
      formatClockTime(new Date(2000, 0, 1, 16, 31, 0, 0))
    );
  });

  it('always returns HH:mm for type=time inputs', () => {
    expect(formatTimeInputValue(new Date(2025, 10, 5, 9, 5, 0))).toBe('09:05');
  });
});
