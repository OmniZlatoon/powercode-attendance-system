import { useEffect } from 'react';
import { ActivityIndicator, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppText from './src/components/AppText';
import OnboardingScreen from './src/screens/OnboardingScreen';
import StudentDashboardScreen from './src/screens/StudentDashboardScreen';
import { useAuthStore } from './src/state/authStore';
import { colors } from './src/theme';

function AuthenticatedApp() {
  const status = useAuthStore(state => state.status);
  const student = useAuthStore(state => state.student);
  const restoreError = useAuthStore(state => state.restoreError);
  const restoreSession = useAuthStore(state => state.restoreSession);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  if (status === 'restoring') {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.primary} size="large" />
        <AppText style={styles.loadingText}>
          Checking your secure session…
        </AppText>
      </View>
    );
  }

  if (status === 'authenticated' && student) {
    return <StudentDashboardScreen />;
  }

  return (
    <OnboardingScreen
      onRetryRestore={() => restoreSession()}
      restoreError={restoreError}
    />
  );
}

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <AuthenticatedApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  loadingText: {
    color: colors.secondary,
    fontSize: 14,
    marginTop: 14,
  },
});

export default App;
