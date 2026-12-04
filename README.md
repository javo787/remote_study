# Learnio — интерфейс онлайн-преподавания

Next.js 15 (App Router) · TypeScript · Tailwind · Auth.js v5 · MongoDB. Три зоны: публичный сайт, кабинет студента, кабинет преподавателя и админ-панель.

## Запуск

```bash
npm install
cp .env.example .env.local   # задайте AUTH_SECRET: openssl rand -base64 32
npm run dev                  # http://localhost:3000  → редирект на /en
```

Без `MONGODB_URI` приложение работает на встроенном in-memory хранилище (данные сбрасываются при перезапуске) — для разработки базы не нужно.

Проверки: `npm run typecheck`, `npm run lint`, `npm run build`.

## Демо-аккаунты (пароль `demo1234`)

| Роль | Email | Старт |
|---|---|---|
| Студент | `student@learnio.dev` | `/en/dashboard` |
| Преподаватель | `teacher@learnio.dev` | `/en/teacher` |
| Админ | `admin@learnio.dev` | `/en/admin` |

## Структура

- `src/app/[locale]/(public)` — лендинг, каталог курсов, преподаватели, вход/регистрация/сброс пароля
- `src/app/[locale]/(portal)/dashboard` — студент: обзор, курсы (live/recorded), календарь, сохранённое, сертификаты, сообщения, настройки
- `src/app/[locale]/(portal)/teacher` — курсы + конструктор, студенты, расписание, задания, аналитика, отзывы, сообщения
- `src/app/[locale]/(portal)/admin` — пользователи, курсы + модерация, финансы, сертификаты, настройки платформы
- `src/app/api` — `auth/[...nextauth]`, `certificates/[id]/pdf` (генерация PDF через pdf-lib)
- `src/features/*` — предметные модули; `src/components/{ui,layout}` — UI-кит и каркас
- `src/server/{db,dal,cache,auth.ts}` — хранилище (MongoDB / in-memory), слой доступа (DTO + проверка прав), кэш, сессии
- `src/lib/{rbac,i18n,date,cn}.ts`, `src/config/navigation.ts`, `src/middleware.ts` (локаль + проверка наличия сессии)
- Токены дизайна — `src/app/globals.css` (#ff8a00 / #ff6a3d, светлая/тёмная тема); языки: en, ru, tg, uz

Авторизация проверяется на сервере: `verifySession` / `requireRole` в layout и `assertPermission` в DAL. Middleware — только первая линия.

## Данные: MongoDB Atlas

- `src/server/db/connect.ts` — один `MongoClient` на процесс (кэш в `globalThis`, пул 10), `ignoreUndefined`.
- `src/server/db/mongo.ts` — коллекции + индексы при старте: уникальные `id`/`email`/`code`, составные под запросы DAL, **TTL** на `lessonLog.expireAt` (180 дней) — чтобы уложиться в 512 МБ M0.
- `src/server/db/memory.ts` — тот же интерфейс на `mingo` (локально и в тестах).
- DAL: явные проекции (`fields`), без `passwordHash` в выдаче; у курса денормализованы `lessonsCount`/`minutes` — списки не тянут массив `modules`; сообщения в отдельной коллекции, у диалога — `lastText`/`lastAt`.
- При пустой базе подсеивается демо (отключить: `SEED_DEMO=false`).

## Деплой

**Oracle Cloud (Frankfurt) + Docker:** заполните `.env` (`AUTH_SECRET`, `MONGODB_URI`, `SEED_DEMO=false`), затем `docker compose up -d --build` — поднимаются приложение (standalone, непривилегированный пользователь, healthcheck `/api/health`) и Redis (кэш публичных данных, LRU 256 МБ). Перед хостом — Cloudflare (proxied DNS, SSL «Full»).

**Vercel (MVP):** задайте те же переменные в проекте; `REDIS_URL` можно не указывать (кэш в памяти процесса). Регион функций — `fra1`.

`/api/health` отвечает 200/503 с проверкой БД — его же можно пинговать ботом, чтобы Render не засыпал.

**Видео уроков** — YouTube (unlisted): в конструкторе курса вставляется ссылка, хранится id, студенту показывается `youtube-nocookie` плеер. **Картинки** — `cloudinaryUrl()` в `src/lib/media.ts` (`f_auto,q_auto`, включается переменной `NEXT_PUBLIC_CLOUDINARY_CLOUD`).

## Ограничения (это прототип интерфейса)

- **MongoDB-адаптер не прогонялся против живого Atlas** (в среде разработки не было доступа к mongod): логика проверена на in-memory двойнике с тем же интерфейсом; перед продакшеном сделайте smoke-тест на Atlas (регистрация, создание курса, сообщения).
- Заглушки: отправка email / «забыли пароль», подписка на рассылку, кнопки «Join» для live-занятий, оплата; настройки платформы сохраняются, но нигде не применяются.
- Не реализовано из целевой схемы: Firebase Auth/FCM (сейчас Auth.js + пароли в БД), Socket.io-чат / cron / генерация PDF на отдельном сервисе Render (чат и PDF пока работают внутри приложения).
- Фильтрация по времени (календарь, аналитика) и текстовый поиск выполняются в JS после выборки по индексам — для M0 достаточно; при росте перенести в запросы/агрегации и денормализованные счётчики.
- Переводы tg/uz черновые и частично на английском (fallback). Язык по умолчанию — `en`.
- Не добавляйте `loading.tsx` на уровень `(portal)`: на Next 15.5.x из-за него около 40% клиентских переходов «зависали». Для медленных блоков используйте `<Suspense>`. Prefetch у ссылок отключён по умолчанию (`src/components/ui/Link.tsx`) — все страницы зависят от сессии.
