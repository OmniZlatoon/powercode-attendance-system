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
import AppText from '../components/AppText';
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
import { colors, typography } from '../theme';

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
  return (
    <View style={styles.fieldGroup}>
      <AppText style={styles.fieldLabel}>{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        keyboardType={keyboardType}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.icon}
        returnKeyType="next"
        secureTextEntry={secureTextEntry}
        style={styles.input}
        testID={testID}
        value={value}
      />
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
  const [tab, setTab] = useState<OnboardingTab>('signIn');
  const [slideDirection, setSlideDirection] = useState<-1 | 1>(1);
  const tabSlideProgress = useRef(new Animated.Value(1)).current;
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
  const matriculePrefill = useAuthStore(state => state.matriculePrefill);
  const setMatriculePrefill = useAuthStore(state => state.setMatriculePrefill);
  const signIn = useAuthStore(state => state.signIn);
  const signInWithBiometrics = useAuthStore(
    state => state.signInWithBiometrics,
  );
  const signInWithSession = useAuthStore(state => state.signInWithSession);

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
      duration: 220,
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
        setEnrollmentSession(await loginStudent(cleanEmail, registrationPassword));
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
    }
  };

  const selectedDepartment = departments.find(
    department => department.dept_id === selectedDepartmentId,
  );

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.keyboardAvoiding}
      >
        <ScrollView
          contentContainerStyle={styles.page}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.brand}>
            <View style={styles.brandMark}>
              <AppText style={styles.brandMarkText}>P</AppText>
            </View>
            <AppText style={styles.brandTitle}>Student Attendance</AppText>
            <AppText style={styles.brandSubtitle}>
              Landmark Metropolitan Institute, Buea
            </AppText>
          </View>

          {bindingStudent ? (
            <View style={styles.card}>
              <View style={styles.bindingBadge}>
                <AppText style={styles.bindingBadgeText}>
                  {Platform.OS === 'android'
                    ? 'ANDROID DEVICE ENROLLMENT'
                    : 'IOS DEVICE ENROLLMENT'}
                </AppText>
              </View>
              <AppText style={styles.cardTitle}>Device binding</AppText>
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
              {formError ? (
                <View style={styles.warningNotice}>
                  <AppText style={styles.noticeText}>{formError}</AppText>
                </View>
              ) : null}
              <View style={styles.notice}>
                <AppText style={styles.noticeText}>
                  Enrollment requires an internet connection and an enrolled
                  biometric. Device PIN, passcode, pattern, and password are
                  not accepted as biometric substitutes.
                </AppText>
              </View>
              {Platform.OS !== 'android' && Platform.OS !== 'ios' ? (
                <View style={styles.warningNotice}>
                  <AppText style={styles.noticeText}>
                    Device enrollment is available only on Android and iOS.
                  </AppText>
                </View>
              ) : null}
              <PrimaryButton
                disabled={
                  isSubmitting ||
                  (Platform.OS !== 'android' && Platform.OS !== 'ios') ||
                  !enrollmentSession
                }
                label={
                  isSubmitting
                    ? 'Registering device…'
                    : Platform.OS === 'android' || Platform.OS === 'ios'
                      ? enrollmentSession
                        ? 'Register this device'
                        : 'Sign in required'
                      : 'Device not supported'
                }
                onPress={() => handleDeviceRegistration()}
                testID="register-device"
              />
              <Pressable
                accessibilityRole="button"
                disabled={isSubmitting}
                onPress={returnToSignIn}
                style={styles.bindingBackButton}
                testID="return-to-sign-in"
              >
                <AppText style={styles.bindingBackButtonText}>
                  Return to sign in
                </AppText>
              </Pressable>
              <AppText style={styles.bindingFootnote}>
                Enrollment completes only after the server verifies the
                challenge-bound key proof and records this device. The server
                does not independently attest the phone hardware.
              </AppText>
            </View>
          ) : (
            <View style={styles.card}>
              <View
                accessibilityRole="tablist"
                style={styles.tabs}
                testID="onboarding-tabs"
              >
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
                <View style={styles.warningNotice}>
                  <AppText style={styles.noticeText}>{restoreError}</AppText>
                  <Pressable
                    accessibilityRole="button"
                    onPress={onRetryRestore}
                    style={styles.inlineAction}
                    testID="retry-session-restore"
                  >
                    <AppText style={styles.inlineActionText}>
                      Retry session check
                    </AppText>
                  </Pressable>
                </View>
              ) : null}

              {statusMessage ? (
                <View style={styles.successNotice}>
                  <AppText style={styles.successText}>{statusMessage}</AppText>
                </View>
              ) : null}
              {formError ? (
                <View
                  accessibilityLiveRegion="polite"
                  style={styles.errorNotice}
                >
                  <AppText style={styles.errorText}>{formError}</AppText>
                </View>
              ) : null}

              <Animated.View
                style={[
                  styles.formContent,
                  {
                    transform: [
                      {
                        translateX: tabSlideProgress.interpolate({
                          inputRange: [0, 1],
                          outputRange: [slideDirection * 24, 0],
                        }),
                      },
                    ],
                  },
                ]}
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
                      secureTextEntry
                      testID="student-sign-in-password"
                      value={signInPassword}
                    />
                    <PrimaryButton
                      disabled={isSubmitting}
                      label={isSubmitting ? 'Signing in…' : 'Sign In'}
                      onPress={() => handleSignIn()}
                      testID="student-sign-in-submit"
                    />
                    <Pressable
                      accessibilityLabel="Sign in with biometrics"
                      accessibilityRole="button"
                      disabled={isSubmitting || !identifier.trim()}
                      onPress={() => handleBiometricSignIn()}
                      style={[
                        styles.biometricSignInButton,
                        (isSubmitting || !identifier.trim()) &&
                          styles.buttonDisabled,
                      ]}
                      testID="student-biometric-sign-in"
                    >
                      <AppText style={styles.biometricSignInButtonText}>
                        {isSubmitting
                          ? 'Authenticating…'
                          : 'Sign in with biometrics'}
                      </AppText>
                    </Pressable>
                    <AppText style={styles.biometricSignInHelper}>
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
                      <Pressable
                        accessibilityLabel="Choose department"
                        accessibilityRole="button"
                        disabled={
                          departmentsLoading || departments.length === 0
                        }
                        onPress={() => setDepartmentModalVisible(true)}
                        style={styles.selectInput}
                        testID="department-picker"
                      >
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
                        <AppText style={styles.chevron}>⌄</AppText>
                      </Pressable>
                      {departmentError ? (
                        <View>
                          <AppText style={styles.helperError}>
                            {departmentError}
                          </AppText>
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => loadDepartments()}
                            style={styles.inlineAction}
                          >
                            <AppText style={styles.inlineActionText}>
                              Try again
                            </AppText>
                          </Pressable>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.fieldGroup}>
                      <AppText style={styles.fieldLabel}>
                        Academic Level
                      </AppText>
                      <View style={styles.levelPicker}>
                        {levels.map(option => (
                          <Pressable
                            accessibilityLabel={`Level ${option}`}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: option === level }}
                            key={option}
                            onPress={() => setLevel(option)}
                            style={[
                              styles.levelOption,
                              option === level && styles.levelOptionSelected,
                            ]}
                            testID={`level-${option}`}
                          >
                            <AppText
                              style={[
                                styles.levelText,
                                option === level && styles.levelTextSelected,
                              ]}
                            >
                              {option}
                            </AppText>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                    <Field
                      autoCapitalize="none"
                      autoComplete="password"
                      label="Password"
                      onChangeText={setRegistrationPassword}
                      secureTextEntry
                      testID="student-register-password"
                      value={registrationPassword}
                    />
                    <AppText style={styles.helperText}>
                      Use at least 12 characters. Your matricule is generated
                      securely after account creation.
                    </AppText>
                    <PrimaryButton
                      disabled={isSubmitting || departments.length === 0}
                      label={
                        isSubmitting
                          ? 'Creating account…'
                          : 'Continue to Device Binding'
                      }
                      onPress={() => handleRegister()}
                      testID="student-register-submit"
                    />
                  </View>
                )}
              </Animated.View>
            </View>
          )}

          <AppText style={styles.footer}>
            PowerCode Solutions · Privacy-Aware Attendance
          </AppText>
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
            <AppText style={styles.modalTitle}>Choose your department</AppText>
            <ScrollView style={styles.departmentList}>
              {departments.map(department => (
                <Pressable
                  accessibilityRole="button"
                  key={department.dept_id}
                  onPress={() => {
                    setSelectedDepartmentId(department.dept_id);
                    setDepartmentModalVisible(false);
                  }}
                  style={styles.departmentOption}
                  testID={`department-option-${department.dept_id}`}
                >
                  <AppText style={styles.departmentName}>
                    {department.dept_name}
                  </AppText>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable
              accessibilityRole="button"
              onPress={() => setDepartmentModalVisible(false)}
              style={styles.modalCancel}
            >
              <AppText style={styles.inlineActionText}>Cancel</AppText>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function PrimaryButton({
  label,
  onPress,
  disabled = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={[styles.primaryButton, disabled && styles.buttonDisabled]}
      testID={testID}
    >
      <AppText style={styles.primaryButtonText}>{label}</AppText>
    </Pressable>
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
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.tabButton, active && styles.tabButtonActive]}
      testID={testID}
    >
      <AppText style={[styles.tabText, active && styles.tabTextActive]}>
        {label}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboardAvoiding: {
    flex: 1,
  },
  page: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 20,
  },
  brand: {
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  brandMark: {
    width: 44,
    height: 44,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    marginBottom: 12,
  },
  brandMarkText: {
    color: colors.surface,
    fontSize: 28,
    fontWeight: '700',
  },
  brandTitle: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '600',
  },
  brandSubtitle: {
    marginTop: 5,
    color: colors.secondary,
    fontSize: 14,
  },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 8,
    padding: 20,
  },
  tabs: {
    minHeight: 48,
    flexDirection: 'row',
    borderRadius: 4,
    backgroundColor: colors.fieldMuted,
    borderColor: colors.border,
    borderWidth: 1,
    padding: 3,
    marginBottom: 20,
  },
  tabButton: {
    flex: 1,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 3,
    paddingHorizontal: 8,
  },
  tabButtonActive: {
    backgroundColor: colors.primarySoft,
  },
  tabText: {
    color: colors.secondary,
    fontSize: 15,
    fontWeight: '500',
  },
  tabTextActive: {
    color: colors.primaryText,
    fontWeight: '600',
  },
  fieldGroup: {
    marginBottom: 14,
  },
  formContent: {
    overflow: 'hidden',
  },
  fieldLabel: {
    color: colors.secondary,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    minHeight: 50,
    borderRadius: 1,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.field,
    color: colors.text,
    fontSize: 16,
    fontFamily: typography.fontFamily,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  selectInput: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 1,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.field,
    paddingHorizontal: 14,
  },
  selectText: {
    flex: 1,
    color: colors.text,
    fontSize: 16,
    marginRight: 10,
  },
  placeholderText: {
    color: colors.secondary,
  },
  chevron: {
    color: colors.secondary,
    fontSize: 24,
    lineHeight: 26,
  },
  levelPicker: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 4,
    backgroundColor: colors.fieldMuted,
    borderColor: colors.border,
    borderWidth: 1,
    padding: 3,
  },
  levelOption: {
    flex: 1,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 3,
  },
  levelOptionSelected: {
    backgroundColor: colors.primarySoft,
  },
  levelText: {
    color: colors.secondary,
    fontSize: 15,
    fontWeight: '500',
  },
  levelTextSelected: {
    color: colors.primary,
    fontWeight: '700',
  },
  primaryButton: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 4,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  primaryButtonText: {
    color: colors.surface,
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  biometricSignInButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderColor: colors.primary,
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  biometricSignInButtonText: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  biometricSignInHelper: {
    color: colors.secondary,
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    marginTop: 7,
  },
  buttonDisabled: {
    opacity: 0.55,
  },
  helperText: {
    color: colors.secondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: -7,
    marginBottom: 9,
  },
  helperError: {
    color: colors.danger,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  inlineAction: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingRight: 8,
  },
  inlineActionText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  warningNotice: {
    borderRadius: 6,
    backgroundColor: colors.warningSoft,
    padding: 13,
    marginBottom: 16,
  },
  notice: {
    borderRadius: 6,
    backgroundColor: colors.warningSoft,
    padding: 14,
    marginBottom: 16,
  },
  noticeText: {
    color: colors.warning,
    fontSize: 14,
    lineHeight: 20,
  },
  successNotice: {
    borderRadius: 6,
    backgroundColor: colors.successSoft,
    padding: 13,
    marginBottom: 16,
  },
  successText: {
    color: colors.success,
    fontSize: 14,
    lineHeight: 20,
  },
  errorNotice: {
    borderRadius: 6,
    backgroundColor: colors.dangerSoft,
    padding: 13,
    marginBottom: 16,
  },
  errorText: {
    color: colors.danger,
    fontSize: 14,
    lineHeight: 20,
  },
  cardTitle: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '600',
    marginTop: 8,
  },
  bodyText: {
    color: colors.secondary,
    fontSize: 15,
    lineHeight: 23,
    marginTop: 9,
  },
  bindingBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    borderRadius: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  bindingBadgeText: {
    color: colors.primaryText,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  profileSummary: {
    backgroundColor: colors.field,
    borderRadius: 6,
    padding: 15,
    marginTop: 18,
    marginBottom: 14,
  },
  matricule: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  summaryText: {
    color: colors.secondary,
    fontSize: 14,
    marginTop: 5,
  },
  bindingBackButton: {
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 4,
  },
  bindingBackButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  bindingFootnote: {
    color: colors.secondary,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 13,
  },
  footer: {
    color: colors.secondary,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 22,
    marginBottom: 4,
  },
  modalScrim: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.38)',
  },
  departmentModal: {
    maxHeight: '78%',
    backgroundColor: colors.surface,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    paddingTop: 22,
    paddingHorizontal: 20,
    paddingBottom: 28,
  },
  modalTitle: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 14,
  },
  departmentList: {
    flexGrow: 0,
  },
  departmentOption: {
    minHeight: 50,
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  departmentName: {
    color: colors.text,
    fontSize: 16,
  },
  modalCancel: {
    alignSelf: 'flex-end',
    paddingTop: 14,
    paddingHorizontal: 8,
  },
});
