import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar, StyleSheet, Text, View } from 'react-native';

function App() {
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      <View style={styles.page}>
        <Text style={styles.eyebrow}>POWERCODE ATTENDANCE</Text>
        <Text style={styles.title}>Student app</Text>
        <Text style={styles.description}>
          The React Native environment is ready. Attendance features will be
          added against the agreed API and native biometric module.
        </Text>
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
    color: '#111111',
    fontSize: 32,
    fontWeight: '700',
  },
  description: {
    marginTop: 12,
    color: '#555555',
    fontSize: 16,
    lineHeight: 24,
  },
});

export default App;
