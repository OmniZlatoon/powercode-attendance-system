import { useState } from 'react';
import { View } from 'react-native';
import Text from '../../components/AppText';
import IconButton from '../../components/IconButton';
import SegmentedControl, {
  type SegmentOption,
} from '../../components/SegmentedControl';
import type { Reading } from '../../components/charts/ChartTooltip';
import Heatmap from '../../components/charts/Heatmap';
import Histogram from '../../components/charts/Histogram';
import LinePlot from '../../components/charts/LinePlot';
import StackedBars from '../../components/charts/StackedBars';
import { makeStyles, useTheme } from '../../design/theme-store';
import { radius, spacing, type } from '../../design/tokens';
import type { AttendanceHistoryItem } from '../../services/api';
import {
  activitySeries,
  checkInTimeHistogram,
  EXTENDED_SPAN,
  GRANULARITY_SPAN,
  HISTOGRAM_BIN_HOURS,
  type ActivityBucket,
  type Granularity,
  type HistogramBin,
} from '../../services/attendance-analytics';
import ChartFullView from './ChartFullView';

export type ChartKind = 'line' | 'bar' | 'heatmap' | 'histogram';

export const PERIOD_OPTIONS: SegmentOption<Granularity>[] = [
  { value: 'day', label: 'Day', accessibilityLabel: 'By day' },
  { value: 'week', label: 'Week', accessibilityLabel: 'By week' },
  { value: 'month', label: 'Month', accessibilityLabel: 'By month' },
  { value: 'year', label: 'Year', accessibilityLabel: 'By year' },
];

export const KIND_OPTIONS: SegmentOption<ChartKind>[] = [
  { value: 'line', icon: 'show-chart', accessibilityLabel: 'Line plot' },
  { value: 'bar', icon: 'bar-chart', accessibilityLabel: 'Bar chart' },
  { value: 'heatmap', icon: 'grid-on', accessibilityLabel: 'Heatmap' },
  {
    value: 'histogram',
    icon: 'equalizer',
    accessibilityLabel: 'Histogram of check-in times',
  },
];

/** Height of the axis labels under every chart. */
export const CHART_AXIS_HEIGHT = 24;

function chartData(
  items: AttendanceHistoryItem[],
  granularity: Granularity,
  now: Date,
) {
  const series = activitySeries(items, granularity, now);
  const from = series[0]?.start ?? now;
  const to = series[series.length - 1]?.end ?? now;
  const histogram = checkInTimeHistogram(items, from, to);
  const total = series.reduce(
    (sum, bucket) => sum + bucket.present + bucket.review + bucket.rejected,
    0,
  );
  return { series, histogram, total };
}

export function chartCaption(
  items: AttendanceHistoryItem[],
  granularity: Granularity,
  kind: ChartKind,
  now: Date,
): string {
  const { total } = chartData(items, granularity, now);
  const span = GRANULARITY_SPAN[granularity].caption;
  if (kind === 'histogram') return `Check-in times · ${span.toLowerCase()}`;
  if (kind === 'line') return 'Tap a point for exact numbers';
  return `${span} · ${total} check-in${total === 1 ? '' : 's'}`;
}

type Palette = ReturnType<typeof useTheme>['colors'];

function bucketReading(bucket: ActivityBucket, colors: Palette): Reading {
  return {
    title: bucket.title,
    rows: [
      {
        label: 'Check-ins',
        value: bucket.present + bucket.review + bucket.rejected,
        strong: true,
      },
      { label: 'Present', value: bucket.present, color: colors.chartPresent },
      {
        label: 'Under review',
        value: bucket.review,
        color: colors.chartReview,
      },
      {
        label: 'Rejected',
        value: bucket.rejected,
        color: colors.chartRejected,
      },
    ],
  };
}

function binReading(bin: HistogramBin, colors: Palette): Reading {
  const to = String(bin.fromHour + HISTOGRAM_BIN_HOURS).padStart(2, '0');
  return {
    title: `${bin.label} – ${to}:00`,
    rows: [
      {
        label: 'Check-ins',
        value: bin.count,
        color: colors.primary,
        strong: true,
      },
    ],
  };
}

