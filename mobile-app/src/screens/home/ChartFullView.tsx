import { useEffect, useRef, useState } from 'react';
import { Animated, Modal, StatusBar, View } from 'react-native';
import Text from '../../components/AppText';
import IconButton from '../../components/IconButton';
import SegmentedControl from '../../components/SegmentedControl';
import { ChartRotation } from '../../components/charts/chart-utils';
import { makeStyles, useTheme } from '../../design/theme-store';
import { motion, spacing, type } from '../../design/tokens';
import type { AttendanceHistoryItem } from '../../services/api';
import type { Granularity } from '../../services/attendance-analytics';
import {
  ActivityChartView,
  CHART_AXIS_HEIGHT,
  ChartLegend,
  chartCaption,
  KIND_OPTIONS,
  PERIOD_OPTIONS,
  type ChartKind,
} from './ActivityChart';

/**
 * The activity chart full screen, in landscape. The app is locked to
 * portrait, so turning the phone never changes this view: the page is
 * rotated a quarter turn so the chart gets the long side of the screen,
 * and only the expand and close buttons switch it on and off. Where the
 * system still shows the app in landscape (some tablets ignore the lock),
 * the page is shown as it is, without a second rotation.
 */
export default function ChartFullView({
  visible,
  onClose,
  items,
  now,
  granularity,
  kind,
  onGranularityChange,
  onKindChange,
}: {
  visible: boolean;
  onClose: () => void;
  items: AttendanceHistoryItem[];
  now: Date;
  granularity: Granularity;
  kind: ChartKind;
  onGranularityChange: (value: Granularity) => void;
  onKindChange: (value: ChartKind) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [screen, setScreen] = useState({ width: 0, height: 0 });
  const [chartArea, setChartArea] = useState(0);
  const entrance = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;
    entrance.setValue(0);
    Animated.timing(entrance, {
      toValue: 1,
      duration: motion.long,
      easing: motion.emphasized,
      useNativeDriver: true,
    }).start();
  }, [entrance, visible]);

  const measured = screen.width > 0 && screen.height > 0;
  // A landscape page (long side across) rotated a quarter turn clockwise to
  // fill a portrait screen. A screen that is already landscape needs none.
  const rotate = measured && screen.height > screen.width;
  const frame = rotate
    ? {
        position: 'absolute' as const,
        width: screen.height,
        height: screen.width,
        left: (screen.width - screen.height) / 2,
        top: (screen.height - screen.width) / 2,
        opacity: entrance,
        transform: [
          { rotate: '90deg' },
          {
            scale: entrance.interpolate({
              inputRange: [0, 1],
              outputRange: [0.94, 1],
            }),
          },
        ],
      }
    : measured
    ? [styles.fill, { opacity: entrance }]
    : styles.fill;

  return (
    <Modal
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      visible={visible}
    >
      <StatusBar hidden={visible} />
      <View
        onLayout={event =>
          setScreen({
            width: event.nativeEvent.layout.width,
            height: event.nativeEvent.layout.height,
          })
        }
        style={[styles.fill, { backgroundColor: colors.background }]}
        testID="chart-full-view"
      >
        <Animated.View style={[styles.page, frame]} testID="chart-full-page">
          <View style={styles.header}>
            <View style={styles.titles}>
              <Text style={styles.title}>Attendance activity</Text>
              <Text style={styles.caption}>
                {chartCaption(items, granularity, kind, now)}
              </Text>
            </View>
            <View style={styles.period}>
              <SegmentedControl
                onChange={onGranularityChange}
                options={PERIOD_OPTIONS}
                testID="full-chart-period"
                value={granularity}
              />
            </View>
            <SegmentedControl
              onChange={onKindChange}
              options={KIND_OPTIONS}
              testID="full-chart-kind"
              value={kind}
            />
            <IconButton
              accessibilityLabel="Close full view"
              icon="close-fullscreen"
              onPress={onClose}
              size={40}
              testID="chart-full-close"
              variant="tonal"
            />
          </View>
          <View
            onLayout={event => setChartArea(event.nativeEvent.layout.height)}
            style={styles.chartArea}
          >
            {chartArea > CHART_AXIS_HEIGHT ? (
              <ChartRotation.Provider value={rotate}>
                <ActivityChartView
                  granularity={granularity}
                  height={chartArea - CHART_AXIS_HEIGHT}
                  items={items}
                  kind={kind}
                  now={now}
                />
              </ChartRotation.Provider>
            ) : null}
          </View>
          <ChartLegend kind={kind} />
        </Animated.View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  fill: {
    flex: 1,
  },
  page: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    // The left edge of the rotated page lies under the status bar.
    paddingLeft: spacing.xxxl,
    paddingRight: spacing.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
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
  period: {
    width: 280,
  },
  chartArea: {
    flex: 1,
    marginVertical: spacing.lg,
  },
}));
