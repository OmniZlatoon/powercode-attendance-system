import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import FadeIn from '../components/FadeIn';
import SlideOver from '../components/SlideOver';
import { makeStyles } from '../design/theme-store';
import type { AttendanceHistoryItem } from '../services/api';
import { initials } from '../services/format';
import { canSurveyHalls } from '../services/hall-survey';
import { useAuthStore } from '../state/authStore';
import { useHistoryStore } from '../state/historyStore';
import { useBiometricDevice } from '../state/useBiometricDevice';
import HallSurveyScreen from './HallSurveyScreen';
import AppHeader from './home/AppHeader';
import BottomNav, { type HomeTab, useNavClearance } from './home/BottomNav';
import DashboardTab from './home/DashboardTab';
import HistoryTab from './home/HistoryTab';
import ProfileScreen from './home/ProfileScreen';
import RecordDetailScreen from './home/RecordDetailScreen';
import StreakInfoScreen from './home/StreakInfoScreen';
import SyncQueueTab from './home/SyncQueueTab';
import ScanFlow from './scan/ScanFlow';

const TAB_TITLES: Record<HomeTab, string> = {
  dashboard: 'Dashboard',
  queue: 'Sync Queue',
  history: 'History',
};

/**
 * The signed-in student's home: header, three tabs, and the pages that
 * slide over them (profile below the header; scan, record details and the
 * hall survey full screen).
 */
export default function StudentDashboardScreen() {
  const styles = useStyles();
  const [tab, setTab] = useState<HomeTab>('dashboard');
  const [profileOpen, setProfileOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [detail, setDetail] = useState<AttendanceHistoryItem | null>(null);
  const [surveyOpen, setSurveyOpen] = useState(false);
  const [streakInfoOpen, setStreakInfoOpen] = useState(false);
  const [signOutError, setSignOutError] = useState('');

  const student = useAuthStore(state => state.student);
  const accessToken = useAuthStore(state => state.accessToken);
  const signOut = useAuthStore(state => state.signOut);
  const items = useHistoryStore(state => state.items);
  const historyStatus = useHistoryStore(state => state.status);
  const historyError = useHistoryStore(state => state.error);
  const refreshing = useHistoryStore(state => state.refreshing);
  const loadHistory = useHistoryStore(state => state.load);
  const resetHistory = useHistoryStore(state => state.reset);
  const device = useBiometricDevice(accessToken, student);

  const handleSignOut = useCallback(async () => {
    setSignOutError('');
    try {
      await signOut();
      resetHistory();
    } catch {
      setSignOutError(
        'Secure sign-out could not clear the saved session. Try again before leaving this device.',
      );
    }
  }, [resetHistory, signOut]);

  const reloadHistory = useCallback(() => {
    if (!accessToken) return;
    loadHistory(accessToken, () => {
      handleSignOut();
    });
  }, [accessToken, handleSignOut, loadHistory]);

  useEffect(() => {
    reloadHistory();
  }, [reloadHistory]);

  const openScan = useCallback(() => {
    setProfileOpen(false);
    setScanOpen(true);
  }, []);
  const closeScan = useCallback(() => setScanOpen(false), []);
  const closeProfile = useCallback(() => setProfileOpen(false), []);
  const closeDetail = useCallback(() => setDetail(null), []);
  const closeStreakInfo = useCallback(() => setStreakInfoOpen(false), []);
  const closeSurvey = useCallback(() => setSurveyOpen(false), []);
  const openProfileFromScan = useCallback(() => {
    setScanOpen(false);
    setProfileOpen(true);
  }, []);

  const selectTab = (next: HomeTab) => {
    setProfileOpen(false);
    setTab(next);
  };

  // TEST ACCOUNT TOOL: only the hall-survey test account sees this.
  const surveyAllowed = canSurveyHalls(student?.matricule_number);
  const navClearance = useNavClearance();

  return (
    <View style={styles.root}>
      {/* No bottom edge: content runs under the floating navigation bar. */}
      <SafeAreaView edges={['top']} style={styles.root}>
        <AppHeader
          initials={initials(student?.fullname)}
          onProfile={() => setProfileOpen(open => !open)}
          onScan={openScan}
          profileOpen={profileOpen}
          title={profileOpen ? 'Profile' : TAB_TITLES[tab]}
        />
        <View style={styles.body}>
          <FadeIn distance={10} key={tab} style={styles.body}>
            {tab === 'dashboard' ? (
              <DashboardTab
                deviceMissing={
                  !device.loading &&
                  !device.statusError &&
                  device.device === null
                }
                error={historyError}
                items={items}
                onOpenProfile={() => setProfileOpen(true)}
                onOpenRecord={setDetail}
                onOpenStreakInfo={() => setStreakInfoOpen(true)}
                onRefresh={reloadHistory}
                onScan={openScan}
                onSeeAll={() => selectTab('history')}
                refreshing={refreshing}
                status={historyStatus}
                student={student}
              />
            ) : tab === 'history' ? (
              <HistoryTab
                error={historyError}
                items={items}
                onOpenRecord={setDetail}
                onRefresh={reloadHistory}
                refreshing={refreshing}
                status={historyStatus}
              />
            ) : (
              <SyncQueueTab />
            )}
          </FadeIn>
          <SlideOver onRequestClose={closeProfile} visible={profileOpen}>
            <ProfileScreen
              bottomInset={navClearance}
              device={device}
              onOpenHallSurvey={
                surveyAllowed ? () => setSurveyOpen(true) : undefined
              }
              onSignOut={() => {
                handleSignOut();
              }}
              signOutError={signOutError}
              student={student}
            />
          </SlideOver>
        </View>
        <BottomNav onChange={selectTab} tab={profileOpen ? null : tab} />
      </SafeAreaView>

      <SlideOver onRequestClose={closeDetail} visible={detail !== null}>
        {detail ? (
          <RecordDetailScreen item={detail} onBack={closeDetail} />
        ) : null}
      </SlideOver>
      <SlideOver onRequestClose={closeStreakInfo} visible={streakInfoOpen}>
        <StreakInfoScreen items={items} onClose={closeStreakInfo} />
      </SlideOver>
      <SlideOver from="bottom" onRequestClose={closeScan} visible={scanOpen}>
        <ScanFlow
          accessToken={accessToken}
          onClose={closeScan}
          onOpenProfile={openProfileFromScan}
          onRecorded={reloadHistory}
          onSignInRequired={() => {
            handleSignOut();
          }}
          student={student}
          visible={scanOpen}
        />
      </SlideOver>
      {surveyAllowed ? (
        <SlideOver onRequestClose={closeSurvey} visible={surveyOpen}>
          <HallSurveyScreen onBack={closeSurvey} />
        </SlideOver>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  body: {
    flex: 1,
  },
}));
