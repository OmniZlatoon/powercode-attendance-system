import { Platform, ScrollView, View } from 'react-native';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import Text from '../../components/AppText';
import Button from '../../components/Button';
import FadeIn from '../../components/FadeIn';
import PressableScale from '../../components/PressableScale';
import Spinner from '../../components/Spinner';
import { THEME_ORDER, THEMES, type Theme } from '../../design/themes';
import { makeStyles, useTheme, useThemeStore } from '../../design/theme-store';
import { radius, spacing, type } from '../../design/tokens';
import type { StudentProfile } from '../../services/api';
import { initials } from '../../services/format';
import type { BiometricDeviceState } from '../../state/useBiometricDevice';

export default function ProfileScreen({
  student,
  device,
  bottomInset,
  signOutError,
  onSignOut,
  onOpenHallSurvey,
}: {
  student: StudentProfile | null;
  device: BiometricDeviceState;
  bottomInset: number;
  signOutError: string;
  onSignOut: () => void;
  /** Only the hall-survey test account gets this tool. */
  onOpenHallSurvey?: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();

  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingBottom: bottomInset + spacing.xxxl },
      ]}
      showsVerticalScrollIndicator={false}
      testID="profile-screen"
    >
      <FadeIn>
        <View style={styles.hero}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initials(student?.fullname)}</Text>
            <View style={styles.avatarEdit}>
              <MaterialIcons
                accessible={false}
                color={colors.onPrimary}
                name="photo-camera"
                size={14}
              />
            </View>
          </View>
          <Text style={styles.name} testID="profile-name">
            {student?.fullname ?? 'Student'}
          </Text>
          <Text style={styles.matricule}>
            {student?.matricule_number ?? 'Matricule unavailable'}
          </Text>
          <View style={styles.soon}>
            <Text style={styles.soonText}>Profile photos are coming soon</Text>
          </View>
        </View>
      </FadeIn>

      <FadeIn delay={60}>
        <Section title="Account">
          <InfoRow
            icon="badge"
            label="Matricule number"
            value={student?.matricule_number ?? '—'}
          />
          <InfoRow
            icon="mail"
            label="University email"
            value={student?.email ?? '—'}
          />
          <InfoRow
            icon="school"
            label="Department"
            value={student?.department_name ?? '—'}
          />
          <InfoRow
            icon="stairs"
            label="Level"
            value={student?.level ? `Level ${student.level}` : '—'}
            last
          />
        </Section>
      </FadeIn>

      <FadeIn delay={120}>
        <Section title="Appearance">
          <ThemePicker />
        </Section>
      </FadeIn>

      <FadeIn delay={180}>
        <Section title="Security">
          <DevicePanel device={device} />
        </Section>
      </FadeIn>

      {onOpenHallSurvey ? (
        <FadeIn delay={220}>
          <Section title="Setup tools" testID="hall-survey-entry">
            <ActionRow
              body="Measure a hall’s centre point and Wi-Fi details from inside the room."
              icon="my-location"
              label="Capture this hall's location"
              onPress={onOpenHallSurvey}
              tag="TEST ACCOUNT"
              testID="open-hall-survey"
            />
          </Section>
        </FadeIn>
      ) : null}

      <FadeIn delay={260}>
        <Section title="Privacy & about">
          <InfoRow
            icon="privacy-tip"
            label="Your location and Wi-Fi"
            value="Read once, only when you scan. Your exact position is never stored."
          />
          <InfoRow
            icon="info"
            label="App"
            value={`PowerCode Attendance · ${
              Platform.OS === 'ios' ? 'iOS' : 'Android'
            }`}
            last
          />
        </Section>
      </FadeIn>

      {signOutError ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {signOutError}
        </Text>
      ) : null}
      <Button
        icon="logout"
        label="Sign out"
        onPress={onSignOut}
        style={{ marginTop: spacing.xl }}
        testID="student-sign-out"
        variant="danger"
      />
    </ScrollView>
  );
}

