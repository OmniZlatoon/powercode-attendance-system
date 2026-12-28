import { ScrollView, StyleSheet, View } from 'react-native';
import AppText from './AppText';
import PressableScale from './PressableScale';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import { useTheme } from '../design/theme-store';
import { radius } from '../design/tokens';

export type ChipOption<T extends string> = { value: T; label: string };

/** A single-choice row of filter chips that scrolls sideways if needed. */
export default function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: ChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <ScrollView
      contentContainerStyle={styles.row}
      horizontal
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      testID={testID}
    >
      {options.map(option => {
        const selected = option.value === value;
        return (
          <PressableScale
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            key={option.value}
            onPress={() => onChange(option.value)}
            scaleTo={0.94}
            testID={testID ? `${testID}-${option.value}` : undefined}
          >
            <View
              style={[
                styles.chip,
                selected
                  ? {
                      backgroundColor: colors.primaryContainer,
                      borderColor: colors.primaryContainer,
                    }
                  : { borderColor: colors.outline },
              ]}
            >
              {selected ? (
                <MaterialIcons
                  accessible={false}
                  color={colors.onPrimaryContainer}
                  name="check"
                  size={16}
                />
              ) : null}
              <AppText
                style={[
                  styles.label,
                  {
                    color: selected
                      ? colors.onPrimaryContainer
                      : colors.textSecondary,
                  },
                ]}
              >
                {option.label}
              </AppText>
            </View>
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 8,
    paddingVertical: 2,
  },
  chip: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
});
