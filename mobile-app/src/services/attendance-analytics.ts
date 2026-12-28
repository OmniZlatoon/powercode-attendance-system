import type { AttendanceHistoryItem } from './api';
import { recordDate } from './format';

export type AttendanceSummary = {
  total: number;
  present: number;
  review: number;
  rejected: number;
  /** Share of check-ins marked present, 0 to 1; null with no check-ins. */
  presentRate: number | null;
  /** Consecutive most recent check-ins marked present. */
  streak: number;
  thisMonth: number;
  lastCheckIn: Date | null;
};

export type WeekActivity = {
  key: string;
  label: string;
  start: Date;
  present: number;
  review: number;
  rejected: number;
};

export type CourseStat = {
  code: string;
  name: string;
  total: number;
  present: number;
  presentRate: number;
};

function newestFirst(items: AttendanceHistoryItem[]): AttendanceHistoryItem[] {
  return [...items].sort(
    (a, b) => recordDate(b).getTime() - recordDate(a).getTime(),
  );
}

export function summarizeAttendance(
  items: AttendanceHistoryItem[],
  now: Date = new Date(),
): AttendanceSummary {
  const sorted = newestFirst(items);
  let present = 0;
  let review = 0;
  let rejected = 0;
  let thisMonth = 0;
  for (const item of sorted) {
    if (item.status === 'PRESENT') present += 1;
    else if (item.status === 'REVIEW_REQUIRED') review += 1;
    else rejected += 1;
    const date = recordDate(item);
    if (
      date.getFullYear() === now.getFullYear() &&
      date.getMonth() === now.getMonth()
    ) {
      thisMonth += 1;
    }
  }
  let streak = 0;
  for (const item of sorted) {
    if (item.status !== 'PRESENT') break;
    streak += 1;
  }
  return {
    total: sorted.length,
    present,
    review,
    rejected,
    presentRate: sorted.length > 0 ? present / sorted.length : null,
    streak,
    thisMonth,
    lastCheckIn: sorted[0] ? recordDate(sorted[0]) : null,
  };
}

/** Monday 00:00 of the week containing `date`, in local time. */
export function startOfWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const daysSinceMonday = (start.getDay() + 6) % 7;
  start.setDate(start.getDate() - daysSinceMonday);
  return start;
}

export type Granularity = 'day' | 'week' | 'month' | 'year';

/** How many periods each chart granularity shows, and how it is described. */
export const GRANULARITY_SPAN: Record<
  Granularity,
  { count: number; caption: string }
> = {
  day: { count: 14, caption: 'Last 14 days' },
  week: { count: 8, caption: 'Last 8 weeks' },
  month: { count: 12, caption: 'Last 12 months' },
  year: { count: 5, caption: 'Last 5 years' },
};

export type ActivityBucket = WeekActivity & {
  /** Start of the next period: the bucket covers start <= date < end. */
  end: Date;
  /** The period in full, e.g. "Week of 14 Dec 2026". */
  title: string;
};

/** Longer history for charts that can zoom out and scroll back in time. */
export const EXTENDED_SPAN: Record<Granularity, number> = {
  day: 60,
  week: 52,
  month: 36,
  year: 10,
};

function startOfPeriod(date: Date, granularity: Granularity): Date {
  switch (granularity) {
    case 'day':
      return new Date(date.getFullYear(), date.getMonth(), date.getDate());
    case 'week':
      return startOfWeek(date);
    case 'month':
      return new Date(date.getFullYear(), date.getMonth(), 1);
    case 'year':
      return new Date(date.getFullYear(), 0, 1);
  }
}

/** The start of the period `steps` periods after `start` (negative: before). */
function shiftPeriod(start: Date, granularity: Granularity, steps: number) {
  switch (granularity) {
    case 'day':
      return new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + steps,
      );
    case 'week':
      return new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate() + steps * 7,
      );
    case 'month':
      return new Date(start.getFullYear(), start.getMonth() + steps, 1);
    case 'year':
      return new Date(start.getFullYear() + steps, 0, 1);
  }
}

