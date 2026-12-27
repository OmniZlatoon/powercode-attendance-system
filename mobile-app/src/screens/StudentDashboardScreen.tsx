import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ElementRef,
} from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import Text from '../components/AppText';
import { activateRegisteredDeviceKey } from '../native/biometricAttendance';
import {
  getMyBiometricDevice,
  type BiometricDevice,
  type StudentProfile,
} from '../services/api';
import { registerDeviceForCurrentPlatform } from '../services/device-enrollment';
import { useAuthStore } from '../state/authStore';
import { colors } from '../theme';
import HistoryPanel from './dashboard/HistoryPanel';
import ScanPanel from './dashboard/ScanPanel';

const DASHBOARD_TABS = ['scan', 'queue', 'history'] as const;
type DashboardTab = (typeof DASHBOARD_TABS)[number];

export default function StudentDashboardScreen() {
  const [tab, setTab] = useState<DashboardTab>('scan');
  const [pagerWidth, setPagerWidth] = useState(0);
  const [signOutError, setSignOutError] = useState('');
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);
  const pagerRef = useRef<ElementRef<typeof ScrollView>>(null);
  const student = useAuthStore(state => state.student);
  const accessToken = useAuthStore(state => state.accessToken);
  const signOut = useAuthStore(state => state.signOut);

  const selectTab = (nextTab: DashboardTab) => {
    setTab(nextTab);
    if (pagerWidth > 0) {
      pagerRef.current?.scrollTo({
        x: DASHBOARD_TABS.indexOf(nextTab) * pagerWidth,
        animated: true,
      });
    }
  };

  const handlePagerLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && nextWidth !== pagerWidth) {
      setPagerWidth(nextWidth);
      pagerRef.current?.scrollTo({
        x: DASHBOARD_TABS.indexOf(tab) * nextWidth,
        animated: false,
      });
    }
  };

  const handlePagerMomentumEnd = (
    event: NativeSyntheticEvent<NativeScrollEvent>,
  ) => {
    if (pagerWidth <= 0) {
      return;
    }
    const pageIndex = Math.max(
      0,
      Math.min(
        DASHBOARD_TABS.length - 1,
        Math.round(event.nativeEvent.contentOffset.x / pagerWidth),
      ),
    );
    setTab(DASHBOARD_TABS[pageIndex]);
  };

  const handleSignOut = useCallback(async () => {
    setSignOutError('');
    try {
      await signOut();
    } catch {
      setSignOutError(
        'Secure sign-out could not clear the saved session. Try again before leaving this device.',
      );
    }
  }, [signOut]);

  const handleSignInRequired = useCallback(() => {
    handleSignOut();
  }, [handleSignOut]);

  const handleRecorded = useCallback(() => {
    setHistoryRefreshKey(key => key + 1);
  }, []);

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <View style={styles.page}>
        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>STUDENT ATTENDANCE</Text>
            <Text style={styles.title} testID="dashboard-screen-title">
              {tab === 'scan'
                ? 'Scan QR'
                : tab === 'queue'
                ? 'Sync Queue'
                : 'Attendance History'}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => handleSignOut()}
            style={styles.signOutButton}
            testID="student-sign-out"
          >
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        </View>

        <ScrollView
          ref={pagerRef}
          contentContainerStyle={styles.pagerContent}
          decelerationRate="fast"
          directionalLockEnabled
          horizontal
          nestedScrollEnabled
          onLayout={handlePagerLayout}
          onMomentumScrollEnd={handlePagerMomentumEnd}
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          style={styles.pager}
          testID="dashboard-screen-pager"
        >
          {DASHBOARD_TABS.map(pageTab => (
            <View
              key={pageTab}
              style={[styles.pagerPage, { width: pagerWidth || undefined }]}
            >
              <DashboardPage
                accessToken={accessToken}
                historyRefreshKey={historyRefreshKey}
                isVisible={tab === pageTab}
                onRecorded={handleRecorded}
                onSignInRequired={handleSignInRequired}
                signOutError={signOutError}
                student={student}
                tab={pageTab}
              />
            </View>
          ))}
        </ScrollView>

        <View accessibilityRole="tablist" style={styles.bottomBar}>
          <NavigationButton
            active={tab === 'scan'}
            icon="qr-code-scanner"
            label="Scan QR"
            onPress={() => selectTab('scan')}
            testID="dashboard-tab-scan"
          />
          <NavigationButton
            active={tab === 'queue'}
            icon="sync"
            label="Sync Queue"
            onPress={() => selectTab('queue')}
            testID="dashboard-tab-queue"
          />
          <NavigationButton
            active={tab === 'history'}
            icon="history"
            label="History"
            onPress={() => selectTab('history')}
            testID="dashboard-tab-history"
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

