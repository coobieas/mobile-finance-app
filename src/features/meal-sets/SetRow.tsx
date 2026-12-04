import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatNum } from '@/lib/format';
import type { MealSetWithItems } from '@/repositories/meal-sets';
import { AppText } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

import { setSummary } from './model';

/**
 * A saved set in search: tapping it adds the foods, the cross beside it deletes the set.
 * Two sibling buttons rather than one inside the other, so a screen reader reaches both.
 */
export function SetRow({
  value: { set, items },
  first,
  onAdd,
  onDelete,
}: {
  value: MealSetWithItems;
  first: boolean;
  onAdd: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const c = useColors();
  const { names, kcal } = setSummary(items);
  const kcalText = formatNum(kcal);

  return (
    <View
      style={[
        styles.row,
        !first && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('sets.addLabel', { name: set.name, names, kcal: kcalText })}
        onPress={onAdd}
        style={({ pressed }) => [styles.text, { opacity: pressed ? 0.6 : 1 }]}
      >
        <AppText numberOfLines={2}>{set.name}</AppText>
        <AppText variant="caption" numberOfLines={2}>
          {t('sets.row', { names, kcal: kcalText })}
        </AppText>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('sets.delete', { name: set.name })}
        onPress={onDelete}
        hitSlop={8}
      >
        <AppText style={{ color: c.muted, fontSize: 20 }}>×</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  text: { flex: 1, gap: 2 },
});
