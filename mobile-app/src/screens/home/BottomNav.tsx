import { useEffect, useRef, useState } from 'react';
import { Animated, Keyboard, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import Text from '../../components/AppText';
import { makeStyles, useTheme } from '../../design/theme-store';
import { motion, spacing } from '../../design/tokens';

export type HomeTab = 'dashboard' | 'queue' | 'history';

const ITEMS: { tab: HomeTab; label: string; icon: MaterialIconsIconName }[] = [
  { tab: 'dashboard', label: 'Dashboard', icon: 'space-dashboard' },
  { tab: 'queue', label: 'Sync Queue', icon: 'sync' },
  { tab: 'history', label: 'History', icon: 'history' },
];

/** Height of the floating bar itself. */
export const NAV_BAR_HEIGHT = 76;
/** Gap between the bar and the bottom of the screen. */
export const NAV_FLOAT = 20;

/**
 * Space the floating bar covers at the bottom of the screen. Scrolling
 * content adds this to its bottom padding so its last item can scroll clear
 * of the bar.
 */
export function useNavClearance(): number {
  const insets = useSafeAreaInsets();
  return insets.bottom + NAV_FLOAT + NAV_BAR_HEIGHT;
}

/** True while the on-screen keyboard is showing. */
function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () =>
      setVisible(true),
    );
    const hidden = Keyboard.addListener('keyboardDidHide', () =>
      setVisible(false),
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return visible;
}

/**
 * Material 3 navigation bar with an animated indicator pill. It floats
 * NAV_FLOAT above the bottom of the screen with rounded ends, stays fixed
 * while content scrolls underneath, and steps aside while the keyboard is
 * open so it never covers a text field.
 */
export default function BottomNav({
  tab,
  onChange,
}: {
  /** Null while a page that is not a tab (the profile) is open. */
  tab: HomeTab | null;
  onChange: (tab: HomeTab) => void;
}) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  if (keyboardVisible) return null;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.dock, { bottom: insets.bottom + NAV_FLOAT }]}
      testID="bottom-nav"
    >
      <View accessibilityRole="tablist" style={styles.bar}>
        {ITEMS.map(item => (
          <NavItem
            active={tab === item.tab}
            icon={item.icon}
            key={item.tab}
            label={item.label}
            onPress={() => onChange(item.tab)}
            testID={`dashboard-tab-${item.tab}`}
          />
        ))}
      </View>
    </View>
  );
}

function NavItem({
  active,
  icon,
  label,
  onPress,
  testID,
}: {
  active: boolean;
  icon: MaterialIconsIconName;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const selection = useRef(new Animated.Value(active ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(selection, {
      toValue: active ? 1 : 0,
      duration: motion.medium,
      easing: motion.emphasized,
      useNativeDriver: true,
    }).start();
  }, [active, selection]);

  return (
    <Pressable
      accessibilityLabel={`${label} tab`}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.item}
      testID={testID}
    >
      <View style={styles.iconSlot}>
        <Animated.View
          style={[
            styles.pill,
            {
              opacity: selection,
              transform: [
                {
                  scaleX: selection.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.4, 1],
                  }),
                },
              ],
            },
          ]}
        />
        <MaterialIcons
          accessible={false}
          color={active ? colors.onPrimaryContainer : colors.textSecondary}
          name={icon}
          size={22}
        />
      </View>
      <Text style={[styles.label, active && styles.labelActive]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles(({ colors, dark }) => ({
  dock: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
  },
  bar: {
    height: NAV_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    // Half the height: fully round, oval ends.
    borderRadius: NAV_BAR_HEIGHT / 2,
    // No border. Shadows barely show on dark backgrounds, so dark themes
    // lift the bar with a lighter tone than the cards scrolling beneath it;
    // on light themes the shadow does the lifting.
    backgroundColor: dark ? colors.surfaceMuted : colors.surface,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: dark ? 0.5 : 0.14,
    shadowRadius: 16,
    elevation: 8,
  },
  item: {
    flex: 1,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconSlot: {
    width: 64,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    position: 'absolute',
    width: 64,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.primaryContainer,
  },
  label: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 4,
  },
  labelActive: {
    color: colors.text,
    fontWeight: '700',
  },
}));
