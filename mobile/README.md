# Anvil Academy — приложение для учеников

Expo (SDK 58), Android и iOS. Карточки и домашние задания работают без интернета и отправляются, когда появляется связь.
Вход — с аккаунтом сайта: почта и пароль, Google, на iPhone ещё Apple. Регистрации в приложении нет:
аккаунт, с которым никто не регистрировался на сайте, приложение не пускает и не создаёт.

**Сначала выкатите на сайт эту же версию кода:** приложению нужны адреса `/api/mobile/v1/*`.

## Запуск

```bash
cd mobile
npm ci
cp .env.example .env.local    # адрес сайта
npx expo start                # открыть в Expo Go (без входа через Google и Apple)
```

APK для проверки на телефоне (нужен бесплатный аккаунт Expo):

```bash
npx eas-cli build --platform android --profile preview
```

## Вход через Google и Apple

Работает только в собранном приложении (APK или сборка для iPhone), не в Expo Go.
Пока значения Google не заданы, кнопки Google нет, остальное работает.

**Google**

1. Firebase → Authentication → Sign-in method: Google включён (как для сайта).
2. Firebase → Project settings → Your apps → добавить **Android**: пакет `tj.anvilacademy.student` и SHA-1 ключа,
   которым подписана сборка (`npx eas-cli credentials`, платформа Android). После публикации в Google Play добавьте
   и SHA-1 из Play Console → App signing.
3. Там же добавить **iOS**: bundle ID `tj.anvilacademy.student`.
4. Взять два ID: web — Authentication → Google → Web SDK configuration; iOS — Google Cloud Console → Credentials
   (или `CLIENT_ID` в `GoogleService-Info.plist`).
5. Записать их в `.env.local` и в `eas.json` (в `env` нужных профилей), затем пересобрать:

```json
"EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID": "….apps.googleusercontent.com",
"EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID": "….apps.googleusercontent.com"
```

Файлы `google-services.json` не нужны.

**Apple** (только iPhone и iPad)

1. Нужен платный аккаунт Apple Developer — тот же, что для входа через Apple на сайте, иначе это будут разные люди.
2. Firebase → Authentication → Apple включён, iOS-приложение из пункта 3 добавлено.
3. Право «Sign in with Apple» сборка EAS включает сама.

Для Android бесплатная библиотека Google использует старый Google Sign-In SDK: в новых версиях Google его убрала.
Сейчас это работает; если перестанет, заменить нужно только `src/data/social.ts`.

## Проверки

```bash
npm ci && cd mobile && npm ci    # тестам нужны и зависимости сайта
npm run typecheck
npm test
```

## Устройство

| Папка | Что внутри |
|---|---|
| `app/` | экраны |
| `src/core/` | работа без интернета: очередь ответов, черновики, синхронизация (без React, с тестами) |
| `src/data/` | телефон: SQLite, вход (Firebase, Google, Apple), камера |
| `../src/lib/` | общее с сайтом: расписание повторений (FSRS), переводы |

Правила, которые стоит знать:

- ответы по карточкам, данные без интернета, засчитываются до 7 дней назад;
- опоздание по домашнему заданию определяется по времени, когда работа дошла до сервера;
- при выходе из аккаунта неотправленное остаётся на телефоне и уйдёт после следующего входа того же ученика.

## Чего пока нет

Колоды с вводом ответа, вход через Apple на Android, уведомления, тесты и экзамены, уроки и библиотека.

## Перед публикацией в магазинах

- Идентификатор `tj.anvilacademy.student` (в `app.json`) после первой публикации изменить нельзя.
- Нужна ссылка на политику конфиденциальности.
- Личный аккаунт Google Play: перед публикацией 12 тестировщиков в течение 14 дней.
- Apple: в заметках для проверки укажите, что курсы — очные занятия в классе, а код курса записывает ученика в группу; дайте тестовый аккаунт ученика.
