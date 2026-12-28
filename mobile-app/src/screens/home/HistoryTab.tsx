import { useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import Text from '../../components/AppText';
import Button from '../../components/Button';
import ChipGroup from '../../components/ChipGroup';
import EmptyState from '../../components/EmptyState';
import FadeIn from '../../components/FadeIn';
import Pagination from '../../components/Pagination';
import SearchField from '../../components/SearchField';
import Spinner from '../../components/Spinner';
import { useNavClearance } from './BottomNav';
import { makeStyles, useTheme } from '../../design/theme-store';
import { spacing, type } from '../../design/tokens';
import type { AttendanceHistoryItem } from '../../services/api';
import {
  DEFAULT_PAGE_SIZE,
  filterHistory,
  paginate,
  type PeriodFilter,
  type StatusFilter,
} from '../../services/history-query';
import RecordRow from './RecordRow';

const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'PRESENT', label: 'Present' },
  { value: 'REVIEW_REQUIRED', label: 'Under review' },
  { value: 'REJECTED', label: 'Rejected' },
];

const PERIOD_OPTIONS: { value: PeriodFilter; label: string }[] = [
  { value: 'all', label: 'All time' },
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
];

export default function HistoryTab({
  items,
  status,
  error,
  refreshing,
  onRefresh,
  onOpenRecord,
}: {
  items: AttendanceHistoryItem[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string;
  refreshing: boolean;
  onRefresh: () => void;
  onOpenRecord: (item: AttendanceHistoryItem) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const navClearance = useNavClearance();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [period, setPeriod] = useState<PeriodFilter>('all');
  const [page, setPage] = useState(1);
  const [showAll, setShowAll] = useState(false);

  const filtered = useMemo(
    () => filterHistory(items, { search, status: statusFilter, period }),
    [items, period, search, statusFilter],
  );
  const current = paginate(filtered, page, showAll ? null : DEFAULT_PAGE_SIZE);

  // A new query starts again from the first page.
  useEffect(() => setPage(1), [search, statusFilter, period, showAll]);

  const filtersActive =
    search !== '' || statusFilter !== 'ALL' || period !== 'all';
  const clearFilters = () => {
    setSearch('');
    setStatusFilter('ALL');
    setPeriod('all');
  };

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingBottom: navClearance + spacing.xxxl },
      ]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          colors={[colors.primary]}
          onRefresh={onRefresh}
          progressBackgroundColor={colors.surface}
          refreshing={refreshing}
          tintColor={colors.primary}
        />
      }
      showsVerticalScrollIndicator={false}
      testID="history-tab"
    >
      <Text style={styles.heading}>Your attendance records</Text>
      <Text style={styles.subheading}>
        Search by course, code, hall or session number.
      </Text>

      <SearchField
        onChangeText={setSearch}
        placeholder="Search records"
        testID="history-search"
        value={search}
      />
      <View style={styles.filters}>
        <ChipGroup
          onChange={setStatusFilter}
          options={STATUS_OPTIONS}
          testID="history-status"
          value={statusFilter}
        />
        <ChipGroup
          onChange={setPeriod}
          options={PERIOD_OPTIONS}
          testID="history-period"
          value={period}
        />
      </View>

      {status === 'loading' || status === 'idle' ? (
        <View style={styles.loading}>
          <Spinner size={36} />
          <Text style={styles.muted}>Loading your records…</Text>
        </View>
      ) : status === 'error' ? (
        <EmptyState
          action={
            <Button
              icon="refresh"
              label="Try again"
              onPress={onRefresh}
              variant="tonal"
            />
          }
          body={error}
          icon="cloud-off"
          testID="history-error"
          title="Couldn’t load your records"
        />
      ) : items.length === 0 ? (
        <EmptyState
          body="Your check-ins will appear here once the server records them."
          icon="history"
          testID="history-empty"
          title="No attendance yet"
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          action={
            <Button
              label="Clear filters"
              onPress={clearFilters}
              testID="history-clear"
              variant="tonal"
            />
          }
          body="No records match your search and filters."
          icon="search-off"
          testID="history-no-match"
          title="No matching records"
        />
      ) : (
        <>
          <View style={styles.summaryRow}>
            <Text style={styles.muted} testID="history-range">
              Showing {current.from}–{current.to} of {current.total}
            </Text>
            {filtersActive ? (
              <Button
                label="Clear"
                onPress={clearFilters}
                size="md"
                testID="history-clear"
                variant="text"
              />
            ) : null}
          </View>
          <View style={styles.list}>
            {current.items.map((item, index) => (
              <FadeIn delay={index * 40} key={`${current.page}-${item.id}`}>
                <RecordRow item={item} onPress={onOpenRecord} />
              </FadeIn>
            ))}
          </View>
          {!showAll ? (
            <Pagination
              onChange={setPage}
              page={current.page}
              pageCount={current.pageCount}
              testID="history-pages"
            />
          ) : null}
          {filtered.length > DEFAULT_PAGE_SIZE ? (
            <Button
              icon={showAll ? 'unfold-less' : 'unfold-more'}
              label={
                showAll
                  ? `Show ${DEFAULT_PAGE_SIZE} per page`
                  : `View all ${filtered.length}`
              }
              onPress={() => setShowAll(value => !value)}
              size="md"
              style={styles.viewAll}
              testID="history-view-all"
              variant="outline"
            />
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  content: {
    padding: spacing.xl,
  },
  heading: {
    ...type.title,
    color: colors.text,
  },
  subheading: {
    ...type.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: spacing.lg,
  },
  filters: {
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  loading: {
    alignItems: 'center',
    paddingVertical: spacing.xxxl,
    gap: spacing.md,
  },
  muted: {
    ...type.caption,
    color: colors.textSecondary,
  },
  summaryRow: {
    minHeight: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  list: {
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  viewAll: {
    marginTop: spacing.md,
    alignSelf: 'center',
  },
}));
