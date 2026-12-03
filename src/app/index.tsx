import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { mealValues } from '@/db/schema';
import { toLocalDate } from '@/lib/local-date';

export default function TodayScreen() {
  const { t } = useTranslation();
  const today = toLocalDate();

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.date}>{today}</Text>
      <Text style={styles.placeholder}>{t('today.placeholder')}</Text>
      {mealValues.map((meal) => (
        <View key={meal} style={styles.meal}>
          <Text style={styles.mealTitle}>{t(`today.meals.${meal}`)}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12 },
  date: { fontSize: 13, opacity: 0.6 },
  placeholder: { fontSize: 15 },
  meal: { padding: 16, borderRadius: 12, backgroundColor: 'rgba(127,127,127,0.12)' },
  mealTitle: { fontSize: 17, fontWeight: '600' },
});
