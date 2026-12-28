/**
 * App colour themes. Every screen reads colours from the active theme, so a
 * theme change applies everywhere at once. The Google themes follow the
 * Material 3 palettes used across Google products.
 */

export type ThemeId =
  | 'google-light'
  | 'google-dark'
  | 'deep-black'
  | 'forest'
  | 'grantfox';

export type Palette = {
  /** Screen background. */
  background: string;
  /** Cards and sheets. */
  surface: string;
  /** Inputs, chips, tonal buttons and grouped rows. */
  surfaceMuted: string;
  /** Hairlines and dividers. */
  outline: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  success: string;
  successContainer: string;
  warning: string;
  warningContainer: string;
  danger: string;
  dangerContainer: string;
  /** Attendance chart series. */
  chartPresent: string;
  chartReview: string;
  chartRejected: string;
  chartTrack: string;
  scrim: string;
};

export type Theme = {
  id: ThemeId;
  name: string;
  description: string;
  dark: boolean;
  colors: Palette;
};

/** Google's four brand colours, used for small brand accents in every theme. */
export const GOOGLE_ACCENTS = [
  '#4285F4',
  '#EA4335',
  '#FBBC04',
  '#34A853',
] as const;

const googleLight: Palette = {
  background: '#F8FAFD',
  surface: '#FFFFFF',
  surfaceMuted: '#EEF2F8',
  outline: '#E1E5EB',
  text: '#1F1F1F',
  textSecondary: '#444746',
  textMuted: '#747775',
  primary: '#0B57D0',
  onPrimary: '#FFFFFF',
  primaryContainer: '#D3E3FD',
  onPrimaryContainer: '#041E49',
  success: '#146C2E',
  successContainer: '#C4EED0',
  warning: '#8A5300',
  warningContainer: '#FEEFC3',
  danger: '#B3261E',
  dangerContainer: '#F9DEDC',
  chartPresent: '#1E8E3E',
  chartReview: '#F9AB00',
  chartRejected: '#D93025',
  chartTrack: '#E8EAED',
  scrim: 'rgba(0, 0, 0, 0.32)',
};

const googleDark: Palette = {
  background: '#131314',
  surface: '#1E1F20',
  surfaceMuted: '#282A2C',
  outline: '#35383B',
  text: '#E3E3E3',
  textSecondary: '#C4C7C5',
  textMuted: '#8E918F',
  primary: '#A8C7FA',
  onPrimary: '#062E6F',
  primaryContainer: '#0842A0',
  onPrimaryContainer: '#D3E3FD',
  success: '#6DD58C',
  successContainer: '#0F5223',
  warning: '#FDD663',
  warningContainer: '#4A3A00',
  danger: '#F2B8B5',
  dangerContainer: '#8C1D18',
  chartPresent: '#81C995',
  chartReview: '#FDD663',
  chartRejected: '#F28B82',
  chartTrack: '#3C4043',
  scrim: 'rgba(0, 0, 0, 0.6)',
};

const deepBlack: Palette = {
  ...googleDark,
  background: '#000000',
  surface: '#0E0E10',
  surfaceMuted: '#18181B',
  outline: '#26262A',
  text: '#F2F2F2',
  textSecondary: '#C7C7CC',
  textMuted: '#8A8A90',
  primary: '#8AB4F8',
  onPrimary: '#00296B',
  primaryContainer: '#0F2A57',
  onPrimaryContainer: '#D6E4FF',
  successContainer: '#0A2E16',
  warningContainer: '#2E2400',
  dangerContainer: '#3B0D0B',
  chartTrack: '#232327',
  scrim: 'rgba(0, 0, 0, 0.75)',
};

const forest: Palette = {
  ...googleLight,
  background: '#F6FAF6',
  surfaceMuted: '#E9F2EA',
  outline: '#DCE6DD',
  primary: '#146C2E',
  primaryContainer: '#C4EED0',
  onPrimaryContainer: '#002110',
};

/**
 * PLACEHOLDER VALUES: GrantFox's official palette was not available, so
 * this uses a fox-orange scheme. Replace these values with GrantFox's brand
 * colours when they are confirmed.
 */
const grantfox: Palette = {
  ...googleLight,
  background: '#FFF9F5',
  surface: '#FFFFFF',
  surfaceMuted: '#FDEEE4',
  outline: '#F1DED1',
  text: '#1F1712',
  textSecondary: '#5B4A40',
  textMuted: '#8A776B',
  primary: '#E8590C',
  onPrimary: '#FFFFFF',
  primaryContainer: '#FFDCC7',
  onPrimaryContainer: '#3A1400',
};

export const THEMES: Record<ThemeId, Theme> = {
  'google-light': {
    id: 'google-light',
    name: 'Google Light',
    description: 'Clean and bright',
    dark: false,
    colors: googleLight,
  },
  'google-dark': {
    id: 'google-dark',
    name: 'Google Dark',
    description: 'Easy on the eyes',
    dark: true,
    colors: googleDark,
  },
  'deep-black': {
    id: 'deep-black',
    name: 'Deep Black',
    description: 'True black for OLED screens',
    dark: true,
    colors: deepBlack,
  },
  forest: {
    id: 'forest',
    name: 'Forest',
    description: 'Google green',
    dark: false,
    colors: forest,
  },
  grantfox: {
    id: 'grantfox',
    name: 'GrantFox',
    description: 'GrantFox platform',
    dark: false,
    colors: grantfox,
  },
};

export const THEME_ORDER: ThemeId[] = [
  'google-light',
  'google-dark',
  'deep-black',
  'forest',
  'grantfox',
];

export const DEFAULT_THEME_ID: ThemeId = 'google-light';

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && value in THEMES;
}
