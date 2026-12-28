import { StyleSheet, View } from 'react-native';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import AppText from './AppText';
import { useTheme } from '../design/theme-store';
import { radius } from '../design/tokens';
import type { AttendanceStatus } from '../services/api';
import type { Palette } from '../design/themes';

export const STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: 'Present',
  REVIEW_REQUIRED: 'Under review',
  REJECTED: 'Rejected',
};

export const STATUS_ICONS: Record<AttendanceStatus, MaterialIconsIconName> = {
  PRESENT: 'check-circle',
  REVIEW_REQUIRED: 'hourglass-top',
  REJECTED: 'cancel',
};

export function statusColors(status: AttendanceStatus, colors: Palette) {
  switch (status) {
    case 'PRESENT':
      return {
        foreground: colors.success,
        background: colors.successContainer,
      };
    case 'REVIEW_REQUIRED':
      return {
        foreground: colors.warning,
        background: colors.warningContainer,
      };
    default:
      return { foreground: colors.danger, background: colors.dangerContainer };
  }
}

export default function StatusBadge({
  status,
  compact = false,
}: {
  status: AttendanceStatus;
  compact?: boolean;
}) {
  const { colors } = useTheme();
  const tone = statusColors(status, colors);
  return (
    <View
      style={[
        styles.badge,
        compact && styles.compact,
        { backgroundColor: tone.background },
      ]}
      testID={`status-${status}`}
    >
      <MaterialIcons
        accessible={false}
        color={tone.foreground}
        name={STATUS_ICONS[status]}
        size={compact ? 13 : 15}
      />
      <AppText style={[styles.text, { color: tone.foreground }]}>
        {STATUS_LABELS[status]}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  compact: {
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
});
