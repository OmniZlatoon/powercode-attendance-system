import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  BackHandler,
  StyleSheet,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../design/theme-store';
import { motion } from '../design/tokens';

/**
 * A full-screen layer that slides in over the app, from the right (pages)
 * or from the bottom (tasks such as scanning). It stays mounted while it
 * slides out, then unmounts. The Android back button calls `onRequestClose`.
 */
export default function SlideOver({
  visible,
  onRequestClose,
  from = 'right',
  top = 0,
  children,
  style,
  testID,
}: {
  visible: boolean;
  onRequestClose: () => void;
  from?: 'right' | 'bottom';
  /** Leaves this much of the screen uncovered at the top (e.g. a header). */
  top?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const progress = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const [mounted, setMounted] = useState(visible);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      Animated.timing(progress, {
        toValue: 1,
        duration: motion.long,
        easing: motion.emphasized,
        useNativeDriver: true,
      }).start();
      return;
    }
    Animated.timing(progress, {
      toValue: 0,
      duration: motion.medium,
      easing: motion.exit,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) setMounted(false);
    });
  }, [progress, visible]);

  useEffect(() => {
    if (!visible) return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onRequestClose();
        return true;
      },
    );
    return () => subscription.remove();
  }, [onRequestClose, visible]);

  if (!mounted) return null;

  const distance = from === 'right' ? width : height;
  const offset = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [distance, 0],
  });

  return (
    <Animated.View
      pointerEvents={visible ? 'auto' : 'none'}
      style={[
        styles.layer,
        { top, backgroundColor: colors.background },
        {
          opacity: progress.interpolate({
            inputRange: [0, 0.4, 1],
            outputRange: [0, 1, 1],
          }),
          transform:
            from === 'right'
              ? [{ translateX: offset }]
              : [{ translateY: offset }],
        },
        style,
      ]}
      testID={testID}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
});
