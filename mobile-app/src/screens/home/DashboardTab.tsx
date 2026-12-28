import { RefreshControl, ScrollView, View } from 'react-native';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import Text from '../../components/AppText';
import Button from '../../components/Button';
import EmptyState from '../../components/EmptyState';
import FadeIn from '../../components/FadeIn';
import PressableScale from '../../components/PressableScale';
import Spinner from '../../components/Spinner';
import MeterBar from '../../components/charts/MeterBar';
import ProgressRing from '../../components/charts/ProgressRing';
import { useNavClearance } from './BottomNav';
import { makeStyles, useTheme } from '../../design/theme-store';
import { radius, spacing, type } from '../../design/tokens';
import type { AttendanceHistoryItem, StudentProfile } from '../../services/api';
import {
  courseBreakdown,
  summarizeAttendance,
} from '../../services/attendance-analytics';
import { firstName, greeting } from '../../services/format';
import ActivityCard from './ActivityChart';
import RecordRow from './RecordRow';

export default function DashboardTab({
  student,
  items,
  status,
  error,
  refreshing,
  deviceMissing,
  onRefresh,
  onScan,
  onOpenRecord,
  onSeeAll,
  onOpenProfile,
  onOpenStreakInfo,
}: {
  student: StudentProfile | null;
  items: AttendanceHistoryItem[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string;
  refreshing: boolean;
  deviceMissing: boolean;
  onRefresh: () => void;
  onScan: () => void;
  onOpenRecord: (item: AttendanceHistoryItem) => void;
  onSeeAll: () => void;
  onOpenProfile: () => void;
  onOpenStreakInfo: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const navClearance = useNavClearance();
  const now = new Date();

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingBottom: navClearance + spacing.xxxl },
      ]}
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
      testID="dashboard-tab"
    >
      <FadeIn>
        <Text style={styles.greeting}>
          {greeting(now)}, {firstName(student?.fullname)}
        </Text>
        <Text style={styles.date}>
          {now.toLocaleDateString(undefined, {
            weekday: 'long',
            day: 'numeric',
            month: 'long',
          })}
        </Text>
      </FadeIn>

      {deviceMissing ? (
        <FadeIn delay={40}>
          <PressableScale
            accessibilityRole="button"
            onPress={onOpenProfile}
            testID="device-banner"
          >
            <View style={styles.banner}>
              <MaterialIcons
                accessible={false}
                color={colors.warning}
                name="fingerprint"
                size={22}
              />
              <View style={styles.fill}>
                <Text style={styles.bannerTitle}>
                  Register this phone to check in
                </Text>
                <Text style={styles.bannerBody}>
                  Check-ins are signed with a key on this phone.
                </Text>
              </View>
              <MaterialIcons
                accessible={false}
                color={colors.warning}
                name="chevron-right"
                size={22}
              />
            </View>
          </PressableScale>
        </FadeIn>
      ) : null}

      <FadeIn delay={60}>
        <ScanCard onScan={onScan} />
      </FadeIn>

      {status === 'loading' || status === 'idle' ? (
        <View style={styles.loading} testID="dashboard-loading">
          <Spinner size={36} />
          <Text style={styles.loadingText}>Loading your attendance…</Text>
        </View>
      ) : status === 'error' ? (
        <EmptyState
          action={
            <Button
              icon="refresh"
              label="Try again"
              onPress={onRefresh}
              testID="history-retry"
              variant="tonal"
            />
          }
          body={error}
          icon="cloud-off"
          testID="history-error"
          title="Couldn’t load your attendance"
        />
      ) : items.length === 0 ? (
        <EmptyState
          body="Scan the code on the classroom screen and your attendance overview will appear here."
          icon="insights"
          testID="dashboard-empty"
          title="No attendance yet"
        />
      ) : (
        <Analytics
          items={items}
          now={now}
          onOpenRecord={onOpenRecord}
          onOpenStreakInfo={onOpenStreakInfo}
          onSeeAll={onSeeAll}
        />
      )}
    </ScrollView>
  );
}

