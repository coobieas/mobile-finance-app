This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## This project

Calorie-tracking app (iOS + Android). UI language is Russian; all user-facing strings go through i18n (`src/i18n/ru.json`), never hard-coded.

- Local-first: data lives in SQLite (`src/db/schema.ts`, Drizzle). After changing the schema run `npm run db:generate` and commit the new files in `drizzle/`; never edit generated migrations.
- Every table row: UUID `id` from `newId()` (`src/lib/id.ts`), `created_at` / `updated_at` / `deleted_at` as ISO UTC strings. Delete = set `deleted_at`.
- Diary days are grouped by `local_date` (`src/lib/local-date.ts`), never by the UTC timestamp.
- Diary entries store a snapshot of name and nutrition; foods are referenced by `FoodRef` (`builtin:<id>` / `food:<uuid>`).
- Screens read and write data only through the hooks in `src/data/hooks.ts`, which call repositories in `src/repositories/`; never import `db` in a screen. Repositories take a `Db` argument so tests can pass an in-memory sql.js database (`test-utils/test-db.ts`).
- Pure logic (formulas, form validation, parsing) lives outside components (`src/domain/`, `src/features/*/model.ts`, `src/lib/`) and has unit tests.
- Use the themed components in `src/ui/` (`AppText`, `Button`, `Field`, `Choice`…) and `useColors()` instead of hard-coded colors, so dark mode keeps working. Text colors keep 4.5:1 contrast on background, cards and grey controls in both modes; `__tests__/ui-accessibility.test.tsx` checks this, so change a theme color only together with that test passing. Give every icon-only button an `accessibilityLabel`, and make a value made of several texts (label, number, unit) one `accessible` element with a full label.
- Screen tests: `renderWithApp` from `test-utils/render.tsx` and the expo-router mock in `test-utils/router-mock.ts` (call `resetRouterMock()` in `beforeEach`). Testing Library 14 is async: `await render`, `await fireEvent…`. Tests must pass in any order: check with `npx jest --randomize`.
- Food search matches on `foods.search_name` (`normalizeSearch`: lower case, ё → е), because SQLite `LIKE`/`LOWER` only fold ASCII. Set it whenever a food's name or brand changes.
- Open Food Facts (`src/services/off/`): at most 15 product reads and 10 searches a minute per user, enforced client-side; search runs only on an explicit action, never per keystroke. The parser accepts both the v3.5+ `nutrition.aggregated_set` shape and the older `nutriments` `_100g` keys. Products the user opens are cached in `foods` (source `off`); editing one makes it `user` and later downloads leave it alone. Show the ODbL attribution wherever OFF data is listed.
- Barcode scanner (`src/app/food/scan.tsx`, expo-camera): turn camera results into cache keys with `barcodeFromScan` (UPC-E expanded, UPC-A → EAN-13, check digit verified) and typed codes with `normalizeBarcode`. Look up the user's own foods by barcode before Open Food Facts (`useBarcodeLookup`), so known products work offline and spend no requests. Stop scanning after the first valid code until the person acts. Screen tests mock expo-camera with `test-utils/camera-mock.ts` (`setCameraPermission()` in `beforeEach`). The camera can only be checked on a device with a development build.
- Photo recognition (`src/services/photo/`, `src/app/food/photo.tsx`): the server contract is documented in `parse.ts`; every answer goes through `parsePhotoEstimate` and is shown as an editable draft (`src/features/photo/model.ts`) before anything is saved, with `method: 'photo'`. The endpoint comes from `EXPO_PUBLIC_PHOTO_ENDPOINT` (plus the Supabase publishable key in `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, sent as `apikey`); without it development builds use the demo client, whose dishes are labelled examples, and release builds hide the photo button (`PhotoClient.available`). Never put model or API keys in the app. Photos are scaled to 1568 px on the long edge and re-encoded as JPEG before upload (`preparePhoto`, expo-image-manipulator; release native objects when done). Package labels go through the same server with `task: 'label'` (`PhotoClient.readLabel`, `parseLabelReading`): the model only copies the printed table, the server scales it to 100 g (`toLabel`), and `LabelPhotoCard` fills the food editor through `applyLabel`; nothing is saved until the person saves the form. Camera and gallery picking is shared in `usePhotoPicker`. Screen tests pass a fake `PhotoClient` as the fourth argument of `renderWithApp`, mock expo-image-picker, and mock expo-image-manipulator with `test-utils/image-manipulator-mock.ts` (`setManipulatorResult()` in `beforeEach`).
- Photo server (`supabase/functions/estimate-photo/`, Deno): two tasks, `meal` (default, what older apps send) and `label`; pure logic in `estimate.ts` (no imports; tested by Jest in `__tests__/photo-server.test.ts`), the request handler in `handler.ts` with the SDK client injected (tested by `deno test`), wiring in `index.ts`. Dependencies are pinned in its `deno.json`. The model key is the Supabase secret `ANTHROPIC_API_KEY`. Keep the response in the contract of `src/services/photo/parse.ts`. Run `deno test`, `deno lint` and `deno check index.ts` in that folder after changing it.
- Backup (`src/app/backup.tsx`): a JSON file of the person's rows from every table in `BACKUP_TABLES` (`src/features/backup/model.ts`), deleted rows included. `parseBackup` checks each row against the Drizzle columns, so a new column needs no backup code, but a change older apps cannot read needs a `BACKUP_FORMAT` bump. `restoreBackup` merges in one transaction: newer `updatedAt` wins, rows take this device's user id, and the profile, one weight and one set of measurements per day, one favorite per food and OFF products by barcode are matched by meaning. A new table must be added to `BACKUP_TABLES` and to the restore order. File I/O lives in `src/services/backup/files.ts` (expo-file-system, expo-sharing, expo-document-picker); screen tests mock that module.
- Table export (`src/app/export.tsx`): CSV built by `src/features/export/model.ts` (`toCsv`: `;` separator, decimal comma via `formatNum`, UTF-8 BOM, CRLF, text that starts like a formula prefixed with `'`). Share files through `src/services/share-file.ts` (`shareTextFile`, `shareCsvFile`); screen tests mock that module.
- Meal reminders (`src/app/reminders.tsx`, expo-notifications, local only): settings are per device in `app_meta` (`REMINDERS_META_KEY`), not in backups. `planReminders` (`src/features/reminders/model.ts`) makes one-off DATE notifications for `REMINDER_DAYS` days with ids `meal-<meal>-<local_date>`, skipping today's meals that are already logged, plus the weigh-in reminder with its own switch (`weigh-<local_date>`, every day or one weekday, none today once the weight is logged; a tap opens the profile); `ReminderSync` in the root layout reschedules them whenever the settings or today's diary change, and opens food search when one is tapped. Ask for permission only when the person turns reminders on; `scheduleReminders` never asks. Screen tests mock expo-notifications with `test-utils/notifications-mock.ts` (`resetNotifications()` in `beforeEach`); any test that renders the root layout needs that mock too.
- Water (`water_logs`, one row per glass; `WaterCard` in the diary): the plus adds `profiles.water_glass_ml` (one of `GLASS_SIZES_ML`, default 250, picked on the same screen as the goal and saved at once); the optional daily goal is `profiles.water_goal_ml` (null = none), set in `src/app/water-goal.tsx`; stats show the average of finished days with water and the days at the goal (`waterSummary`), and nothing for a period without water; `parseWaterGoal` reads litres or ml within `WATER_GOAL_MIN_ML`–`WATER_GOAL_MAX_ML`, and the suggested value is `EFSA_DRINKS_ML` (EFSA adequate intake of total water minus about a fifth from food), never a made-up number.
- Activity (`src/app/activity.tsx`, `activity_logs`): workouts with the burned kcal the person types in (from a watch or tracker; no MET tables until there is a real source). `profiles.activity_to_target` (off by default, because the norm's activity level already counts usual workouts) adds the day's burned kcal to the diary's norm through `dayTarget` (`src/features/activity/model.ts`); stats keep comparing with the plain norm.
- Meal sets (`meal_sets`, `meal_set_items`; `src/app/meal-set.tsx`, `src/features/meal-sets/`): a meal saved under a name as snapshots of its entries, added to any meal from food search (`addMealSetToDiary`, entries a millisecond apart so they keep their order). Unlike recipes they are not foods and have no per-100 g values.
- Body measurements (`measurements`; `src/app/measurements.tsx`, `src/features/measurements/model.ts`): waist, hips and chest in cm, one row per local day (`setMeasurementsForDay` replaces it, like weights; backup restore matches by day too), every field optional, 30–250 cm. They are in backups and in the CSV day rows. The chart (`measureChart`) and the weight chart share the scale in `src/lib/chart-scale.ts`.
- Weight pace (`src/features/profile/trend.ts`, shown by `WeightTrendText` in the profile): least squares slope of the last `TREND_DAYS` days of weighings in kg per week, null below `TREND_MIN_WEIGHINGS` or `TREND_MIN_SPAN_DAYS`; `goalForecast` counts the target day from the last weighing and gives no date past `FORECAST_MAX_DAYS`. Always label it as an estimate.
- Intermittent fasting (`fasts`; `src/app/fasting.tsx`, `src/features/fasting/`): times are UTC instants, not `local_date`; at most one open fast (`startFast` returns the open one). The optional "target reached" notification has the fixed id `fast-end` and is scheduled and cancelled by the screen through `src/services/fasting/notifications.ts` (permission asked only when turned on; meal reminders only touch `meal-` and `weigh-` ids). Restore sets `notify` to false, since notifications belong to the device, and ends every open fast but the latest at the start of the next one. `FastBanner` shows an open fast on today's diary. Tests of the fasting screen mock expo-notifications.
- Day notes (`day_notes`; `src/app/note.tsx`, `src/features/notes/model.ts`): one note per local day, at most `NOTE_MAX` characters, an empty text removes it (`setNote(..., null)`). Backup restore matches them by day like weights; the CSV day rows have a note column (`toCsv` quotes and formula-escapes it).
- Fiber, sugars and salt (`fiber100`/`sugar100`/`salt100` on `foods`; `fiber`/`sugar`/`salt` on diary entries and meal set items, g): optional, and null means unknown, never zero. `forGrams` leaves unknown ones out, `computeRecipe` knows one only when every ingredient has it, and whatever saves a row passes `allExtras` / `per100Of` so a value that became unknown is cleared. Day sums go through `sumExtras`, which flags partial sums; the diary says so (`DayExtras`) and shows the WHO references `WHO_FIBER_MIN_G` / `WHO_SALT_MAX_G` (none for sugar: WHO limits free sugars, labels give total sugars). OFF salt falls back to sodium × 2.5 (EU 1169/2011). The entries CSV has their columns; day rows do not, since partial sums would mislead.
- Recipes are rows in `foods` with source `recipe`; their per-100 g values are computed from `recipe_items` (`computeRecipe`, spread over the cooked weight) when the recipe is saved and recounted by `refreshRecipesUsing` when an ingredient's values change (`useSaveFood`, `useSaveOffProduct`), so search and the portion screen treat them like any food. Edit them only in the recipe editor, never through `updateFood`.
- Charts: draw with react-native-svg through `src/ui/line-chart.tsx` (2 px line, markers with a ring in the card color, hairline gridlines, axis text in text colors, never the series color). Every chart gets an `accessibilityLabel` that states its numbers in words, and a list of the same values elsewhere (day rows, the weight log).
- Russian plurals: avoid `{{count}}` sentences that need plural forms (Hermes may lack `Intl.PluralRules`); phrase strings so the number needs no agreement.
- Before finishing: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
