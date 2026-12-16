import { Text } from 'react-native';

export type MaterialIconsIconName = string;

export function MaterialIcons({
  color,
  name,
}: {
  color?: string;
  name: MaterialIconsIconName;
}) {
  return (
    <Text style={{ color }} testID={`material-icon-${name}`}>
      {name}
    </Text>
  );
}
