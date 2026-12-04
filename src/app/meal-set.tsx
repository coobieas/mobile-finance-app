import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, View } from 'react-native';

import { useDiary, useSaveMealSet } from '@/data/hooks';
import { isMeal, type DiaryEntry, type Meal } from '@/db/schema';
import { setSummary, validateSetName } from '@/features/meal-sets/model';
import { formatNum } from '@/lib/format';
import { isLocalDate, toLocalDate } from '@/lib/local-date';
import { Field } from '@/ui/form';
import { SectionTitle } from '@/ui/list';
import { AppText, Button, Card, CenterMessage } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

type Params = { meal?: string; date?: string };

/** Saves the foods of one meal of a day as a set, under a name. */
export default function MealSetScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<Params>();
  const date = params.date && isLocalDate(params.date) ? params.date : toLocalDate();
  const meal: Meal = isMeal(params.meal) ? params.meal : 'breakfast';
  const diary = useDiary(date);

  if (diary.isPending) return <CenterMessage loading />;
  if (diary.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  const entries = diary.data.filter((e) => e.meal === meal);
  if (entries.length === 0) return <CenterMessage>{t('sets.empty')}</CenterMessage>;
  return <SaveSet entries={entries} initialName={t(`diary.meals.${meal}`)} />;
}

function SaveSet({ entries, initialName }: { entries: DiaryEntry[]; initialName: string }) {
  const { t } = useTranslation();
  const c = useColors();
  const save = useSaveMealSet();
  const [name, setName] = useState(initialName);
  const [showError, setShowError] = useState(false);
  const checked = validateSetName(name);
  const total = setSummary(entries).kcal;

  const submit = () => {
    if ('error' in checked) {
      setShowError(true);
      return;
    }
    save.mutate({ name: checked.value, entries }, { onSuccess: () => router.back() });
  };

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <AppText variant="muted">{t('sets.intro')}</AppText>
      <Field
        label={t('sets.name')}
        placeholder={t('sets.namePlaceholder')}
        value={name}
        onChangeText={setName}
        error={showError && 'error' in checked ? t(`sets.errors.${checked.error}`) : null}
        autoCapitalize="sentences"
        returnKeyType="done"
        onSubmitEditing={submit}
      />
      <SectionTitle>{t('sets.contents')}</SectionTitle>
      <Card style={styles.list}>
        {entries.map((e, i) => (
          <View
            key={e.id}
            style={[
              styles.row,
              i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
            ]}
          >
            <View style={styles.flex}>
              <AppText numberOfLines={2}>{e.name}</AppText>
              {e.grams != null ? (
                <AppText variant="caption">
                  {t('common.grams', { value: formatNum(e.grams) })}
                </AppText>
              ) : null}
            </View>
            <AppText>{t('common.kcal', { value: formatNum(e.kcal) })}</AppText>
          </View>
        ))}
      </Card>
      <AppText variant="muted">{t('sets.total', { kcal: formatNum(total) })}</AppText>
      {save.isError ? <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText> : null}
      <Button title={t('sets.create')} onPress={submit} loading={save.isPending} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 32 },
  list: { paddingVertical: 4, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  flex: { flex: 1 },
});
