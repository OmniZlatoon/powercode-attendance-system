import { useMemo } from 'react';
import {
  StyleSheet,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { create } from 'zustand';
import { readPreference, writePreference } from '../services/preferences';
import {
  DEFAULT_THEME_ID,
  isThemeId,
  THEMES,
  type Theme,
  type ThemeId,
} from './themes';

const THEME_KEY = 'appearance.theme';

function storedThemeId(): ThemeId {
  const stored = readPreference(THEME_KEY);
  return isThemeId(stored) ? stored : DEFAULT_THEME_ID;
}

type ThemeState = {
  themeId: ThemeId;
  setTheme: (id: ThemeId) => void;
};

export const useThemeStore = create<ThemeState>(set => ({
  themeId: storedThemeId(),
  setTheme: id => {
    writePreference(THEME_KEY, id);
    set({ themeId: id });
  },
}));

export function useTheme(): Theme {
  const themeId = useThemeStore(state => state.themeId);
  return THEMES[themeId];
}

/**
 * Builds a themed style hook. Styles are created once per theme and reused,
 * so switching theme does not recreate them on every render.
 */
type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

export function makeStyles<T extends NamedStyles<T>>(
  factory: (theme: Theme) => T & NamedStyles<T>,
): () => T {
  const cache = new Map<ThemeId, T>();
  return function useStyles(): T {
    const theme = useTheme();
    return useMemo(() => {
      let styles = cache.get(theme.id);
      if (!styles) {
        styles = StyleSheet.create(factory(theme)) as T;
        cache.set(theme.id, styles);
      }
      return styles;
    }, [theme]);
  };
}
