import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../design/theme-store';

/** Adds transparency to a #RRGGBB colour. */
export function withAlpha(hex: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const value = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${value}`;
}

/**
 * The app's one loading indicator: a thin arc turning smoothly on a faint
 * track. The rotation runs on the native thread, so it stays smooth while
 * JavaScript is busy (for example during a check-in).
 */
export default function Spinner({
  size = 28,
  thickness = 2.5,
  color,
  trackColor,
  style,
  accessibilityLabel = 'Loading',
  testID = 'spinner',
}: {
  size?: number;
  thickness?: number;
  color?: string;
  trackColor?: string;
  style?: ViewStyle;
  accessibilityLabel?: string;
  testID?: string;
}) {
  const theme = useTheme();
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin]);

  const arcColor = color ?? theme.colors.primary;
  const ring = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: thickness,
  };
  const rotate = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="progressbar"
      style={[{ width: size, height: size }, style]}
      testID={testID}
    >
      <View
        style={[
          styles.layer,
          ring,
          { borderColor: trackColor ?? withAlpha(arcColor, 0.16) },
        ]}
      />
      <Animated.View
        style={[
          styles.layer,
          ring,
          styles.arc,
          {
            borderTopColor: arcColor,
            transform: [{ rotate }],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  arc: {
    borderColor: 'transparent',
  },
});
