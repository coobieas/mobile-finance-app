import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useAddEntry } from '@/data/hooks';
import { mealValues, type Meal } from '@/db/schema';
import { EntryForm } from '@/features/entry/EntryForm';
import { eatenAtFor, emptyEntryDraft } from '@/features/entry/model';
import { defaultMealFor } from '@/lib/format';
import { isLocalDate, toLocalDate } from '@/lib/local-date';

const isMeal = (value: unknown): value is Meal =>
  typeof value === 'string' && (mealValues as readonly string[]).includes(value);

export default function NewEntryScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ meal?: string; date?: string }>();
  const add = useAddEntry();
  const today = toLocalDate();
  const date = params.date && isLocalDate(params.date) ? params.date : today;
  const [initial] = useState(() =>
    emptyEntryDraft(isMeal(params.meal) ? params.meal : defaultMealFor(new Date())),
  );

  return (
    <EntryForm
      initial={initial}
      submitLabel={t('entry.add')}
      submitting={add.isPending}
      submitError={add.isError}
      onSubmit={(v) =>
        add.mutate(
          {
            localDate: date,
            eatenAt: eatenAtFor(date, today),
            meal: v.meal,
            foodRef: null,
            name: v.name,
            grams: v.grams,
            kcal: v.kcal,
            protein: v.protein,
            fat: v.fat,
            carbs: v.carbs,
            method: v.method,
          },
          { onSuccess: () => router.back() },
        )
      }
    />
  );
}
