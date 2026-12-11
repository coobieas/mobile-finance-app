import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatNum } from '@/lib/format';
import type { MealSetWithItems } from '@/repositories/meal-sets';
import { AppText } from '@/ui/primitives';
import { useColors } from '@/ui/theme';

import { setSummary } from './model';

/**
 * A saved set in search: tapping it adds the foods, "Изменить" opens it for editing and the
 * cross deletes it. Sibling buttons rather than one inside another, so a screen reader reaches
 * each.
 */
export function SetRow({
  value: { set, items },
  first,
  onAdd,
  onEdit,
  onDelete,
}: {
  value: MealSetWithItems;
  first: boolean;
  onAdd: () => void;
  onEdit: () => void;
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
        accessibilityLabel={t('sets.edit', { name: set.name })}
        onPress={onEdit}
        hitSlop={8}
      >
        <AppText style={{ color: c.primary }}>{t('sets.editShort')}</AppText>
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