function DashboardPage({
  accessToken,
  historyRefreshKey,
  isVisible,
  onRecorded,
  onSignInRequired,
  signOutError,
  student,
  tab,
}: {
  accessToken: string | null;
  historyRefreshKey: number;
  isVisible: boolean;
  onRecorded: () => void;
  onSignInRequired: () => void;
  signOutError: string;
  student: StudentProfile | null;
  tab: DashboardTab;
}) {
  return (
    <ScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}
      style={styles.pageScroll}
    >
      <View style={styles.profileCard}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {student?.fullname?.trim().charAt(0).toUpperCase() ?? 'S'}
          </Text>
        </View>
        <View style={styles.profileCopy}>
          <Text numberOfLines={1} style={styles.studentName}>
            {student?.fullname ?? 'Student'}
          </Text>
          <Text style={styles.profileMeta}>
            {student?.matricule_number ?? 'Matricule unavailable'}
          </Text>
          <Text numberOfLines={1} style={styles.profileMeta}>
            {student?.department_name ?? 'Department'} · Level{' '}
            {student?.level ?? '—'}
          </Text>
        </View>
      </View>

      {signOutError ? (
        <View accessibilityLiveRegion="polite" style={styles.errorBanner}>
          <Text style={styles.errorText}>{signOutError}</Text>
        </View>
      ) : null}

      {tab === 'scan' ? (
        <ScanPanel
          accessToken={accessToken}
          isVisible={isVisible}
          onRecorded={onRecorded}
          onSignInRequired={onSignInRequired}
          student={student}
        />
      ) : null}
      {tab === 'scan' ? (
        <DeviceEnrollmentPanel accessToken={accessToken} student={student} />
      ) : null}
      {tab === 'queue' ? <OfflineQueueNotice /> : null}
      {tab === 'history' ? (
        <HistoryPanel
          accessToken={accessToken}
          onSignInRequired={onSignInRequired}
          refreshKey={historyRefreshKey}
        />
      ) : null}
    </ScrollView>
  );
}

