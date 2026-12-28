import { StyleSheet, View } from 'react-native';
import AppText from '../AppText';
import { useTheme } from '../../design/theme-store';
import { labelStep } from './chart-utils';

const LABEL_WIDTH = 56;

/** Room above the plotted range for the top value. */
export const CHART_TOP = 16;

/**
 * Labels under a chart whose points sit at the centre of equal slots.
 * `offset` leaves room on the left (for row labels).
 */
export function XAxis({
  labels,
  width,
  offset = 0,
  maxLabels,
}: {
  labels: string[];
  width: number;
  offset?: number;
  maxLabels?: number;
}) {
  const { colors } = useTheme();
  const count = labels.length;
  const step = labelStep(count, maxLabels);
  const slot = count > 0 ? (width - offset) / count : 0;
  return (
    <View style={styles.axis}>
      {width > 0
        ? labels.map((label, index) => {
            if (index % step !== 0) return null;
            const centre = offset + slot * (index + 0.5);
            const left = Math.min(
              Math.max(centre - LABEL_WIDTH / 2, offset - 4),
              width - LABEL_WIDTH,
            );
            return (
              <AppText
                key={`${label}-${index}`}
                numberOfLines={1}
                style={[
                  styles.label,
                  { left, width: LABEL_WIDTH, color: colors.textMuted },
                ]}
              >
                {label}
              </AppText>
            );
          })
        : null}
    </View>
  );
}

/**
 * Faint horizontal lines at quarters of the plotted range, with the top
 * value printed above the top line. The range runs from `bottom` to
 * `height - top`.
 */
export function GridLines({
  height,
  max,
  top = CHART_TOP,
  bottom = 0,
}: {
  height: number;
  max: number;
  top?: number;
  bottom?: number;
}) {
  const { colors } = useTheme();
  const range = height - top - bottom;
  return (
    <>
      {[0, 0.25, 0.5, 0.75, 1].map(fraction => (
        <View
          key={fraction}
          style={[
            styles.line,
            {
              bottom: bottom + range * fraction,
              backgroundColor: colors.outline,
            },
            fraction === 0 ? styles.baseline : null,
          ]}
        />
      ))}
      <AppText
        style={[
          styles.max,
          { bottom: bottom + range + 2, color: colors.textMuted },
        ]}
      >
        {max}
      </AppText>
    </>
  );
}

const styles = StyleSheet.create({
  axis: {
    height: 16,
    marginTop: 8,
  },
  label: {
    position: 'absolute',
    top: 0,
    fontSize: 10,
    textAlign: 'center',
  },
  line: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    opacity: 0.8,
  },
  baseline: {
    height: 1,
  },
  max: {
    position: 'absolute',
    right: 0,
    fontSize: 10,
  },
});
