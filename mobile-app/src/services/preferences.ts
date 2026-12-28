/**
 * Small, non-sensitive app preferences (such as the colour theme), kept in
 * MMKV. Secrets never go here: the sign-in token lives in the Keychain.
 * If storage is unavailable the app still works, with defaults.
 */

type PreferenceStore = {
  getString: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
};

let store: PreferenceStore | null | undefined;

function getStore(): PreferenceStore | null {
  if (store !== undefined) return store;
  try {
    const { createMMKV } = require('react-native-mmkv') as {
      createMMKV: (config?: { id: string }) => PreferenceStore;
    };
    store = createMMKV({ id: 'powercode.preferences' });
  } catch {
    store = null;
  }
  return store;
}

export function readPreference(key: string): string | null {
  try {
    return getStore()?.getString(key) ?? null;
  } catch {
    return null;
  }
}

export function writePreference(key: string, value: string): void {
  try {
    getStore()?.set(key, value);
  } catch {
    // Preferences are a convenience; failing to save one is not an error.
  }
}
