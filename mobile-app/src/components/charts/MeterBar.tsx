import { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { motion } from '../../design/tokens';

/** A horizontal meter that fills from the left. */
export default function MeterBar({
  value,
  color,
  trackColor,
  height = 8,
  delay = 0,
}: {
  /** 0 to 1. */
  value: number;
  color: string;
  trackColor: string;
  height?: number;
  delay?: number;
}) {
  const fill = useRef(new Animated.Value(0)).current;
  const target = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  useEffect(() => {
    Animated.timing(fill, {
      toValue: 1,
      duration: 700,
      delay,
      easing: motion.emphasized,
      useNativeDriver: true,
    }).start();
  }, [delay, fill]);
  return (
    <View
      style={[
        styles.track,
        { height, borderRadius: height / 2, backgroundColor: trackColor },
      ]}
    >
      <Animated.View
        style={[
          styles.fill,
          {
            width: `${target * 100}%`,
            borderRadius: height / 2,
            backgroundColor: color,
            transform: [{ scaleX: fill }],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    width: '100%',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    transformOrigin: 'left',
  },
});
