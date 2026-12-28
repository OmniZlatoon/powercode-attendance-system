import { useContext, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type PanResponderGestureState,
} from 'react-native';
import AppText from '../AppText';
import IconButton from '../IconButton';
import { useTheme } from '../../design/theme-store';
import { CHART_TOP, GridLines, XAxis } from './ChartAxes';
import {
  ChartTooltip,
  describeReading,
  SlotTargets,
  type Reading,
} from './ChartTooltip';
import { ChartRotation, clamp, niceMax, useEntrance } from './chart-utils';

export type LineSeries = {
  key: string;
  label: string;
  color: string;
  values: number[];
};

/** Height of the range and zoom row above the plot. */
export const LINE_TOOLBAR_HEIGHT = 40;
const BOTTOM = 8;
const THICKNESS = 2.5;
/** The closest zoom still shows this many points. */
const MIN_VISIBLE = 4;
const ZOOM_STEP = 1.6;
const LABEL_SPACING = 64;

function touchDistance(event: GestureResponderEvent): number {
  const [a, b] = event.nativeEvent.touches;
  if (!a || !b) return 0;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
}

/**
 * Lines joining a value per period. Pinch (or use − and +) to zoom between
 * the whole history and a few points; drag sideways to move through time;
 * tap a point for its exact values. It opens showing the latest
 * `initialVisible` points.
 */