function DeviceEnrollmentPanel({
  accessToken,
  student,
}: {
  accessToken: string | null;
  student: StudentProfile | null;
}) {
  const [device, setDevice] = useState<BiometricDevice | null>(null);
  const [isLoading, setLoading] = useState(true);
  const [isSubmitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [statusError, setStatusError] = useState('');
  const [keyRepairError, setKeyRepairError] = useState('');

  const loadDevice = useCallback(async () => {
    if (!accessToken) {
      setStatusError('Sign in again to check device enrollment.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setStatusError('');
    setKeyRepairError('');
    try {
      const registeredDevice = await getMyBiometricDevice(accessToken);
      setDevice(registeredDevice);
      if (
        registeredDevice?.platform === 'ANDROID' &&
        Platform.OS === 'android' &&
        student
      ) {
        try {
          await activateRegisteredDeviceKey(
            student.matricule_number,
            registeredDevice.key_id,
          );
        } catch {
          setKeyRepairError(
            'The server has an active biometric device for this account, but this phone could not find its matching secure key. Contact your administrator to verify device recovery or re-enrollment.',
          );
        }
      }
    } catch (error) {
      setStatusError(
        error instanceof Error
          ? error.message
          : 'Device enrollment status could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  }, [accessToken, student]);

  useEffect(() => {
    void loadDevice();
  }, [loadDevice]);

  const handleEnrollment = async () => {
    if (!accessToken || !student) {
      setErrorMessage('Sign in again before registering this device.');
      return;
    }
    if (Platform.OS !== 'android' && Platform.OS !== 'ios') {
      setErrorMessage(
        'Device enrollment is available only on Android and iOS.',
      );
      return;
    }
    setErrorMessage('');
    setSubmitting(true);
    try {
      await registerDeviceForCurrentPlatform(
        accessToken,
        student.matricule_number,
      );
      const registeredDevice = await getMyBiometricDevice(accessToken);
      if (!registeredDevice) {
        throw new Error(
          'The server did not confirm the new device registration. Retry or contact support.',
        );
      }
      setDevice(registeredDevice);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Device enrollment failed. Try again.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.deviceEnrollmentCard}>
      <Text style={styles.infoTitle}>Biometric device</Text>
      {isLoading ? (
        <Text style={styles.infoBody}>Checking registered device…</Text>
      ) : statusError ? (
        <>
          <Text accessibilityLiveRegion="polite" style={styles.errorText}>
            {statusError}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => void loadDevice()}
            style={styles.deviceEnrollmentButton}
            testID="retry-device-status"
          >
            <Text style={styles.deviceEnrollmentButtonText}>Retry check</Text>
          </Pressable>
        </>
      ) : device ? (
        <Text style={styles.infoBody}>
          A biometric signing key is registered for this account.
        </Text>
      ) : (
        <>
          <Text style={styles.infoBody}>
            Register this phone to sign attendance with a fresh biometric
            confirmation. Device PIN, passcode, pattern, and password are not
            substitutes.
          </Text>
          {errorMessage ? (
            <Text accessibilityLiveRegion="polite" style={styles.errorText}>
              {errorMessage}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            disabled={isSubmitting}
            onPress={() => void handleEnrollment()}
            style={[
              styles.deviceEnrollmentButton,
              isSubmitting && styles.deviceEnrollmentButtonDisabled,
            ]}
            testID="register-existing-device"
          >
            <Text style={styles.deviceEnrollmentButtonText}>
              {isSubmitting ? 'Registering device…' : 'Register this device'}
            </Text>
          </Pressable>
        </>
      )}
      {keyRepairError ? (
        <Text accessibilityLiveRegion="polite" style={styles.errorText}>
          {keyRepairError}
        </Text>
      ) : null}
    </View>
  );
}

function OfflineQueueNotice() {
  return (
    <View style={styles.infoCard} testID="queue-empty">
      <Text style={styles.infoTitle}>No check-ins waiting</Text>
      <Text style={styles.infoBody}>
        Offline check-in is not available yet. If the attendance server cannot
        be reached when you scan, nothing is saved on this phone; scan again
        once you are connected.
      </Text>
    </View>
  );
}

function NavigationButton({
  active,
  icon,
  label,
  onPress,
  testID,
}: {
  active: boolean;
  icon: MaterialIconsIconName;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={`${label} tab`}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.navigationButton}
      testID={testID}
    >
      <View
        style={[styles.navigationIcon, active && styles.navigationIconActive]}
      >
        <MaterialIcons
          accessible={false}
          color={active ? colors.primaryText : colors.secondary}
          name={icon}
          size={22}
        />
      </View>
      <Text
        style={[styles.navigationLabel, active && styles.navigationLabelActive]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  page: {
    flex: 1,
  },
  header: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerCopy: {
    flex: 1,
    marginRight: 12,
  },
  eyebrow: {
    color: colors.secondary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  title: {
    color: colors.text,
    fontSize: 23,
    fontWeight: '600',
    marginTop: 3,
  },
  signOutButton: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: colors.field,
  },
  signOutText: {
    color: colors.primaryText,
    fontSize: 13,
    fontWeight: '600',
  },
  scrollContent: {
    flexGrow: 1,
    padding: 18,
    paddingBottom: 22,
  },
  pager: {
    flex: 1,
  },
  pagerContent: {
    flexGrow: 1,
  },
  pagerPage: {
    flex: 1,
  },
  pageScroll: {
    flex: 1,
  },
  profileCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderColor: colors.border,
    borderWidth: 1,
    padding: 15,
    marginBottom: 14,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
    marginRight: 12,
  },
  avatarText: {
    color: colors.primaryText,
    fontSize: 22,
    fontWeight: '700',
  },
  profileCopy: {
    flex: 1,
  },
  studentName: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '600',
  },
  profileMeta: {
    color: colors.secondary,
    fontSize: 12,
    marginTop: 3,
  },
  errorBanner: {
    backgroundColor: colors.dangerSoft,
    borderRadius: 14,
    padding: 13,
    marginBottom: 14,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    lineHeight: 19,
  },
  infoCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginTop: 14,
  },
  infoTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  infoBody: {
    color: colors.secondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  deviceEnrollmentCard: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    marginTop: 14,
  },
  deviceEnrollmentButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryText,
    borderRadius: 13,
    marginTop: 13,
  },
  deviceEnrollmentButtonDisabled: {
    opacity: 0.6,
  },
  deviceEnrollmentButtonText: {
    color: colors.surface,
    fontSize: 14,
    fontWeight: '600',
  },
  bottomBar: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingHorizontal: 9,
    paddingTop: 7,
  },
  navigationButton: {
    flex: 1,
    minHeight: 62,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navigationIcon: {
    minWidth: 60,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
  },
  navigationIconActive: {
    backgroundColor: colors.primarySoft,
  },
  navigationLabel: {
    color: colors.secondary,
    fontSize: 11,
    marginTop: 2,
  },
  navigationLabelActive: {
    color: colors.primaryText,
    fontWeight: '600',
  },
});
