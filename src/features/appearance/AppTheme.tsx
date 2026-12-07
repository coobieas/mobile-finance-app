import { ThemeProvider } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';

import { useThemePreference } from '@/data/hooks';
import { darkTheme, lightTheme } from '@/ui/theme';

import { isDarkTheme } from './model';

/**
 * Applies the theme chosen in the profile. The app's own colors follow the choice at once;
 * Appearance.setColorScheme makes native parts (alerts, keyboard, switches) follow it too, and
 * 'auto' hands the choice back to the phone.
 */
export function AppTheme({ children }: { children: ReactNode }) {
  const preference = useThemePreference();
  const system = useColorScheme();
  const chosen = preference.data;

  useEffect(() => {
    // Not on web, where react-native-web has no override.
    if (chosen && typeof Appearance.setColorScheme === 'function') {
      Appearance.setColorScheme(chosen);
    }
  }, [chosen]);

  // A local read takes milliseconds; waiting for it avoids a flash of the other theme.
  if (preference.isPending) return null;
  const dark = isDarkTheme(chosen ?? 'auto', system === 'dark');
  return <ThemeProvider value={dark ? darkTheme : lightTheme}>{children}</ThemeProvider>;
}
