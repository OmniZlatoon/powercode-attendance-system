import { useEffect } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AppText from './src/components/AppText';
import BrandMark from './src/components/BrandMark';
import Spinner from './src/components/Spinner';
import { useTheme } from './src/design/theme-store';
import OnboardingScreen from './src/screens/OnboardingScreen';
import StudentDashboardScreen from './src/screens/StudentDashboardScreen';
import { useAuthStore } from './src/state/authStore';

function AuthenticatedApp() {
  const { colors } = useTheme();
  const status = useAuthStore(state => state.status);
  const student = useAuthStore(state => state.student);
  const restoreError = useAuthStore(state => state.restoreError);
  const restoreSession = useAuthStore(state => state.restoreSession);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  if (status === 'restoring') {
    return (
      <View style={[styles.loading, { backgroundColor: colors.background }]}>
        <BrandMark size={56} />
        <Spinner size={28} style={styles.spinner} />
        <AppText style={[styles.loadingText, { color: colors.textSecondary }]}>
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
  const theme = useTheme();
  return (
    <SafeAreaProvider>
      <StatusBar barStyle={theme.dark ? 'light-content' : 'dark-content'} />
      <AuthenticatedApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  spinner: {
    marginTop: 28,
  },
  loadingText: {
    fontSize: 14,
    marginTop: 14,
  },
});

export default App;
