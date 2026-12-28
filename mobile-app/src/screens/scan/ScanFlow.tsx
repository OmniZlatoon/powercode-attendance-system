import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type AppStateStatus,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCameraPermission } from 'react-native-vision-camera';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import Text from '../../components/AppText';
import Button from '../../components/Button';
import FadeIn from '../../components/FadeIn';
import IconButton from '../../components/IconButton';
import Spinner from '../../components/Spinner';
import StatusBadge from '../../components/StatusBadge';
import { makeStyles, useTheme } from '../../design/theme-store';
import { radius, spacing, type } from '../../design/tokens';
import type { AttendanceRecord, StudentProfile } from '../../services/api';
import {
  createCheckInController,
  type CheckInOutcome,
  type CheckInStage,
} from '../../services/check-in';
import {
  ensureLocationServicesOn,
  openLocationSettings,
  requestLocationPermission,
  type LocationPermission,
} from '../../services/presence-capture';
import QrCameraView from '../dashboard/QrCameraView';

type FinishedOutcome = Exclude<CheckInOutcome, { kind: 'busy' }>;

type Phase =
  | { name: 'intro' }
  | { name: 'preparing'; label: string }
  | { name: 'camera_denied' }
  | { name: 'location_off' }
  | { name: 'scanning' }
  | { name: 'processing'; stage: CheckInStage }
  | { name: 'result'; outcome: FinishedOutcome };

const STAGES: { stage: CheckInStage; label: string }[] = [
  {
    stage: 'requesting_challenge',
    label: 'Checking the code with the server…',
  },
  {
    stage: 'awaiting_biometric',
    label: 'Confirm with your fingerprint or face to sign this check-in.',
  },
  { stage: 'verifying', label: 'Verifying your attendance…' },
  { stage: 'confirming', label: 'Confirming what the server recorded…' },
];

/** Only a backgrounded or inactive app closes the camera; on a cold start
 * iOS can briefly report `unknown`, which must not block scanning. */
function isForeground(
  state: AppStateStatus | string | null | undefined,
): boolean {
  return state !== 'background' && state !== 'inactive';
}

/** Turns a native camera failure into something a student can act on. */
export function cameraErrorMessage(error: unknown): string {
  const detail = error instanceof Error ? error.message : '';
  if (/no .*camera|camera .*not found|no default/i.test(detail)) {
    return 'This phone has no back camera available for scanning.';
  }
  if (/in use|max_cameras|camera_in_use|busy/i.test(detail)) {
    return 'The camera is being used by another app. Close it and try again.';
  }
  if (/permission/i.test(detail)) {
    return 'Camera access is off. Allow it in Settings, then try again.';
  }
  return 'The camera could not start. Try again.';
}

function useAppIsActive(): boolean {
  const [active, setActive] = useState(isForeground(AppState.currentState));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', state =>
      setActive(isForeground(state)),
    );
    return () => subscription.remove();
  }, []);
  return active;
}

/**
 * The check-in flow, shown full screen over the app: a short guide, the
 * camera with a focus frame, then the server's verdict.
 */
