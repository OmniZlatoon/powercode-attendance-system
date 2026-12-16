import { Platform } from 'react-native';

export const colors = {
  background: '#FAFAFA',
  surface: '#FFFFFF',
  field: '#FFFFFF',
  fieldMuted: '#F5F5F5',
  border: '#D7D7D8',
  text: '#000000E6',
  secondary: '#00000099',
  icon: '#666666',
  primary: '#0B57D0',
  primarySoft: '#D3E3FDB3',
  primaryText: '#0B57D0',
  darkSurface: '#212121',
  darkText: '#E9E9E9',
  success: '#137333',
  successSoft: '#E6F4EA',
  warning: '#9A5B00',
  warningSoft: '#FEF7E0',
  danger: '#B3261E',
  dangerSoft: '#FCE8E6',
} as const;

export const typography = {
  fontFamily: Platform.OS === 'android' ? 'sans-serif' : undefined,
};