/** The selected chart for the selected period, redrawn (and re-animated) on change. */
export function ActivityChartView({
  items,
  now,
  granularity,
  kind,
  height,
  testID,
}: {
  items: AttendanceHistoryItem[];
  now: Date;
  granularity: Granularity;
  kind: ChartKind;
  height: number;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { series, histogram, total } = chartData(items, granularity, now);
  const chartKey = `${granularity}-${kind}`;
  const chartTestID = `chart-${kind}`;

  let chart;
  if (kind === 'line') {
    // A longer history, opening on the usual span, to zoom out and scroll back.
    const history = activitySeries(
      items,
      granularity,
      now,
      EXTENDED_SPAN[granularity],
    );
    chart = (
      <LinePlot
        height={height}
        initialVisible={GRANULARITY_SPAN[granularity].count}
        key={chartKey}
        labels={history.map(bucket => bucket.label)}
        readings={history.map(bucket => bucketReading(bucket, colors))}
        series={[
          {
            key: 'total',
            label: 'Check-ins',
            color: colors.primary,
            values: history.map(
              bucket => bucket.present + bucket.review + bucket.rejected,
            ),
          },
          {
            key: 'present',
            label: 'Present',
            color: colors.chartPresent,
            values: history.map(bucket => bucket.present),
          },
          {
            key: 'review',
            label: 'Under review',
            color: colors.chartReview,
            values: history.map(bucket => bucket.review),
          },
          {
            key: 'rejected',
            label: 'Rejected',
            color: colors.chartRejected,
            values: history.map(bucket => bucket.rejected),
          },
        ]}
        testID={chartTestID}
      />
    );
  } else if (kind === 'heatmap') {
    chart = (
      <Heatmap
        data={series}
        height={height}
        key={chartKey}
        readings={series.map(bucket => bucketReading(bucket, colors))}
        testID={chartTestID}
      />
    );
  } else if (kind === 'histogram') {
    chart = (
      <Histogram
        data={histogram}
        height={height}
        key={chartKey}
        readings={histogram.map(bin => binReading(bin, colors))}
        testID={chartTestID}
      />
    );
  } else {
    chart = (
      <StackedBars
        data={series}
        height={height}
        key={chartKey}
        readings={series.map(bucket => bucketReading(bucket, colors))}
        testID={chartTestID}
      />
    );
  }

  return (
    <View testID={testID}>
      {chart}
      {total === 0 && kind !== 'line' ? (
        <View
          pointerEvents="none"
          style={[styles.empty, { bottom: CHART_AXIS_HEIGHT }]}
        >
          <Text style={styles.emptyText} testID="chart-empty">
            No check-ins in this period
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function ChartLegend({ kind }: { kind: ChartKind }) {
  const { colors } = useTheme();
  const entries =
    kind === 'line'
      ? [
          { color: colors.primary, label: 'All check-ins' },
          { color: colors.chartPresent, label: 'Present' },
          { color: colors.chartReview, label: 'Under review' },
          { color: colors.chartRejected, label: 'Rejected' },
        ]
      : kind === 'histogram'
      ? [
          {
            color: colors.primary,
            label: `Check-ins per ${HISTOGRAM_BIN_HOURS} hours`,
          },
        ]
      : [
          { color: colors.chartPresent, label: 'Present' },
          { color: colors.chartReview, label: 'Under review' },
          { color: colors.chartRejected, label: 'Rejected' },
        ];
  return <Legend entries={entries} />;
}

function Legend({ entries }: { entries: { color: string; label: string }[] }) {
  const styles = useStyles();
  return (
    <View style={styles.legend}>
      {entries.map(entry => (
        <View key={entry.label} style={styles.legendItem}>
          <View style={[styles.legendDot, { backgroundColor: entry.color }]} />
          <Text style={styles.caption}>{entry.label}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Dashboard card: attendance over time by day, week, month or year, as a
 * line plot, bar chart, heatmap or check-in time histogram, with a
 * landscape full view.
 */
export default function ActivityCard({
  items,
  now,
}: {
  items: AttendanceHistoryItem[];
  now: Date;
}) {
  const styles = useStyles();
  const [granularity, setGranularity] = useState<Granularity>('week');
  const [kind, setKind] = useState<ChartKind>('bar');
  const [fullView, setFullView] = useState(false);

  return (
    <View style={styles.card} testID="activity-card">
      <View style={styles.header}>
        <View style={styles.titles}>
          <Text style={styles.title}>Activity</Text>
          <Text style={styles.caption} testID="activity-caption">
            {chartCaption(items, granularity, kind, now)}
          </Text>
        </View>
        <SegmentedControl
          onChange={setKind}
          options={KIND_OPTIONS}
          testID="chart-kind"
          value={kind}
        />
      </View>
      <SegmentedControl
        onChange={setGranularity}
        options={PERIOD_OPTIONS}
        testID="chart-period"
        value={granularity}
      />
      <View style={styles.chart}>
        <ActivityChartView
          granularity={granularity}
          height={170}
          items={items}
          kind={kind}
          now={now}
          testID="activity-chart"
        />
      </View>
      <View style={styles.footer}>
        <ChartLegend kind={kind} />
        <IconButton
          accessibilityLabel="Open full view"
          icon="open-in-full"
          onPress={() => setFullView(true)}
          size={36}
          testID="chart-expand"
          variant="tonal"
        />
      </View>
      <ChartFullView
        granularity={granularity}
        items={items}
        kind={kind}
        now={now}
        onClose={() => setFullView(false)}
        onGranularityChange={setGranularity}
        onKindChange={setKind}
        visible={fullView}
      />
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  card: {
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    padding: spacing.xl,
    marginBottom: spacing.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  titles: {
    flex: 1,
  },
  title: {
    ...type.titleSmall,
    color: colors.text,
  },
  caption: {
    ...type.caption,
    color: colors.textMuted,
  },
  chart: {
    marginTop: spacing.xl,
  },
  empty: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    ...type.caption,
    color: colors.textMuted,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  legend: {
    // Shrinks (and wraps) beside the expand button; never grows, so a
    // page's spare height goes to the chart.
    flexShrink: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: spacing.lg,
    rowGap: 4,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
}));
