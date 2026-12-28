import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import AppText from './AppText';
import PressableScale from './PressableScale';
import Spinner from './Spinner';
import { useTheme } from '../design/theme-store';
import { radius, type } from '../design/tokens';

export type ButtonVariant = 'filled' | 'tonal' | 'outline' | 'text' | 'danger';

export default function Button({
  label,
  onPress,
  variant = 'filled',
  icon,
  loading = false,
  disabled = false,
  size = 'lg',
  style,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: MaterialIconsIconName;
  loading?: boolean;
  disabled?: boolean;
  size?: 'md' | 'lg';
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const palette = {
    filled: {
      background: colors.primary,
      foreground: colors.onPrimary,
      border: 'transparent',
    },
    tonal: {
      background: colors.primaryContainer,
      foreground: colors.onPrimaryContainer,
      border: 'transparent',
    },
    outline: {
      background: 'transparent',
      foreground: colors.primary,
      border: colors.outline,
    },
    text: {
      background: 'transparent',
      foreground: colors.primary,
      border: 'transparent',
    },
    danger: {
      background: colors.dangerContainer,
      foreground: colors.danger,
      border: 'transparent',
    },
  }[variant];
  const inactive = disabled || loading;

  return (
    <PressableScale
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={[
        styles.button,
        size === 'md' ? styles.medium : styles.large,
        {
          backgroundColor: palette.background,
          borderColor: palette.border,
        },
        disabled && !loading ? styles.disabled : null,
        style,
      ]}
      testID={testID}
    >
      <View
        style={[styles.content, size === 'md' ? styles.medium : styles.large]}
      >
        {loading ? (
          <Spinner
            color={palette.foreground}
            size={18}
            testID={testID ? `${testID}-spinner` : 'spinner'}
            thickness={2}
          />
        ) : icon ? (
          <MaterialIcons
            accessible={false}
            color={palette.foreground}
            name={icon}
            size={20}
          />
        ) : null}
        <AppText style={[styles.label, { color: palette.foreground }]}>
          {label}
        </AppText>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  button: {
    borderRadius: radius.pill,
    borderWidth: 1,
    overflow: 'hidden',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 22,
  },
  large: {
    minHeight: 54,
  },
  medium: {
    minHeight: 42,
  },
  label: {
    ...type.label,
    fontSize: 15,
    letterSpacing: 0.2,
  },
  disabled: {
    opacity: 0.45,
  },
});
