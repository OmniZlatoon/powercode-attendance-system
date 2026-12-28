import { View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import Text from '../../components/AppText';
import PressableScale from '../../components/PressableScale';
import StatusBadge from '../../components/StatusBadge';
import { makeStyles, useTheme } from '../../design/theme-store';
import { radius, spacing, type } from '../../design/tokens';
import type { AttendanceHistoryItem } from '../../services/api';
import { formatRelativeDateTime, recordDate } from '../../services/format';

/** One attendance record in a list; opens its details when pressed. */
export default function RecordRow({
  item,
  onPress,
}: {
  item: AttendanceHistoryItem;
  onPress: (item: AttendanceHistoryItem) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const meta = [formatRelativeDateTime(recordDate(item)), item.hall_name]
    .filter(Boolean)
    .join(' · ');
  return (
    <PressableScale
      accessibilityHint="Opens the record details"
      accessibilityLabel={`${item.course_code} ${item.course_name}`}
      accessibilityRole="button"
      onPress={() => onPress(item)}
      scaleTo={0.98}
      testID={`record-${item.id}`}
    >
      <View style={styles.row}>
        <View style={styles.code}>
          <Text numberOfLines={1} style={styles.codeText}>
            {item.course_code.replace(/\d+$/, '') || item.course_code}
          </Text>
          <Text numberOfLines={1} style={styles.codeNumber}>
            {item.course_code.match(/\d+$/)?.[0] ?? ''}
          </Text>
        </View>
        <View style={styles.body}>
          <Text numberOfLines={1} style={styles.title}>
            {item.course_name}
          </Text>
          <Text numberOfLines={1} style={styles.meta}>
            {item.course_code} · {meta}
          </Text>
          <View style={styles.badge}>
            <StatusBadge compact status={item.status} />
          </View>
        </View>
        <MaterialIcons
          accessible={false}
          color={colors.textMuted}
          name="chevron-right"
          size={22}
        />
      </View>
    </PressableScale>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    padding: spacing.md,
  },
  code: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryContainer,
  },
  codeText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
    letterSpacing: 0.6,
  },
  codeNumber: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  body: {
    flex: 1,
  },
  title: {
    ...type.label,
    fontSize: 15,
    color: colors.text,
  },
  meta: {
    ...type.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  badge: {
    marginTop: 6,
  },
}));
