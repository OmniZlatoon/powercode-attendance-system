import type { AttendanceHistoryItem, AttendanceStatus } from './api';
import { filterHistory, paginate, type HistoryQuery } from './history-query';

function record(
  id: number,
  status: AttendanceStatus,
  when: Date,
  extra: Partial<AttendanceHistoryItem> = {},
): AttendanceHistoryItem {
  return {
    id: String(id),
    session_id: String(100 + id),
    sync_mode: 'ONLINE_REALTIME',
    status,
    signature_verified: true,
    gps_verified: true,
    wifi_verified: true,
    scanned_at: when.toISOString(),
    recorded_at: when.toISOString(),
    course_name: 'Software Construction',
    course_code: 'SWE301',
    hall_name: 'Example Hall A',
    wifi_network: 'Example-Campus',
    ...extra,
  };
}

// Wednesday 16 December 2026, local time.
const now = new Date(2026, 11, 16, 12);
const items = [
  record(1, 'PRESENT', new Date(2026, 11, 15, 9)),
  record(2, 'REVIEW_REQUIRED', new Date(2026, 11, 3, 9), {
    course_name: 'Computer Networks',
    course_code: 'NET210',
    hall_name: 'Example Hall B',
    wifi_network: null,
  }),
  record(3, 'REJECTED', new Date(2026, 10, 20, 9)),
];
const everything: HistoryQuery = { search: '', status: 'ALL', period: 'all' };

function ids(result: AttendanceHistoryItem[]) {
  return result.map(item => item.id);
}

describe('filterHistory', () => {
  it('returns every record newest first with no filters', () => {
    expect(ids(filterHistory([...items].reverse(), everything, now))).toEqual([
      '1',
      '2',
      '3',
    ]);
  });

  it('filters by verdict', () => {
    expect(
      ids(filterHistory(items, { ...everything, status: 'REJECTED' }, now)),
    ).toEqual(['3']);
  });

  it('filters to this week and this month', () => {
    expect(
      ids(filterHistory(items, { ...everything, period: 'week' }, now)),
    ).toEqual(['1']);
    expect(
      ids(filterHistory(items, { ...everything, period: 'month' }, now)),
    ).toEqual(['1', '2']);
  });

  it('searches course, code, hall, network and session number', () => {
    const search = (text: string) =>
      ids(filterHistory(items, { ...everything, search: text }, now));
    expect(search('  networks ')).toEqual(['2']);
    expect(search('net2')).toEqual(['2']);
    expect(search('hall b')).toEqual(['2']);
    expect(search('example-campus')).toEqual(['1', '3']);
    expect(search('#103')).toEqual(['3']);
    expect(search('nothing like this')).toEqual([]);
  });
});

describe('paginate', () => {
  const twelve = Array.from({ length: 12 }, (_, index) => index + 1);

  it('splits into pages and reports the visible range', () => {
    expect(paginate(twelve, 1, 5)).toEqual({
      items: [1, 2, 3, 4, 5],
      page: 1,
      pageCount: 3,
      from: 1,
      to: 5,
      total: 12,
    });
    expect(paginate(twelve, 3, 5)).toMatchObject({
      items: [11, 12],
      from: 11,
      to: 12,
    });
  });

  it('keeps the page inside the available range', () => {
    expect(paginate(twelve, 9, 5).page).toBe(3);
    expect(paginate(twelve, 0, 5).page).toBe(1);
    expect(paginate([], 2, 5)).toEqual({
      items: [],
      page: 1,
      pageCount: 1,
      from: 0,
      to: 0,
      total: 0,
    });
  });

  it('shows everything on one page when page size is null', () => {
    expect(paginate(twelve, 2, null)).toMatchObject({
      items: twelve,
      page: 1,
      pageCount: 1,
      from: 1,
      to: 12,
    });
  });
});
