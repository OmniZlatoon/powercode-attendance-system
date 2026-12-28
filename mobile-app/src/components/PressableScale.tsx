import { useRef, type ReactNode } from 'react';
import {
  Animated,
  Pressable,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * A Pressable that gently shrinks while pressed, for tactile feedback.
 * The animation runs on the native thread. The Pressable itself is
 * animated (no wrapper view), so it sizes exactly like a plain Pressable.
 */
export default function PressableScale({
  children,
  style,
  scaleTo = 0.97,
  disabled,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const animate = (toValue: number) =>
    Animated.spring(scale, {
      toValue,
      speed: 40,
      bounciness: 0,
      useNativeDriver: true,
    }).start();

  return (
    <AnimatedPressable
      {...props}
      disabled={disabled}
      onPressIn={event => {
        if (!disabled) animate(scaleTo);
        props.onPressIn?.(event);
      }}
      onPressOut={event => {
        animate(1);
        props.onPressOut?.(event);
      }}
      style={[style, { transform: [{ scale }] }]}
    >
      {children}
    </AnimatedPressable>
  );
}
