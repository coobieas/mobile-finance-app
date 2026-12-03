import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useAddEntry, useEntry } from '@/data/hooks';
import { mealValues, type Meal } from '@/db/schema';
import { EntryForm } from '@/features/entry/EntryForm';
import {
  draftFromEntry,
  eatenAtFor,
  emptyEntryDraft,
  type EntryDraft,
} from '@/features/entry/model';
import { defaultMealFor } from '@/lib/format';
import { isLocalDate, toLocalDate } from '@/lib/local-date';
import { CenterMessage } from '@/ui/primitives';

type Params = { meal?: string; date?: string; copy?: string };

const isMeal = (value: unknown): value is Meal =>
  typeof value === 'string' && (mealValues as readonly string[]).includes(value);

/** Manual entry. With `copy`, starts from an earlier entry's numbers (repeat from recents). */
export default function NewEntryScreen() {
  const params = useLocalSearchParams<Params>();
  const source = useEntry(params.copy ?? '');
  const meal = isMeal(params.meal) ? params.meal : defaultMealFor(new Date());

  if (params.copy && source.isPending) return <CenterMessage loading />;
  const initial = source.data ? { ...draftFromEntry(source.data), meal } : emptyEntryDraft(meal);
  return <NewEntry initial={initial} params={params} />;
}

function NewEntry({ initial, params }: { initial: EntryDraft; params: Params }) {
  const { t } = useTranslation();
  const add = useAddEntry();
  const today = toLocalDate();
  const date = params.date && isLocalDate(params.date) ? params.date : today;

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
          { onSuccess: () => router.dismissTo('/') },
        )
      }
    />
  );
}
