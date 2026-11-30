import { Break } from '../interfaces/break';
import { calculateEndTimeDate } from './timeUtils';

export type MilestoneType =
  | 'pause_start'
  | 'planned_end'
  | 'projected_end'
  | 'overtime'
  | 'max';

export interface NotificationMilestone {
  id: string;
  fireAtISO: string;
  type: MilestoneType;
}

export interface BuildMilestonesInput {
  startTime: Date | null;
  breaks: Break[];
  plannedWork: number;
  workedMinutes: number;
  status: 'stopped' | 'running' | 'paused';
  plannedEndTime: string | null;
  plannedOvertimeMinutes: number;
  /** Max work minutes for the plan (e.g. 10h = 600) */
  planMaxMinutes: number;
  overrideActive: boolean;
  now?: Date;
}

function dayClock(base: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    h || 0,
    m || 0,
    0,
    0
  );
}

/** Whole-minute fire time so schedule fingerprints stay stable within a minute. */
function floorToMinute(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    date.getHours(),
    date.getMinutes(),
    0,
    0
  );
}

function pushIfFuture(
  list: NotificationMilestone[],
  id: string,
  type: MilestoneType,
  fireAt: Date,
  now: Date
): void {
  const slotted = floorToMinute(fireAt);
  if (slotted.getTime() > now.getTime()) {
    list.push({ id, type, fireAtISO: slotted.toISOString() });
  }
}

/**
 * Builds one-shot notification milestones for the current work day.
 */
export function buildNotificationMilestones(
  input: BuildMilestonesInput
): NotificationMilestone[] {
  const {
    startTime,
    breaks,
    plannedWork,
    workedMinutes,
    status,
    plannedEndTime,
    plannedOvertimeMinutes,
    planMaxMinutes,
    overrideActive,
  } = input;
  const now = input.now ?? new Date();
  const milestones: NotificationMilestone[] = [];

  if (!startTime || status === 'stopped') {
    return milestones;
  }

  // Pause starts still ahead
  breaks.forEach((b, index) => {
    if (!b.start) return;
    const start =
      b.start instanceof Date
        ? new Date(
            startTime.getFullYear(),
            startTime.getMonth(),
            startTime.getDate(),
            b.start.getHours(),
            b.start.getMinutes(),
            0,
            0
          )
        : null;
    if (start) {
      pushIfFuture(milestones, `pause_start_${index}`, 'pause_start', start, now);
    }
  });

  // End: planned replaces projected
  let endAt: Date | null = null;
  if (plannedEndTime) {
    endAt = dayClock(startTime, plannedEndTime);
    pushIfFuture(milestones, 'planned_end', 'planned_end', endAt, now);
  } else {
    endAt = calculateEndTimeDate(
      startTime,
      breaks,
      plannedWork,
      workedMinutes,
      status
    );
    if (endAt) {
      pushIfFuture(milestones, 'projected_end', 'projected_end', endAt, now);
    }
  }

  // Planned overtime reached = end + overtime duration
  if (endAt && plannedOvertimeMinutes > 0) {
    const otAt = new Date(endAt.getTime() + plannedOvertimeMinutes * 60 * 1000);
    pushIfFuture(milestones, 'overtime', 'overtime', otAt, now);
  }

  // Max work hours (skip when override is active)
  if (!overrideActive && planMaxMinutes > 0) {
    const maxAt = calculateEndTimeDate(
      startTime,
      breaks,
      planMaxMinutes,
      workedMinutes,
      status
    );
    if (maxAt) {
      pushIfFuture(milestones, 'max', 'max', maxAt, now);
    }
  }

  return milestones.sort(
    (a, b) => new Date(a.fireAtISO).getTime() - new Date(b.fireAtISO).getTime()
  );
}

export type NotificationPermissionState =
  | 'unsupported'
  | 'default'
  | 'granted'
  | 'denied';

export function getNotificationPermission(): NotificationPermissionState {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission as NotificationPermissionState;
}

export async function requestNotificationPermission(): Promise<NotificationPermissionState> {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  const result = await Notification.requestPermission();
  return result as NotificationPermissionState;
}
