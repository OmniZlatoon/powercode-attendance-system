import type { AttendanceHistoryItem, AttendanceStatus } from './api';
import {
  activitySeries,
  attendanceStreak,
  checkInTimeHistogram,
  courseBreakdown,
  startOfWeek,
  summarizeAttendance,
  weeklyActivity,
} from './attendance-analytics';

// Local-time dates keep these tests independent of the machine's time zone.
function record(
  id: number,
  status: AttendanceStatus,
  when: Date,
  courseCode = 'SWE301',
): AttendanceHistoryItem {
  return {
    id: String(id),
    session_id: String(100 + id),
    sync_mode: 'ONLINE_REALTIME',
    status,
    signature_verified: true,
    gps_verified: status === 'PRESENT',
    wifi_verified: status === 'PRESENT',
    scanned_at: when.toISOString(),
    recorded_at: when.toISOString(),
    course_name: `Course ${courseCode}`,
    course_code: courseCode,
    hall_name: 'Example Hall A',
    wifi_network: status === 'PRESENT' ? 'Example-Campus' : null,
  };
}

// Wednesday 16 December 2026, 12:00 local time.
const now = new Date(2026, 11, 16, 12);

describe('summarizeAttendance', () => {
  it('reports nothing for an empty history', () => {
    expect(summarizeAttendance([], now)).toEqual({
      total: 0,
      present: 0,
      review: 0,
      rejected: 0,
      presentRate: null,
      streak: 0,
      thisMonth: 0,
      lastCheckIn: null,
    });
  });

  it('counts verdicts, the month, and the streak', () => {
    const items = [
      record(1, 'PRESENT', new Date(2026, 10, 20, 9)),
      record(2, 'REJECTED', new Date(2026, 11, 1, 9)),
      record(3, 'PRESENT', new Date(2026, 11, 14, 9)),
      record(4, 'REVIEW_REQUIRED', new Date(2026, 11, 2, 9)),
      record(5, 'PRESENT', new Date(2026, 11, 15, 9)),
    ];
    const summary = summarizeAttendance(items, now);
    expect(summary.total).toBe(5);
    expect(summary.present).toBe(3);
    expect(summary.review).toBe(1);
    expect(summary.rejected).toBe(1);
    expect(summary.presentRate).toBeCloseTo(0.6);
    // 14-16 Dec is all present; the blocks back to 2 Dec are empty, and 2 Dec
    // (under review) ends the streak.
    expect(summary.streak).toBe(1);
    expect(summary.thisMonth).toBe(4);
    expect(summary.lastCheckIn).toEqual(new Date(2026, 11, 15, 9));
  });
});

describe('attendanceStreak', () => {
  // Blocks start on the first check-in's day. From 4 Dec they are 4-6 Dec,
  // 7-9, 10-12, 13-15 and 16-18 Dec, the block containing now.
  const day = (date: number, hour = 9) => new Date(2026, 11, date, hour);

  it('is zero with no check-ins', () => {
    expect(attendanceStreak([], now)).toEqual({
      streak: 0,
      currentBlock: null,
    });
  });

  it('adds one for each 3-day block whose check-ins were all present', () => {
    const items = [
      record(1, 'PRESENT', day(4)),
      record(2, 'PRESENT', day(8)),
      record(3, 'PRESENT', day(11)),
      record(4, 'PRESENT', day(13)),
      record(5, 'PRESENT', day(16)),
    ];
    expect(attendanceStreak(items, now)).toEqual({
      streak: 5,
      currentBlock: { start: day(16, 0), end: day(19, 0), state: 'present' },
    });
  });

  it('counts a block once however many check-ins it has', () => {
    const items = [
      record(1, 'PRESENT', day(13)),
      record(2, 'PRESENT', day(14)),
      record(3, 'PRESENT', day(14, 15)),
      record(4, 'PRESENT', day(15)),
    ];
    expect(attendanceStreak(items, now).streak).toBe(1);
  });

  it('leaves the streak as it is across blocks without check-ins', () => {
    const items = [record(1, 'PRESENT', day(4)), record(2, 'PRESENT', day(15))];
    expect(attendanceStreak(items, now)).toEqual({
      streak: 2,
      currentBlock: { start: day(16, 0), end: day(19, 0), state: 'empty' },
    });
  });

  it('ends at a block with a check-in under review or rejected', () => {
    const items = [
      record(1, 'PRESENT', day(4)),
      record(2, 'PRESENT', day(7)),
      record(3, 'REJECTED', day(8)),
      record(4, 'PRESENT', day(10)),
      record(5, 'PRESENT', day(14)),
    ];
    expect(attendanceStreak(items, now).streak).toBe(2);
    const reviewed = [...items, record(6, 'REVIEW_REQUIRED', day(16, 8))];
    expect(attendanceStreak(reviewed, now)).toEqual({
      streak: 0,
      currentBlock: { start: day(16, 0), end: day(19, 0), state: 'broken' },
    });
  });

  it('restores the streak when a check-in under review is approved', () => {
    const pending = [
      record(1, 'PRESENT', day(10)),
      record(2, 'REVIEW_REQUIRED', day(14)),
    ];
    expect(attendanceStreak(pending, now).streak).toBe(0);
    const approved = [pending[0], record(2, 'PRESENT', day(14))];
    expect(attendanceStreak(approved, now).streak).toBe(2);
  });
});

