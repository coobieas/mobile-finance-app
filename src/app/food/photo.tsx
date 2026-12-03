import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ActivityIndicator,
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { useAddEntries, usePhotoEstimate } from '@/data/hooks';
import { usePhotoClient } from '@/data/photo-context';
import { isMeal, mealValues, type Meal } from '@/db/schema';
import { eatenAtFor } from '@/features/entry/model';
import {
  draftFromEstimate,
  draftTotal,
  validatePhotoItems,
  withGrams,
  withNutrient,
  type NutrientField,
  type PhotoItemDraft,
  type PhotoItemError,
} from '@/features/photo/model';
import { defaultMealFor, formatNum } from '@/lib/format';
import { isLocalDate, toLocalDate } from '@/lib/local-date';
import { PhotoRequestError, type PhotoError } from '@/services/photo/client';
import { preparePhoto, type PreparedPhoto } from '@/services/photo/prepare';
import { Field, Segmented } from '@/ui/form';
import { SectionTitle } from '@/ui/list';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

type Params = { meal?: string; date?: string };
type Problem = PhotoError['kind'] | 'camera_denied' | 'camera_blocked' | 'read';

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  // The photo is scaled down and compressed again before upload (preparePhoto).
  quality: 0.8,
  exif: false,
};

/**
 * Photo of a meal → dishes with weight and nutrition from the recognition server → an
 * editable draft → diary entries. Nothing is saved until the person confirms the draft.
 */
export default function FoodPhotoScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const params = useLocalSearchParams<Params>();
  const client = usePhotoClient();
  const estimate = usePhotoEstimate();
  const addEntries = useAddEntries();
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [items, setItems] = useState<PhotoItemDraft[] | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [meal, setMeal] = useState<Meal>(
    isMeal(params.meal) ? params.meal : defaultMealFor(new Date()),
  );

  const recognize = async (asset: ImagePicker.ImagePickerAsset) => {
    setPhotoUri(asset.uri);
    setItems(null);
    setProblem(null);
    setShowErrors(false);
    setPreparing(true);
    let photo: PreparedPhoto;
    try {
      photo = await preparePhoto(asset.uri);
    } catch {
      setProblem('read');
      return;
    } finally {
      setPreparing(false);
    }
    setPhotoUri(photo.uri);
    estimate.mutate(
      { base64: photo.base64, mimeType: photo.mimeType },
      {
        onSuccess: (result) => setItems(draftFromEstimate(result)),
        onError: (error) =>
          setProblem(error instanceof PhotoRequestError ? error.error.kind : 'server'),
      },
    );
  };

  const handle = async (result: ImagePicker.ImagePickerResult) => {
    if (!result.canceled && result.assets[0]) await recognize(result.assets[0]);
  };
  const busy = preparing || estimate.isPending;

  // Android may close the app while the camera is open; the photo then arrives on restart.
  const onPendingResult = useEffectEvent(handle);
  useEffect(() => {
    ImagePicker.getPendingResultAsync().then((result) => {
      if (result && 'canceled' in result) onPendingResult(result);
    });
  }, []);

  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setProblem(permission.canAskAgain ? 'camera_denied' : 'camera_blocked');
      return;
    }
    handle(await ImagePicker.launchCameraAsync(PICKER_OPTIONS));
  };
  const pickPhoto = async () => handle(await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS));

  const validation = items ? validatePhotoItems(items) : null;
  const save = () => {
    if (!validation?.entries) {
      setShowErrors(true);
      return;
    }
    const today = toLocalDate();
    const date = params.date && isLocalDate(params.date) ? params.date : today;
    addEntries.mutate(
      validation.entries.map((e) => ({
        localDate: date,
        eatenAt: eatenAtFor(date, today),
        meal,
        foodRef: null,
        name: e.name,
        grams: e.grams,
        kcal: e.kcal,
        protein: e.protein,
        fat: e.fat,
        carbs: e.carbs,
        method: 'photo' as const,
      })),
      { onSuccess: () => router.dismissTo('/') },
    );
  };

  const update = (key: string, change: (item: PhotoItemDraft) => PhotoItemDraft) =>
    setItems((list) => list && list.map((item) => (item.key === key ? change(item) : item)));
  const total = items ? draftTotal(items) : null;

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {!items ? <AppText variant="muted">{t('photo.intro')}</AppText> : null}

      {photoUri ? (
        <Image
          source={{ uri: photoUri }}
          accessibilityLabel={t('photo.preview')}
          style={[styles.preview, { backgroundColor: c.card }]}
          resizeMode="cover"
        />
      ) : null}

      {busy ? (
        <View style={styles.row}>
          <ActivityIndicator />
          <AppText variant="muted">{t('photo.recognizing')}</AppText>
        </View>
      ) : null}

      {problem ? (
        <Card>
          <AppText style={{ color: c.danger }}>{t(`photo.problems.${problem}`)}</AppText>
          {problem === 'camera_blocked' ? (
            <Button
              variant="secondary"
              title={t('photo.openSettings')}
              onPress={() => Linking.openSettings()}
            />
          ) : null}
        </Card>
      ) : null}

      {items ? (
        <>
          {client.demo ? <AppText style={{ color: c.warning }}>{t('photo.demo')}</AppText> : null}
          <SectionTitle>{t('photo.resultTitle')}</SectionTitle>
          <AppText variant="caption">{t('photo.resultHint')}</AppText>
          {items.map((item) => (
            <ItemEditor
              key={item.key}
              item={item}
              error={showErrors ? validation?.errors[item.key] : undefined}
              onChange={(change) => update(item.key, change)}
              onRemove={() => setItems((list) => list && list.filter((i) => i.key !== item.key))}
            />
          ))}
          {items.length === 0 ? (
            <AppText variant="muted">{t('photo.allRemoved')}</AppText>
          ) : (
            <>
              {total ? (
                <AppText variant="heading" testID="photo-total">
                  {t('photo.total', {
                    kcal: formatNum(total.kcal),
                    protein: formatNum(total.protein),
                    fat: formatNum(total.fat),
                    carbs: formatNum(total.carbs),
                  })}
                </AppText>
              ) : null}
              <AppText variant="caption">{t('photo.meal')}</AppText>
              <Segmented
                options={mealValues.map((value) => ({ value, label: t(`diary.meals.${value}`) }))}
                value={meal}
                onChange={setMeal}
              />
              {addEntries.isError ? (
                <AppText style={{ color: c.danger }}>{t('common.saveError')}</AppText>
              ) : null}
              <Button title={t('photo.add')} onPress={save} loading={addEntries.isPending} />
            </>
          )}
        </>
      ) : null}

      <View style={styles.actions}>
        <Button
          variant={items ? 'secondary' : 'primary'}
          title={items ? t('photo.retake') : t('photo.takePhoto')}
          onPress={takePhoto}
          disabled={busy}
          style={styles.action}
        />
        <Button
          variant="secondary"
          title={t('photo.pickPhoto')}
          onPress={pickPhoto}
          disabled={busy}
          style={styles.action}
        />
      </View>
    </ScrollView>
  );
}

