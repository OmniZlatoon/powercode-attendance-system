import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import Text from '../../components/AppText';
import FadeIn from '../../components/FadeIn';
import IconButton from '../../components/IconButton';
import { makeStyles, useTheme } from '../../design/theme-store';
import { radius, spacing, type } from '../../design/tokens';
import type { AttendanceHistoryItem } from '../../services/api';
import {
  STREAK_BLOCK_DAYS,
  attendanceStreak,
  type StreakInfo,
} from '../../services/attendance-analytics';
import { formatShortDate } from '../../services/format';

const RULES: { icon: MaterialIconsIconName; title: string; body: string }[] = [
  {
    icon: 'date-range',
    title: `Your days are grouped in ${STREAK_BLOCK_DAYS}s`,
    body: `Counting from the day of your first check-in, every ${STREAK_BLOCK_DAYS} days make one block.`,
  },
  {
    icon: 'check-circle',
    title: 'All present adds 1',
    body: 'Each block in which every check-in is marked Present adds 1 to your streak.',
  },
  {
    icon: 'pause-circle-outline',
    title: 'Days without class are safe',
    body: 'A block with no check-ins, such as a weekend or a holiday, leaves your streak as it is.',
  },
  {
    icon: 'restart-alt',
    title: 'Anything else starts it again',
    body: 'A check-in under review or rejected ends your streak. If your lecturer approves a check-in under review, your streak comes back.',
  },
];

/** The last day of a block whose `end` is the next block's first day. */
function lastDay(end: Date): Date {
  return new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1);
}

function currentBlockMessage(block: StreakInfo['currentBlock']): {
  icon: MaterialIconsIconName;
  tone: 'success' | 'danger' | 'neutral';
  text: string;
} {
  if (block === null) {
    return {
      icon: 'qr-code-scanner',
      tone: 'neutral',
      text: 'Check in to your first class to start your streak.',
    };
  }
  if (block.state === 'present') {
    return {
      icon: 'check-circle',
      tone: 'success',
      text: 'Every check-in so far was marked present. This block counts towards your streak.',
    };
  }
  if (block.state === 'broken') {
    return {
      icon: 'cancel',
      tone: 'danger',
      text: 'A check-in in this block was not marked present, so your streak starts again with the next block.',
    };
  }
  return {
    icon: 'schedule',
    tone: 'neutral',
    text: `No check-ins yet. Be marked present by ${formatShortDate(
      lastDay(block.end),
    )} to add 1 to your streak.`,
  };
}

/** Explains the streak tile: what it counts, and where this block stands. */
export default function StreakInfoScreen({
  items,
  onClose,
  now = new Date(),
}: {
  items: AttendanceHistoryItem[];
  onClose: () => void;
  now?: Date;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { streak, currentBlock } = attendanceStreak(items, now);
  const message = currentBlockMessage(currentBlock);
  const toneColor = {
    success: colors.success,
    danger: colors.danger,
    neutral: colors.textSecondary,
  }[message.tone];

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={styles.fill}
      testID="streak-info"
    >
      <View style={styles.topBar}>
        <IconButton
          accessibilityLabel="Close"
          icon="close"
          onPress={onClose}
          testID="streak-info-close"
        />
        <Text accessibilityRole="header" style={styles.topBarTitle}>
          Your streak
        </Text>
        <View style={styles.topBarSpacer} />
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <FadeIn>
          <View style={styles.hero}>
            <View style={styles.heroIcon}>
              <MaterialIcons
                accessible={false}
                color={colors.onPrimary}
                name="local-fire-department"
                size={30}
              />
            </View>
            <Text style={styles.heroValue} testID="streak-info-value">
              {streak}
            </Text>
            <Text style={styles.heroLabel}>
              {streak === 1 ? 'block' : 'blocks'} of {STREAK_BLOCK_DAYS} days in
              a row with every check-in present
            </Text>
          </View>
        </FadeIn>

        <FadeIn delay={70}>
          <Text style={styles.section}>This block</Text>
          <View style={styles.card} testID="streak-info-block">
            {currentBlock ? (
              <Text style={styles.blockDates}>
                {formatShortDate(currentBlock.start)} –{' '}
                {formatShortDate(lastDay(currentBlock.end))}
              </Text>
            ) : null}
            <View style={styles.blockRow}>
              <MaterialIcons
                accessible={false}
                color={toneColor}
                name={message.icon}
                size={20}
              />
              <Text style={styles.blockText} testID="streak-info-block-state">
                {message.text}
              </Text>
            </View>
          </View>
        </FadeIn>

        <FadeIn delay={140}>
          <Text style={styles.section}>How it works</Text>
          <View style={styles.card}>
            {RULES.map((rule, index) => (
              <View
                key={rule.title}
                style={[styles.rule, index > 0 && styles.ruleDivider]}
              >
                <View style={styles.ruleIcon}>
                  <MaterialIcons
                    accessible={false}
                    color={colors.primary}
                    name={rule.icon}
                    size={20}
                  />
                </View>
                <View style={styles.ruleText}>
                  <Text style={styles.ruleTitle}>{rule.title}</Text>
                  <Text style={styles.ruleBody}>{rule.body}</Text>
                </View>
              </View>
            ))}
          </View>
        </FadeIn>
      </ScrollView>
    </SafeAreaView>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  fill: {
    flex: 1,
  },
  topBar: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
  },
  topBarTitle: {
    ...type.titleSmall,
    color: colors.text,
  },
  topBarSpacer: {
    width: 44,
  },
  content: {
    padding: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxxl,
  },
  hero: {
    alignItems: 'center',
    borderRadius: radius.xl,
    backgroundColor: colors.primaryContainer,
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
  },
  heroIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  heroValue: {
    ...type.display,
    color: colors.onPrimaryContainer,
    marginTop: spacing.md,
  },
  heroLabel: {
    ...type.body,
    color: colors.onPrimaryContainer,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  section: {
    ...type.label,
    color: colors.textSecondary,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm,
  },
  card: {
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    padding: spacing.lg,
  },
  blockDates: {
    ...type.titleSmall,
    color: colors.text,
    marginBottom: spacing.sm,
  },
  blockRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  blockText: {
    ...type.bodySmall,
    flex: 1,
    color: colors.textSecondary,
  },
  rule: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  ruleDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.outline,
  },
  ruleIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceMuted,
  },
  ruleText: {
    flex: 1,
  },
  ruleTitle: {
    ...type.label,
    color: colors.text,
  },
  ruleBody: {
    ...type.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
  },
}));
