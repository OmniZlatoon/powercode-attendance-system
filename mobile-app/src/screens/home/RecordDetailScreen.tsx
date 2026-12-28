import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, View } from 'react-native';
import Share from 'react-native-share';
import { captureRef } from 'react-native-view-shot';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import Text from '../../components/AppText';
import BrandMark from '../../components/BrandMark';
import FadeIn from '../../components/FadeIn';
import IconButton from '../../components/IconButton';
import Spinner from '../../components/Spinner';
import {
  STATUS_ICONS,
  STATUS_LABELS,
  statusColors,
} from '../../components/StatusBadge';
import { makeStyles, useTheme } from '../../design/theme-store';
import { radius, spacing, type } from '../../design/tokens';
import type {
  AttendanceHistoryItem,
  AttendanceSyncMode,
} from '../../services/api';
import { formatDate, formatTime, recordDate } from '../../services/format';

const SYNC_MODES: Record<AttendanceSyncMode, string> = {
  ONLINE_REALTIME: 'Online check-in',
  OFFLINE_CAMPUS_SYNC: 'Campus sync',
  MANUAL_EXCEPTION: 'Recorded by staff',
};

const STATUS_EXPLANATIONS = {
  PRESENT: 'The server confirmed your check-in and recorded you as present.',
  REVIEW_REQUIRED:
    'Your check-in was saved, but not every check passed. Your lecturer will review it and decide.',
  REJECTED:
    'Neither your location nor your network matched the classroom. Speak to your lecturer if you were in class.',
} as const;

function check(
  verified: boolean | null,
  yes: string,
  no: string,
  unknown: string,
) {
  if (verified === true)
    return {
      label: yes,
      tone: 'success' as const,
      icon: 'check-circle' as MaterialIconsIconName,
    };
  if (verified === false)
    return {
      label: no,
      tone: 'danger' as const,
      icon: 'cancel' as MaterialIconsIconName,
    };
  return {
    label: unknown,
    tone: 'warning' as const,
    icon: 'help-outline' as MaterialIconsIconName,
  };
}

