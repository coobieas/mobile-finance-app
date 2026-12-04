import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import { ThemeProvider } from 'expo-router';
import type { ReactElement } from 'react';

import { DbProvider } from '@/data/db-context';
import { OffProvider } from '@/data/off-context';
import { PhotoProvider } from '@/data/photo-context';
import '@/i18n';
import type { Db } from '@/repositories/types';
import type { OffClient } from '@/services/off/client';
import type { PhotoClient } from '@/services/photo/client';
import { useSession } from '@/stores/session';
import { lightTheme } from '@/ui/theme';

export const TEST_USER = 'user-1';

/** Open Food Facts stand-in that fails loudly if a test reaches it without setting it up. */
const offlineClient: OffClient = {
  getProduct: async () => {
    throw new Error('Open Food Facts is not available in this test');
  },
  search: async () => {
    throw new Error('Open Food Facts is not available in this test');
  },
};

/** Photo recognition stand-in that fails loudly unless a test passes its own. */
const noPhotoClient: PhotoClient = {
  demo: false,
  available: true,
  estimate: async () => {
    throw new Error('Photo recognition is not available in this test');
  },
  readLabel: async () => {
    throw new Error('Photo recognition is not available in this test');
  },
};

/** Renders a screen with the providers the app root sets up, on top of the given database. */
export async function renderWithApp(
  ui: ReactElement,
  db: Db,
  off: OffClient = offlineClient,
  photo: PhotoClient = noPhotoClient,
) {
  useSession.setState({ userId: TEST_USER, selectedDate: null });
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always', gcTime: Infinity },
      mutations: { networkMode: 'always', gcTime: Infinity },
    },
  });
  return await render(
    <DbProvider db={db}>
      <OffProvider client={off}>
        <PhotoProvider client={photo}>
          <QueryClientProvider client={queryClient}>
            <ThemeProvider value={lightTheme}>{ui}</ThemeProvider>
          </QueryClientProvider>
        </PhotoProvider>
      </OffProvider>
    </DbProvider>,
  );
}
