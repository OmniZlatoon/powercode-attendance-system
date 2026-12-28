import { useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useTheme } from '../../design/theme-store';
import { CHART_TOP, GridLines, XAxis } from './ChartAxes';
import {
  ChartTooltip,
  describeReading,
  SlotTargets,
  type Reading,
} from './ChartTooltip';
import { niceMax, staggered, useChartWidth, useEntrance } from './chart-utils';

export type StackedBarDatum = {
  key: string;
  label: string;
  present: number;
  review: number;
  rejected: number;
};

/** Stacked bars per period (present at the base) that grow into place. */
export default function StackedBars({
  data,
  readings,
  height = 150,
  testID,
}: {
  data: StackedBarDatum[];
  /** Shown when a bar is tapped, one per datum. */
  readings: Reading[];
  height?: number;
  testID?: string;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const { colors } = useTheme();
  const [width, onLayout] = useChartWidth();
  const progress = useEntrance();
  const totals = data.map(
    datum => datum.present + datum.review + datum.rejected,
  );
  const max = niceMax(Math.max(0, ...totals));
  const range = height - CHART_TOP;
  const count = data.length;
  const slot = count > 0 ? width / count : 0;
  const barWidth = Math.max(4, Math.min(28, slot * 0.58));

  return (
    <View testID={testID}>
      <View
        onLayout={onLayout}
        style={[styles.plot, { height }]}
        testID="chart-plot"
      >
        <GridLines height={height} max={max} />
        {width > 0
          ? data.map((datum, index) => {
              const total = totals[index];
              if (total === 0) return null;
              return (
                <Animated.View
                  accessibilityLabel={`${datum.label}: ${total} check-ins, ${datum.present} present`}
                  key={datum.key}
                  style={[
                    styles.bar,
                    selected !== null && selected !== index
                      ? styles.dimmed
                      : null,
                    {
                      left: slot * (index + 0.5) - barWidth / 2,
                      width: barWidth,
                      height: Math.max(4, (total / max) * range),
                      transform: [
                        { scaleY: staggered(progress, index, count) },
                      ],
                    },
                  ]}
                >
                  <View
                    style={{
                      flex: datum.rejected,
                      backgroundColor: colors.chartRejected,
                    }}
                  />
                  <View
                    style={{
                      flex: datum.review,
                      backgroundColor: colors.chartReview,
                    }}
                  />
                  <View
                    style={{
                      flex: datum.present,
                      backgroundColor: colors.chartPresent,
                    }}
                  />
                </Animated.View>
              );
            })
          : null}
        {width > 0 ? (
          <SlotTargets
            describe={index => describeReading(readings[index])}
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
            reading={readings[selected]}
            x={slot * (selected + 0.5)}
          />
        ) : null}
      </View>
      <XAxis labels={data.map(datum => datum.label)} width={width} />
    </View>
  );
}

const styles = StyleSheet.create({
  dimmed: {
    opacity: 0.35,
  },
  plot: {
    width: '100%',
  },
  bar: {
    position: 'absolute',
    bottom: 0,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    overflow: 'hidden',
    transformOrigin: 'bottom',
  },
});
