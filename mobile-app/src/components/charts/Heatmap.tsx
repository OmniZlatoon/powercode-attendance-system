import { useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import AppText from '../AppText';
import { withAlpha } from '../Spinner';
import { useTheme } from '../../design/theme-store';
import { XAxis } from './ChartAxes';
import type { StackedBarDatum } from './StackedBars';
import {
  ChartTooltip,
  describeReading,
  SlotTargets,
  type Reading,
} from './ChartTooltip';
import { staggered, useChartWidth, useEntrance } from './chart-utils';

const LABEL_WIDTH = 62;
const GAP = 4;
const ON_STRONG = '#FFFFFF';

type RowKey = 'present' | 'review' | 'rejected';

/** A grid of verdicts (rows) by period (columns); stronger colour, more check-ins. */
export default function Heatmap({
  data,
  readings,
  height = 150,
  testID,
}: {
  data: StackedBarDatum[];
  /** Shown when a column is tapped, one per datum. */
  readings: Reading[];
  height?: number;
  testID?: string;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const { colors } = useTheme();
  const [width, onLayout] = useChartWidth();
  const progress = useEntrance();
  const rows: { key: RowKey; label: string; color: string }[] = [
    { key: 'present', label: 'Present', color: colors.chartPresent },
    { key: 'review', label: 'Review', color: colors.chartReview },
    { key: 'rejected', label: 'Rejected', color: colors.chartRejected },
  ];
  const max = Math.max(
    1,
    ...data.flatMap(datum => [datum.present, datum.review, datum.rejected]),
  );
  const count = data.length;
  const slot = count > 0 ? Math.max(0, width - LABEL_WIDTH) / count : 0;
  const cellWidth = Math.max(2, slot - GAP);
  const rowHeight = (height - GAP * (rows.length - 1)) / rows.length;
  const showValues = cellWidth >= 18 && rowHeight >= 18;

  return (
    <View testID={testID}>
      <View
        onLayout={onLayout}
        style={[styles.plot, { height }]}
        testID="chart-plot"
      >
        {width > 0
          ? rows.map((row, rowIndex) => (
              <View
                key={row.key}
                style={[
                  styles.row,
                  { top: rowIndex * (rowHeight + GAP), height: rowHeight },
                ]}
              >
                <AppText
                  numberOfLines={1}
                  style={[styles.rowLabel, { color: colors.textSecondary }]}
                >
                  {row.label}
                </AppText>
                {data.map((datum, index) => {
                  const value = datum[row.key];
                  const strength = value / max;
                  return (
                    <Animated.View
                      accessibilityLabel={`${
                        datum.label
                      }: ${value} ${row.label.toLowerCase()}`}
                      key={datum.key}
                      style={[
                        styles.cell,
                        {
                          left: LABEL_WIDTH + slot * index + GAP / 2,
                          width: cellWidth,
                          backgroundColor:
                            value > 0
                              ? withAlpha(row.color, 0.25 + 0.75 * strength)
                              : colors.chartTrack,
                          opacity: Animated.multiply(
                            staggered(progress, index, count),
                            selected === null || selected === index ? 1 : 0.3,
                          ),
                        },
                      ]}
                    >
                      {showValues && value > 0 ? (
                        <AppText
                          style={[
                            styles.value,
                            {
                              color: strength > 0.5 ? ON_STRONG : colors.text,
                            },
                          ]}
                        >
                          {value}
                        </AppText>
                      ) : null}
                    </Animated.View>
                  );
                })}
              </View>
            ))
          : null}
        {width > 0 ? (
          <SlotTargets
            describe={index => describeReading(readings[index])}
            offset={LABEL_WIDTH}
            onSelect={setSelected}
            selected={selected}
            slot={slot}
            to={count - 1}
          />
        ) : null}
        {selected !== null && readings[selected] ? (
          <ChartTooltip
            key={selected}
            maxRight={width}
            minLeft={LABEL_WIDTH}
            reading={readings[selected]}
            x={LABEL_WIDTH + slot * (selected + 0.5)}
          />
        ) : null}
      </View>
      <XAxis
        labels={data.map(datum => datum.label)}
        offset={LABEL_WIDTH}
        width={width}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  plot: {
    width: '100%',
  },
  row: {
    position: 'absolute',
    left: 0,
    right: 0,
    justifyContent: 'center',
  },
  rowLabel: {
    width: LABEL_WIDTH - 6,
    fontSize: 11,
    fontWeight: '600',
  },
  cell: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    fontSize: 11,
    fontWeight: '700',
  },
});
