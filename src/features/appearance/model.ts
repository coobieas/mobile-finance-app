/** The app's look: follow the phone, or always light or dark. */
export const themeValues = ['auto', 'light', 'dark'] as const;
export type ThemePreference = (typeof themeValues)[number];

/** Stored per device in app_meta, like reminders, so it is not part of backups. */
export const THEME_META_KEY = 'theme';

/** The stored value, or "follow the phone" when there is none or it is unknown. */
export function parseThemePreference(text: string | null): ThemePreference {
  return themeValues.find((value) => value === text) ?? 'auto';
}

export function isDarkTheme(preference: ThemePreference, systemDark: boolean): boolean {
  return preference === 'auto' ? systemDark : preference === 'dark';
}
