import type { AttendanceHistoryItem, AttendanceStatus } from './api';
import { recordDate } from './format';
import { startOfWeek } from './attendance-analytics';

export type StatusFilter = 'ALL' | AttendanceStatus;
export type PeriodFilter = 'all' | 'week' | 'month';

export type HistoryQuery = {
  search: string;
  status: StatusFilter;
  period: PeriodFilter;
};

export const DEFAULT_PAGE_SIZE = 5;

export function filterHistory(
  items: AttendanceHistoryItem[],
  query: HistoryQuery,
  now: Date = new Date(),
): AttendanceHistoryItem[] {
  const needle = query.search.trim().toLowerCase();
  const weekStart = startOfWeek(now).getTime();
  return items
    .filter(item => query.status === 'ALL' || item.status === query.status)
    .filter(item => {
      if (query.period === 'all') return true;
      const date = recordDate(item);
      if (query.period === 'week') return date.getTime() >= weekStart;
      return (
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth()
      );
    })
    .filter(item => {
      if (!needle) return true;
      return [
        item.course_name,
        item.course_code,
        item.hall_name ?? '',
        item.wifi_network ?? '',
        `#${item.session_id}`,
      ].some(field => field.toLowerCase().includes(needle));
    })
    .sort((a, b) => recordDate(b).getTime() - recordDate(a).getTime());
}

export type Page<T> = {
  items: T[];
  page: number;
  pageCount: number;
  /** 1-based position of the first item shown; 0 when empty. */
  from: number;
  to: number;
  total: number;
};

/** One page of results; `pageSize` null shows everything on one page. */
export function paginate<T>(
  items: T[],
  page: number,
  pageSize: number | null,
): Page<T> {
  const total = items.length;
  if (pageSize === null) {
    return {
      items,
      page: 1,
      pageCount: 1,
      from: total ? 1 : 0,
      to: total,
      total,
    };
  }
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (current - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);
  return {
    items: slice,
    page: current,
    pageCount,
    from: slice.length ? start + 1 : 0,
    to: start + slice.length,
    total,
  };
}
