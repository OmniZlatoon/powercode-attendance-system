import { Animated, Pressable, StyleSheet, View } from 'react-native';
import AppText from '../AppText';
import { useTheme } from '../../design/theme-store';
import { useEntrance } from './chart-utils';

/** The exact values behind one point of a chart. */
export type Reading = {
  title: string;
  rows: { label: string; value: number; color?: string; strong?: boolean }[];
};

export const TOOLTIP_WIDTH = 172;
const SIDE_GAP = 14;

/**
 * Where a bubble goes for a point at `x`: beside the point, on the side
 * towards the middle of the chart, so that the point stays visible. Where
 * neither side has room it is centred over the point, inside the bounds.
 */
export function tooltipLeft(x: number, minLeft: number, maxRight: number) {
  const right = x + SIDE_GAP;
  const left = x - SIDE_GAP - TOOLTIP_WIDTH;
  const fitsRight = right + TOOLTIP_WIDTH <= maxRight;
  const fitsLeft = left >= minLeft;
  const inLeftHalf = x < (minLeft + maxRight) / 2;
  if (fitsRight && (inLeftHalf || !fitsLeft)) return right;
  if (fitsLeft) return left;
  return Math.max(
    minLeft,
    Math.min(x - TOOLTIP_WIDTH / 2, maxRight - TOOLTIP_WIDTH),
  );
}

/**
 * A small dark bubble with a reading beside the point at `x`, kept between
 * `minLeft` and `maxRight`. It does not take touches, so the chart under
 * it can still be tapped.
 */
export function ChartTooltip({
  reading,
  x,
  minLeft = 0,
  maxRight,
}: {
  reading: Reading;
  x: number;
  minLeft?: number;
  maxRight: number;
}) {
  const { colors } = useTheme();
  const appear = useEntrance(160);
  const left = tooltipLeft(x, minLeft, maxRight);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.bubble,
        {
          left,
          backgroundColor: colors.text,
          opacity: appear,
          transform: [
            {
              translateY: appear.interpolate({
                inputRange: [0, 1],
                outputRange: [4, 0],
              }),
            },
          ],
        },
      ]}
      testID="chart-tooltip"
    >
      <AppText
        numberOfLines={1}
        style={[styles.title, { color: colors.background }]}
        testID="chart-tooltip-title"
      >
        {reading.title}
      </AppText>
      {reading.rows.map(row => (
        <View key={row.label} style={styles.row}>
          {row.color ? (
            <View style={[styles.dot, { backgroundColor: row.color }]} />
          ) : null}
          <AppText
            numberOfLines={1}
            style={[styles.label, { color: colors.background }]}
          >
            {row.label}
          </AppText>
          <AppText
            style={[
              styles.value,
              { color: colors.background },
              row.strong ? styles.strong : null,
            ]}
            testID={`chart-tooltip-${row.label}`}
          >
            {row.value}
          </AppText>
        </View>
      ))}
    </Animated.View>
  );
}

/**
 * Invisible full-height tap targets, one per point, so that small marks are
 * easy to tap. Tapping the selected point again clears the selection.
 */
export function SlotTargets({
  from = 0,
  to,
  slot,
  offset = 0,
  selected,
  onSelect,
  describe,
}: {
  from?: number;
  /** Last index, inclusive. */
  to: number;
  slot: number;
  offset?: number;
  selected: number | null;
  onSelect: (index: number | null) => void;
  describe: (index: number) => string;
}) {
  const targets = [];
  for (let index = from; index <= to; index += 1) {
    targets.push(
      <Pressable
        accessibilityLabel={describe(index)}
        accessibilityRole="button"
        accessibilityState={{ selected: selected === index }}
        key={index}
        onPress={() => onSelect(selected === index ? null : index)}
        style={[styles.target, { left: offset + slot * index, width: slot }]}
        testID={`chart-point-${index}`}
      />,
    );
  }
  return <>{targets}</>;
}

/** Spoken form of a reading, for screen readers. */
export function describeReading(reading: Reading | undefined): string {
  if (!reading) return '';
  return `${reading.title}: ${reading.rows
    .map(row => `${row.value} ${row.label.toLowerCase()}`)
    .join(', ')}`;
}

const styles = StyleSheet.create({
  bubble: {
    position: 'absolute',
    top: 0,
    width: TOOLTIP_WIDTH,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 3,
  },
  title: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  label: {
    flex: 1,
    fontSize: 12,
    opacity: 0.85,
  },
  value: {
    fontSize: 12,
    fontWeight: '600',
  },
  strong: {
    fontWeight: '800',
  },
  target: {
    position: 'absolute',
    top: 0,
    bottom: 0,
  },
});
