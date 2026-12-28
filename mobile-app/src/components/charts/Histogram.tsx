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

export type HistogramDatum = { key: string; label: string; count: number };

/** Adjacent bars showing how values spread across ordered bins. */
export default function Histogram({
  data,
  readings,
  height = 150,
  testID,
}: {
  data: HistogramDatum[];
  /** Shown when a bin is tapped, one per bin. */
  readings: Reading[];
  height?: number;
  testID?: string;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const { colors } = useTheme();
  const [width, onLayout] = useChartWidth();
  const progress = useEntrance();
  const max = niceMax(Math.max(0, ...data.map(datum => datum.count)));
  const range = height - CHART_TOP;
  const count = data.length;
  const slot = count > 0 ? width / count : 0;

  return (
    <View testID={testID}>
      <View
        onLayout={onLayout}
        style={[styles.plot, { height }]}
        testID="chart-plot"
      >
        <GridLines height={height} max={max} />
        {width > 0
          ? data.map((datum, index) =>
              datum.count > 0 ? (
                <Animated.View
                  accessibilityLabel={`${datum.label}: ${datum.count} check-ins`}
                  key={datum.key}
                  style={[
                    styles.bar,
                    selected !== null && selected !== index
                      ? styles.dimmed
                      : null,
                    {
                      left: slot * index + 1,
                      width: Math.max(2, slot - 2),
                      height: Math.max(4, (datum.count / max) * range),
                      backgroundColor: colors.primary,
                      transform: [
                        { scaleY: staggered(progress, index, count) },
                      ],
                    },
                  ]}
                />
              ) : null,
            )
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
      <XAxis
        labels={data.map(datum => datum.label)}
        maxLabels={4}
        width={width}
      />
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
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    transformOrigin: 'bottom',
  },
});
