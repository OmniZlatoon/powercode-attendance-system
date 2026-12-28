import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import Geolocation, { type GeoError } from 'react-native-geolocation-service';
import NetInfo, { type NetInfoState } from '@react-native-community/netinfo';
import Text from '../components/AppText';
import Spinner from '../components/Spinner';
import {
  configureNetInfo,
  ensureLocationServicesOn,
  normalizeBssid,
  normalizeSsid,
  openLocationSettings,
  requestLocationPermission,
} from '../services/presence-capture';
import {
  addSample,
  describeProvider,
  formatCoordinate,
  formatSurveyReport,
  MAX_STABLE_SPREAD_M,
  MIN_STABLE_SAMPLES,
  networkCidr,
  summarizeSamples,
  type SurveySample,
} from '../services/hall-survey';
import { makeStyles, useTheme } from '../design/theme-store';
import { monoFamily, radius } from '../design/tokens';

type Status =
  | 'starting'
  | 'watching'
  | 'denied'
  | 'services_off'
  | 'unavailable';

type WifiReading = {
  connected: boolean;
  ssid: string | null;
  bssid: string | null;
  cidr: string | null;
};

const NO_WIFI: WifiReading = {
  connected: false,
  ssid: null,
  bssid: null,
  cidr: null,
};

function readWifi(state: NetInfoState): WifiReading {
  if (state.type !== 'wifi' || state.isConnected !== true) return NO_WIFI;
  const details = state.details;
  return {
    connected: true,
    ssid: normalizeSsid(details?.ssid),
    bssid: normalizeBssid(details?.bssid),
    cidr: networkCidr(details?.ipAddress, details?.subnet),
  };
}

/**
 * TEST ACCOUNT TOOL: measures a lecture hall's centre point the way
 * students' phones will see it, and shows the Wi-Fi details an admin needs
 * for the campus network table. Nothing is sent to the server.
 */
