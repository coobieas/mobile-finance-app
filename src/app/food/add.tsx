import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useAddEntry, useFoodDetails, useIsFavorite, useSetFavorite } from '@/data/hooks';
import { isMeal } from '@/db/schema';
import { eatenAtFor } from '@/features/entry/model';
import { defaultGrams, entryName, type FoodDetails } from '@/features/food/model';
import { PortionForm } from '@/features/food/PortionForm';
import { defaultMealFor, parseNumber } from '@/lib/format';
import { isLocalDate, toLocalDate } from '@/lib/local-date';
import { AppText, Button, CenterMessage } from '@/ui/primitives';

type Params = { ref?: string; meal?: string; date?: string; grams?: string; method?: string };

export default function AddFoodScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<Params>();
  const details = useFoodDetails(params.ref ?? '');

  if (details.isPending) return <CenterMessage loading />;
  if (details.isError) return <CenterMessage>{t('common.loadError')}</CenterMessage>;
  if (!details.data) return <CenterMessage>{t('food.notFound')}</CenterMessage>;
  return <AddFood details={details.data} params={params} />;
}

function AddFood({ details, params }: { details: FoodDetails; params: Params }) {
  const { t } = useTranslation();
  const add = useAddEntry();
  const favorite = useIsFavorite(details.ref);
  const setFavorite = useSetFavorite();
  const today = toLocalDate();
  const date = params.date && isLocalDate(params.date) ? params.date : today;

  return (
    <PortionForm
      details={details}
      initialMeal={isMeal(params.meal) ? params.meal : defaultMealFor(new Date())}
      initialGrams={defaultGrams(details, parseNumber(params.grams ?? ''))}
      submitLabel={t('entry.add')}
      submitting={add.isPending}
      submitError={add.isError}
      onSubmit={(v) =>
        add.mutate(
          {
            localDate: date,
            eatenAt: eatenAtFor(date, today),
            meal: v.meal,
            foodRef: details.ref,
            name: entryName(details),
            grams: v.grams,
            kcal: v.kcal,
            protein: v.protein,
            fat: v.fat,
            carbs: v.carbs,
            fiber: v.fiber,
            sugar: v.sugar,
            salt: v.salt,
            method: params.method === 'barcode' ? 'barcode' : 'search',
          },
          { onSuccess: () => router.dismissTo('/') },
        )
      }
      footer={
        <>
          {favorite.isSuccess ? (
            <Button
              variant="ghost"
              title={favorite.data ? t('food.favoriteRemove') : t('food.favoriteAdd')}
              loading={setFavorite.isPending}
              onPress={() => setFavorite.mutate({ ref: details.ref, on: !favorite.data })}
            />
          ) : null}
          {details.foodId ? (
            <Button
              variant="ghost"
              title={t('food.edit')}
              onPress={() =>
                router.push({
                  pathname: details.isRecipe ? '/recipe/edit' : '/food/edit',
                  params: { id: details.foodId! },
                })
              }
            />
          ) : null}
          {details.fromOff ? (
            <AppText variant="caption">{t('search.offAttribution')}</AppText>
          ) : null}
        </>
      }
    />
  );
}
