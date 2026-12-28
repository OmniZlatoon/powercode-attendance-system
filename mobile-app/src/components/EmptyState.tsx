import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  MaterialIcons,
  type MaterialIconsIconName,
} from '@react-native-vector-icons/material-icons/static';
import AppText from './AppText';
import { useTheme } from '../design/theme-store';
import { type } from '../design/tokens';

export default function EmptyState({
  icon,
  title,
  body,
  action,
  testID,
}: {
  icon: MaterialIconsIconName;
  title: string;
  body: string;
  action?: ReactNode;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.container} testID={testID}>
      <View style={[styles.icon, { backgroundColor: colors.primaryContainer }]}>
        <MaterialIcons
          accessible={false}
          color={colors.onPrimaryContainer}
          name={icon}
          size={30}
        />
      </View>
      <AppText style={[styles.title, { color: colors.text }]}>{title}</AppText>
      <AppText style={[styles.body, { color: colors.textSecondary }]}>
        {body}
      </AppText>
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 24,
  },
  icon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    ...type.titleSmall,
    textAlign: 'center',
  },
  body: {
    ...type.bodySmall,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 300,
  },
  action: {
    marginTop: 20,
    alignSelf: 'stretch',
  },
});