export default function HallSurveyScreen({ onBack }: { onBack: () => void }) {
  const theme = useTheme();
  const styles = useStyles();
  const [status, setStatus] = useState<Status>('starting');
  const [samples, setSamples] = useState<SurveySample[]>([]);
  const [latest, setLatest] = useState<SurveySample | null>(null);
  const [notice, setNotice] = useState('');
  const [wifi, setWifi] = useState<WifiReading>(NO_WIFI);
  const watchId = useRef<number | null>(null);
  const mounted = useRef(true);

  const stopWatching = useCallback(() => {
    if (watchId.current !== null) {
      Geolocation.clearWatch(watchId.current);
      watchId.current = null;
    }
  }, []);

  const start = useCallback(async () => {
    stopWatching();
    setStatus('starting');
    setNotice('');
    const permission = await requestLocationPermission();
    if (!mounted.current) return;
    if (permission !== 'granted') {
      setStatus(
        permission === 'denied'
          ? 'denied'
          : permission === 'services_off'
          ? 'services_off'
          : 'unavailable',
      );
      return;
    }
    const services = await ensureLocationServicesOn();
    if (!mounted.current) return;
    if (services === 'off') {
      setStatus('services_off');
      return;
    }
    watchId.current = Geolocation.watchPosition(
      position => {
        const { latitude, longitude, accuracy } = position.coords;
        const sample: SurveySample = {
          latitude,
          longitude,
          accuracyM:
            Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
          provider: position.provider ?? null,
          mocked: position.mocked === true,
          timestamp: position.timestamp,
        };
        setLatest(sample);
        setSamples(current => addSample(current, sample));
        setNotice('');
      },
      (error: GeoError) => {
        if (error.code === 1) {
          stopWatching();
          setStatus('denied');
        } else if (error.code === 2 || error.code === 5) {
          stopWatching();
          setStatus('services_off');
        } else {
          setNotice('Waiting for the phone to report a location…');
        }
      },
      {
        enableHighAccuracy: true,
        accuracy: { android: 'high', ios: 'best' },
        distanceFilter: 0,
        interval: 1_000,
        fastestInterval: 1_000,
        showLocationDialog: true,
        forceRequestLocation: true,
      },
    );
    setStatus('watching');
  }, [stopWatching]);

  useEffect(() => {
    mounted.current = true;
    start();
    return () => {
      mounted.current = false;
      stopWatching();
    };
  }, [start, stopWatching]);

  useEffect(() => {
    configureNetInfo();
    const unsubscribe = NetInfo.addEventListener(state => {
      setWifi(readWifi(state));
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onBack();
        return true;
      },
    );
    return () => subscription.remove();
  }, [onBack]);

  const summary = summarizeSamples(samples);

  const share = () => {
    if (!summary) return;
    Share.share({
      message: formatSurveyReport({
        summary,
        ssid: wifi.ssid,
        bssid: wifi.bssid,
        cidr: wifi.cidr,
      }),
    }).catch(() => undefined);
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel="Back"
          accessibilityRole="button"
          hitSlop={8}
          onPress={onBack}
          style={styles.backButton}
          testID="hall-survey-back"
        >
          <MaterialIcons
            accessible={false}
            color={theme.colors.text}
            name="arrow-back"
            size={24}
          />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text style={styles.eyebrow}>TEST ACCOUNT · SETUP TOOL</Text>
          <Text style={styles.title} testID="hall-survey-title">
            Capture this hall's location
          </Text>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>How to measure</Text>
          <Text style={styles.body}>
            1. Stand at the centre of the hall.{'\n'}
            2. Keep Wi-Fi on and connected to the hall's network: the phone uses
            it to work out where it is, just as students' phones will.
            {'\n'}
            3. Hold the phone still until the reading says Stable.{'\n'}
            4. In the admin portal, enter these numbers for the hall, then open
            a new session.
          </Text>
        </View>

        {status === 'watching' ? (
          <LocationReadings
            latest={latest}
            notice={notice}
            onReset={() => {
              setSamples([]);
              setLatest(null);
            }}
            onShare={share}
            summary={summary}
          />
        ) : status === 'starting' ? (
          <View
            style={[styles.card, styles.centered]}
            testID="hall-survey-starting"
          >
            <Spinner size={24} />
            <Text style={styles.body}>Starting location…</Text>
          </View>
        ) : (
          <View style={styles.card} testID={`hall-survey-${status}`}>
            <Text style={styles.cardTitle}>
              {status === 'denied'
                ? 'Location permission is off'
                : status === 'services_off'
                ? 'Location is turned off'
                : 'Location is unavailable'}
            </Text>
            <Text style={styles.body}>
              {status === 'denied'
                ? 'Allow precise location for this app, then try again.'
                : status === 'services_off'
                ? 'Turn on location (high accuracy), then try again.'
                : 'This phone could not provide a location.'}
            </Text>
            <View style={styles.buttonRow}>
              {status !== 'unavailable' ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    openLocationSettings();
                  }}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryButtonText}>Open settings</Text>
                </Pressable>
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  start();
                }}
                style={styles.primaryButton}
                testID="hall-survey-retry"
              >
                <Text style={styles.primaryButtonText}>Try again</Text>
              </Pressable>
            </View>
          </View>
        )}

        <View style={styles.card} testID="hall-survey-wifi">
          <Text style={styles.cardTitle}>
            Wi-Fi network (for the network table)
          </Text>
          {wifi.connected ? (
            <>
              <Row label="SSID" value={wifi.ssid ?? 'Hidden by the phone'} />
              <Row label="BSSID" value={wifi.bssid ?? 'Hidden by the phone'} />
              <Row
                label="Address range"
                value={
                  wifi.cidr ??
                  (Platform.OS === 'ios'
                    ? 'Not shown on iPhone'
                    : 'Not available')
                }
              />
              <Text style={styles.hint}>
                Each access point in the hall has its own BSSID. Walk to other
                parts of the hall to see if the phone switches to another one,
                and add every BSSID you see.
              </Text>
            </>
          ) : (
            <Text style={styles.warning}>
              Not connected to Wi-Fi. Connect to the hall's network: without it
              the location reading will not match what students' phones see.
            </Text>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function LocationReadings({
  latest,
  notice,
  onReset,
  onShare,
  summary,
}: {
  latest: SurveySample | null;
  notice: string;
  onReset: () => void;
  onShare: () => void;
  summary: ReturnType<typeof summarizeSamples>;
}) {
  const styles = useStyles();
  return (
    <View style={styles.card} testID="hall-survey-readings">
      <View style={styles.cardHeader}>
        <Text style={styles.cardTitle}>Hall centre</Text>
        {summary ? (
          <View
            style={[
              styles.pill,
              summary.stable ? styles.pillStable : styles.pillWaiting,
            ]}
          >
            <Text
              style={[
                styles.pillText,
                summary.stable ? styles.pillTextStable : styles.pillTextWaiting,
              ]}
              testID="hall-survey-stability"
            >
              {summary.stable ? 'Stable' : 'Hold still…'}
            </Text>
          </View>
        ) : null}
      </View>

      {summary ? (
        <>
          <Row
            label="Latitude"
            testID="hall-survey-latitude"
            value={formatCoordinate(summary.latitude)}
            large
          />
          <Row
            label="Longitude"
            testID="hall-survey-longitude"
            value={formatCoordinate(summary.longitude)}
            large
          />
          <Text style={styles.hint}>
            Average of {summary.count} reading{summary.count === 1 ? '' : 's'};
            they are within {summary.spreadM.toFixed(1)} m of each other
            {summary.bestAccuracyM !== null
              ? `. The phone estimates its error at ±${Math.round(
                  summary.bestAccuracyM,
                )} m`
              : ''}
            . Stable means at least {MIN_STABLE_SAMPLES} readings within{' '}
            {MAX_STABLE_SPREAD_M} m.
          </Text>
        </>
      ) : (
        <View style={styles.centered}>
          <Spinner size={24} />
          <Text style={styles.body}>Waiting for the first reading…</Text>
        </View>
      )}

      {latest ? (
        <View style={styles.latest}>
          <Text style={styles.latestTitle}>Latest reading</Text>
          <Text selectable style={styles.mono}>
            {formatCoordinate(latest.latitude)},{' '}
            {formatCoordinate(latest.longitude)}
          </Text>
          <Text style={styles.hint}>
            {describeProvider(latest.provider)}
            {latest.accuracyM !== null
              ? ` · ±${Math.round(latest.accuracyM)} m`
              : ''}
          </Text>
          {latest.mocked ? (
            <Text style={styles.warning}>
              This reading comes from a mock-location app and is ignored.
            </Text>
          ) : null}
        </View>
      ) : null}

      {notice ? <Text style={styles.hint}>{notice}</Text> : null}

      <View style={styles.buttonRow}>
        <Pressable
          accessibilityRole="button"
          onPress={onReset}
          style={styles.secondaryButton}
          testID="hall-survey-reset"
        >
          <Text style={styles.secondaryButtonText}>Start over</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={!summary}
          onPress={onShare}
          style={[styles.primaryButton, !summary && styles.disabled]}
          testID="hall-survey-share"
        >
          <Text style={styles.primaryButtonText}>Share readings</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Row({
  label,
  value,
  large = false,
  testID,
}: {
  label: string;
  value: string;
  large?: boolean;
  testID?: string;
}) {
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text
        selectable
        style={[styles.mono, large && styles.monoLarge]}
        testID={testID}
      >
        {value}
      </Text>
    </View>
  );
}

const useStyles = makeStyles(({ colors: c }) => ({
  safeArea: {
    flex: 1,
    backgroundColor: c.background,
  },
  header: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.outline,
  },
  backButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
    marginRight: 6,
  },
  headerCopy: {
    flex: 1,
  },
  eyebrow: {
    color: c.warning,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.1,
  },
  title: {
    color: c.text,
    fontSize: 20,
    fontWeight: '600',
    marginTop: 3,
  },
  content: {
    padding: 18,
    paddingBottom: 28,
  },
  card: {
    backgroundColor: c.surface,
    borderRadius: radius.lg,
    padding: 16,
    marginBottom: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    color: c.text,
    fontSize: 15,
    fontWeight: '600',
  },
  centered: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  body: {
    color: c.textSecondary,
    fontSize: 13,
    lineHeight: 20,
    marginTop: 8,
  },
  hint: {
    color: c.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
  },
  warning: {
    color: c.warning,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
  },
  row: {
    marginTop: 10,
  },
  rowLabel: {
    color: c.textSecondary,
    fontSize: 12,
  },
  mono: {
    color: c.text,
    fontFamily: monoFamily,
    fontSize: 15,
    marginTop: 2,
  },
  monoLarge: {
    fontSize: 22,
    fontWeight: '600',
  },
  latest: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.outline,
    marginTop: 14,
    paddingTop: 12,
  },
  latestTitle: {
    color: c.textSecondary,
    fontSize: 12,
    marginBottom: 2,
  },
  pill: {
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  pillStable: {
    backgroundColor: c.successContainer,
  },
  pillWaiting: {
    backgroundColor: c.warningContainer,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  pillTextStable: {
    color: c.success,
  },
  pillTextWaiting: {
    color: c.warning,
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 14,
  },
  primaryButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: c.primary,
    marginLeft: 10,
  },
  primaryButtonText: {
    color: c.onPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  secondaryButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: c.surfaceMuted,
  },
  secondaryButtonText: {
    color: c.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  disabled: {
    opacity: 0.5,
  },
}));
