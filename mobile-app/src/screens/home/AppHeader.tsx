import { View, type LayoutChangeEvent } from 'react-native';
import Text from '../../components/AppText';
import BrandMark from '../../components/BrandMark';
import IconButton from '../../components/IconButton';
import PressableScale from '../../components/PressableScale';
import { makeStyles, useTheme } from '../../design/theme-store';
import { spacing, type } from '../../design/tokens';

/** The app bar: logo and section title on the left; scan and profile on the right. */
export default function AppHeader({
  title,
  initials,
  profileOpen,
  onScan,
  onProfile,
  onLayout,
}: {
  title: string;
  initials: string;
  profileOpen: boolean;
  onScan: () => void;
  onProfile: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View onLayout={onLayout} style={styles.header}>
      <BrandMark size={36} />
      <View style={styles.titles}>
        <Text style={styles.eyebrow}>POWERCODE</Text>
        <Text
          numberOfLines={1}
          style={styles.title}
          testID="dashboard-screen-title"
        >
          {title}
        </Text>
      </View>
      <IconButton
        accessibilityLabel="Scan QR code"
        icon="qr-code-scanner"
        onPress={onScan}
        testID="open-scan"
        variant="tonal"
      />
      <PressableScale
        accessibilityLabel={profileOpen ? 'Close profile' : 'Open profile'}
        accessibilityRole="button"
        accessibilityState={{ expanded: profileOpen }}
        onPress={onProfile}
        scaleTo={0.9}
        style={styles.avatarWrap}
        testID="open-profile"
      >
        <View
          style={[
            styles.avatar,
            profileOpen
              ? {
                  backgroundColor: colors.primary,
                  borderColor: colors.primaryContainer,
                }
              : { backgroundColor: colors.primaryContainer },
          ]}
        >
          <Text
            style={[
              styles.avatarText,
              {
                color: profileOpen
                  ? colors.onPrimary
                  : colors.onPrimaryContainer,
              },
            ]}
          >
            {initials}
          </Text>
        </View>
      </PressableScale>
    </View>
  );
}

const useStyles = makeStyles(({ colors }) => ({
  header: {
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.background,
  },
  titles: {
    flex: 1,
  },
  eyebrow: {
    ...type.overline,
    fontSize: 10,
    color: colors.textMuted,
  },
  title: {
    ...type.title,
    color: colors.text,
  },
  avatarWrap: {
    borderRadius: 22,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '700',
  },
}));
