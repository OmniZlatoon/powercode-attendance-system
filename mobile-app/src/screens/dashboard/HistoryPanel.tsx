import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Text from '../../components/AppText';
import {
  ApiClientError,
  getAttendanceHistory,
  type AttendanceHistoryItem,
  type AttendanceStatus,
  type AttendanceSyncMode,
} from '../../services/api';
import { colors } from '../../theme';

const PAGE_SIZE = 20;

const statusLabels: Record<AttendanceStatus, string> = {
  PRESENT: 'PRESENT',
  REVIEW_REQUIRED: 'REVIEW REQUIRED',
  REJECTED: 'REJECTED',
};

const syncModeLabels: Record<AttendanceSyncMode, string> = {
  ONLINE_REALTIME: 'Online check-in',
  OFFLINE_CAMPUS_SYNC: 'Campus sync',
  MANUAL_EXCEPTION: 'Recorded by staff',
};

export function formatRecordTime(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return 'Time unavailable';
  return date.toLocaleString(undefined, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function evidenceSummary(item: AttendanceHistoryItem): string {
  const describe = (label: string, verified: boolean | null) =>
    verified === true
      ? `${label} confirmed`
      : verified === false
      ? `${label} did not match`
      : `${label} not confirmed`;
  return [
    syncModeLabels[item.sync_mode],
    describe('Location', item.gps_verified),
    describe('Network', item.wifi_verified),
  ].join(' · ');
}

export default function HistoryPanel({
  accessToken,
  onSignInRequired,
  refreshKey,
}: {
  accessToken: string | null;
  onSignInRequired: () => void;
  /** Changes whenever a check-in was recorded, to reload the first page. */
  refreshKey: number;
}) {
  const [items, setItems] = useState<AttendanceHistoryItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setLoading] = useState(true);
  const [isLoadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const loadFirstPage = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      setError('Sign in again to see your attendance history.');
      return;
    }
    const current = ++requestId.current;
    setLoading(true);
    setError('');
    try {
      const page = await getAttendanceHistory(accessToken, {
        limit: PAGE_SIZE,
      });
      if (current !== requestId.current) return;
      setItems(page.items);
      setHasMore(page.pagination.has_more);
    } catch (loadError) {
      if (current !== requestId.current) return;
      if (loadError instanceof ApiClientError && loadError.status === 401) {
        onSignInRequired();
        return;
      }
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Attendance history could not be loaded.',
      );
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [accessToken, onSignInRequired]);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage, refreshKey]);

  const loadMore = async () => {
    if (!accessToken || isLoadingMore) return;
    const current = requestId.current;
    setLoadingMore(true);
    try {
      const page = await getAttendanceHistory(accessToken, {
        limit: PAGE_SIZE,
        offset: items.length,
      });
      if (current !== requestId.current) return;
      setItems(previous => {
        const seen = new Set(previous.map(item => item.id));
        return [...previous, ...page.items.filter(item => !seen.has(item.id))];
      });
      setHasMore(page.pagination.has_more);
    } catch (loadError) {
      if (current !== requestId.current) return;
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'More history could not be loaded.',
      );
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <>
      <View style={styles.listHeading}>
        <Text style={styles.listHeadingText}>Your attendance records</Text>
        <Pressable
          accessibilityRole="button"
          disabled={isLoading}
          onPress={() => {
            loadFirstPage();
          }}
          testID="history-refresh"
        >
          <Text style={styles.linkText}>Refresh</Text>
        </Pressable>
      </View>

      {error ? (
        <View accessibilityLiveRegion="polite" style={styles.errorBanner}>
          <Text style={styles.errorText} testID="history-error">
            {error}
          </Text>
        </View>
      ) : null}

      {isLoading && items.length === 0 ? (
        <View style={styles.emptyCard}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.emptyBody}>Loading your attendance…</Text>
        </View>
      ) : !error && items.length === 0 ? (
        <View style={styles.emptyCard} testID="history-empty">
          <Text style={styles.emptyTitle}>No attendance yet</Text>
          <Text style={styles.emptyBody}>
            Records appear here after the server confirms a check-in.
          </Text>
        </View>
      ) : null}

      {items.map(item => {
        const pillStyle =
          item.status === 'PRESENT'
            ? styles.presentPill
            : item.status === 'REJECTED'
            ? styles.rejectedPill
            : styles.reviewPill;
        const pillTextStyle =
          item.status === 'PRESENT'
            ? styles.presentText
            : item.status === 'REJECTED'
            ? styles.rejectedText
            : styles.reviewText;
        return (
          <View
            key={item.id}
            style={styles.recordCard}
            testID={`history-item-${item.id}`}
          >
            <View style={styles.recordTopRow}>
              <Text style={styles.recordTitle}>
                {item.course_code} · {item.course_name}
              </Text>
              <View style={[styles.statusPill, pillStyle]}>
                <Text style={[styles.statusText, pillTextStyle]}>
                  {statusLabels[item.status]}
                </Text>
              </View>
            </View>
            <Text style={styles.recordMeta}>
              {formatRecordTime(item.scanned_at ?? item.recorded_at)}
            </Text>
            <View style={styles.divider} />
            <Text style={styles.recordDetail}>{evidenceSummary(item)}</Text>
          </View>
        );
      })}

      {hasMore ? (
        <Pressable
          accessibilityRole="button"
          disabled={isLoadingMore}
          onPress={() => {
            loadMore();
          }}
          style={styles.moreButton}
          testID="history-load-more"
        >
          <Text style={styles.linkText}>
            {isLoadingMore ? 'Loading…' : 'Show older records'}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  listHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  listHeadingText: {
    color: colors.secondary,
    fontSize: 14,
    fontWeight: '500',
  },
  linkText: {
    color: colors.primaryText,
    fontSize: 13,
    fontWeight: '600',
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 14,
    padding: 13,
    marginBottom: 14,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    lineHeight: 19,
  },
  emptyCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 22,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
  emptyBody: {
    color: colors.secondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
  },
  recordCard: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 17,
    marginBottom: 13,
  },
  recordTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  recordTitle: {
    flexShrink: 1,
    color: colors.text,
    fontSize: 17,
    fontWeight: '500',
  },
  recordMeta: {
    color: colors.secondary,
    fontSize: 13,
    marginTop: 8,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: 13,
  },
  recordDetail: {
    color: colors.secondary,
    fontSize: 13,
    lineHeight: 19,
  },
  statusPill: {
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.25,
  },
  presentPill: { backgroundColor: colors.successSoft },
  presentText: { color: colors.success },
  reviewPill: { backgroundColor: colors.warningSoft },
  reviewText: { color: colors.warning },
  rejectedPill: { backgroundColor: colors.dangerSoft },
  rejectedText: { color: colors.danger },
  moreButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
