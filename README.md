# Learnio — интерфейс онлайн-преподавания

Next.js 15 (App Router) · TypeScript · Tailwind · Auth.js v5. Три зоны: публичный сайт, кабинет студента, кабинет преподавателя и админ-панель.

## Запуск

```bash
npm install
cp .env.example .env.local   # задайте AUTH_SECRET: openssl rand -base64 32
npm run dev                  # http://localhost:3000  → редирект на /en
```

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
- `src/server/{db,dal,auth.ts}` — данные, слой доступа (DTO + проверка прав), сессии
- `src/lib/{rbac,i18n,date,cn}.ts`, `src/config/navigation.ts`, `src/middleware.ts` (локаль + проверка наличия сессии)
- Токены дизайна — `src/app/globals.css` (#ff8a00 / #ff6a3d, светлая/тёмная тема); языки: en, ru, tg, uz, ar (RTL)

Авторизация проверяется на сервере: `verifySession` / `requireRole` в layout и `assertPermission` в DAL. Middleware — только первая линия.

## Ограничения (это прототип интерфейса)

- **База данных in-memory**: сид-данные живут в памяти процесса и сбрасываются при перезапуске. Для продакшена замените `src/server/db` и `src/server/dal/*` (интерфейсы DTO сохранятся).
- Заглушки: отправка email / «забыли пароль», подписка на рассылку, кнопки «Join» для видео-занятий, настройки платформы (сохраняются, но нигде не применяются), оплата.
- Переводы tg/uz/ar — черновые и частично на английском (fallback); нужна проверка носителями. В PDF сертификата арабский текст откатывается на английские подписи (шрифт Inter).
- Язык по умолчанию — `en`.
- Не добавляйте `loading.tsx` на уровень `(portal)`: на Next 15.5.x из-за него около 40% клиентских переходов «зависали». Для медленных блоков используйте `<Suspense>`. Prefetch у ссылок отключён по умолчанию (`src/components/ui/Link.tsx`) — все страницы зависят от сессии.
