import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Linking,
  type AppStateStatus,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useCameraPermission } from 'react-native-vision-camera';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import Text from '../../components/AppText';
import type { AttendanceRecord, StudentProfile } from '../../services/api';
import {
  createCheckInController,
  type CheckInOutcome,
  type CheckInStage,
} from '../../services/check-in';
import {
  requestLocationPermission,
  type LocationPermission,
} from '../../services/presence-capture';
import { colors } from '../../theme';
import QrCameraView from './QrCameraView';

type FinishedOutcome = Exclude<CheckInOutcome, { kind: 'busy' }>;

type Phase =
  | { name: 'idle' }
  | { name: 'preparing' }
  | { name: 'camera_denied' }
  | { name: 'scanning' }
  | { name: 'processing'; stage: CheckInStage }
  | { name: 'result'; outcome: FinishedOutcome };

const stageLabels: Record<CheckInStage, string> = {
  requesting_challenge: 'Checking the code with the server…',
  awaiting_biometric:
    'Confirm with your fingerprint or face to sign this check-in.',
  verifying: 'Verifying your attendance…',
  confirming: 'Confirming what the server recorded…',
};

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

export default function ScanPanel({
  accessToken,
  isVisible,
  onRecorded,
  onSignInRequired,
  student,
}: {
  accessToken: string | null;
  isVisible: boolean;
  onRecorded: () => void;
  onSignInRequired: () => void;
  student: StudentProfile | null;
}) {
  const camera = useCameraPermission();
  const appIsActive = useAppIsActive();
  const controller = useRef(createCheckInController()).current;
  const mounted = useRef(true);
  const [phase, setPhase] = useState<Phase>({ name: 'idle' });
  const [location, setLocation] = useState<LocationPermission | null>(null);
  const [cameraError, setCameraError] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Leaving the tab or the app closes the camera; a check-in already in
  // progress keeps running and reports its result when it finishes.
  useEffect(() => {
    if ((!isVisible || !appIsActive) && phase.name === 'scanning') {
      setPhase({ name: 'idle' });
    }
  }, [appIsActive, isVisible, phase.name]);

  const startScanning = async () => {
    setCameraError('');
    setPhase({ name: 'preparing' });
    let cameraGranted = camera.hasPermission;
    if (!cameraGranted && camera.canRequestPermission) {
      cameraGranted = await camera.requestPermission();
    }
    if (!cameraGranted) {
      setPhase({ name: 'camera_denied' });
      return;
    }
    // Asked before the camera opens so that no system dialog interrupts the
    // check-in itself. Refusing still allows a check-in, sent for review.
    setLocation(await requestLocationPermission());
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
      if (outcome.kind === 'busy' || !mounted.current) return;
      if (__DEV__ && outcome.kind === 'recorded' && outcome.timings) {
        // Raw material for the NFR-06 end-to-end measurement (Wave 7).
        console.info('[check-in] timings (ms)', outcome.timings);
      }
      setPhase({ name: 'result', outcome });
      if (outcome.kind === 'recorded') onRecorded();
    },
    [accessToken, controller, onRecorded, onSignInRequired, student],
  );

  const handleCameraError = useCallback((error: Error) => {
    if (!mounted.current) return;
    setCameraError(cameraErrorMessage(error));
    setPhase({ name: 'idle' });
  }, []);

  const reset = () => setPhase({ name: 'idle' });

  return (
    <>
      <View style={styles.scannerPanel} testID="scan-panel">
        {phase.name === 'scanning' ? (
          <>
            <QrCameraView
              isActive={isVisible && appIsActive}
              onError={handleCameraError}
              onScanned={handleScanned}
            />
            <View pointerEvents="none" style={styles.viewfinder} />
            <View style={styles.cameraFooter}>
              <Text style={styles.cameraHint}>
                Point the camera at the code on the classroom screen.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={reset}
                style={styles.cameraCancel}
                testID="scan-cancel"
              >
                <Text style={styles.cameraCancelText}>Cancel</Text>
              </Pressable>
            </View>
          </>
        ) : phase.name === 'processing' || phase.name === 'preparing' ? (
          <View accessibilityLiveRegion="polite" style={styles.centered}>
            <ActivityIndicator color={colors.darkText} size="large" />
            <Text style={styles.scannerBody} testID="scan-stage">
              {phase.name === 'preparing'
                ? 'Preparing the camera…'
                : stageLabels[phase.stage]}
            </Text>
          </View>
        ) : phase.name === 'result' ? (
          <OutcomeView
            onDone={reset}
            onRescan={() => {
              startScanning();
            }}
            onSignIn={onSignInRequired}
            outcome={phase.outcome}
          />
        ) : (
          <View style={styles.centered}>
            <View style={styles.scanFrame}>
              <MaterialIcons
                accessible={false}
                color={colors.darkText}
                name="qr-code-scanner"
                size={52}
              />
            </View>
            <Text style={styles.scannerTitle}>
              {phase.name === 'camera_denied'
                ? 'Camera access is off'
                : 'Check in to your class'}
            </Text>
            <Text style={styles.scannerBody}>
              {phase.name === 'camera_denied'
                ? 'Allow camera access in Settings to scan the attendance code.'
                : 'Scan the code on the classroom screen, then confirm with your biometric. Your attendance is recorded only when the server confirms it.'}
            </Text>
            {cameraError ? (
              <Text
                accessibilityLiveRegion="polite"
                style={styles.cameraErrorText}
              >
                {cameraError}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (
                  phase.name === 'camera_denied' &&
                  !camera.canRequestPermission
                ) {
                  Linking.openSettings();
                } else {
                  startScanning();
                }
              }}
              style={styles.primaryButton}
              testID="scan-start"
            >
              <Text style={styles.primaryButtonText}>
                {phase.name === 'camera_denied' && !camera.canRequestPermission
                  ? 'Open Settings'
                  : 'Scan attendance code'}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
      {location === 'denied' || location === 'unavailable' ? (
        <View style={styles.noticeCard} testID="location-notice">
          <Text style={styles.noticeText}>
            Location is off for this app. You can still check in, but your
            attendance will need lecturer review.
          </Text>
        </View>
      ) : null}
    </>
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
        title: 'You’re checked in',
        body: 'The server recorded you as present.',
        label: 'PRESENT',
      };
    case 'REVIEW_REQUIRED':
      return {
        tone: 'warning' as const,
        title: 'Recorded for review',
        body: `Your check-in was saved and your lecturer will review it. ${reasons.join(
          ' ',
        )}`.trim(),
        label: 'REVIEW REQUIRED',
      };
    default:
      return {
        tone: 'danger' as const,
        title: 'Check-in rejected',
        body: `${reasons.join(
          ' ',
        )} Speak to your lecturer if you are in class.`.trim(),
        label: 'REJECTED',
      };
  }
}

