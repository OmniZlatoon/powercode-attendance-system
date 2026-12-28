import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import AppText from '../components/AppText';
import BrandMark from '../components/BrandMark';
import Button from '../components/Button';
import FadeIn from '../components/FadeIn';
import PressableScale from '../components/PressableScale';
import Spinner from '../components/Spinner';
import { makeStyles, useTheme } from '../design/theme-store';
import { fontFamily, radius, spacing, type } from '../design/tokens';
import {
  ApiClientError,
  getDepartments,
  loginStudent,
  registerStudent,
  type Department,
  type StudentLevel,
  type StudentProfile,
  type StudentSession,
} from '../services/api';
import { registerDeviceForCurrentPlatform } from '../services/device-enrollment';
import { useAuthStore } from '../state/authStore';

const levels: StudentLevel[] = [200, 300, 400, 600];

type OnboardingTab = 'signIn' | 'register';

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address';
  autoCapitalize?: 'none' | 'sentences' | 'words';
  autoComplete?: 'email' | 'name' | 'password' | 'username' | 'off';
  testID: string;
};

/** A borderless, filled text field; the fill deepens while focused. */
function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  keyboardType = 'default',
  autoCapitalize = 'sentences',
  autoComplete = 'off',
  testID,
}: FieldProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  return (
    <View style={styles.fieldGroup}>
      <AppText
        style={[styles.fieldLabel, focused && { color: colors.primary }]}
      >
        {label}
      </AppText>
      <View style={[styles.inputShell, focused && styles.inputShellFocused]}>
        <TextInput
          accessibilityLabel={label}
          autoCapitalize={autoCapitalize}
          autoComplete={autoComplete}
          keyboardType={keyboardType}
          onBlur={() => setFocused(false)}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          returnKeyType="next"
          secureTextEntry={secureTextEntry && !revealed}
          selectionColor={colors.primary}
          style={styles.input}
          testID={testID}
          value={value}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            accessibilityRole="button"
            hitSlop={10}
            onPress={() => setRevealed(current => !current)}
          >
            <MaterialIcons
              accessible={false}
              color={colors.textMuted}
              name={revealed ? 'visibility-off' : 'visibility'}
              size={20}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiClientError || error instanceof Error
    ? error.message
    : fallback;
}

