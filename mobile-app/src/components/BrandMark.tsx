import { StyleSheet, View } from 'react-native';
import AppText from './AppText';
import { GOOGLE_ACCENTS } from '../design/themes';
import { useTheme } from '../design/theme-store';

/** The app's "P" logo, with a thin strip of Google's four colours. */
export default function BrandMark({ size = 36 }: { size?: number }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLabel="PowerCode"
      accessibilityRole="image"
      style={[
        styles.mark,
        {
          width: size,
          height: size,
          borderRadius: size * 0.3,
          backgroundColor: colors.primary,
        },
      ]}
      testID="brand-mark"
    >
      <AppText
        style={[
          styles.letter,
          {
            color: colors.onPrimary,
            fontSize: size * 0.5,
            lineHeight: size * 0.62,
          },
        ]}
      >
        P
      </AppText>
      <View style={[styles.strip, { height: Math.max(3, size * 0.09) }]}>
        {GOOGLE_ACCENTS.map(accent => (
          <View
            key={accent}
            style={[styles.segment, { backgroundColor: accent }]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  letter: {
    fontWeight: '800',
    marginBottom: 2,
  },
  strip: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  segment: {
    flex: 1,
  },
});
