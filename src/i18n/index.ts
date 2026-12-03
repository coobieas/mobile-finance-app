import { getLocales } from 'expo-localization';
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import ru from './ru.json';

export const resources = {
  ru: { translation: ru },
} as const;

export const defaultLanguage = 'ru';

/** Picks the first device language we have translations for, otherwise Russian. */
export function pickLanguage(deviceLanguages: (string | null | undefined)[]): string {
  const supported = Object.keys(resources);
  return (
    deviceLanguages.find((lang): lang is string => !!lang && supported.includes(lang)) ??
    defaultLanguage
  );
}

if (!i18n.isInitialized) {
  // The default instance is what react-i18next hooks read from.
  // eslint-disable-next-line import/no-named-as-default-member
  i18n.use(initReactI18next).init({
    resources,
    lng: pickLanguage(getLocales().map((l) => l.languageCode)),
    fallbackLng: defaultLanguage,
    interpolation: { escapeValue: false },
    returnNull: false,
  });
}

export default i18n;
