import { Image } from 'react-native';

// Generated from the logo's vector geometry by scripts/generate-brand-assets.py
// (@2x and @3x variants are picked by screen density).
const LOGO = require('../assets/brand/logo.png');

/** The PowerCode "P" logo, drawn in a `size` x `size` box. */
export default function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <Image
      accessibilityIgnoresInvertColors
      accessibilityLabel="PowerCode"
      accessibilityRole="image"
      resizeMode="contain"
      source={LOGO}
      style={{ width: size, height: size }}
      testID="brand-mark"
    />
  );
}
