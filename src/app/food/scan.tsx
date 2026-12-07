import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, View } from 'react-native';

import { useBarcodeLookup } from '@/data/hooks';
import { barcodeFromScan, FOOD_BARCODE_TYPES, normalizeBarcode } from '@/lib/barcode';
import { userFoodRef } from '@/lib/food-ref';
import { OffRequestError, type OffError } from '@/services/off/client';
import { Field } from '@/ui/form';
import { SectionTitle } from '@/ui/list';
import { AppText, Button, Card } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

type Params = { meal?: string; date?: string };

/** Why a looked-up barcode did not lead to a food. */
interface Problem {
  barcode: string;
  kind: OffError['kind'] | 'save';
}

const BARCODE_TYPES = [...FOOD_BARCODE_TYPES];

/**
 * Finds a food by its barcode: the camera, or the digits typed by hand when there is no
 * camera access or the code is damaged. Opens the portion screen for the food it finds.
 */
export default function BarcodeScanScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const params = useLocalSearchParams<Params>();
  const target = { meal: params.meal ?? '', date: params.date ?? '' };
  const [permission, requestPermission] = useCameraPermissions();
  const lookup = useBarcodeLookup();
  const [torch, setTorch] = useState(false);
  const [typed, setTyped] = useState('');
  const [typedInvalid, setTypedInvalid] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  // The camera keeps reporting the code many times a second; this drops repeats before the
  // state update that stops scanning has landed. It stays set until the person scans again.
  const busy = useRef(false);

  const find = (barcode: string) => {
    busy.current = true;
    setProblem(null);
    lookup.mutate(
      { barcode, fallbackName: t('search.offUnnamed', { barcode }) },
      {
        onSuccess: (id) =>
          router.replace({
            pathname: '/food/add',
            params: { ...target, ref: userFoodRef(id), method: 'barcode' },
          }),
        onError: (error) =>
          setProblem({
            barcode,
            kind: error instanceof OffRequestError ? error.error.kind : 'save',
          }),
      },
    );
  };

  const onScanned = ({ type, data }: BarcodeScanningResult) => {
    if (busy.current) return;
    const barcode = barcodeFromScan(type, data);
    if (barcode) find(barcode); // a misread fails the check digit: keep scanning
  };

  const findTyped = () => {
    // The keyboard's search key works while the button is disabled: one lookup at a time, or
    // the same product could be downloaded and saved twice.
    if (lookup.isPending) return;
    const barcode = normalizeBarcode(typed);
    setTypedInvalid(!barcode);
    if (barcode) find(barcode);
  };

  const scanAgain = () => {
    setProblem(null);
    lookup.reset();
    busy.current = false;
  };

  const scanning = !problem && lookup.isIdle;

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      {!permission ? (
        <View style={[styles.camera, styles.center, { backgroundColor: c.card }]}>
          <ActivityIndicator />
        </View>
      ) : permission.granted ? (
        <>
          <View style={styles.camera}>
            <CameraView
              testID="barcode-camera"
              accessibilityLabel={t('scan.cameraLabel')}
              style={StyleSheet.absoluteFill}
              facing="back"
              enableTorch={torch}
              barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
              onBarcodeScanned={scanning ? onScanned : undefined}
            />
            <View pointerEvents="none" style={[styles.frame, { borderColor: c.primary }]} />
          </View>
          <View style={styles.row}>
            <AppText variant="muted" style={styles.flex}>
              {t('scan.hint')}
            </AppText>
            <Button
              variant="secondary"
              title={torch ? t('scan.torchOff') : t('scan.torchOn')}
              onPress={() => setTorch((on) => !on)}
            />
          </View>
        </>
      ) : (
        <Card style={styles.card}>
          <AppText>
            {permission.canAskAgain ? t('scan.permissionText') : t('scan.permissionDenied')}
          </AppText>
          {permission.canAskAgain ? (
            <Button title={t('scan.permissionButton')} onPress={() => requestPermission()} />
          ) : (
            <Button title={t('scan.openSettings')} onPress={() => Linking.openSettings()} />
          )}
        </Card>
      )}

      {lookup.isPending ? (
        <View style={styles.row}>
          <ActivityIndicator />
          <AppText variant="muted">
            {t('scan.looking', { barcode: lookup.variables.barcode })}
          </AppText>
        </View>
      ) : null}

      {problem ? (
        <Card style={styles.card}>
          <AppText style={{ color: c.danger }}>{problemText(t, problem)}</AppText>
          {problem.kind === 'not_found' || problem.kind === 'no_nutrition' ? (
            <Button
              title={t('scan.createFood')}
              onPress={() =>
                router.replace({
                  pathname: '/food/edit',
                  params: { ...target, barcode: problem.barcode },
                })
              }
            />
          ) : (
            <Button title={t('common.retry')} onPress={() => find(problem.barcode)} />
          )}
          <Button variant="secondary" title={t('scan.scanAgain')} onPress={scanAgain} />
        </Card>
      ) : null}

      <SectionTitle>{t('scan.manualTitle')}</SectionTitle>
      <Field
        label={t('scan.codeLabel')}
        placeholder={t('scan.codePlaceholder')}
        value={typed}
        onChangeText={(value) => {
          setTyped(value);
          setTypedInvalid(false);
        }}
        error={typedInvalid ? t('scan.invalidCode') : null}
        keyboardType="number-pad"
        inputMode="numeric"
        returnKeyType="search"
        onSubmitEditing={findTyped}
      />
      <Button
        variant="secondary"
        title={t('scan.find')}
        onPress={findTyped}
        disabled={lookup.isPending || typed.trim() === ''}
      />

      <AppText variant="caption">{t('search.offAttribution')}</AppText>
    </ScrollView>
  );
}

/** i18next's own type: the one inferred from useTranslation gets too deep for tsc. */
type T = TFunction;

function problemText(t: T, { barcode, kind }: Problem): string {
  switch (kind) {
    case 'not_found':
      return t('scan.notFound', { barcode });
    case 'no_nutrition':
      return t('scan.noNutrition', { barcode });
    case 'save':
      return t('common.saveError');
    default:
      return t(`search.offErrors.${kind}`);
  }
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  camera: { height: 280, borderRadius: 16, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  frame: {
    position: 'absolute',
    left: '12%',
    right: '12%',
    top: '30%',
    bottom: '30%',
    borderWidth: 2,
    borderRadius: 12,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
  card: { gap: 12 },
});
