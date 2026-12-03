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

Экран «Фото еды» уменьшает снимок до 1568 px по длинной стороне и пересжимает в JPEG, отправляет его на сервер распознавания и показывает ответ как черновик, который человек правит перед сохранением. Сервер — Supabase Edge Function `supabase/functions/estimate-photo`: она проверяет запрос, отправляет фото модели Claude со зрением и возвращает блюда с весом и КБЖУ в формате из `src/services/photo/parse.ts`. Ключ API модели хранится только на сервере, в приложении его нет.

Без адреса сервера в development-сборке работает демо-заглушка с явно помеченными примерами, а в релизной экран сообщает, что распознавание не подключено.

### Сервер распознавания фото

Нужны проект Supabase и ключ API Claude ([Claude Console](https://platform.claude.com/) → API keys).

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase secrets set ANTHROPIC_API_KEY=<ключ>   # или в панели Supabase: Edge Functions → Secrets
npx supabase functions deploy estimate-photo
```

Необязательные секреты: `PHOTO_MODEL` (по умолчанию `claude-opus-5-5`) и `PHOTO_EFFORT` (`low` по умолчанию, `medium` или `high`: точнее, но дольше и дороже). Новые значения секретов функция видит сразу, без повторного деплоя.

Затем укажите приложению адрес функции и publishable-ключ проекта (Project Settings → API Keys; этот ключ рассчитан на то, чтобы лежать в приложении):

```bash
EXPO_PUBLIC_PHOTO_ENDPOINT=https://<project-ref>.supabase.co/functions/v1/estimate-photo
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Локально — в `.env`, для сборок EAS — в переменных окружения проекта EAS.

Пока в приложении нет аккаунтов, функция ограничивает только частые повторы с одного адреса. Поэтому задайте месячный лимит расходов в Claude Console: это настоящий потолок трат, пока у каждого человека не появится своя квота.

Если модель отклонит фото по правилам безопасности, API само повторит запрос на рекомендованной запасной модели (`fallbacks: "default"`); если откажет и она, приложение покажет «еды не нашлось».

Проверка функции: `deno test`, `deno lint` и `deno check index.ts` в папке функции (их же запускает CI).

## Резервная копия

Пока данные хранятся только на телефоне, их можно сохранить в файл: «Профиль» → «Резервная копия» → «Сохранить копию», затем выбрать, куда положить файл (Файлы, Google Диск, мессенджер). Восстановить можно там же или с первого экрана после установки («Уже вели дневник? Восстановить из копии»). Восстановление объединяет данные: из двух версий одной записи остаётся более свежая.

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
supabase/        серверная функция распознавания фото (Deno)
__tests__/       тесты
test-utils/      тестовая база (sql.js), обёртки для экранов, заглушки expo-router, expo-camera и expo-image-manipulator
```
