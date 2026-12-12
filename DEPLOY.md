# Деплой Anvil Academy

Данные живут в **MongoDB Atlas**, а не на сервере. Поэтому сервер (Render или Oracle) можно в любой момент пересоздать, ничего не потеряв.

## Что выбрать

| | Render (бесплатно) | Oracle Cloud (бесплатно) |
|---|---|---|
| Карта | не нужна | нужна (кредитная, не предоплаченная и не с PIN) |
| Сон | засыпает через 15 мин без заходов, просыпается ≈ минуту | не засыпает |
| Часы | 750 ч в месяц **на весь аккаунт Render** | без лимита часов |
| Домен и HTTPS | `*.onrender.com` готов | нужен свой домен (скрипт сам выпустит сертификат) |
| Подходит для | показать и проверить | настоящие уроки и экзамены |

Для экзамена сон — плохой вариант: ученик, у которого сервер заснул, ждёт минуту. Если на этом же Render-аккаунте уже живёт meditur и его не дают засыпать пингом, 750 часов на два сервиса не хватит.

У Oracle своя ловушка: бесплатную машину Oracle считает «простаивающей» и может забрать, если за 7 дней нагрузка процессора, сети и памяти меньше 20 %. У школьной платформы с 15 учениками так вполне может быть. Данные при этом целы (они в Atlas): создайте машину заново и запустите скрипт ещё раз.

## 1. MongoDB Atlas (один раз, нужен для обоих вариантов)

1. Кластер у вас уже есть («Remote-study», M0).
2. **Database Access** → Add New Database User: имя и пароль, роль *Read and write to any database*. Пароль без `@ : / ?` — иначе их придётся кодировать в ссылке.
3. **Network Access** → Add IP Address:
   - для Render: `0.0.0.0/0` (у бесплатного Render нет постоянного адреса; защита — пароль);
   - для Oracle: только IP вашей машины.
4. **Clusters → Connect → Drivers** → скопируйте ссылку вида `mongodb+srv://USER:PASSWORD@…mongodb.net/?retryWrites=true&w=majority` и подставьте свой пароль. Это `MONGODB_URI`.

## 2. Firebase (вход и первый админ)

Без Firebase в настоящей базе нет способа получить админа: демо-аккаунтов там нет специально.

1. console.firebase.google.com → ваш проект → **Authentication → Sign-in method**: включите *Email/Password* и *Google*.
2. **Authentication → Settings → Authorized domains**: добавьте адрес сайта (`anvil-academy.onrender.com` или свой домен). Без этого вход не заработает.
3. **Project settings → Your apps → Web**: скопируйте `apiKey` и `projectId`.
4. Первый админ: в `ADMIN_EMAILS` впишите свою почту. Админом вы станете при первом входе с **подтверждённой** почтой (Google подтверждает её сам). Дальше роли меняются в админке.

Переменные: `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` (это `PROJECT_ID.firebaseapp.com`), `ADMIN_EMAILS`. Push-уведомления (`APP_ID`, `VAPID_KEY`, сервисный аккаунт) можно добавить позже.

## 3а. Render

1. Дашборд Render → **New → Blueprint** → выберите репозиторий `javo787/remote_study`, ветку с `render.yaml`.
2. Render спросит значения: `MONGODB_URI`, три `NEXT_PUBLIC_FIREBASE_*`, `ADMIN_EMAILS`. `AUTH_SECRET` он сгенерирует сам.
3. Подождите сборку. Откройте адрес сервиса и добавьте его в Firebase (шаг 2.2).
4. Каждый `git push` в эту ветку пересобирает сайт сам.

Значения из шага 2 Render спрашивает только при создании. Позже их меняют вручную: сервис → **Environment**.

Не подтверждено: документация Render не говорит, можно ли на бесплатном тарифе собирать из Dockerfile. Если Blueprint откажет, замените в `render.yaml` `plan: free` на платный тариф. Ещё на бесплатном тарифе закрыта исходящая почта (порты 25, 465, 587): у нас письма уходят через Firebase, так что это не мешает.

## 3б. Oracle Cloud из GitHub Codespaces

Что понадобится: домен (например `school.example.com`), аккаунт Oracle Cloud.

**Машина.** Oracle Cloud → Compute → Instances → Create. Образ Ubuntu 22.04 или 24.04, форма `VM.Standard.A1.Flex` (Always Free, до 2 OCPU и 12 ГБ). Регион — домашний, другой для Always Free нельзя. SSH-ключ: сначала сделайте его в Codespaces (ниже), здесь вставьте **публичную** часть. Затем в VCN → Security List → Ingress Rules откройте TCP **80 и 443** для `0.0.0.0/0`.

**DNS.** Создайте A-запись `school.example.com` → публичный IP машины. Если домен в Cloudflare, поставьте режим «DNS only» (серая тучка) на время первого запуска.

**Codespaces.** На GitHub: репозиторий → **Code → Codespaces → Create codespace** на ветке с этим файлом. В его терминале:

```bash
# 1. Ключ для входа на машину. Публичную часть вставьте в Oracle при создании машины.
ssh-keygen -t ed25519 -f ~/.ssh/oracle -N ""
cat ~/.ssh/oracle.pub

# 2. Настройки. Файл не попадёт в Git, это закрыто в .gitignore.
cat > .env.production.local <<'EOF'
AUTH_SECRET=
AUTH_TRUST_HOST=true
MONGODB_URI=
MONGODB_DB=anvil_academy
SEED_DEMO=false
DEMO_ACCOUNTS=off
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
ADMIN_EMAILS=
EOF
# впишите значения; AUTH_SECRET получите так:  openssl rand -base64 32

# 3. Проверка на настоящей базе (создаёт и сам удаляет временную базу в Atlas).
export MONGODB_URI='…ваша ссылка…'
npm ci && npm run test:mongo

# 4. Запуск. Первый раз идёт дольше: собирается образ.
./deploy/oracle.sh ubuntu@IP_МАШИНЫ school.example.com
```

Скрипт ставит Docker, открывает порты на машине, кладёт код и настройки, поднимает приложение, Redis и Caddy (он сам получает HTTPS-сертификат) и ждёт, пока `/api/health` ответит. Обновление: закоммитьте и запустите шаг 4 снова.

Скрипт отправляет **последний коммит**, а не несохранённые правки.

## После запуска: проверьте руками

Это никто не проверял на настоящих сервисах (ни Atlas, ни Firebase, ни Render, ни Oracle).

1. Вход через Google с вашей почтой → в меню виден раздел администратора.
2. Админка → пользователи → сделайте учителя. Учитель создаёт курс и на странице «Студенты курса» получает код.
3. Второй аккаунт (ученик) вводит код на странице «Тесты».
4. Учитель создаёт и открывает тест. Ученик проходит его с телефона.
5. Атлас → Browse Collections: появились `tests`, `attempts`, `joinCodes`; в `activity` и `lessonLog` у индексов есть TTL.

## Если что-то не так

- **Вход не работает, в консоли ошибка домена** → адрес сайта не добавлен в Authorized domains (шаг 2.2).
- **Сайт не открывается, ошибка базы** → в Network Access нет адреса сервера; проверьте логин и пароль в ссылке.
- **Oracle: нет ответа по домену** → порты 80 и 443 в Security List; DNS ещё не обновился; логи: `ssh -i ~/.ssh/oracle ubuntu@IP 'cd anvil && sudo docker compose -p anvil logs --tail 80'`.
- **Render: сервис «не слушает порт»** → в Environment должен быть `PORT=3000`.
