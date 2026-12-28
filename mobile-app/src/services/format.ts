import type { AttendanceHistoryItem } from './api';

/** When the check-in happened: the server's scan time, else when it was recorded. */
export function recordDate(
  item: Pick<AttendanceHistoryItem, 'scanned_at' | 'recorded_at'>,
): Date {
  return new Date(item.scanned_at ?? item.recorded_at);
}

function valid(date: Date): boolean {
  return Number.isFinite(date.getTime());
}

export function formatDate(date: Date): string {
  if (!valid(date)) return 'Date unavailable';
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatShortDate(date: Date): string {
  if (!valid(date)) return '—';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function formatTime(date: Date): string {
  if (!valid(date)) return '—';
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function startOfDay(date: Date): number {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
}

/** "Today, 08:05", "Yesterday, 14:30" or "Mon, 1 Dec, 08:05". */
export function formatRelativeDateTime(
  date: Date,
  now: Date = new Date(),
): string {
  if (!valid(date)) return 'Time unavailable';
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  const time = formatTime(date);
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return `${date.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })}, ${time}`;
}

export function greeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function firstName(fullname: string | null | undefined): string {
  const first = fullname?.trim().split(/\s+/)[0];
  return first || 'there';
}

export function initials(fullname: string | null | undefined): string {
  const parts = fullname?.trim().split(/\s+/).filter(Boolean) ?? [];
  if (parts.length === 0) return 'S';
  const letters =
    parts.length === 1
      ? parts[0].slice(0, 1)
      : parts[0][0] + parts[parts.length - 1][0];
  return letters.toUpperCase();
}