export default function ScanFlow({
  visible,
  accessToken,
  student,
  onClose,
  onRecorded,
  onSignInRequired,
  onOpenProfile,
}: {
  visible: boolean;
  accessToken: string | null;
  student: StudentProfile | null;
  onClose: () => void;
  onRecorded: () => void;
  onSignInRequired: () => void;
  onOpenProfile: () => void;
}) {
  const styles = useStyles();
  const camera = useCameraPermission();
  const appIsActive = useAppIsActive();
  const controller = useRef(createCheckInController()).current;
  const mounted = useRef(true);
  const [phase, setPhase] = useState<Phase>({ name: 'intro' });
  const [location, setLocation] = useState<LocationPermission | null>(null);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Each visit starts from the guide.
  useEffect(() => {
    if (visible) {
      setPhase(current =>
        current.name === 'processing' ? current : { name: 'intro' },
      );
      setCameraError('');
    }
  }, [visible]);

  // Leaving the app closes the camera; a check-in in progress keeps running.
  useEffect(() => {
    if (!appIsActive && phase.name === 'scanning') setPhase({ name: 'intro' });
  }, [appIsActive, phase.name]);

  const startScanning = async () => {
    setCameraError('');
    setPhase({ name: 'preparing', label: 'Preparing the camera…' });
    let cameraGranted = camera.hasPermission;
    if (!cameraGranted && camera.canRequestPermission) {
      cameraGranted = await camera.requestPermission();
    }
    if (!mounted.current) return;
    if (!cameraGranted) {
      setPhase({ name: 'camera_denied' });
      return;
    }
    // Asked before the camera opens so that no system dialog interrupts the
    // check-in itself. Refusing still allows a check-in, sent for review.
    const permission = await requestLocationPermission();
    if (!mounted.current) return;
    setLocation(permission);
    if (permission === 'granted') {
      setPhase({ name: 'preparing', label: 'Checking your location…' });
    }
    // Device location must be on so the scan-time location can be read. On
    // Android this shows the system "Turn on location" dialog.
    const services =
      permission === 'services_off'
        ? 'off'
        : permission === 'granted'
        ? await ensureLocationServicesOn()
        : 'unknown';
    if (!mounted.current) return;
    if (services === 'off') {
      setPhase({ name: 'location_off' });
      return;
    }
    setPhase({ name: 'scanning' });
  };

  const handleScanned = useCallback(
    async (value: string) => {
      if (!accessToken || !student) {
        onSignInRequired();
        return;
      }
      setPhase({ name: 'processing', stage: 'requesting_challenge' });
      const outcome = await controller.run({
        rawQr: value,
        accessToken,
        matriculeNumber: student.matricule_number,
        onStage: stage => {
          if (mounted.current) setPhase({ name: 'processing', stage });
        },
      });
      if (outcome.kind === 'busy') return;
      if (outcome.kind === 'recorded') onRecorded();
      if (!mounted.current) return;
      if (__DEV__ && outcome.kind === 'recorded' && outcome.timings) {
        // Raw material for the NFR-06 end-to-end measurement (Wave 7).
        console.info('[check-in] timings (ms)', outcome.timings);
      }
      setPhase({ name: 'result', outcome });
    },
    [accessToken, controller, onRecorded, onSignInRequired, student],
  );

  const handleCameraError = useCallback((error: Error) => {
    if (!mounted.current) return;
    setCameraError(cameraErrorMessage(error));
    setPhase({ name: 'intro' });
  }, []);

  if (phase.name === 'scanning') {
    return (
      <CameraStage
        isActive={visible && appIsActive}
        locationRefused={location === 'denied' || location === 'unavailable'}
        onCancel={() => setPhase({ name: 'intro' })}
        onError={handleCameraError}
        onScanned={handleScanned}
      />
    );
  }

  const busy = phase.name === 'processing';
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={styles.fill}
      testID="scan-flow"
    >
      <TopBar
        closeDisabled={busy}
        onClose={onClose}
        title={phase.name === 'result' ? 'Check-in result' : 'Scan QR code'}
      />
      {phase.name === 'processing' ? (
        <ProcessingStage stage={phase.stage} />
      ) : phase.name === 'result' ? (
        <ResultStage
          onDone={onClose}
          onOpenProfile={onOpenProfile}
          onRescan={() => {
            startScanning();
          }}
          onSignIn={onSignInRequired}
          outcome={phase.outcome}
        />
      ) : phase.name === 'location_off' ? (
        <LocationOffStage
          onOpenSettings={() => {
            openLocationSettings();
          }}
          onRetry={() => {
            startScanning();
          }}
        />
      ) : phase.name === 'camera_denied' ? (
        <MessageStage
          icon="no-photography"
          testID="camera-denied"
          title="Camera access is off"
          body="Allow camera access to scan the attendance code. The camera is used only while this screen is open."
        >
          <Button
            icon={camera.canRequestPermission ? 'photo-camera' : 'settings'}
            label={
              camera.canRequestPermission ? 'Allow camera' : 'Open Settings'
            }
            onPress={() => {
              if (camera.canRequestPermission) startScanning();
              else Linking.openSettings();
            }}
            testID="scan-start"
          />
        </MessageStage>
      ) : (
        <IntroStage
          cameraError={cameraError}
          onStart={() => {
            startScanning();
          }}
          preparing={phase.name === 'preparing' ? phase.label : null}
        />
      )}
    </SafeAreaView>
  );
}

