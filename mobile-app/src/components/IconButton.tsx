import { StyleSheet, View } from 'react-native';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import PressableScale from './PressableScale';
import { useTheme } from '../design/theme-store';

export default function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  variant = 'standard',
  size = 44,
  color,
  selected = false,
  disabled = false,
  testID,
}: {
  icon: MaterialIconsIconName;
  onPress: () => void;
  accessibilityLabel: string;
  variant?: 'standard' | 'tonal' | 'filled' | 'overlay';
  size?: number;
  color?: string;
  selected?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const background = {
    standard: selected ? colors.primaryContainer : 'transparent',
    tonal: selected ? colors.primaryContainer : colors.surfaceMuted,
    filled: colors.primary,
    overlay: 'rgba(0, 0, 0, 0.45)',
  }[variant];
  const foreground =
    color ??
    {
      standard: selected ? colors.onPrimaryContainer : colors.text,
      tonal: selected ? colors.onPrimaryContainer : colors.text,
      filled: colors.onPrimary,
      overlay: '#FFFFFF',
    }[variant];

  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      scaleTo={0.9}
      style={[{ borderRadius: size / 2 }, disabled ? styles.disabled : null]}
      testID={testID}
    >
      <View
        style={[
          styles.button,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: background,
          },
        ]}
      >
        <MaterialIcons
          accessible={false}
          color={foreground}
          name={icon}
          size={Math.round(size * 0.52)}
        />
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  disabled: {
    opacity: 0.38,
  },
  button: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