/** Full details of one attendance record. Shows places by name, never coordinates. */
export default function RecordDetailScreen({
  item,
  onBack,
}: {
  item: AttendanceHistoryItem;
  onBack: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const tone = statusColors(item.status, colors);
  const scanned = recordDate(item);
  const recorded = new Date(item.recorded_at);
  const card = useRef<ComponentRef<typeof View>>(null);
  const mounted = useRef(true);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Captures the record as an image and opens the system share sheet.
  const shareRecord = async () => {
    if (sharing) return;
    setSharing(true);
    setShareError('');
    try {
      const file = await captureRef(card, {
        format: 'png',
        quality: 1,
        result: 'tmpfile',
      });
      await Share.open({
        url: file.startsWith('file://') ? file : `file://${file}`,
        type: 'image/png',
        filename: `attendance-${item.course_code}-${item.session_id}`,
        title: 'Share attendance record',
        failOnCancel: false,
      });
    } catch {
      if (mounted.current) {
        setShareError('This record could not be shared. Try again.');
      }
    } finally {
      if (mounted.current) setSharing(false);
    }
  };

  const checks = [
    {
      title: 'Biometric signature',
      ...check(
        item.signature_verified,
        'Verified on this phone',
        'Not verified',
        'Not checked',
      ),
    },
    {
      title: 'Location',
      ...check(
        item.gps_verified,
        'Inside the lecture hall area',
        'Outside the lecture hall area',
        'Could not be confirmed',
      ),
    },
    {
      title: 'Classroom network',
      ...check(
        item.wifi_verified,
        'Connected to the hall’s Wi-Fi',
        'Not on the classroom network',
        'Could not be confirmed',
      ),
    },
  ];

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={styles.fill}
      testID="record-detail"
    >
      <View style={styles.topBar}>
        <IconButton
          accessibilityLabel="Back"
          icon="arrow-back"
          onPress={onBack}
          testID="record-detail-back"
        />
        <Text style={styles.topBarTitle}>Attendance record</Text>
        {sharing ? (
          <View style={styles.topBarSpacer} testID="record-detail-sharing">
            <Spinner size={22} />
          </View>
        ) : (
          <IconButton
            accessibilityLabel="Share this record"
            icon={Platform.OS === 'ios' ? 'ios-share' : 'share'}
            onPress={() => {
              shareRecord();
            }}
            testID="record-detail-share"
          />
        )}
      </View>
      {shareError ? (
        <Text
          accessibilityLiveRegion="polite"
          style={styles.shareError}
          testID="record-detail-share-error"
        >
          {shareError}
        </Text>
      ) : null}
      <ScrollView showsVerticalScrollIndicator={false}>
        {/* Everything in this view is what a shared image shows. */}
        <View collapsable={false} ref={card} style={styles.content}>
          <FadeIn>
            <View style={[styles.hero, { backgroundColor: tone.background }]}>
              <View
                style={[styles.heroIcon, { backgroundColor: tone.foreground }]}
              >
                <MaterialIcons
                  accessible={false}
                  color={tone.background}
                  name={STATUS_ICONS[item.status]}
                  size={30}
                />
              </View>
              <Text
                style={[styles.heroStatus, { color: tone.foreground }]}
                testID="record-detail-status"
              >
                {STATUS_LABELS[item.status]}
              </Text>
              <Text style={styles.heroCourse}>{item.course_name}</Text>
              <Text style={styles.heroCode}>
                {item.course_code} · Session #{item.session_id}
              </Text>
              <Text style={[styles.heroNote, { color: tone.foreground }]}>
                {STATUS_EXPLANATIONS[item.status]}
              </Text>
            </View>
          </FadeIn>

          <FadeIn delay={70}>
            <Text style={styles.section}>Where</Text>
            <View style={styles.group}>
              <DetailRow
                icon="meeting-room"
                label="Lecture hall"
                testID="record-detail-hall"
                value={item.hall_name ?? 'Not recorded for this session'}
              />
              <DetailRow
                icon="wifi"
                label="Classroom network"
                testID="record-detail-wifi"
                value={
                  item.wifi_network ??
                  (item.wifi_verified === true
                    ? 'Campus network'
                    : 'Not verified')
                }
              />
            </View>
          </FadeIn>

          <FadeIn delay={130}>
            <Text style={styles.section}>When</Text>
            <View style={styles.group}>
              <DetailRow
                icon="event"
                label="Date"
                value={formatDate(scanned)}
              />
              <DetailRow
                icon="schedule"
                label="Scanned at"
                value={formatTime(scanned)}
              />
              <DetailRow
                icon="cloud-done"
                label="Recorded by the server"
                value={formatTime(recorded)}
              />
              <DetailRow
                icon="bolt"
                label="Method"
                value={SYNC_MODES[item.sync_mode]}
              />
            </View>
          </FadeIn>

          <FadeIn delay={190}>
            <Text style={styles.section}>Verification</Text>
            <View style={styles.group}>
              {checks.map(entry => {
                const color =
                  entry.tone === 'success'
                    ? colors.success
                    : entry.tone === 'danger'
                    ? colors.danger
                    : colors.warning;
                return (
                  <View key={entry.title} style={styles.row}>
                    <MaterialIcons
                      accessible={false}
                      color={color}
                      name={entry.icon}
                      size={22}
                    />
                    <View style={styles.fill}>
                      <Text style={styles.rowLabel}>{entry.title}</Text>
                      <Text style={[styles.rowValue, { color }]}>
                        {entry.label}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
            <Text style={styles.footnote}>
              Your exact position is never stored. Only the approved campus
              network&apos;s name and whether each check passed are kept.
            </Text>
          </FadeIn>
          <View style={styles.brand}>
            <BrandMark size={20} />
            <Text style={styles.brandText}>PowerCode Attendance</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailRow({
  icon,
  label,
  value,
  testID,
}: {
  icon: MaterialIconsIconName;
  label: string;
  value: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <MaterialIcons
        accessible={false}
        color={colors.primary}
        name={icon}
        size={22}
      />
      <View style={styles.fill}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue} testID={testID}>
          {value}
        </Text>
      </View>
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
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
  content: {
    backgroundColor: colors.background,
    padding: spacing.xl,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxxl,
  },
  hero: {
    alignItems: 'center',
    borderRadius: radius.xl,
    padding: spacing.xxl,
  },
  heroIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroStatus: {
    ...type.overline,
    marginTop: spacing.md,
  },
  heroCourse: {
    ...type.title,
    color: colors.text,
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  heroCode: {
    ...type.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
  },
  heroNote: {
    ...type.bodySmall,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  section: {
    ...type.overline,
    color: colors.textMuted,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  group: {
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.md,
  },
  rowLabel: {
    ...type.caption,
    color: colors.textSecondary,
  },
  rowValue: {
    ...type.body,
    color: colors.text,
    marginTop: 1,
  },
  footnote: {
    ...type.caption,
    color: colors.textMuted,
    marginTop: spacing.md,
    marginHorizontal: spacing.xs,
  },
  shareError: {
    ...type.caption,
    color: colors.danger,
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.sm,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  brandText: {
    ...type.caption,
    color: colors.textSecondary,
  },
  fill: {
    flex: 1,
  },
  topBarSpacer: {
    width: 44,
  },
}));