export default function LinePlot({
  labels,
  series,
  readings,
  height = 170,
  initialVisible,
  testID,
}: {
  labels: string[];
  series: LineSeries[];
  readings: Reading[];
  height?: number;
  initialVisible?: number;
  testID?: string;
}) {
  const { colors } = useTheme();
  const rotated = useContext(ChartRotation);
  const progress = useEntrance();
  const count = labels.length;
  const startVisible = clamp(initialVisible ?? count, 1, Math.max(1, count));
  const maxZoom = Math.max(1, count / Math.min(count, MIN_VISIBLE));

  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(Math.max(1, count / startVisible));
  // Where the view starts, in content pixels; updated when a gesture ends.
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);

  const pan = useRef(new Animated.Value(0)).current;
  const live = useRef({ width: 0, zoom, offset: 0 });
  live.current.zoom = zoom;
  const gesture = useRef({
    startOffset: 0,
    startZoom: 1,
    startDistance: 0,
    base: 0,
  });

  const plotHeight = Math.max(40, height - LINE_TOOLBAR_HEIGHT);
  const range = plotHeight - CHART_TOP - BOTTOM;
  const max = niceMax(Math.max(0, ...series.flatMap(line => line.values)));
  const contentWidth = width * zoom;
  const slot = count > 0 ? contentWidth / count : 0;
  const x = (index: number) => slot * (index + 0.5);
  const y = (value: number) => plotHeight - BOTTOM - (value / max) * range;

  /** Moves the view, kept inside the content, without a re-render. */
  const moveTo = (value: number, nextZoom = live.current.zoom) => {
    const visibleWidth = live.current.width;
    const next = clamp(
      value,
      0,
      Math.max(0, visibleWidth * nextZoom - visibleWidth),
    );
    live.current.offset = next;
    pan.setValue(-next);
    return next;
  };

  /** Zooms around `focal` (a point of the visible area), keeping it in place. */
  const zoomTo = (target: number, focal = live.current.width / 2) => {
    const previous = live.current.zoom;
    const next = clamp(target, 1, maxZoom);
    if (Math.abs(next - previous) < 0.001) return;
    const anchor = (live.current.offset + focal) / previous;
    live.current.zoom = next;
    setZoom(next);
    setOffset(moveTo(anchor * next - focal, next));
  };
  const zoomRef = useRef(zoomTo);
  zoomRef.current = zoomTo;
  const moveRef = useRef(moveTo);
  moveRef.current = moveTo;

  const onLayout = (event: LayoutChangeEvent) => {
    const measured = Math.round(event.nativeEvent.layout.width);
    if (measured === live.current.width) return;
    live.current.width = measured;
    setWidth(measured);
    // Open on the latest points.
    setOffset(moveTo(Number.MAX_SAFE_INTEGER));
  };

  const responder = useMemo(() => {
    const along = (state: PanResponderGestureState) =>
      rotated ? state.dy : state.dx;
    const across = (state: PanResponderGestureState) =>
      rotated ? state.dx : state.dy;
    return PanResponder.create({
      // Only pinches, and sideways drags of a zoomed chart, are taken; taps
      // and page scrolling go through.
      onMoveShouldSetPanResponderCapture: (_event, state) => {
        if (state.numberActiveTouches >= 2) return maxZoom > 1;
        return (
          live.current.zoom > 1.001 &&
          Math.abs(along(state)) > 8 &&
          Math.abs(along(state)) > Math.abs(across(state)) * 1.2
        );
      },
      onPanResponderGrant: (event, state) => {
        // A reading belongs to a point; moving the chart puts it away.
        setSelected(null);
        gesture.current = {
          startOffset: live.current.offset,
          startZoom: live.current.zoom,
          startDistance: touchDistance(event),
          base: along(state),
        };
      },
      onPanResponderMove: (event, state) => {
        const current = gesture.current;
        if (event.nativeEvent.touches.length >= 2) {
          const distance = touchDistance(event);
          if (!current.startDistance) {
            current.startDistance = distance;
            current.startZoom = live.current.zoom;
            return;
          }
          const target = (current.startZoom * distance) / current.startDistance;
          if (Math.abs(target - live.current.zoom) / live.current.zoom > 0.02) {
            zoomRef.current(target);
          }
          // A later one-finger drag continues from here.
          current.startOffset = live.current.offset;
          current.base = along(state);
          return;
        }
        current.startDistance = 0;
        moveRef.current(current.startOffset - (along(state) - current.base));
      },
      onPanResponderRelease: () => setOffset(live.current.offset),
      onPanResponderTerminate: () => setOffset(live.current.offset),
      onPanResponderTerminationRequest: () => false,
    });
  }, [maxZoom, rotated]);

  // The visible range, as fractions of the whole history.
  const startFraction =
    width > 0 && contentWidth > 0 ? offset / contentWidth : 1 - 1 / zoom;
  const first = clamp(Math.floor(startFraction * count + 0.01), 0, count - 1);
  const last = clamp(
    Math.ceil((startFraction + 1 / zoom) * count - 0.01) - 1,
    first,
    count - 1,
  );
  // Draw one screen either side of the view so that drags show no gaps.
  const drawFrom =
    slot > 0 ? Math.max(0, Math.floor((offset - width) / slot)) : 0;
  const drawTo =
    slot > 0 ? Math.min(count - 1, Math.ceil((offset + 2 * width) / slot)) : -1;
  const dot = slot >= 18 ? 8 : slot >= 10 ? 6 : 0;

  return (
    <View testID={testID}>
      <View style={styles.toolbar}>
        <AppText
          numberOfLines={1}
          style={[styles.range, { color: colors.textSecondary }]}
          testID="line-range"
        >
          {count > 0 ? `${labels[first]} – ${labels[last]}` : ''}
        </AppText>
        <AppText
          numberOfLines={1}
          style={[styles.hint, { color: colors.textMuted }]}
        >
          Pinch to zoom
        </AppText>
        <IconButton
          accessibilityLabel="Zoom out"
          disabled={zoom <= 1.001}
          icon="zoom-out"
          onPress={() => zoomTo(live.current.zoom / ZOOM_STEP)}
          size={32}
          testID="line-zoom-out"
          variant="tonal"
        />
        <IconButton
          accessibilityLabel="Zoom in"
          disabled={zoom >= maxZoom - 0.001}
          icon="zoom-in"
          onPress={() => zoomTo(live.current.zoom * ZOOM_STEP)}
          size={32}
          testID="line-zoom-in"
          variant="tonal"
        />
      </View>
      <View
        {...responder.panHandlers}
        onLayout={onLayout}
        style={[styles.plot, { height: plotHeight }]}
        testID="chart-plot"
      >
        <GridLines bottom={BOTTOM} height={plotHeight} max={max} />
        {width > 0 ? (
          <Animated.View
            style={[
              styles.content,
              { width: contentWidth, transform: [{ translateX: pan }] },
            ]}
          >
            {selected !== null ? (
              <View
                style={[
                  styles.guide,
                  { left: x(selected), backgroundColor: colors.textMuted },
                ]}
              />
            ) : null}
            <Animated.View
              pointerEvents="none"
              style={[styles.layer, { opacity: progress }]}
            >
              {series.map(line => (
                <View key={line.key} style={styles.layer}>
                  {line.values.map((value, index) => {
                    if (index === 0 || index < drawFrom || index > drawTo + 1) {
                      return null;
                    }
                    const x1 = x(index - 1);
                    const y1 = y(line.values[index - 1]);
                    const x2 = x(index);
                    const y2 = y(value);
                    const length = Math.hypot(x2 - x1, y2 - y1);
                    return (
                      <View
                        key={`segment-${index}`}
                        style={[
                          styles.segment,
                          {
                            left: (x1 + x2) / 2 - length / 2,
                            top: (y1 + y2) / 2 - THICKNESS / 2,
                            width: length,
                            backgroundColor: line.color,
                            transform: [
                              { rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` },
                            ],
                          },
                        ]}
                      />
                    );
                  })}
                  {line.values.map((value, index) => {
                    const isSelected = index === selected;
                    const size = isSelected ? 11 : dot;
                    if (size === 0 || index < drawFrom || index > drawTo) {
                      return null;
                    }
                    return (
                      <View
                        key={`point-${index}`}
                        style={[
                          styles.point,
                          {
                            left: x(index) - size / 2,
                            top: y(value) - size / 2,
                            width: size,
                            height: size,
                            borderRadius: size / 2,
                            borderColor: line.color,
                            backgroundColor: isSelected
                              ? line.color
                              : colors.surface,
                          },
                        ]}
                      />
                    );
                  })}
                </View>
              ))}
            </Animated.View>
            <SlotTargets
              describe={index => describeReading(readings[index])}
              from={drawFrom}
              onSelect={setSelected}
              selected={selected}
              slot={slot}
              to={drawTo}
            />
          </Animated.View>
        ) : null}
      </View>
      {/* Outside the clipped plot, so that a tall reading shows in full. */}
      {width > 0 && selected !== null && readings[selected] ? (
        <View
          pointerEvents="none"
          style={[styles.overlay, { height: plotHeight }]}
        >
          <ChartTooltip
            key={selected}
            maxRight={width}
            reading={readings[selected]}
            x={x(selected) - offset}
          />
        </View>
      ) : null}
      <View style={styles.axisClip}>
        <Animated.View
          style={{ width: contentWidth, transform: [{ translateX: pan }] }}
        >
          <XAxis
            labels={labels}
            maxLabels={Math.max(2, Math.floor(contentWidth / LABEL_SPACING))}
            width={contentWidth}
          />
        </Animated.View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  toolbar: {
    height: LINE_TOOLBAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: 6,
  },
  range: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '600',
  },
  hint: {
    flex: 1,
    fontSize: 11,
  },
  plot: {
    width: '100%',
    overflow: 'hidden',
  },
  content: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
  },
  layer: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  guide: {
    position: 'absolute',
    top: CHART_TOP,
    bottom: 0,
    width: StyleSheet.hairlineWidth * 2,
    opacity: 0.6,
  },
  segment: {
    position: 'absolute',
    height: THICKNESS,
    borderRadius: THICKNESS / 2,
  },
  point: {
    position: 'absolute',
    borderWidth: 2,
  },
  overlay: {
    position: 'absolute',
    top: LINE_TOOLBAR_HEIGHT,
    left: 0,
    right: 0,
  },
  axisClip: {
    overflow: 'hidden',
  },
});
