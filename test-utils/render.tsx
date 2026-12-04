import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import { ThemeProvider } from 'expo-router';
import type { ReactElement } from 'react';

import { DbProvider } from '@/data/db-context';
import '@/i18n';
import type { Db } from '@/repositories/types';
import { useSession } from '@/stores/session';
import { lightTheme } from '@/ui/theme';

export const TEST_USER = 'user-1';

/** Renders a screen with the providers the app root sets up, on top of the given database. */
export async function renderWithApp(ui: ReactElement, db: Db) {
  useSession.setState({ userId: TEST_USER, selectedDate: null });
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always', gcTime: Infinity },
      mutations: { networkMode: 'always', gcTime: Infinity },
    },
  });
  return await render(
    <DbProvider db={db}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider value={lightTheme}>{ui}</ThemeProvider>
      </QueryClientProvider>
    </DbProvider>,
  );
}