function ItemEditor({
  item,
  error,
  onChange,
  onRemove,
}: {
  item: PhotoItemDraft;
  error?: PhotoItemError;
  onChange: (change: (item: PhotoItemDraft) => PhotoItemDraft) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const numeric = { keyboardType: 'decimal-pad', inputMode: 'decimal' } as const;
  const nutrient = (field: NutrientField) => (
    <View style={styles.flex}>
      <Field
        label={t(`photo.${field}`)}
        value={item[field]}
        onChangeText={(text) => onChange((i) => withNutrient(i, field, text))}
        {...numeric}
      />
    </View>
  );

  return (
    <Card>
      <View style={styles.nameRow}>
        <View style={styles.flex}>
          <Field
            label={t('photo.name')}
            value={item.name}
            onChangeText={(name) => onChange((i) => ({ ...i, name }))}
            autoCapitalize="sentences"
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('photo.remove')}
          onPress={onRemove}
          hitSlop={8}
          style={styles.remove}
        >
          <AppText style={{ color: c.danger, fontSize: 22 }}>×</AppText>
        </Pressable>
      </View>
      <AppText variant="caption">{t(`photo.confidence.${item.confidence}`)}</AppText>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Field
            label={t('photo.grams')}
            value={item.grams}
            onChangeText={(text) => onChange((i) => withGrams(i, text))}
            {...numeric}
          />
        </View>
        {nutrient('kcal')}
      </View>
      <View style={styles.row}>
        {nutrient('protein')}
        {nutrient('fat')}
        {nutrient('carbs')}
      </View>
      {error ? (
        <AppText style={{ color: c.danger }}>{t(`photo.itemErrors.${error}`)}</AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  preview: { width: '100%', aspectRatio: 4 / 3, borderRadius: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  flex: { flex: 1 },
  remove: { height: 48, justifyContent: 'center', paddingHorizontal: 4 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  action: { flexGrow: 1, flexBasis: '45%' },
});
