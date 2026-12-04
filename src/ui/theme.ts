import { DarkTheme, DefaultTheme, useTheme, type Theme } from 'expo-router';

export const lightTheme: Theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, primary: '#2E7D32', background: '#F4F5F2', card: '#FFFFFF' },
};

export const darkTheme: Theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: '#66BB6A' },
};

const extraLight = {
  muted: '#6B7280',
  danger: '#C62828',
  warning: '#D84315',
  track: 'rgba(120,120,120,0.18)',
  onPrimary: '#FFFFFF',
  input: '#FFFFFF',
  protein: '#1E88E5',
  fat: '#F9A825',
  carbs: '#8E24AA',
};

const extraDark: typeof extraLight = {
  muted: '#9CA3AF',
  danger: '#EF5350',
  warning: '#FF8A65',
  track: 'rgba(200,200,200,0.16)',
  onPrimary: '#0B1F0C',
  input: '#1C1C1E',
  protein: '#64B5F6',
  fat: '#FFD54F',
  carbs: '#CE93D8',
};

export type Colors = Theme['colors'] & typeof extraLight;

/** Navigation theme colors plus app-specific ones, for the current light or dark mode. */
export function useColors(): Colors {
  const theme = useTheme();
  return { ...theme.colors, ...(theme.dark ? extraDark : extraLight) };
}
