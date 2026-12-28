import { Text as NativeText, type TextProps } from 'react-native';
import { fontFamily } from '../design/tokens';

export default function AppText(props: TextProps) {
  return <NativeText {...props} style={[{ fontFamily }, props.style]} />;
}