function OutcomeView({
  onDone,
  onRescan,
  onSignIn,
  outcome,
}: {
  onDone: () => void;
  onRescan: () => void;
  onSignIn: () => void;
  outcome: FinishedOutcome;
}) {
  let tone: 'success' | 'warning' | 'danger' | 'neutral' = 'neutral';
  let title = '';
  let body = '';
  let label: string | null = null;
  let primary: { text: string; onPress: () => void } | null = null;

  if (outcome.kind === 'recorded') {
    ({ tone, title, body, label } = recordedCopy(outcome.attendance));
    if (outcome.reconciled) {
      body = `${body} (Confirmed from your history after the connection dropped.)`;
    }
  } else if (outcome.kind === 'already_recorded') {
    title = 'Already checked in';
    body = `${outcome.message} Open History to see the result.`;
  } else if (outcome.kind === 'cancelled') {
    title = 'Check-in cancelled';
    body = outcome.message;
    primary = { text: 'Scan again', onPress: onRescan };
  } else {
    tone = 'danger';
    title =
      outcome.code === 'ONLINE_UNAVAILABLE'
        ? 'Server unavailable'
        : outcome.code === 'UNCONFIRMED'
        ? 'Not confirmed'
        : 'Check-in not recorded';
    body = outcome.message;
    if (outcome.action === 'rescan' || outcome.action === 'retry') {
      primary = { text: 'Scan again', onPress: onRescan };
    } else if (outcome.action === 'sign_in') {
      primary = { text: 'Sign in again', onPress: onSignIn };
    } else if (outcome.action === 'enroll') {
      body = `${body} Register this phone in the Biometric device section below.`;
    }
  }

  const pillStyle = {
    success: styles.presentPill,
    warning: styles.reviewPill,
    danger: styles.rejectedPill,
    neutral: styles.neutralPill,
  }[tone];
  const pillTextStyle = {
    success: styles.presentText,
    warning: styles.reviewText,
    danger: styles.rejectedText,
    neutral: styles.neutralText,
  }[tone];

  return (
    <View
      accessibilityLiveRegion="polite"
      style={styles.centered}
      testID="scan-outcome"
    >
      {label ? (
        <View style={[styles.statusPill, pillStyle]}>
          <Text style={[styles.statusText, pillTextStyle]}>{label}</Text>
        </View>
      ) : null}
      <Text style={styles.scannerTitle} testID="scan-outcome-title">
        {title}
      </Text>
      <Text style={styles.scannerBody}>{body}</Text>
      {primary ? (
        <Pressable
          accessibilityRole="button"
          onPress={primary.onPress}
          style={styles.primaryButton}
          testID="scan-outcome-primary"
        >
          <Text style={styles.primaryButtonText}>{primary.text}</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={onDone}
        style={styles.secondaryButton}
        testID="scan-outcome-done"
      >
        <Text style={styles.secondaryButtonText}>Done</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  scannerPanel: {
    minHeight: 340,
    overflow: 'hidden',
    justifyContent: 'center',
    backgroundColor: colors.darkSurface,
    borderRadius: 26,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  scanFrame: {
    width: 108,
    height: 108,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.border,
    borderWidth: 2,
    borderRadius: 22,
    marginBottom: 21,
  },
  viewfinder: {
    position: 'absolute',
    alignSelf: 'center',
    top: 50,
    width: 200,
    height: 200,
    borderColor: colors.darkText,
    borderWidth: 2,
    borderRadius: 22,
  },
  cameraFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#000000A6',
  },
  cameraHint: {
    color: colors.darkText,
    fontSize: 13,
    textAlign: 'center',
  },
  cameraCancel: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 18,
    marginTop: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.darkText,
  },
  cameraCancelText: {
    color: colors.darkText,
    fontSize: 14,
    fontWeight: '600',
  },
  cameraErrorText: {
    color: '#F2B8B5',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 10,
  },
  scannerTitle: {
    color: colors.darkText,
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 12,
  },
  scannerBody: {
    color: colors.darkText,
    fontSize: 13,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 8,
    maxWidth: 300,
  },
  primaryButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    marginTop: 18,
    borderRadius: 13,
    backgroundColor: colors.primary,
  },
  primaryButtonText: {
    color: colors.surface,
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryButton: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    marginTop: 8,
  },
  secondaryButtonText: {
    color: colors.darkText,
    fontSize: 14,
    fontWeight: '600',
  },
  noticeCard: {
    backgroundColor: colors.warningSoft,
    borderRadius: 16,
    padding: 14,
    marginTop: 12,
  },
  noticeText: {
    color: colors.warning,
    fontSize: 13,
    lineHeight: 19,
  },
  statusPill: {
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.25,
  },
  presentPill: { backgroundColor: colors.successSoft },
  presentText: { color: colors.success },
  reviewPill: { backgroundColor: colors.warningSoft },
  reviewText: { color: colors.warning },
  rejectedPill: { backgroundColor: colors.dangerSoft },
  rejectedText: { color: colors.danger },
  neutralPill: { backgroundColor: colors.fieldMuted },
  neutralText: { color: colors.secondary },
});