function TopBar({
  title,
  onClose,
  closeDisabled,
}: {
  title: string;
  onClose: () => void;
  closeDisabled: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={styles.topBar}>
      <IconButton
        accessibilityLabel="Close"
        icon="close"
        onPress={() => {
          if (!closeDisabled) onClose();
        }}
        testID="scan-close"
      />
      <Text style={styles.topBarTitle}>{title}</Text>
      <View style={styles.topBarSpacer} />
    </View>
  );
}

const GUIDE_STEPS: {
  icon: MaterialIconsIconName;
  title: string;
  body: string;
}[] = [
  {
    icon: 'wifi',
    title: 'Join the classroom Wi-Fi',
    body: 'Connect to the hall’s network and keep location on.',
  },
  {
    icon: 'qr-code-scanner',
    title: 'Frame the code',
    body: 'Point your camera at the code on the classroom screen.',
  },
  {
    icon: 'fingerprint',
    title: 'Confirm it’s you',
    body: 'Sign the check-in with your fingerprint or face.',
  },
];

function IntroStage({
  onStart,
  preparing,
  cameraError,
}: {
  onStart: () => void;
  preparing: string | null;
  cameraError: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.fill} testID="scan-intro">
      <ScrollView contentContainerStyle={styles.introContent}>
        <FadeIn>
          <QrIllustration />
        </FadeIn>
        <FadeIn delay={60}>
          <Text style={styles.headline}>Scan to check in</Text>
          <Text style={styles.lead}>
            Your attendance is recorded only when the server confirms it.
          </Text>
        </FadeIn>
        <View style={styles.steps}>
          {GUIDE_STEPS.map((step, index) => (
            <FadeIn delay={120 + index * 70} key={step.title}>
              <View style={styles.step}>
                <View style={styles.stepIcon}>
                  <MaterialIcons
                    accessible={false}
                    color={colors.onPrimaryContainer}
                    name={step.icon}
                    size={22}
                  />
                </View>
                <View style={styles.fill}>
                  <Text style={styles.stepTitle}>
                    {index + 1}. {step.title}
                  </Text>
                  <Text style={styles.stepBody}>{step.body}</Text>
                </View>
              </View>
            </FadeIn>
          ))}
        </View>
        {cameraError ? (
          <Text
            accessibilityLiveRegion="polite"
            style={styles.errorText}
            testID="camera-error"
          >
            {cameraError}
          </Text>
        ) : null}
      </ScrollView>
      <View style={styles.footer}>
        <Button
          icon="qr-code-scanner"
          label={preparing ?? 'Scan QR code'}
          loading={preparing !== null}
          onPress={onStart}
          testID="scan-start"
        />
        <Text style={styles.footnote}>
          Your location and network are read once, only when you scan.
        </Text>
      </View>
    </View>
  );
}

