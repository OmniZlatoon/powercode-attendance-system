import { Text as NativeText, type TextProps } from 'react-native';
import { typography } from '../theme';

export default function AppText(props: TextProps) {
  return (
    <NativeText
      {...props}
      style={[props.style, { fontFamily: typography.fontFamily }]}
    />
  );
}
