import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import AppText from './AppText';
import { useTheme } from '../design/theme-store';
import { radius } from '../design/tokens';

export type SegmentOption<T extends string> = {
  value: T;
  /** Shown as text; options without a label show their icon only. */
  label?: string;
  icon?: MaterialIconsIconName;
  accessibilityLabel?: string;
};

const PADDING = 3;
const ICON_SEGMENT = 38;

/**
 * A compact single-choice switch with a pill that slides to the selected
 * option. Text options share the full width; icon-only options are square.
 */
export default function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const iconOnly = options.every(option => !option.label);
  const [width, setWidth] = useState(0);
  const selectedIndex = Math.max(
    0,
    options.findIndex(option => option.value === value),
  );
  const segment = iconOnly
    ? ICON_SEGMENT
    : options.length > 0
    ? (width - PADDING * 2) / options.length
    : 0;
  const position = useRef(new Animated.Value(selectedIndex)).current;

  useEffect(() => {
    Animated.spring(position, {
      toValue: selectedIndex,
      speed: 18,
      bounciness: 4,
      useNativeDriver: true,
    }).start();
  }, [position, selectedIndex]);

  return (
    <View
      accessibilityRole="radiogroup"
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
      style={[
        styles.track,
        { backgroundColor: colors.surfaceMuted },
        iconOnly ? styles.compact : null,
      ]}
      testID={testID}
    >
      {segment > 0 ? (
        <Animated.View
          style={[
            styles.indicator,
            {
              width: segment,
              backgroundColor: colors.surface,
              borderColor: colors.outline,
              transform: [
                {
                  translateX: Animated.multiply(position, segment),
                },
              ],
            },
          ]}
        />
      ) : null}
      {options.map(option => {
        const selected = option.value === value;
        const color = selected ? colors.primary : colors.textSecondary;
        return (
          <Pressable
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            hitSlop={4}
            key={option.value}
            onPress={() => onChange(option.value)}
            style={iconOnly ? styles.iconSegment : styles.textSegment}
            testID={testID ? `${testID}-${option.value}` : undefined}
          >
            {option.icon ? (
              <MaterialIcons
                accessible={false}
                color={color}
                name={option.icon}
                size={18}
              />
            ) : null}
            {option.label ? (
              <AppText
                numberOfLines={1}
                style={[
                  styles.label,
                  { color },
                  selected ? styles.labelSelected : null,
                ]}
              >
                {option.label}
              </AppText>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    padding: PADDING,
  },
  compact: {
    alignSelf: 'flex-start',
  },
  indicator: {
    position: 'absolute',
    top: PADDING,
    bottom: PADDING,
    left: PADDING,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  textSegment: {
    flex: 1,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 6,
  },
  iconSegment: {
    width: ICON_SEGMENT,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '500',
  },
  labelSelected: {
    fontWeight: '700',
  },
});
