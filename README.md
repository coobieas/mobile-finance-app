# Калории — приложение для подсчёта калорий

Кроссплатформенное приложение (iOS и Android) для дневника питания: ручной ввод, база продуктов, сканер штрихкодов, распознавание еды по фото и расчёт дневной нормы калорий и БЖУ.

Данные хранятся локально в SQLite (local-first). Схема с первого дня готова к синхронизации с облаком: UUID, метки времени, мягкое удаление, `user_id`.

## Стек

- React Native 0.88 + Expo SDK 58, TypeScript, Expo Router (`src/app/`)
- expo-sqlite + Drizzle ORM (схема в `src/db/schema.ts`, миграции в `drizzle/`)
- Zustand, TanStack Query
- i18next (строки в `src/i18n/ru.json`)
- Jest + jest-expo + Testing Library, ESLint, Prettier

## Запуск

```bash
npm install
npx expo start
```

Проект использует нативные модули, поэтому для телефона нужна development build, а не Expo Go:

```bash
npx eas-cli@latest login
npx eas-cli@latest init            # один раз: привязать проект к аккаунту Expo
npx eas-cli@latest build --profile development --platform android
```

## Команды

| Команда                 | Что делает                                        |
| ----------------------- | ------------------------------------------------- |
| `npm test`              | юнит-тесты                                        |
| `npm run test:coverage` | тесты с отчётом о покрытии (`coverage/`)          |
| `npm run typecheck`     | проверка типов                                    |
| `npm run lint`          | ESLint                                            |
| `npm run format`        | Prettier                                          |
| `npm run db:generate`   | новая миграция после изменения `src/db/schema.ts` |

## Распознавание по фото

Экран «Фото еды» отправляет снимок на сервер распознавания (по плану это Supabase Edge Function перед моделью со зрением) и показывает ответ как черновик, который человек правит перед сохранением. Адрес сервера задаётся при сборке:

```bash
EXPO_PUBLIC_PHOTO_ENDPOINT=https://<project>.supabase.co/functions/v1/estimate-photo
```

Без адреса в development-сборке работает демо-заглушка с явно помеченными примерами, а в релизной экран сообщает, что распознавание не подключено. Формат запроса и ответа описан в `src/services/photo/parse.ts`.

## Структура

```text
src/
  app/           экраны (Expo Router): дневник, поиск, сканер штрихкодов, фото еды, продукты, рецепты, статистика, профиль
  data/          хуки данных (TanStack Query) и доступ к базе для экранов
  db/            схема и клиент SQLite
  domain/        расчёт нормы калорий и БЖУ, без React и базы
  features/      логика и формы отдельных экранов
  i18n/          переводы
  lib/           даты (local_date), UUID, ссылки на продукты, форматирование
  repositories/  чтение и запись в базу
  stores/        состояние сессии (Zustand)
  ui/            тема и общие компоненты
drizzle/         сгенерированные миграции (не править руками)
__tests__/       тесты
test-utils/      тестовая база (sql.js), обёртки для экранов, заглушки expo-router и expo-camera
```
