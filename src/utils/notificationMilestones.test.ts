import { buildNotificationMilestones } from './notificationMilestones';
import { milestonesFingerprint } from './pushClient';
import { Break } from '../interfaces/break';

describe('buildNotificationMilestones', () => {
  const startTime = new Date('2025-11-05T08:00:00');
  const now = new Date('2025-11-05T08:30:00');

  it('emits pause_start, planned_end, overtime; skips max when override', () => {
    const breaks: Break[] = [
      {
        start: new Date('2025-11-05T12:00:00'),
        end: new Date('2025-11-05T12:30:00'),
        duration: 30,
      },
    ];

    const withOverride = buildNotificationMilestones({
      startTime,
      breaks,
      plannedWork: 480,
      workedMinutes: 30,
      status: 'running',
      plannedEndTime: '13:00',
      plannedOvertimeMinutes: 30,
      planMaxMinutes: 600,
      overrideActive: true,
      now,
    });

    expect(withOverride.map((m) => m.type)).toEqual([
      'pause_start',
      'planned_end',
      'overtime',
    ]);
    expect(withOverride.find((m) => m.type === 'planned_end')?.fireAtISO).toBe(
      new Date('2025-11-05T13:00:00').toISOString()
    );
    expect(withOverride.find((m) => m.type === 'overtime')?.fireAtISO).toBe(
      new Date('2025-11-05T13:30:00').toISOString()
    );
  });

  it('uses projected_end when no planned end; includes max without override', () => {
    const milestones = buildNotificationMilestones({
      startTime,
      breaks: [],
      plannedWork: 480,
      workedMinutes: 30,
      status: 'running',
      plannedEndTime: null,
      plannedOvertimeMinutes: 0,
      planMaxMinutes: 600,
      overrideActive: false,
      now,
    });

    expect(milestones.some((m) => m.type === 'projected_end')).toBe(true);
    expect(milestones.some((m) => m.type === 'max')).toBe(true);
    expect(milestones.some((m) => m.type === 'planned_end')).toBe(false);
  });

  it('returns empty when stopped', () => {
    expect(
      buildNotificationMilestones({
        startTime,
        breaks: [],
        plannedWork: 480,
        workedMinutes: 0,
        status: 'stopped',
        plannedEndTime: '13:00',
        plannedOvertimeMinutes: 0,
        planMaxMinutes: 600,
        overrideActive: false,
        now,
      })
    ).toEqual([]);
  });

  it('keeps projected_end fingerprint stable across sub-minute workedMinutes', () => {
    const base = {
      startTime,
      breaks: [] as Break[],
      plannedWork: 480,
      status: 'running' as const,
      plannedEndTime: null,
      plannedOvertimeMinutes: 0,
      planMaxMinutes: 600,
      overrideActive: false,
      now,
    };
    const a = buildNotificationMilestones({ ...base, workedMinutes: 30 });
    const b = buildNotificationMilestones({ ...base, workedMinutes: 30.9 });
    expect(milestonesFingerprint(a)).toBe(milestonesFingerprint(b));
  });
});

