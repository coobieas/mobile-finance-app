import { cleanup, render, screen, waitFor } from '@testing-library/react-native';
import type { QueryClient } from '@tanstack/react-query';

import RootLayout from '@/app/_layout';
import { appMeta } from '@/db/schema';
import type { Db } from '@/repositories/types';
import { useSession } from '@/stores/session';

import { createTestDb } from '../test-utils/test-db';

jest.mock('expo-crypto', () => ({ randomUUID: () => require('node:crypto').randomUUID() }));
jest.mock('expo-notifications', () =>
  require('../test-utils/notifications-mock').notificationsMock(),
);
// The real database file and navigator need a device; the start-up logic around them does not.
jest.mock('@/db/client', () => ({ db: null }));
jest.mock('drizzle-orm/expo-sqlite/migrator', () => ({ useMigrations: jest.fn() }));
jest.mock('expo-router', () => {
  const { createElement } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  const actual = jest.requireActual('expo-router');
  const Stack = Object.assign(() => createElement(Text, null, 'navigator'), { Screen: () => null });
  return { ...actual, Stack, router: { push: jest.fn() } };
});

// The app's query client keeps unused queries for five minutes on timers, which would keep
// Jest running after these tests; they are cleared after each one.
const mockClients: QueryClient[] = [];
jest.mock('@tanstack/react-query', () => {
  const actual =
    jest.requireActual<typeof import('@tanstack/react-query')>('@tanstack/react-query');
  class TrackedQueryClient extends actual.QueryClient {
    constructor(...args: ConstructorParameters<typeof actual.QueryClient>) {
      super(...args);
      mockClients.push(this);
    }
  }
  return { ...actual, QueryClient: TrackedQueryClient };
});

afterEach(async () => {
  await cleanup();
  for (const client of mockClients.splice(0)) client.clear();
});

const { useMigrations } = jest.requireMock('drizzle-orm/expo-sqlite/migrator') as {
  useMigrations: jest.Mock;
};
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  (jest.requireMock('@/db/client') as { db: Db }).db = db;
  useSession.setState({ userId: null, selectedDate: null });
  useMigrations.mockReset();
});

describe('RootLayout', () => {
  it('waits for the database to be ready', async () => {
    useMigrations.mockReturnValue({ success: false, error: undefined });
    await render(<RootLayout />);
    expect(screen.getByText('Готовим базу данных…')).toBeTruthy();
    expect(screen.queryByText('navigator')).toBeNull();
  });

  it('explains a failed migration', async () => {
    useMigrations.mockReturnValue({ success: false, error: new Error('disk full') });
    await render(<RootLayout />);
    expect(screen.getByText('Не удалось подготовить базу данных: disk full')).toBeTruthy();
  });

  it('creates the local user once and then opens the app', async () => {
    useMigrations.mockReturnValue({ success: true, error: undefined });
    await render(<RootLayout />);
    expect(await screen.findByText('navigator')).toBeTruthy();

    const userId = useSession.getState().userId;
    expect(userId).toMatch(/^[0-9a-f-]{36}$/);
    const rows = await db.select().from(appMeta).all();
    expect(rows).toEqual([{ key: 'local_user_id', value: userId }]);
  });

  it('keeps the same user on the next start', async () => {
    await db.insert(appMeta).values({ key: 'local_user_id', value: 'existing-user' });
    useMigrations.mockReturnValue({ success: true, error: undefined });
    await render(<RootLayout />);
    await waitFor(() => expect(useSession.getState().userId).toBe('existing-user'));
  });
});