export default function OnboardingScreen({
  restoreError,
  onRetryRestore,
}: {
  restoreError: string | null;
  onRetryRestore: () => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [tab, setTab] = useState<OnboardingTab>('signIn');
  const [slideDirection, setSlideDirection] = useState<-1 | 1>(1);
  const tabSlideProgress = useRef(new Animated.Value(1)).current;
  const tabIndicator = useRef(new Animated.Value(0)).current;
  const [segmentWidth, setSegmentWidth] = useState(0);
  const [bindingStudent, setBindingStudent] = useState<StudentProfile | null>(
    null,
  );
  const [enrollmentSession, setEnrollmentSession] =
    useState<StudentSession | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [departmentsLoading, setDepartmentsLoading] = useState(true);
  const [departmentError, setDepartmentError] = useState('');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState('');
  const [isDepartmentModalVisible, setDepartmentModalVisible] = useState(false);
  const [fullname, setFullname] = useState('');
  const [email, setEmail] = useState('');
  const [registrationPassword, setRegistrationPassword] = useState('');
  const [level, setLevel] = useState<StudentLevel | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [signInPassword, setSignInPassword] = useState('');
  const [formError, setFormError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [isSubmitting, setSubmitting] = useState(false);
  const [pendingAction, setPendingAction] = useState<
    'password' | 'biometric' | null
  >(null);
  const matriculePrefill = useAuthStore(state => state.matriculePrefill);
  const setMatriculePrefill = useAuthStore(state => state.setMatriculePrefill);
  const signIn = useAuthStore(state => state.signIn);
  const signInWithBiometrics = useAuthStore(
    state => state.signInWithBiometrics,
  );
  const signInWithSession = useAuthStore(state => state.signInWithSession);

  useEffect(() => {
    Animated.timing(tabIndicator, {
      toValue: tab === 'signIn' ? 0 : 1,
      duration: 260,
      easing: Easing.bezier(0.2, 0, 0, 1),
      useNativeDriver: true,
    }).start();
  }, [tab, tabIndicator]);

  const loadDepartments = useCallback(async () => {
    setDepartmentsLoading(true);
    setDepartmentError('');
    try {
      setDepartments(await getDepartments());
    } catch (error) {
      setDepartmentError(
        errorMessage(error, 'Departments could not be loaded. Try again.'),
      );
    } finally {
      setDepartmentsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDepartments();
  }, [loadDepartments]);

  const changeTab = (nextTab: OnboardingTab) => {
    setFormError('');
    setStatusMessage('');
    if (nextTab === 'signIn' && matriculePrefill) {
      setIdentifier(matriculePrefill);
    }
    if (nextTab === tab) {
      return;
    }

    setSlideDirection(nextTab === 'register' ? 1 : -1);
    tabSlideProgress.setValue(0);
    setTab(nextTab);
    Animated.timing(tabSlideProgress, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  };

  const handleSignIn = async () => {
    setFormError('');
    setStatusMessage('');
    const trimmedIdentifier = identifier.trim();
    if (!trimmedIdentifier || !signInPassword) {
      setFormError(
        'Enter your matricule number or university email and password.',
      );
      return;
    }
    setSubmitting(true);
    try {
      setPendingAction('password');
      await signIn(trimmedIdentifier, signInPassword);
      setSignInPassword('');
    } catch (error) {
      setFormError(
        errorMessage(
          error,
          'Sign in failed. Check your details and try again.',
        ),
      );
    } finally {
      setSubmitting(false);
      setPendingAction(null);
    }
  };

  const handleBiometricSignIn = async () => {
    setFormError('');
    setStatusMessage('');
    const trimmedIdentifier = identifier.trim();
    if (!/^LMUI-\d{2}-\d{4}$/i.test(trimmedIdentifier)) {
      setFormError('Enter your matricule number to use biometric sign-in.');
      return;
    }
    setSubmitting(true);
    try {
      setPendingAction('biometric');
      await signInWithBiometrics(trimmedIdentifier);
      setSignInPassword('');
    } catch (error) {
      setFormError(
        errorMessage(
          error,
          'Biometric sign-in failed. Use your password or try again.',
        ),
      );
    } finally {
      setSubmitting(false);
      setPendingAction(null);
    }
  };

  const handleRegister = async () => {
    setFormError('');
    setStatusMessage('');
    const cleanName = fullname.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName || cleanName.length > 150) {
      setFormError('Enter your full name (150 characters or fewer).');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setFormError('Enter a valid university email address.');
      return;
    }
    if (registrationPassword.length < 12) {
      setFormError('Use a password with at least 12 characters.');
      return;
    }
    if (!selectedDepartmentId) {
      setFormError('Choose your department to continue.');
      return;
    }
    if (level === null) {
      setFormError('Choose your academic level to continue.');
      return;
    }

    setSubmitting(true);
    try {
      const student = await registerStudent({
        fullname: cleanName,
        email: cleanEmail,
        password: registrationPassword,
        department_id: selectedDepartmentId,
        level,
      });
      setFullname('');
      setEmail('');
      setRegistrationPassword('');
      setBindingStudent(student);
      setFormError('');
      try {
        setEnrollmentSession(
          await loginStudent(cleanEmail, registrationPassword),
        );
      } catch (error) {
        setFormError(
          errorMessage(
            error,
            'Account created, but sign in failed. Sign in before registering this device.',
          ),
        );
      }
    } catch (error) {
      setFormError(
        errorMessage(error, 'Account creation failed. Please try again.'),
      );
    } finally {
      setSubmitting(false);
      setPendingAction(null);
    }
  };

  const returnToSignIn = () => {
    if (!bindingStudent) return;
    setIdentifier(bindingStudent.matricule_number);
    setEnrollmentSession(null);
    setRegistrationPassword('');
    setSignInPassword('');
    setMatriculePrefill(bindingStudent.matricule_number);
    setBindingStudent(null);
    changeTab('signIn');
    setStatusMessage(
      `Account created. Device enrollment was not completed. Sign in with ${bindingStudent.matricule_number}.`,
    );
  };

  const handleDeviceRegistration = async () => {
    if (!bindingStudent || !enrollmentSession) {
      setFormError('Sign in before registering this device.');
      return;
    }

    setFormError('');
    setSubmitting(true);
    try {
      await registerDeviceForCurrentPlatform(
        enrollmentSession.access_token,
        enrollmentSession.student.matricule_number,
      );
      await signInWithSession(enrollmentSession);
      setEnrollmentSession(null);
      setBindingStudent(null);
    } catch (error) {
      setFormError(
        errorMessage(
          error,
          'Device enrollment failed. Your account was created; retry enrollment or sign in.',
        ),
      );
    } finally {
      setSubmitting(false);
      setPendingAction(null);
    }
  };

  const selectedDepartment = departments.find(
    department => department.dept_id === selectedDepartmentId,
  );

  const indicatorShift = tabIndicator.interpolate({
    inputRange: [0, 1],
    outputRange: [0, segmentWidth],
  });

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoiding}
      >
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.column}>
            <FadeIn style={styles.brand}>
              <BrandMark size={64} />
              <AppText style={styles.brandTitle}>
                {bindingStudent
                  ? 'Secure this phone'
                  : tab === 'signIn'
                  ? 'Welcome back'
                  : 'Create your account'}
              </AppText>
              <AppText style={styles.brandSubtitle}>
                PowerCode Attendance · Landmark Metropolitan Institute, Buea
              </AppText>
            </FadeIn>

            {bindingStudent ? (
              <FadeIn delay={60}>
                <View style={styles.bindingBadge}>
                  <MaterialIcons
                    accessible={false}
                    color={colors.onPrimaryContainer}
                    name="fingerprint"
                    size={16}
                  />
                  <AppText style={styles.bindingBadgeText}>
                    {Platform.OS === 'android'
                      ? 'ANDROID DEVICE ENROLLMENT'
                      : 'IOS DEVICE ENROLLMENT'}
                  </AppText>
                </View>
                <AppText style={styles.sectionTitle}>Device binding</AppText>
                <AppText style={styles.bodyText}>
                  {Platform.OS === 'android'
                    ? 'Your account is ready. Register this device with a secure signing key. Confirm your fingerprint or other supported strong biometric when prompted; the server verifies proof that this key belongs to your account.'
                    : 'Your account is ready. Register this device with a Secure Enclave signing key. Confirm your biometric when prompted; the server verifies proof that this key belongs to your account.'}
                </AppText>
                <View style={styles.profileSummary}>
                  <AppText style={styles.matricule}>
                    {bindingStudent.matricule_number}
                  </AppText>
                  <AppText style={styles.summaryText}>
                    {bindingStudent.department_name} · Level{' '}
                    {bindingStudent.level}
                  </AppText>
                </View>
                {formError ? <Notice tone="warning" text={formError} /> : null}
                <Notice
                  tone="info"
                  text="Enrollment requires an internet connection and an enrolled biometric. Device PIN, passcode, pattern, and password are not accepted as biometric substitutes."
                />
                {Platform.OS !== 'android' && Platform.OS !== 'ios' ? (
                  <Notice
                    tone="warning"
                    text="Device enrollment is available only on Android and iOS."
                  />
                ) : null}
                <Button
                  disabled={
                    (Platform.OS !== 'android' && Platform.OS !== 'ios') ||
                    !enrollmentSession
                  }
                  icon="fingerprint"
                  label={
                    isSubmitting
                      ? 'Registering device…'
                      : Platform.OS === 'android' || Platform.OS === 'ios'
                      ? enrollmentSession
                        ? 'Register this device'
                        : 'Sign in required'
                      : 'Device not supported'
                  }
                  loading={isSubmitting}
                  onPress={() => handleDeviceRegistration()}
                  style={{ marginTop: spacing.lg }}
                  testID="register-device"
                />
                <Button
                  disabled={isSubmitting}
                  label="Return to sign in"
                  onPress={returnToSignIn}
                  style={{ marginTop: spacing.sm }}
                  testID="return-to-sign-in"
                  variant="text"
                />
                <AppText style={styles.footnote}>
                  Enrollment completes only after the server verifies the
                  challenge-bound key proof and records this device. The server
                  does not independently attest the phone hardware.
                </AppText>
              </FadeIn>
            ) : (
              <FadeIn delay={60}>
                <View
                  accessibilityRole="tablist"
                  onLayout={event =>
                    setSegmentWidth((event.nativeEvent.layout.width - 8) / 2)
                  }
                  style={styles.tabs}
                  testID="onboarding-tabs"
                >
                  <Animated.View
                    style={[
                      styles.tabIndicator,
                      {
                        width: segmentWidth,
                        transform: [{ translateX: indicatorShift }],
                      },
                    ]}
                  />
                  <TabButton
                    active={tab === 'signIn'}
                    label="Sign In"
                    onPress={() => changeTab('signIn')}
                    testID="tab-sign-in"
                  />
                  <TabButton
                    active={tab === 'register'}
                    label="Create Account"
                    onPress={() => changeTab('register')}
                    testID="tab-create-account"
                  />
                </View>

                {restoreError ? (
                  <View style={styles.noticeWrap}>
                    <Notice tone="warning" text={restoreError} />
                    <Button
                      label="Retry session check"
                      onPress={onRetryRestore}
                      size="md"
                      testID="retry-session-restore"
                      variant="text"
                    />
                  </View>
                ) : null}
                {statusMessage ? (
                  <Notice tone="success" text={statusMessage} />
                ) : null}
                {formError ? (
                  <Notice live tone="danger" text={formError} />
                ) : null}

                <Animated.View
                  style={{
                    opacity: tabSlideProgress,
                    transform: [
                      {
                        translateX: tabSlideProgress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [slideDirection * 24, 0],
                        }),
                      },
                    ],
                  }}
                >
                  {tab === 'signIn' ? (
                    <View>
                      <Field
                        autoCapitalize="none"
                        autoComplete="username"
                        label="Matricule Number or University Email"
                        onChangeText={setIdentifier}
                        placeholder="LMUI-26-0001"
                        testID="student-identifier"
                        value={identifier}
                      />
                      <Field
                        autoCapitalize="none"
                        autoComplete="password"
                        label="Password"
                        onChangeText={setSignInPassword}
                        placeholder="Your password"
                        secureTextEntry
                        testID="student-sign-in-password"
                        value={signInPassword}
                      />
                      <Button
                        disabled={isSubmitting && pendingAction !== 'password'}
                        label={
                          pendingAction === 'password'
                            ? 'Signing in…'
                            : 'Sign In'
                        }
                        loading={pendingAction === 'password'}
                        onPress={() => handleSignIn()}
                        style={{ marginTop: spacing.sm }}
                        testID="student-sign-in-submit"
                      />
                      <View style={styles.divider}>
                        <View style={styles.dividerLine} />
                        <AppText style={styles.dividerText}>or</AppText>
                        <View style={styles.dividerLine} />
                      </View>
                      <Button
                        accessibilityLabel="Sign in with biometrics"
                        disabled={
                          (isSubmitting && pendingAction !== 'biometric') ||
                          !identifier.trim()
                        }
                        icon="fingerprint"
                        label={
                          pendingAction === 'biometric'
                            ? 'Authenticating…'
                            : 'Sign in with biometrics'
                        }
                        loading={pendingAction === 'biometric'}
                        onPress={() => handleBiometricSignIn()}
                        testID="student-biometric-sign-in"
                        variant="tonal"
                      />
                      <AppText style={styles.helperCenter}>
                        Use the matricule number and device enrolled to your
                        account. Password sign-in remains available.
                      </AppText>
                    </View>
                  ) : (
                    <View>
                      <Field
                        autoComplete="name"
                        label="Full Name"
                        onChangeText={setFullname}
                        placeholder="Your full name"
                        testID="student-fullname"
                        value={fullname}
                      />
                      <Field
                        autoCapitalize="none"
                        autoComplete="email"
                        keyboardType="email-address"
                        label="University Email"
                        onChangeText={setEmail}
                        placeholder="name@lmui.edu.cm"
                        testID="student-email"
                        value={email}
                      />
                      <View style={styles.fieldGroup}>
                        <AppText style={styles.fieldLabel}>Department</AppText>
                        <PressableScale
                          accessibilityLabel="Choose department"
                          accessibilityRole="button"
                          disabled={
                            departmentsLoading || departments.length === 0
                          }
                          onPress={() => setDepartmentModalVisible(true)}
                          scaleTo={0.98}
                          testID="department-picker"
                        >
                          <View style={styles.inputShell}>
                            {departmentsLoading ? (
                              <Spinner size={16} thickness={2} />
                            ) : null}
                            <AppText
                              numberOfLines={1}
                              style={[
                                styles.selectText,
                                !selectedDepartment && styles.placeholderText,
                              ]}
                            >
                              {departmentsLoading
                                ? 'Loading departments…'
                                : selectedDepartment?.dept_name ??
                                  'Choose your department'}
                            </AppText>
                            <MaterialIcons
                              accessible={false}
                              color={colors.textMuted}
                              name="expand-more"
                              size={22}
                            />
                          </View>
                        </PressableScale>
                        {departmentError ? (
                          <View>
                            <AppText style={styles.helperError}>
                              {departmentError}
                            </AppText>
                            <Button
                              label="Try again"
                              onPress={() => loadDepartments()}
                              size="md"
                              variant="text"
                            />
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.fieldGroup}>
                        <AppText style={styles.fieldLabel}>
                          Academic Level
                        </AppText>
                        <View style={styles.levelPicker}>
                          {levels.map(option => (
                            <PressableScale
                              accessibilityLabel={`Level ${option}`}
                              accessibilityRole="radio"
                              accessibilityState={{
                                selected: option === level,
                              }}
                              key={option}
                              onPress={() => setLevel(option)}
                              scaleTo={0.94}
                              style={styles.levelOptionWrap}
                              testID={`level-${option}`}
                            >
                              <View
                                style={[
                                  styles.levelOption,
                                  option === level &&
                                    styles.levelOptionSelected,
                                ]}
                              >
                                <AppText
                                  style={[
                                    styles.levelText,
                                    option === level &&
                                      styles.levelTextSelected,
                                  ]}
                                >
                                  {option}
                                </AppText>
                              </View>
                            </PressableScale>
                          ))}
                        </View>
                      </View>
                      <Field
                        autoCapitalize="none"
                        autoComplete="password"
                        label="Password"
                        onChangeText={setRegistrationPassword}
                        placeholder="At least 12 characters"
                        secureTextEntry
                        testID="student-register-password"
                        value={registrationPassword}
                      />
                      <AppText style={styles.helperText}>
                        Use at least 12 characters. Your matricule is generated
                        securely after account creation.
                      </AppText>
                      <Button
                        disabled={departments.length === 0}
                        icon={isSubmitting ? undefined : 'arrow-forward'}
                        label={
                          isSubmitting
                            ? 'Creating account…'
                            : 'Continue to Device Binding'
                        }
                        loading={isSubmitting}
                        onPress={() => handleRegister()}
                        testID="student-register-submit"
                      />
                    </View>
                  )}
                </Animated.View>
              </FadeIn>
            )}

            <AppText style={styles.footer}>
              PowerCode Solutions · Privacy-Aware Attendance
            </AppText>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        animationType="slide"
        onRequestClose={() => setDepartmentModalVisible(false)}
        transparent
        visible={isDepartmentModalVisible}
      >
        <View style={styles.modalScrim}>
          <View style={styles.departmentModal}>
            <View style={styles.sheetHandle} />
            <AppText style={styles.modalTitle}>Choose your department</AppText>
            <ScrollView style={styles.departmentList}>
              {departments.map(department => {
                const selected = department.dept_id === selectedDepartmentId;
                return (
                  <Pressable
                    accessibilityRole="button"
                    key={department.dept_id}
                    onPress={() => {
                      setSelectedDepartmentId(department.dept_id);
                      setDepartmentModalVisible(false);
                    }}
                    style={[
                      styles.departmentOption,
                      selected && styles.departmentOptionSelected,
                    ]}
                    testID={`department-option-${department.dept_id}`}
                  >
                    <AppText style={styles.departmentName}>
                      {department.dept_name}
                    </AppText>
                    {selected ? (
                      <MaterialIcons
                        accessible={false}
                        color={colors.primary}
                        name="check"
                        size={20}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
            <Button
              label="Cancel"
              onPress={() => setDepartmentModalVisible(false)}
              size="md"
              variant="text"
            />
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function Notice({
  tone,
  text,
  live = false,
}: {
  tone: 'info' | 'success' | 'warning' | 'danger';
  text: string;
  live?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const palette = {
    info: {
      fg: colors.onPrimaryContainer,
      bg: colors.primaryContainer,
      icon: 'info' as const,
    },
    success: {
      fg: colors.success,
      bg: colors.successContainer,
      icon: 'check-circle' as const,
    },
    warning: {
      fg: colors.warning,
      bg: colors.warningContainer,
      icon: 'warning-amber' as const,
    },
    danger: {
      fg: colors.danger,
      bg: colors.dangerContainer,
      icon: 'error-outline' as const,
    },
  }[tone];
  return (
    <View
      accessibilityLiveRegion={live ? 'polite' : undefined}
      style={[styles.notice, { backgroundColor: palette.bg }]}
    >
      <MaterialIcons
        accessible={false}
        color={palette.fg}
        name={palette.icon}
        size={18}
      />
      <AppText style={[styles.noticeText, { color: palette.fg }]}>
        {text}
      </AppText>
    </View>
  );
}

function TabButton({
  label,
  active,
  onPress,
  testID,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
  testID: string;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.tabButton}
      testID={testID}
    >
      <AppText style={[styles.tabText, active && styles.tabTextActive]}>
        {label}
      </AppText>
    </Pressable>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboardAvoiding: {
    flex: 1,
  },
  page: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xxxl,
  },
  column: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  brand: {
    alignItems: 'center',
    marginBottom: spacing.xxxl,
  },
  brandTitle: {
    ...type.headline,
    color: colors.text,
    marginTop: spacing.xl,
    textAlign: 'center',
  },
  brandSubtitle: {
    ...type.bodySmall,
    color: colors.textSecondary,
    marginTop: spacing.xs,
    textAlign: 'center',
  },
  tabs: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceMuted,
    padding: 4,
    marginBottom: spacing.xxl,
  },
  tabIndicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    // No elevation: on Android it would draw the pill over the tab labels.
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.outline,
  },
  tabButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabText: {
    ...type.label,
    fontSize: 14,
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.text,
  },
  noticeWrap: {
    marginBottom: spacing.sm,
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  noticeText: {
    ...type.bodySmall,
    flex: 1,
  },
  fieldGroup: {
    marginBottom: spacing.lg,
  },
  fieldLabel: {
    ...type.caption,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
    marginLeft: spacing.xs,
  },
  inputShell: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMuted,
    paddingHorizontal: spacing.lg,
  },
  inputShellFocused: {
    backgroundColor: colors.primaryContainer,
  },
  input: {
    flex: 1,
    color: colors.text,
    fontFamily,
    fontSize: 16,
    paddingVertical: 14,
  },
  selectText: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
  },
  placeholderText: {
    color: colors.textMuted,
  },
  helperError: {
    ...type.caption,
    color: colors.danger,
    marginTop: spacing.sm,
  },
  helperText: {
    ...type.caption,
    color: colors.textMuted,
    marginTop: -spacing.sm,
    marginBottom: spacing.xl,
    marginLeft: spacing.xs,
  },
  helperCenter: {
    ...type.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.md,
  },
  levelPicker: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  levelOptionWrap: {
    flex: 1,
  },
  levelOption: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  levelOptionSelected: {
    backgroundColor: colors.primary,
  },
  levelText: {
    ...type.label,
    fontSize: 15,
    color: colors.textSecondary,
  },
  levelTextSelected: {
    color: colors.onPrimary,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginVertical: spacing.xl,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.outline,
  },
  dividerText: {
    ...type.caption,
    color: colors.textMuted,
  },
  bindingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  bindingBadgeText: {
    ...type.overline,
    fontSize: 10,
    color: colors.onPrimaryContainer,
  },
  sectionTitle: {
    ...type.title,
    color: colors.text,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  bodyText: {
    ...type.bodySmall,
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: spacing.sm,
  },
  profileSummary: {
    alignItems: 'center',
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceMuted,
    padding: spacing.lg,
    marginVertical: spacing.xl,
  },
  matricule: {
    ...type.title,
    color: colors.text,
    letterSpacing: 1,
  },
  summaryText: {
    ...type.caption,
    color: colors.textSecondary,
    marginTop: 4,
  },
  footnote: {
    ...type.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.lg,
  },
  footer: {
    ...type.caption,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: spacing.xxxl,
  },
  modalScrim: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: colors.scrim,
  },
  departmentModal: {
    maxHeight: '75%',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xxl,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.outline,
    marginBottom: spacing.lg,
  },
  modalTitle: {
    ...type.titleSmall,
    color: colors.text,
    marginBottom: spacing.md,
  },
  departmentList: {
    marginBottom: spacing.sm,
  },
  departmentOption: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  departmentOptionSelected: {
    backgroundColor: colors.primaryContainer,
  },
  departmentName: {
    ...type.body,
    color: colors.text,
    flex: 1,
  },
}));
