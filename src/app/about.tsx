import Constants from 'expo-constants';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet } from 'react-native';

import { AppText, Button, Card } from '@/ui/primitives';

const OFF_SITE = 'https://world.openfoodfacts.org';

/** What the app keeps, what it sends where, and where its numbers come from. */
export default function AboutScreen() {
  const { t } = useTranslation();
  const version = Constants.expoConfig?.version;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Card>
        <AppText variant="heading">{t('app.name')}</AppText>
        {version ? <AppText variant="muted">{t('about.version', { version })}</AppText> : null}
      </Card>

      <Card>
        <AppText variant="heading">{t('about.dataTitle')}</AppText>
        <AppText>{t('about.data')}</AppText>
        <Button
          variant="ghost"
          title={t('about.backup')}
          onPress={() => router.push('/backup')}
          style={styles.start}
        />
      </Card>

      <Card>
        <AppText variant="heading">{t('about.networkTitle')}</AppText>
        <AppText>{t('about.networkOff')}</AppText>
        <AppText>{t('about.networkPhoto')}</AppText>
        <AppText>{t('about.networkNothingElse')}</AppText>
      </Card>

      <Card>
        <AppText variant="heading">{t('about.sourcesTitle')}</AppText>
        <AppText>{t('about.off')}</AppText>
        <Button
          variant="ghost"
          title={t('about.openOff')}
          onPress={() => WebBrowser.openBrowserAsync(OFF_SITE)}
          style={styles.start}
        />
        <AppText>{t('about.formula')}</AppText>
        <AppText>{t('about.photo')}</AppText>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 40 },
  start: { alignSelf: 'flex-start' },
});