function QrIllustration() {
  const { colors } = useTheme();
  const styles = useStyles();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 1400,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  return (
    <View style={styles.illustration}>
      <Animated.View
        style={[
          styles.illustrationGlow,
          {
            opacity: pulse.interpolate({
              inputRange: [0, 1],
              outputRange: [0.35, 0.8],
            }),
            transform: [
              {
                scale: pulse.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.94, 1.04],
                }),
              },
            ],
          },
        ]}
      />
      <View style={styles.illustrationCard}>
        <CornerBrackets color={colors.primary} size={150} />
        <MaterialIcons
          accessible={false}
          color={colors.text}
          name="qr-code-2"
          size={92}
        />
      </View>
    </View>
  );
}

function CornerBrackets({
  color,
  size,
  thickness = 4,
  length = 28,
}: {
  color: string;
  size: number;
  thickness?: number;
  length?: number;
}) {
  const styles = useStyles();
  const corner = {
    position: 'absolute' as const,
    width: length,
    height: length,
    borderColor: color,
  };
  return (
    <View
      pointerEvents="none"
      style={[styles.absolute, { width: size, height: size }]}
    >
      <View
        style={[
          corner,
          styles.topLeftCorner,
          {
            borderTopWidth: thickness,
            borderLeftWidth: thickness,
          },
        ]}
      />
      <View
        style={[
          corner,
          styles.topRightCorner,
          {
            borderTopWidth: thickness,
            borderRightWidth: thickness,
          },
        ]}
      />
      <View
        style={[
          corner,
          styles.bottomLeftCorner,
          {
            borderBottomWidth: thickness,
            borderLeftWidth: thickness,
          },
        ]}
      />
      <View
        style={[
          corner,
          styles.bottomRightCorner,
          {
            borderBottomWidth: thickness,
            borderRightWidth: thickness,
          },
        ]}
      />
    </View>
  );
}