describe('startOfWeek', () => {
  it('returns Monday at midnight', () => {
    expect(startOfWeek(now)).toEqual(new Date(2026, 11, 14));
    expect(startOfWeek(new Date(2026, 11, 20, 23))).toEqual(
      new Date(2026, 11, 14),
    );
    expect(startOfWeek(new Date(2026, 11, 14, 0, 0, 1))).toEqual(
      new Date(2026, 11, 14),
    );
  });
});

describe('weeklyActivity', () => {
  it('buckets the last weeks, oldest first, and ignores older records', () => {
    const weeks = weeklyActivity(
      [
        record(1, 'PRESENT', new Date(2026, 11, 15, 9)),
        record(2, 'REVIEW_REQUIRED', new Date(2026, 11, 14, 9)),
        record(3, 'REJECTED', new Date(2026, 11, 9, 9)),
        record(4, 'PRESENT', new Date(2026, 9, 1, 9)),
      ],
      3,
      now,
    );
    expect(weeks.map(week => week.start)).toEqual([
      new Date(2026, 10, 30),
      new Date(2026, 11, 7),
      new Date(2026, 11, 14),
    ]);
    expect(weeks.map(w => [w.present, w.review, w.rejected])).toEqual([
      [0, 0, 0],
      [0, 0, 1],
      [1, 1, 0],
    ]);
  });
});

describe('courseBreakdown', () => {
  it('ranks courses by check-ins and reports each present rate', () => {
    const stats = courseBreakdown(
      [
        record(1, 'PRESENT', now, 'NET210'),
        record(2, 'PRESENT', now, 'SWE301'),
        record(3, 'REJECTED', now, 'SWE301'),
        record(4, 'PRESENT', now, 'AAA100'),
      ],
      2,
    );
    expect(stats).toEqual([
      {
        code: 'SWE301',
        name: 'Course SWE301',
        total: 2,
        present: 1,
        presentRate: 0.5,
      },
      {
        code: 'AAA100',
        name: 'Course AAA100',
        total: 1,
        present: 1,
        presentRate: 1,
      },
    ]);
  });
});

describe('activitySeries', () => {
  const items = [
    record(1, 'PRESENT', new Date(2026, 11, 16, 8)),
    record(2, 'REVIEW_REQUIRED', new Date(2026, 11, 15, 23, 59)),
    record(3, 'PRESENT', new Date(2026, 10, 3, 9)),
    record(4, 'REJECTED', new Date(2025, 5, 1, 9)),
    record(5, 'PRESENT', new Date(2019, 0, 1, 9)),
  ];

  function totals(buckets: ReturnType<typeof activitySeries>) {
    return buckets.map(b => b.present + b.review + b.rejected);
  }

  it('counts the last 14 days, ending today', () => {
    const days = activitySeries(items, 'day', now);
    expect(days).toHaveLength(14);
    expect(days[0].start).toEqual(new Date(2026, 11, 3));
    expect(days[13].start).toEqual(new Date(2026, 11, 16));
    expect(days[13].end).toEqual(new Date(2026, 11, 17));
    expect(totals(days).slice(-2)).toEqual([1, 1]);
  });

  it('counts the last 12 months, ending this month', () => {
    const months = activitySeries(items, 'month', now);
    expect(months).toHaveLength(12);
    expect(months[0].start).toEqual(new Date(2026, 0, 1));
    expect(months[0].label).toMatch(/\u2019(26)$/);
    expect(totals(months).slice(-2)).toEqual([1, 2]);
  });

  it('counts the last 5 years by verdict and ignores older records', () => {
    const years = activitySeries(items, 'year', now);
    expect(years.map(year => year.label)).toEqual([
      '2022',
      '2023',
      '2024',
      '2025',
      '2026',
    ]);
    expect(years[3]).toMatchObject({ present: 0, review: 0, rejected: 1 });
    expect(years[4]).toMatchObject({ present: 2, review: 1, rejected: 0 });
  });

  it('names each period in full for chart readings', () => {
    expect(activitySeries(items, 'week', now)[7].title).toMatch(
      /^Week of .*14.*2026$/,
    );
    expect(activitySeries(items, 'year', now)[4].title).toBe('2026');
    expect(activitySeries(items, 'month', now)[11].title).toMatch(/2026/);
  });
});

describe('checkInTimeHistogram', () => {
  it('spreads check-ins in the range over two-hour bins', () => {
    const bins = checkInTimeHistogram(
      [
        record(1, 'PRESENT', new Date(2026, 11, 14, 8, 5)),
        record(2, 'PRESENT', new Date(2026, 11, 15, 9, 55)),
        record(3, 'REJECTED', new Date(2026, 11, 15, 13, 0)),
        record(4, 'PRESENT', new Date(2026, 10, 1, 8, 0)),
      ],
      new Date(2026, 11, 14),
      new Date(2026, 11, 17),
    );
    expect(bins).toHaveLength(12);
    expect(bins[4]).toMatchObject({ label: '08:00', count: 2 });
    expect(bins[6]).toMatchObject({ label: '12:00', count: 1 });
    expect(bins.reduce((sum, bin) => sum + bin.count, 0)).toBe(3);
  });
});
