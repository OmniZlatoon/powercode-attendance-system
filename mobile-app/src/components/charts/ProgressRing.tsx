import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { motion } from '../../design/tokens';

/**
 * A circular progress ring drawn with plain Views: two half-ring arcs, each
 * shown through its own half-width window and rotated into place. The
 * sweep animates on the native thread.
 */
export default function ProgressRing({
  progress,
  size = 132,
  thickness = 12,
  color,
  trackColor,
  children,
  testID,
}: {
  /** 0 to 1. */
  progress: number;
  size?: number;
  thickness?: number;
  color: string;
  trackColor: string;
  children?: ReactNode;
  testID?: string;
}) {
  const value = useRef(new Animated.Value(0)).current;
  const target = Math.max(
    0,
    Math.min(1, Number.isFinite(progress) ? progress : 0),
  );

  useEffect(() => {
    Animated.timing(value, {
      toValue: target,
      duration: 900,
      easing: motion.emphasized,
      useNativeDriver: true,
    }).start();
  }, [target, value]);

  const arc = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: thickness,
    borderColor: 'transparent',
    borderTopColor: color,
    borderRightColor: color,
  };
  // The arc (top + right borders) covers a half circle; rotated 45° it is
  // the right half. Right window: sweeps 0-50%. Left window: 50-100%.
  const rightRotate = value.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['225deg', '405deg', '405deg'],
  });
  const leftRotate = value.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: ['45deg', '45deg', '225deg'],
  });
  const leftOpacity = value.interpolate({
    inputRange: [0, 0.5, 0.501, 1],
    outputRange: [0, 0, 1, 1],
  });

  return (
    <View style={{ width: size, height: size }} testID={testID}>
      <View
        style={[
          styles.fill,
          {
            borderRadius: size / 2,
            borderWidth: thickness,
            borderColor: trackColor,
          },
        ]}
      />
      <View
        style={[
          styles.window,
          { left: size / 2, width: size / 2, height: size },
        ]}
      >
        <Animated.View
          style={[
            arc,
            styles.absolute,
            { left: -size / 2, transform: [{ rotate: rightRotate }] },
          ]}
        />
      </View>
      <Animated.View
        style={[
          styles.window,
          styles.leftEdge,
          { width: size / 2, height: size, opacity: leftOpacity },
        ]}
      >
        <Animated.View
          style={[
            arc,
            styles.absolute,
            styles.leftEdge,
            { transform: [{ rotate: leftRotate }] },
          ]}
        />
      </Animated.View>
      <View style={[styles.fill, styles.center]}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  window: {
    position: 'absolute',
    top: 0,
    overflow: 'hidden',
  },
  absolute: {
    position: 'absolute',
    top: 0,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  leftEdge: {
    left: 0,
  },
});
