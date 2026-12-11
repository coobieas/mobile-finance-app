import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, Text, useColorScheme, View } from 'react-native';

import migrations from '../../drizzle/migrations';
import { DbProvider } from '@/data/db-context';
import { OffProvider } from '@/data/off-context';
import { PhotoProvider } from '@/data/photo-context';
import { db } from '@/db/client';
import { AppTheme } from '@/features/appearance/AppTheme';
import { ReminderSync } from '@/features/reminders/ReminderSync';
import '@/i18n';
import { getOrCreateLocalUserId } from '@/repositories/meta';
import { useSession } from '@/stores/session';
import { Button } from '@/ui/primitives';
import { colorsFor } from '@/ui/theme';

/** All data is local, so queries never wait for the network and never go stale by themselves. */
function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { networkMode: 'always', staleTime: Infinity },
      mutations: { networkMode: 'always' },
    },
  });
}

export default function RootLayout() {
  const dark = useColorScheme() === 'dark';
  const [queryClient] = useState(createQueryClient);
  const { t } = useTranslation();
  const { success, error } = useMigrations(db, migrations);
  const userId = useSession((s) => s.userId);
  const [bootError, setBootError] = useState<Error | null>(null);

  useEffect(() => {
    if (!success || userId) return;
    getOrCreateLocalUserId(db).then(useSession.getState().setUserId, setBootError);
  }, [success, userId]);

  const failure = error ?? bootError;
  if (failure || !success || !userId) {
    // Shown before the database (and the chosen theme) is ready, so it follows the phone.
    const c = colorsFor(dark);
    return (
      <View style={[styles.center, { backgroundColor: c.background }]}>
        {failure ? (
          <Text style={[styles.error, { color: c.danger }]}>
            {t('db.error', { message: failure.message })}
          </Text>
        ) : (
          <>
            <ActivityIndicator />
            <Text style={{ color: c.text }}>{t('db.migrating')}</Text>
          </>
        )}
      </View>
    );
  }

  return (
    <DbProvider db={db}>
      <OffProvider>
        <PhotoProvider>
          <QueryClientProvider client={queryClient}>
            <AppTheme>
              <ReminderSync />
              <Stack>
                <Stack.Screen
                  name="index"
                  options={{
                    title: t('diary.title'),
                    headerLeft: () => (
                      <Button
                        variant="ghost"
                        title={t('diary.stats')}
                        onPress={() => router.push('/stats')}
                      />
                    ),
                    headerRight: () => (
                      <Button
                        variant="ghost"
                        title={t('diary.profile')}
                        onPress={() => router.push('/profile')}
                      />
                    ),
                  }}
                />
                <Stack.Screen name="onboarding" options={{ title: t('onboarding.title') }} />
                <Stack.Screen name="profile" options={{ title: t('profile.title') }} />
                <Stack.Screen
                  name="stats"
                  options={{
                    title: t('stats.title'),
                    headerRight: () => (
                      <Button
                        variant="ghost"
                        title={t('diarySearch.open')}
                        accessibilityLabel={t('diarySearch.openLabel')}
                        onPress={() => router.push('/diary-search')}
                      />
                    ),
                  }}
                />
                <Stack.Screen name="diary-search" options={{ title: t('diarySearch.title') }} />
                <Stack.Screen name="calendar" options={{ title: t('calendar.title') }} />
                <Stack.Screen name="foods" options={{ title: t('foods.title') }} />
                <Stack.Screen name="backup" options={{ title: t('backup.title') }} />
                <Stack.Screen name="reminders" options={{ title: t('reminders.title') }} />
                <Stack.Screen name="measurements" options={{ title: t('measurements.title') }} />
                <Stack.Screen name="fasting" options={{ title: t('fasting.title') }} />
                <Stack.Screen name="export" options={{ title: t('export.title') }} />
                <Stack.Screen name="about" options={{ title: t('about.title') }} />
                <Stack.Screen name="entry/new" options={{ title: t('entry.newTitle') }} />
                <Stack.Screen
                  name="entry/[id]"
                  options={{ title: t('entry.editTitle'), presentation: 'modal' }}
                />
                <Stack.Screen
                  name="activity"
                  options={{ title: t('activity.title'), presentation: 'modal' }}
                />
                <Stack.Screen
                  name="note"
                  options={{ title: t('notes.title'), presentation: 'modal' }}
                />
                <Stack.Screen
                  name="water-goal"
                  options={{ title: t('water.goalTitle'), presentation: 'modal' }}
                />
                <Stack.Screen
                  name="meal-set"
                  options={{ title: t('sets.title'), presentation: 'modal' }}
                />
                <Stack.Screen
                  name="meal-set-edit"
                  options={{ title: t('sets.editTitle'), presentation: 'modal' }}
                />
                <Stack.Screen name="food/search" options={{ title: t('search.title') }} />
                <Stack.Screen name="food/scan" options={{ title: t('scan.title') }} />
                <Stack.Screen name="food/photo" options={{ title: t('photo.title') }} />
                <Stack.Screen name="food/add" options={{ title: t('food.addTitle') }} />
                <Stack.Screen name="food/edit" options={{ title: t('food.editTitle') }} />
                <Stack.Screen name="recipe/edit" options={{ title: t('recipe.editTitle') }} />
              </Stack>
            </AppTheme>
          </QueryClientProvider>
        </PhotoProvider>
      </OffProvider>
    </DbProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  error: { textAlign: 'center' },
});
