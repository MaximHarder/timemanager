/**
 * Day state: plannedEndTime / plannedOvertimeMinutes round-trip via localStorage.
 */
import { saveStateToLocalStorage, loadStateFromLocalStorage } from '../utils/timeUtils';

describe('planned end day state persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2025-11-05T10:00:00'));
  });

  afterEach(() => {
    jest.useRealTimers();
    localStorage.clear();
  });

  it('keeps plannedEndTime and overtime without a startTime', () => {
    saveStateToLocalStorage({
      plan: 'VOR_ORT',
      status: 'stopped',
      startTime: null,
      manualStart: '08:00',
      workedMinutes: 0,
      breaks: [],
      plannedWork: 480,
      plannedEndTime: '13:00',
      plannedOvertimeMinutes: 30,
      warnings: [],
    });

    const loaded = loadStateFromLocalStorage();
    expect(loaded).not.toBeNull();
    expect(loaded.plannedEndTime).toBe('13:00');
    expect(loaded.plannedOvertimeMinutes).toBe(30);
  });
});