function CameraStage({
  isActive,
  locationRefused,
  onCancel,
  onError,
  onScanned,
}: {
  isActive: boolean;
  locationRefused: boolean;
  onCancel: () => void;
  onError: (error: Error) => void;
  onScanned: (value: string) => void;
}) {
  const { width } = useWindowDimensions();
  const styles = useStyles();
  const frame = Math.min(width * 0.72, 300);
  const sweep = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(sweep, {
          toValue: 1,
          duration: 1700,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(sweep, {
          toValue: 0,
          duration: 1700,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [sweep]);

  return (
    <View style={styles.camera} testID="scan-camera">
      <QrCameraView
        isActive={isActive}
        onError={onError}
        onScanned={onScanned}
      />
      {/* Dimmed surround with a clear square in the middle. */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={styles.mask} />
        <View style={[styles.row, { height: frame }]}>
          <View style={styles.mask} />
          <View style={{ width: frame, height: frame }}>
            <CornerBrackets
              color="#FFFFFF"
              length={34}
              size={frame}
              thickness={5}
            />
            <Animated.View
              style={[
                styles.scanLine,
                {
                  transform: [
                    {
                      translateY: sweep.interpolate({
                        inputRange: [0, 1],
                        outputRange: [12, frame - 14],
                      }),
                    },
                  ],
                },
              ]}
            />
          </View>
          <View style={styles.mask} />
        </View>
        <View style={styles.mask} />
      </View>
      <SafeAreaView
        edges={['top', 'bottom']}
        pointerEvents="box-none"
        style={styles.cameraChrome}
      >
        <View style={styles.cameraHeader}>
          <Text style={styles.cameraTitle}>Scan the attendance code</Text>
          <Text style={styles.cameraHint}>
            Fit the code inside the frame. It scans automatically.
          </Text>
          {locationRefused ? (
            <View style={styles.cameraNotice} testID="location-notice">
              <MaterialIcons
                accessible={false}
                color="#FDD663"
                name="location-off"
                size={16}
              />
              <Text style={styles.cameraNoticeText}>
                Location is off for this app, so this check-in will need
                lecturer review.
              </Text>
            </View>
          ) : null}
        </View>
        <Button
          icon="close"
          label="Cancel"
          onPress={onCancel}
          style={styles.cameraCancel}
          testID="scan-cancel"
          variant="text"
        />
      </SafeAreaView>
    </View>
  );
}

function ProcessingStage({ stage }: { stage: CheckInStage }) {
  const { colors } = useTheme();
  const styles = useStyles();
  const current = Math.max(
    0,
    STAGES.findIndex(item => item.stage === stage),
  );
  const label = STAGES[current]?.label ?? '';
  return (
    <View accessibilityLiveRegion="polite" style={styles.centerStage}>
      {stage === 'awaiting_biometric' ? (
        <View style={styles.biometricBadge}>
          <MaterialIcons
            accessible={false}
            color={colors.onPrimaryContainer}
            name="fingerprint"
            size={44}
          />
        </View>
      ) : (
        <Spinner size={64} thickness={3} />
      )}
      <Text style={styles.stageText} testID="scan-stage">
        {label}
      </Text>
      <View style={styles.dots}>
        {STAGES.map((item, index) => (
          <View
            key={item.stage}
            style={[
              styles.dot,
              {
                backgroundColor:
                  index <= current ? colors.primary : colors.outline,
              },
              index === current ? styles.dotActive : null,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

function MessageStage({
  icon,
  title,
  body,
  children,
  testID,
  tone = 'neutral',
}: {
  icon: MaterialIconsIconName;
  title: string;
  body: string;
  children?: React.ReactNode;
  testID?: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const toneColors = {
    neutral: { fg: colors.onPrimaryContainer, bg: colors.primaryContainer },
    success: { fg: colors.success, bg: colors.successContainer },
    warning: { fg: colors.warning, bg: colors.warningContainer },
    danger: { fg: colors.danger, bg: colors.dangerContainer },
  }[tone];
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(pop, {
      toValue: 1,
      speed: 12,
      bounciness: 9,
      useNativeDriver: true,
    }).start();
  }, [pop]);
  return (
    <View style={styles.fill} testID={testID}>
      <ScrollView contentContainerStyle={styles.messageContent}>
        <Animated.View
          style={[
            styles.messageIcon,
            {
              backgroundColor: toneColors.bg,
              opacity: pop,
              transform: [
                {
                  scale: pop.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.6, 1],
                  }),
                },
              ],
            },
          ]}
        >
          <MaterialIcons
            accessible={false}
            color={toneColors.fg}
            name={icon}
            size={44}
          />
        </Animated.View>
        <FadeIn delay={80}>
          <Text
            style={styles.messageTitle}
            testID={testID ? `${testID}-title` : undefined}
          >
            {title}
          </Text>
          <Text style={styles.messageBody}>{body}</Text>
        </FadeIn>
      </ScrollView>
      <View style={styles.footer}>{children}</View>
    </View>
  );
}

function LocationOffStage({
  onOpenSettings,
  onRetry,
}: {
  onOpenSettings: () => void;
  onRetry: () => void;
}) {
  const isIos = Platform.OS === 'ios';
  return (
    <MessageStage
      icon="location-off"
      testID="location-off"
      title="Turn on location to check in"
      tone="warning"
      body={
        isIos
          ? 'Location Services are off. Turn them on in Settings, then try again. Your position is read once, when you scan, to confirm you are in the classroom.'
          : 'Your phone’s location is off. Turn it on so your position can be read once, when you scan, to confirm you are in the classroom.'
      }
    >
      <Button
        icon={isIos ? 'settings' : 'location-on'}
        label={isIos ? 'Open Settings' : 'Turn on location'}
        onPress={isIos ? onOpenSettings : onRetry}
        testID="location-enable"
      />
      <Button
        label={isIos ? 'Try again' : 'Open location settings'}
        onPress={isIos ? onRetry : onOpenSettings}
        style={{ marginTop: spacing.sm }}
        testID="location-secondary"
        variant="text"
      />
    </MessageStage>
  );
}

function signalSentence(
  label: 'location' | 'network',
  verified: boolean | null,
): string | null {
  if (verified === true) return null;
  if (label === 'location') {
    return verified === false
      ? 'Your location was outside the classroom area.'
      : 'Your location could not be confirmed.';
  }
  return verified === false
    ? 'You were not on the classroom network.'
    : 'The classroom network could not be confirmed.';
}

function recordedCopy(attendance: AttendanceRecord) {
  const reasons = [
    signalSentence('location', attendance.gps_verified),
    signalSentence('network', attendance.wifi_verified),
  ].filter((reason): reason is string => reason !== null);
  switch (attendance.status) {
    case 'PRESENT':
      return {
        tone: 'success' as const,
        icon: 'check-circle' as MaterialIconsIconName,
        title: 'You’re checked in',
        body: 'The server recorded you as present.',
      };
    case 'REVIEW_REQUIRED':
      return {
        tone: 'warning' as const,
        icon: 'hourglass-top' as MaterialIconsIconName,
        title: 'Recorded for review',
        body: `Your check-in was saved and your lecturer will review it. ${reasons.join(
          ' ',
        )}`.trim(),
      };
    default:
      return {
        tone: 'danger' as const,
        icon: 'cancel' as MaterialIconsIconName,
        title: 'Check-in rejected',
        body: `${reasons.join(
          ' ',
        )} Speak to your lecturer if you are in class.`.trim(),
      };
  }
}

function ResultStage({
  outcome,
  onDone,
  onRescan,
  onSignIn,
  onOpenProfile,
}: {
  outcome: FinishedOutcome;
  onDone: () => void;
  onRescan: () => void;
  onSignIn: () => void;
  onOpenProfile: () => void;
}) {
  const styles = useStyles();
  let tone: 'success' | 'warning' | 'danger' | 'neutral' = 'neutral';
  let icon: MaterialIconsIconName = 'info';
  let title = '';
  let body = '';
  let primary: {
    text: string;
    icon: MaterialIconsIconName;
    onPress: () => void;
  } | null = null;

  if (outcome.kind === 'recorded') {
    ({ tone, icon, title, body } = recordedCopy(outcome.attendance));
    if (outcome.reconciled) {
      body = `${body} (Confirmed from your history after the connection dropped.)`;
    }
  } else if (outcome.kind === 'already_recorded') {
    icon = 'task-alt';
    title = 'Already checked in';
    body = `${outcome.message} Open History to see the result.`;
  } else if (outcome.kind === 'cancelled') {
    icon = 'block';
    title = 'Check-in cancelled';
    body = outcome.message;
    primary = {
      text: 'Scan again',
      icon: 'qr-code-scanner',
      onPress: onRescan,
    };
  } else {
    tone = 'danger';
    icon = outcome.code === 'ONLINE_UNAVAILABLE' ? 'cloud-off' : 'error';
    title =
      outcome.code === 'ONLINE_UNAVAILABLE'
        ? 'Server unavailable'
        : outcome.code === 'UNCONFIRMED'
        ? 'Not confirmed'
        : 'Check-in not recorded';
    body = outcome.message;
    if (outcome.action === 'rescan' || outcome.action === 'retry') {
      primary = {
        text: 'Scan again',
        icon: 'qr-code-scanner',
        onPress: onRescan,
      };
    } else if (outcome.action === 'sign_in') {
      primary = { text: 'Sign in again', icon: 'login', onPress: onSignIn };
    } else if (outcome.action === 'enroll') {
      body = `${body} Register this phone from your profile.`;
      primary = {
        text: 'Open profile',
        icon: 'person',
        onPress: onOpenProfile,
      };
    }
  }

  return (
    <MessageStage
      body={body}
      icon={icon}
      testID="scan-outcome"
      title={title}
      tone={tone}
    >
      {outcome.kind === 'recorded' ? (
        <View style={styles.outcomeBadge}>
          <StatusBadge status={outcome.attendance.status} />
        </View>
      ) : null}
      {primary ? (
        <Button
          icon={primary.icon}
          label={primary.text}
          onPress={primary.onPress}
          testID="scan-outcome-primary"
        />
      ) : null}
      <Button
        label="Done"
        onPress={onDone}
        style={primary ? { marginTop: spacing.sm } : undefined}
        testID="scan-done"
        variant={primary ? 'text' : 'filled'}
      />
    </MessageStage>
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
  introContent: {
    paddingHorizontal: spacing.xxl,
    paddingBottom: spacing.xxl,
  },
  illustration: {
    alignSelf: 'center',
    width: 210,
    height: 210,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.xxl,
  },
  illustrationGlow: {
    position: 'absolute',
    width: 210,
    height: 210,
    borderRadius: 105,
    backgroundColor: colors.primaryContainer,
  },
  illustrationCard: {
    width: 170,
    height: 170,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headline: {
    ...type.headline,
    color: colors.text,
    textAlign: 'center',
  },
  lead: {
    ...type.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  steps: {
    marginTop: spacing.xxl,
    gap: spacing.lg,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
  },
  stepIcon: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryContainer,
  },
  stepTitle: {
    ...type.label,
    fontSize: 15,
    color: colors.text,
  },
  stepBody: {
    ...type.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
  },
  errorText: {
    ...type.bodySmall,
    color: colors.danger,
    textAlign: 'center',
    marginTop: spacing.xl,
  },
  footer: {
    paddingHorizontal: spacing.xxl,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
  footnote: {
    ...type.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  camera: {
    flex: 1,
    backgroundColor: '#000000',
  },
  mask: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.62)',
  },
  scanLine: {
    position: 'absolute',
    left: 18,
    right: 18,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.primary,
    opacity: 0.9,
  },
  cameraChrome: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    justifyContent: 'space-between',
  },
  cameraHeader: {
    alignItems: 'center',
    paddingHorizontal: spacing.xxl,
    paddingTop: spacing.xxl,
  },
  cameraTitle: {
    ...type.title,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  cameraHint: {
    ...type.bodySmall,
    color: 'rgba(255, 255, 255, 0.8)',
    textAlign: 'center',
    marginTop: spacing.xs,
  },
  cameraNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.md,
    borderRadius: radius.md,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  cameraNoticeText: {
    ...type.caption,
    color: '#FFFFFF',
    flexShrink: 1,
  },
  cameraCancel: {
    alignSelf: 'center',
    minWidth: 160,
    marginBottom: spacing.xxl,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  centerStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxxl,
  },
  biometricBadge: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryContainer,
  },
  stageText: {
    ...type.body,
    color: colors.text,
    textAlign: 'center',
    marginTop: spacing.xxl,
  },
  dots: {
    flexDirection: 'row',
    gap: 6,
    marginTop: spacing.xl,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  messageContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xxl,
  },
  messageIcon: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xxl,
  },
  messageTitle: {
    ...type.headline,
    color: colors.text,
    textAlign: 'center',
  },
  messageBody: {
    ...type.body,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  fill: {
    flex: 1,
  },
  topBarSpacer: {
    width: 44,
  },
  absolute: {
    position: 'absolute',
  },
  row: {
    flexDirection: 'row',
  },
  dotActive: {
    width: 22,
  },
  topLeftCorner: {
    top: 0,
    left: 0,
    borderTopLeftRadius: 14,
  },
  topRightCorner: {
    top: 0,
    right: 0,
    borderTopRightRadius: 14,
  },
  bottomLeftCorner: {
    bottom: 0,
    left: 0,
    borderBottomLeftRadius: 14,
  },
  bottomRightCorner: {
    bottom: 0,
    right: 0,
    borderBottomRightRadius: 14,
  },
  outcomeBadge: {
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
}));
