import { useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import {
  BiometricDeviceError,
  registerDevice,
} from './src/native/biometricAttendance';

function App() {
  const [keyStatus, setKeyStatus] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);

  const validateLocalDeviceKey = async () => {
    setIsRegistering(true);
    setKeyStatus('');
    try {
      const registration = await registerDevice();
      setKeyStatus(
        `Local ${registration.securityLevel} device key verified. Server registration is not included.`,
      );
    } catch (error) {
      setKeyStatus(
        error instanceof BiometricDeviceError
          ? error.message
          : 'The biometric device-key check failed. Try again.',
      );
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <View style={styles.page}>
        <Text style={styles.eyebrow}>POWERCODE ATTENDANCE</Text>
        <Text style={styles.title}>Vision</Text>
        <Text style={styles.description}>
          The React Native environment is ready. Attendance features will be
          added against the agreed API and native biometric module.
        </Text>
        {__DEV__ ? (
          <>
            <Pressable
              accessibilityRole="button"
              disabled={isRegistering}
              onPress={validateLocalDeviceKey}
              style={[styles.button, isRegistering && styles.buttonDisabled]}>
              <Text style={styles.buttonText}>
                {isRegistering ? 'Checking device key...' : 'Check local biometric key'}
              </Text>
            </Pressable>
            {keyStatus ? (
              <Text accessibilityLiveRegion="polite" style={styles.keyStatus}>
                {keyStatus}
              </Text>
            ) : null}
          </>
        ) : null}
      </View>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 28,
    backgroundColor: '#ffffff',
  },
  eyebrow: {
    color: '#555555',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1.4,
  },
  title: {
    marginTop: 12,
    color: '#971515',
    fontSize: 32,
    marginLeft: 120,
    fontWeight: '700',
  },
  description: {
    marginTop: 12,
    color: '#555555',
    fontSize: 16,
    lineHeight: 24,
  },
  button: {
    marginTop: 24,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#971515',
    paddingHorizontal: 16,
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '700',
  },
  keyStatus: {
    marginTop: 12,
    color: '#333333',
    fontSize: 14,
    lineHeight: 20,
  },
});

export default App;