function Section({
  title,
  children,
  testID,
}: {
  title: string;
  children: React.ReactNode;
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <View testID={testID}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.group}>{children}</View>
    </View>
  );
}

function InfoRow({
  icon,
  label,
  value,
  last = false,
}: {
  icon: MaterialIconsIconName;
  label: string;
  value: string;
  last?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={[styles.row, !last && styles.divider]}>
      <MaterialIcons
        accessible={false}
        color={colors.primary}
        name={icon}
        size={22}
      />
      <View style={styles.fill}>
        <Text style={styles.rowLabel}>{label}</Text>
        <Text style={styles.rowValue}>{value}</Text>
      </View>
    </View>
  );
}

function ActionRow({
  icon,
  label,
  body,
  tag,
  onPress,
  testID,
}: {
  icon: MaterialIconsIconName;
  label: string;
  body: string;
  tag?: string;
  onPress: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <PressableScale
      accessibilityRole="button"
      onPress={onPress}
      scaleTo={0.98}
      testID={testID}
    >
      <View style={styles.row}>
        <MaterialIcons
          accessible={false}
          color={colors.primary}
          name={icon}
          size={22}
        />
        <View style={styles.fill}>
          {tag ? <Text style={styles.tag}>{tag}</Text> : null}
          <Text style={styles.rowValue}>{label}</Text>
          <Text style={styles.rowLabel}>{body}</Text>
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

function ThemePicker() {
  const styles = useStyles();
  const themeId = useThemeStore(state => state.themeId);
  const setTheme = useThemeStore(state => state.setTheme);
  return (
    <View style={styles.themes} testID="theme-picker">
      {THEME_ORDER.map(id => (
        <ThemeSwatch
          key={id}
          onSelect={() => setTheme(id)}
          selected={id === themeId}
          theme={THEMES[id]}
        />
      ))}
    </View>
  );
}

function ThemeSwatch({
  theme,
  selected,
  onSelect,
}: {
  theme: Theme;
  selected: boolean;
  onSelect: () => void;
}) {
  const active = useTheme();
  const styles = useStyles();
  const preview = theme.colors;
  return (
    <PressableScale
      accessibilityLabel={`${theme.name} theme`}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onSelect}
      scaleTo={0.95}
      style={styles.swatchWrap}
      testID={`theme-${theme.id}`}
    >
      <View
        style={[
          styles.swatch,
          {
            borderColor: selected
              ? active.colors.primary
              : active.colors.outline,
          },
          selected ? styles.swatchSelected : null,
        ]}
      >
        <View style={[styles.preview, { backgroundColor: preview.background }]}>
          <View
            style={[styles.previewBar, { backgroundColor: preview.primary }]}
          />
          <View
            style={[
              styles.previewCard,
              {
                backgroundColor: preview.surface,
                borderColor: preview.outline,
              },
            ]}
          >
            <View
              style={[
                styles.previewLine,
                styles.lineLong,
                { backgroundColor: preview.text },
              ]}
            />
            <View
              style={[
                styles.previewLine,
                styles.lineShort,
                { backgroundColor: preview.textMuted },
              ]}
            />
          </View>
          {selected ? (
            <View
              style={[styles.check, { backgroundColor: active.colors.primary }]}
            >
              <MaterialIcons
                accessible={false}
                color={active.colors.onPrimary}
                name="check"
                size={14}
              />
            </View>
          ) : null}
        </View>
        <Text numberOfLines={1} style={styles.swatchName}>
          {theme.name}
        </Text>
        <Text numberOfLines={1} style={styles.swatchBody}>
          {theme.description}
        </Text>
      </View>
    </PressableScale>
  );
}

function DevicePanel({ device }: { device: BiometricDeviceState }) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.devicePanel} testID="device-panel">
      <View style={styles.row}>
        <MaterialIcons
          accessible={false}
          color={device.device ? colors.success : colors.warning}
          name="fingerprint"
          size={24}
        />
        <View style={styles.fill}>
          <Text style={styles.rowValue}>Biometric device</Text>
          {device.loading ? (
            <View style={styles.inline}>
              <Spinner size={14} thickness={2} />
              <Text style={styles.rowLabel}>Checking registered device…</Text>
            </View>
          ) : device.statusError ? (
            <Text accessibilityLiveRegion="polite" style={styles.errorInline}>
              {device.statusError}
            </Text>
          ) : device.device ? (
            <Text style={styles.rowLabel}>
              A biometric signing key is registered for this account.
            </Text>
          ) : (
            <Text style={styles.rowLabel}>
              Register this phone to sign attendance with a fresh biometric
              confirmation. Device PIN, passcode, pattern, and password are not
              substitutes.
            </Text>
          )}
        </View>
      </View>
      {device.statusError ? (
        <Button
          icon="refresh"
          label="Retry check"
          onPress={() => device.reload()}
          size="md"
          testID="retry-device-status"
          variant="tonal"
        />
      ) : !device.loading && !device.device ? (
        <>
          {device.registerError ? (
            <Text accessibilityLiveRegion="polite" style={styles.errorInline}>
              {device.registerError}
            </Text>
          ) : null}
          <Button
            icon="fingerprint"
            label={
              device.submitting ? 'Registering device…' : 'Register this device'
            }
            loading={device.submitting}
            onPress={() => device.register()}
            size="md"
            testID="register-existing-device"
          />
        </>
      ) : null}
      {device.keyRepairError ? (
        <Text accessibilityLiveRegion="polite" style={styles.errorInline}>
          {device.keyRepairError}
        </Text>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  content: {
    padding: spacing.xl,
  },
  hero: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  avatar: {
    width: 92,
    height: 92,
    borderRadius: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryContainer,
  },
  avatarText: {
    fontSize: 34,
    fontWeight: '700',
    color: colors.onPrimaryContainer,
  },
  avatarEdit: {
    position: 'absolute',
    right: 2,
    bottom: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderWidth: 3,
    borderColor: colors.background,
  },
  name: {
    ...type.title,
    color: colors.text,
    marginTop: spacing.md,
    textAlign: 'center',
  },
  matricule: {
    ...type.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
  },
  soon: {
    marginTop: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  soonText: {
    ...type.caption,
    color: colors.textSecondary,
  },
  sectionTitle: {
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
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.outline,
  },
  rowLabel: {
    ...type.caption,
    color: colors.textSecondary,
    marginTop: 1,
  },
  rowValue: {
    ...type.body,
    color: colors.text,
  },
  tag: {
    ...type.overline,
    fontSize: 10,
    color: colors.warning,
  },
  themes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    paddingVertical: spacing.lg,
  },
  swatchWrap: {
    width: '47%',
    flexGrow: 1,
  },
  swatch: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  preview: {
    height: 72,
    borderRadius: radius.sm,
    overflow: 'hidden',
    padding: 8,
  },
  previewBar: {
    height: 8,
    width: '40%',
    borderRadius: 4,
  },
  previewCard: {
    marginTop: 8,
    borderRadius: 6,
    borderWidth: 1,
    padding: 6,
    gap: 4,
  },
  previewLine: {
    height: 5,
    borderRadius: 3,
  },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchName: {
    ...type.label,
    color: colors.text,
    marginTop: spacing.sm,
  },
  swatchBody: {
    ...type.caption,
    color: colors.textMuted,
  },
  devicePanel: {
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: 2,
  },
  errorInline: {
    ...type.bodySmall,
    color: colors.danger,
  },
  error: {
    ...type.bodySmall,
    color: colors.danger,
    marginTop: spacing.lg,
  },
  fill: {
    flex: 1,
  },
  swatchSelected: {
    borderWidth: 2,
  },
  lineLong: {
    width: '70%',
  },
  lineShort: {
    width: '45%',
  },
}));