function periodLabel(start: Date, granularity: Granularity): string {
  if (granularity === 'year') return String(start.getFullYear());
  if (granularity === 'month') {
    const month = start.toLocaleDateString(undefined, { month: 'short' });
    return start.getMonth() === 0
      ? `${month} ’${String(start.getFullYear()).slice(-2)}`
      : month;
  }
  return start.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
}

function periodTitle(start: Date, granularity: Granularity): string {
  switch (granularity) {
    case 'day':
      return start.toLocaleDateString(undefined, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    case 'week':
      return `Week of ${start.toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })}`;
    case 'month':
      return start.toLocaleDateString(undefined, {
        month: 'long',
        year: 'numeric',
      });
    case 'year':
      return String(start.getFullYear());
  }
}

/**
 * Check-ins per day, week, month or year for the most recent periods,
 * oldest first. The current period is always the last one.
 */
export function activitySeries(
  items: AttendanceHistoryItem[],
  granularity: Granularity,
  now: Date = new Date(),
  count: number = GRANULARITY_SPAN[granularity].count,
): ActivityBucket[] {
  const current = startOfPeriod(now, granularity);
  const buckets: ActivityBucket[] = [];
  for (let index = count - 1; index >= 0; index -= 1) {
    const start = shiftPeriod(current, granularity, -index);
    buckets.push({
      key: `${granularity}-${start.toISOString()}`,
      label: periodLabel(start, granularity),
      title: periodTitle(start, granularity),
      start,
      end: shiftPeriod(start, granularity, 1),
      present: 0,
      review: 0,
      rejected: 0,
    });
  }
  for (const item of items) {
    const time = recordDate(item).getTime();
    const bucket = buckets.find(
      candidate =>
        candidate.start.getTime() <= time && time < candidate.end.getTime(),
    );
    if (!bucket) continue;
    if (item.status === 'PRESENT') bucket.present += 1;
    else if (item.status === 'REVIEW_REQUIRED') bucket.review += 1;
    else bucket.rejected += 1;
  }
  return buckets;
}

/** Check-ins per week for the last `weeks` weeks, oldest first. */
export function weeklyActivity(
  items: AttendanceHistoryItem[],
  weeks = 8,
  now: Date = new Date(),
): WeekActivity[] {
  return activitySeries(items, 'week', now, weeks);
}

export type HistogramBin = {
  key: string;
  label: string;
  /** First hour of the bin, 0 to 22. */
  fromHour: number;
  count: number;
};

export const HISTOGRAM_BIN_HOURS = 2;

/**
 * How check-ins between `from` and `to` spread across the day, in
 * two-hour bins starting at midnight (local time).
 */
export function checkInTimeHistogram(
  items: AttendanceHistoryItem[],
  from: Date,
  to: Date,
): HistogramBin[] {
  const bins: HistogramBin[] = [];
  for (let hour = 0; hour < 24; hour += HISTOGRAM_BIN_HOURS) {
    bins.push({
      key: `h${hour}`,
      label: `${String(hour).padStart(2, '0')}:00`,
      fromHour: hour,
      count: 0,
    });
  }
  for (const item of items) {
    const date = recordDate(item);
    const time = date.getTime();
    if (time < from.getTime() || time >= to.getTime()) continue;
    bins[Math.floor(date.getHours() / HISTOGRAM_BIN_HOURS)].count += 1;
  }
  return bins;
}

/** Per-course totals, busiest courses first. */
export function courseBreakdown(
  items: AttendanceHistoryItem[],
  limit = 5,
): CourseStat[] {
  const byCourse = new Map<string, CourseStat>();
  for (const item of items) {
    const stat = byCourse.get(item.course_code) ?? {
      code: item.course_code,
      name: item.course_name,
      total: 0,
      present: 0,
      presentRate: 0,
    };
    stat.total += 1;
    if (item.status === 'PRESENT') stat.present += 1;
    byCourse.set(item.course_code, stat);
  }
  return [...byCourse.values()]
    .map(stat => ({ ...stat, presentRate: stat.present / stat.total }))
    .sort((a, b) => b.total - a.total || a.code.localeCompare(b.code))
    .slice(0, limit);
}
