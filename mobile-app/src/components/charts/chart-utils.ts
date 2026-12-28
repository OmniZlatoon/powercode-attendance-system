import { createContext, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, type LayoutChangeEvent } from 'react-native';
import { motion } from '../../design/tokens';

/** Every how many points to print an axis label so that labels never crowd. */
export function labelStep(count: number, maxLabels = 6): number {
  return Math.max(1, Math.ceil(count / maxLabels));
}

/** A round axis maximum at or above `value` (1, 2, 2.5 or 5 times 10^n). */
export function niceMax(value: number): number {
  if (value <= 5) return Math.max(1, Math.ceil(value));
  const magnitude = 10 ** Math.floor(Math.log10(value));
  for (const multiple of [1, 2, 2.5, 5, 10]) {
    if (multiple * magnitude >= value) return multiple * magnitude;
  }
  return 10 * magnitude;
}

/** The measured width of a chart, 0 until it has been laid out. */
export function useChartWidth() {
  const [width, setWidth] = useState(0);
  const onLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(Math.round(event.nativeEvent.layout.width));
  }, []);
  return [width, onLayout] as const;
}

/** Runs once when a chart appears: 0 to 1 on the native thread. */
export function useEntrance(duration = motion.long + 220) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration,
      easing: motion.emphasized,
      useNativeDriver: true,
    }).start();
  }, [duration, progress]);
  return progress;
}

/** Part `index` of `count` of an entrance, so marks appear one after another. */
export function staggered(
  progress: Animated.Value,
  index: number,
  count: number,
): Animated.AnimatedInterpolation<number> {
  const spread = 0.45;
  const start = count > 1 ? (index / (count - 1)) * spread : 0;
  return progress.interpolate({
    inputRange: [start, start + (1 - spread)],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
}

/**
 * True when a chart is shown on a page rotated a quarter turn clockwise
 * (the landscape full view): a drag along the chart is then a vertical
 * drag on the screen.
 */
export const ChartRotation = createContext(false);

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