function ScanCard({ onScan }: { onScan: () => void }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.scanCard}>
      <View style={styles.fill}>
        <Text style={styles.scanTitle}>Ready for class?</Text>
        <Text style={styles.scanBody}>
          Scan the code on the classroom screen to check in.
        </Text>
        <PressableScale
          accessibilityRole="button"
          onPress={onScan}
          style={styles.scanButton}
          testID="dashboard-scan"
        >
          <View style={styles.scanButtonInner}>
            <MaterialIcons
              accessible={false}
              color={colors.primary}
              name="qr-code-scanner"
              size={18}
            />
            <Text style={styles.scanButtonText}>Scan QR</Text>
          </View>
        </PressableScale>
      </View>
      <View style={styles.scanArt}>
        <MaterialIcons
          accessible={false}
          color={colors.onPrimary}
          name="qr-code-2"
          size={64}
        />
      </View>
    </View>
  );
}

function Analytics({
  items,
  now,
  onOpenRecord,
  onSeeAll,
  onOpenStreakInfo,
}: {
  items: AttendanceHistoryItem[];
  now: Date;
  onOpenRecord: (item: AttendanceHistoryItem) => void;
  onSeeAll: () => void;
  onOpenStreakInfo: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const summary = summarizeAttendance(items, now);
  const courses = courseBreakdown(items);
  const recent = [...items]
    .sort(
      (a, b) =>
        new Date(b.scanned_at ?? b.recorded_at).getTime() -
        new Date(a.scanned_at ?? a.recorded_at).getTime(),
    )
    .slice(0, 3);
  const percent = Math.round((summary.presentRate ?? 0) * 100);

  return (
    <View testID="dashboard-analytics">
      <FadeIn delay={100}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Overview</Text>
          <View style={styles.overview}>
            <ProgressRing
              color={colors.chartPresent}
              progress={summary.presentRate ?? 0}
              testID="attendance-ring"
              trackColor={colors.chartTrack}
            >
              <Text style={styles.ringValue} testID="attendance-rate">
                {percent}%
              </Text>
              <Text style={styles.ringCaption}>present</Text>
            </ProgressRing>
            <View style={styles.legend}>
              <LegendRow
                color={colors.chartPresent}
                label="Present"
                value={summary.present}
              />
              <LegendRow
                color={colors.chartReview}
                label="Under review"
                value={summary.review}
              />
              <LegendRow
                color={colors.chartRejected}
                label="Rejected"
                value={summary.rejected}
              />
            </View>
          </View>
        </View>
      </FadeIn>

      <FadeIn delay={160}>
        <View style={styles.tiles}>
          <StatTile
            icon="fact-check"
            label="Check-ins"
            testID="stat-total"
            value={String(summary.total)}
          />
          <StatTile
            icon="local-fire-department"
            label="Streak"
            onPress={onOpenStreakInfo}
            pressLabel={`Streak: ${summary.streak}. How streaks work`}
            testID="stat-streak"
            value={String(summary.streak)}
          />
          <StatTile
            icon="calendar-today"
            label="This month"
            testID="stat-month"
            value={String(summary.thisMonth)}
          />
        </View>
      </FadeIn>

      <FadeIn delay={220}>
        <ActivityCard items={items} now={now} />
      </FadeIn>

      <FadeIn delay={280}>
        <View style={styles.card} testID="course-breakdown">
          <Text style={styles.cardTitle}>By course</Text>
          {courses.map((course, index) => (
            <View key={course.code} style={styles.course}>
              <View style={styles.courseHeader}>
                <Text numberOfLines={1} style={styles.courseName}>
                  <Text style={styles.courseCode}>{course.code}</Text>{' '}
                  {course.name}
                </Text>
                <Text style={styles.courseValue}>
                  {course.present}/{course.total}
                </Text>
              </View>
              <MeterBar
                color={
                  course.presentRate >= 0.75
                    ? colors.chartPresent
                    : course.presentRate >= 0.5
                    ? colors.chartReview
                    : colors.chartRejected
                }
                delay={index * 80}
                trackColor={colors.chartTrack}
                value={course.presentRate}
              />
            </View>
          ))}
        </View>
      </FadeIn>

      <FadeIn delay={340}>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent activity</Text>
          <Button
            label="See all"
            onPress={onSeeAll}
            size="md"
            testID="dashboard-see-all"
            variant="text"
          />
        </View>
        <View style={{ gap: spacing.sm }}>
          {recent.map(item => (
            <RecordRow item={item} key={item.id} onPress={onOpenRecord} />
          ))}
        </View>
      </FadeIn>
    </View>
  );
}

function LegendRow({
  color,
  label,
  value,
}: {
  color: string;
  label: string;
  value: number;
}) {
  const styles = useStyles();
  return (
    <View style={styles.legendRow}>
      <View style={[styles.legendSwatch, { backgroundColor: color }]} />
      <Text style={styles.legendLabel}>{label}</Text>
      <Text style={styles.legendValue}>{value}</Text>
    </View>
  );
}

/** A figure with its label; with `onPress` it shows an info icon and opens an explanation. */
function StatTile({
  icon,
  label,
  value,
  testID,
  onPress,
  pressLabel,
}: {
  icon: MaterialIconsIconName;
  label: string;
  value: string;
  testID: string;
  onPress?: () => void;
  pressLabel?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const content = (
    <>
      <View style={styles.tileTop}>
        <MaterialIcons
          accessible={false}
          color={colors.primary}
          name={icon}
          size={20}
        />
        {onPress ? (
          <View testID={`${testID}-info`}>
            <MaterialIcons
              accessible={false}
              color={colors.textMuted}
              name="info-outline"
              size={18}
            />
          </View>
        ) : null}
      </View>
      <Text style={styles.tileValue}>{value}</Text>
      <Text numberOfLines={1} style={styles.tileLabel}>
        {label}
      </Text>
    </>
  );
  if (!onPress) {
    return (
      <View style={styles.tile} testID={testID}>
        {content}
      </View>
    );
  }
  return (
    <PressableScale
      accessibilityHint="Opens an explanation"
      accessibilityLabel={pressLabel ?? label}
      accessibilityRole="button"
      onPress={onPress}
      style={styles.tile}
      testID={testID}
    >
      {content}
    </PressableScale>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  content: {
    padding: spacing.xl,
  },
  greeting: {
    ...type.headline,
    color: colors.text,
  },
  date: {
    ...type.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: spacing.xl,
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.warningContainer,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  bannerTitle: {
    ...type.label,
    color: colors.warning,
  },
  bannerBody: {
    ...type.caption,
    color: colors.warning,
    marginTop: 2,
  },
  scanCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.xl,
    backgroundColor: colors.primary,
    padding: spacing.xl,
    marginBottom: spacing.lg,
    overflow: 'hidden',
  },
  scanTitle: {
    ...type.title,
    color: colors.onPrimary,
  },
  scanBody: {
    ...type.bodySmall,
    color: colors.onPrimary,
    opacity: 0.85,
    marginTop: 4,
  },
  scanButton: {
    alignSelf: 'flex-start',
    marginTop: spacing.lg,
    borderRadius: radius.pill,
  },
  scanButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  scanButtonText: {
    ...type.label,
    color: colors.primary,
  },
  scanArt: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    marginLeft: spacing.md,
  },
  loading: {
    alignItems: 'center',
    paddingVertical: spacing.xxxl,
  },
  loadingText: {
    ...type.bodySmall,
    color: colors.textSecondary,
    marginTop: spacing.md,
  },
  card: {
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    padding: spacing.xl,
    marginBottom: spacing.lg,
  },
  cardTitle: {
    ...type.titleSmall,
    color: colors.text,
  },
  overview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xl,
    marginTop: spacing.lg,
  },
  ringValue: {
    ...type.display,
    fontSize: 30,
    color: colors.text,
  },
  ringCaption: {
    ...type.caption,
    color: colors.textSecondary,
  },
  legend: {
    flex: 1,
    gap: spacing.md,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  legendSwatch: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },
  legendLabel: {
    ...type.bodySmall,
    flex: 1,
    color: colors.textSecondary,
  },
  legendValue: {
    ...type.label,
    fontSize: 16,
    color: colors.text,
  },
  tiles: {
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  tile: {
    flex: 1,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    padding: spacing.lg,
  },
  tileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tileValue: {
    ...type.title,
    fontSize: 24,
    color: colors.text,
    marginTop: spacing.sm,
  },
  tileLabel: {
    ...type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  course: {
    marginTop: spacing.lg,
    gap: spacing.sm,
  },
  courseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  courseName: {
    ...type.bodySmall,
    flex: 1,
    color: colors.textSecondary,
  },
  courseCode: {
    fontWeight: '700',
    color: colors.text,
  },
  courseValue: {
    ...type.label,
    color: colors.text,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    ...type.titleSmall,
    color: colors.text,
  },
  fill: {
    flex: 1,
  },
}));
