import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { MaterialIcons } from '@react-native-vector-icons/material-icons/static';
import Text from '../../components/AppText';
import ChipGroup from '../../components/ChipGroup';
import EmptyState from '../../components/EmptyState';
import SearchField from '../../components/SearchField';
import { useNavClearance } from './BottomNav';
import { makeStyles, useTheme } from '../../design/theme-store';
import { radius, spacing, type } from '../../design/tokens';

type QueueFilter = 'all' | 'waiting' | 'failed';

const QUEUE_FILTERS: { value: QueueFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'waiting', label: 'Waiting' },
  { value: 'failed', label: 'Failed' },
];

/**
 * Offline check-ins waiting to upload. The offline queue arrives in a later
 * release; until then nothing is ever saved on the phone, so the list is
 * always empty and says so plainly.
 */
export default function SyncQueueTab() {
  const { colors } = useTheme();
  const styles = useStyles();
  const navClearance = useNavClearance();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<QueueFilter>('all');
  return (
    <ScrollView
      contentContainerStyle={[
        styles.content,
        { paddingBottom: navClearance + spacing.xxxl },
      ]}
      keyboardShouldPersistTaps="handled"
      testID="queue-tab"
    >
      <Text style={styles.heading}>Sync queue</Text>
      <Text style={styles.subheading}>
        Check-ins made offline upload here once you’re back on campus Wi-Fi.
      </Text>
      <View style={styles.info}>
        <MaterialIcons
          accessible={false}
          color={colors.onPrimaryContainer}
          name="info"
          size={20}
        />
        <Text style={styles.infoText}>
          Offline check-in isn’t available yet. If the server can’t be reached
          when you scan, nothing is saved on this phone; scan again once you’re
          connected.
        </Text>
      </View>
      <SearchField
        onChangeText={setSearch}
        placeholder="Search queued check-ins"
        testID="queue-search"
        value={search}
      />
      <View style={{ marginTop: spacing.md }}>
        <ChipGroup
          onChange={setFilter}
          options={QUEUE_FILTERS}
          testID="queue-filter"
          value={filter}
        />
      </View>
      <EmptyState
        body="Nothing is waiting to upload."
        icon="cloud-done"
        testID="queue-empty"
        title="No check-ins waiting"
      />
    </ScrollView>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  content: {
    padding: spacing.xl,
  },
  heading: {
    ...type.title,
    color: colors.text,
  },
  subheading: {
    ...type.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
    marginBottom: spacing.lg,
  },
  info: {
    flexDirection: 'row',
    gap: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.primaryContainer,
    padding: spacing.lg,
    marginBottom: spacing.lg,
  },
  infoText: {
    ...type.bodySmall,
    flex: 1,
    color: colors.onPrimaryContainer,
  },
}));
