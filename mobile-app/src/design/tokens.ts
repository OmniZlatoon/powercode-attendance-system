import { Easing, Platform } from 'react-native';

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

export const fontFamily = Platform.OS === 'android' ? 'sans-serif' : undefined;
export const fontFamilyMedium =
  Platform.OS === 'android' ? 'sans-serif-medium' : undefined;
export const monoFamily = Platform.OS === 'ios' ? 'Menlo' : 'monospace';

/** Material 3 type scale, trimmed to what the app uses. */
export const type = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: '600' as const },
  headline: { fontSize: 26, lineHeight: 32, fontWeight: '600' as const },
  title: { fontSize: 20, lineHeight: 26, fontWeight: '600' as const },
  titleSmall: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  bodySmall: { fontSize: 13, lineHeight: 19, fontWeight: '400' as const },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600' as const },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const },
  overline: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700' as const,
    letterSpacing: 1.1,
  },
};

/** Material "emphasized" motion: quick to start, gentle to settle. */
export const motion = {
  short: 160,
  medium: 280,
  long: 380,
  emphasized: Easing.bezier(0.2, 0, 0, 1),
  standard: Easing.bezier(0.2, 0, 0, 1),
  exit: Easing.bezier(0.3, 0, 1, 1),
};
