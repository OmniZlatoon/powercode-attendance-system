import { create } from 'zustand';
import {
  ApiClientError,
  getAttendanceHistory,
  type AttendanceHistoryItem,
} from '../services/api';

const PAGE_LIMIT = 100;
const MAX_PAGES = 20;

type HistoryStatus = 'idle' | 'loading' | 'ready' | 'error';

type HistoryState = {
  items: AttendanceHistoryItem[];
  status: HistoryStatus;
  error: string;
  /** True while reloading data that is already on screen. */
  refreshing: boolean;
  load: (accessToken: string, onUnauthorized: () => void) => Promise<void>;
  reset: () => void;
};

let requestId = 0;

/**
 * The student's attendance history, shared by the dashboard, History and
 * record details. Loaded in full (a student has one record per session) so
 * that search, filters and statistics work on the whole history.
 */
export const useHistoryStore = create<HistoryState>((set, get) => ({
  items: [],
  status: 'idle',
  error: '',
  refreshing: false,
  load: async (accessToken, onUnauthorized) => {
    const current = ++requestId;
    const hasData = get().status === 'ready';
    set(
      hasData
        ? { refreshing: true, error: '' }
        : { status: 'loading', error: '' },
    );
    try {
      const items: AttendanceHistoryItem[] = [];
      const seen = new Set<string>();
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const result = await getAttendanceHistory(accessToken, {
          limit: PAGE_LIMIT,
          offset: page * PAGE_LIMIT,
        });
        for (const item of result.items) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            items.push(item);
          }
        }
        if (!result.pagination.has_more) break;
      }
      if (current !== requestId) return;
      set({ items, status: 'ready', error: '', refreshing: false });
    } catch (error) {
      if (current !== requestId) return;
      if (error instanceof ApiClientError && error.status === 401) {
        set({ refreshing: false });
        onUnauthorized();
        return;
      }
      const message =
        error instanceof Error
          ? error.message
          : 'Attendance history could not be loaded.';
      set(
        hasData
          ? { refreshing: false, error: message }
          : { status: 'error', error: message, refreshing: false },
      );
    }
  },
  reset: () => {
    requestId += 1;
    set({ items: [], status: 'idle', error: '', refreshing: false });
  },
}));
