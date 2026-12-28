import { StyleSheet, View } from 'react-native';
import AppText from './AppText';
import IconButton from './IconButton';
import { useTheme } from '../design/theme-store';

export default function Pagination({
  page,
  pageCount,
  onChange,
  testID = 'pagination',
}: {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  if (pageCount <= 1) return null;
  return (
    <View style={styles.row} testID={testID}>
      <IconButton
        accessibilityLabel="Previous page"
        icon="chevron-left"
        onPress={() => onChange(Math.max(1, page - 1))}
        testID={`${testID}-previous`}
        variant="tonal"
      />
      <AppText
        style={[styles.label, { color: colors.textSecondary }]}
        testID={`${testID}-label`}
      >
        Page {page} of {pageCount}
      </AppText>
      <IconButton
        accessibilityLabel="Next page"
        icon="chevron-right"
        onPress={() => onChange(Math.min(pageCount, page + 1))}
        testID={`${testID}-next`}
        variant="tonal"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    minWidth: 92,
    textAlign: 'center',
  },
});
