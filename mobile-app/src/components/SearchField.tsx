import { Pressable, TextInput, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import { makeStyles, useTheme } from '../design/theme-store';
import { fontFamily, radius } from '../design/tokens';

export default function SearchField({
  value,
  onChangeText,
  placeholder,
  testID,
}: {
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.field}>
      <MaterialIcons
        accessible={false}
        color={colors.textMuted}
        name="search"
        size={22}
      />
      <TextInput
        accessibilityLabel={placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        returnKeyType="search"
        style={styles.input}
        testID={testID}
        value={value}
      />
      {value ? (
        <Pressable
          accessibilityLabel="Clear search"
          accessibilityRole="button"
          hitSlop={10}
          onPress={() => onChangeText('')}
          testID={testID ? `${testID}-clear` : undefined}
        >
          <MaterialIcons
            accessible={false}
            color={colors.textMuted}
            name="close"
            size={20}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  field: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 16,
  },
  input: {
    flex: 1,
    color: colors.text,
    fontFamily,
    fontSize: 15,
    paddingVertical: 12,
  },
}));
