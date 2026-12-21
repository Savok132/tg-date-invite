# 💌 InviteTG — Конструктор інтерактивних запрошень для Telegram Web і Mini App

Повноцінний аналог `DoveInvite`, який відкривається прямо всередині **Telegram Web**, Telegram Desktop і мобільного Telegram.

## Що вміє
- **Темний стартовий екран із піксельними сердечками** та великим серцем, на яке треба натиснути.
- **Персоналізована картка** з 3 режимами:
  - **Зображення** (власне фото з автостисканням або милі готові ілюстрації);
  - **Голосове** (запис прямо з мікрофона або завантаження аудіо) + **3 анімовані скіни**: **Вініл**, **CD-диск**, **Касета** (з демо-мелодією, якщо аудіо ще не записане);
  - **Кружок** (запис відео-кружка прямо з вебкамери або завантаження MP4/WebM з кільцем прогресу!).
- **Грайливий екран виходу** (*«Почекай, ти дійсно хочеш піти?»*).
- **Головне питання з кнопкою «Ні», яка тікає** від курсора/пальця, а котики обіймаються сильніше й розлітаються сердечка.
- **Конструктор етапів плану побачення** (до 5 варіантів на етап, емодзі, сортування, скільки завгодно етапів).
- **Анімований «принтер квитків»** зі штрих-кодом, датою, часом, місцем, обраним планом, кнопкою **«Додати в календар»** (`.ics` для Apple/Outlook і **Google Calendar**) та полем для коментаря.
- **Сповіщення в Telegram**: коли вона відповість, бот миттєво надішле тобі в чат її вибір і кількість спроб натиснути «Ні»!
- **4 кольорові теми**: Рожевий, Персиковий, Лавандовий, Кремовий.

---

## 1. Локальний запуск (перевірити прямо зараз)

```bash
npm install
npm run dev
```

Відкрий `http://localhost:5173`. У dev-режимі вже вбудований локальний API (зберігає запрошення, медіа і відповіді в `.local-data/`), тому все працює одразу без налаштування хмари!

---

## 2. Безкоштовний деплой на Cloudflare Workers (ПОВНИЙ режим із ботом, медіа і сповіщеннями)

> Free tier Cloudflare Workers дає 100 000 запитів/день, HTTPS-домен `*.workers.dev` (обов'язково для Telegram Mini App!) і 1 ГБ у KV без банківської картки.

### Крок A. Створи Telegram-бота
1. Відкрий **@BotFather** у Telegram → `/newbot` → задай назву й username (наприклад, `my_date_invite_bot`).
2. Скопіюй отриманий **Bot Token**.
3. Виконай `/newapp` у `@BotFather`, обери свого бота, задай коротку назву (`short_name`, наприклад `invite`) — поки що можна вказати будь-який URL, а після деплою оновимо його на твій `https://tg-date-invite.<subdomain>.workers.dev`.

### Крок B. Задеплой через Wrangler
```bash
npx wrangler login
npx wrangler kv namespace create INVITES_KV
```
Встав отриманий `id` у [`wrangler.jsonc`](wrangler.jsonc) замість `REPLACE_WITH_YOUR_KV_NAMESPACE_ID`.

Там само у `vars` заповни:
```jsonc
"vars": {
  "TELEGRAM_BOT_USERNAME": "my_date_invite_bot",
  "MINI_APP_SHORT_NAME": "invite"
}
```

Додай секрети й задеплой:
```bash
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npm run deploy
```

### Крок C. Привʼяжи Webhook і кнопку меню в Telegram
Заміни `<TOKEN>`, `<WORKER_URL>` і `<WEBHOOK_SECRET>` на свої:
```bash
curl "https://api.telegram.org/bot<TOKEN>/setWebhook?url=<WORKER_URL>/api/telegram/webhook&secret_token=<WEBHOOK_SECRET>"
```
Також у `@BotFather` (`/mybots` → твій бот → `Bot Settings` → `Menu Button` → `Configure menu button`) вкажи `<WORKER_URL>`.

Після цього:
- Напиши боту `/start` — він покаже твій **Chat ID** і кнопку **«Відкрити конструктор»**.
- Кожне створене запрошення матиме готове посилання `https://t.me/<bot>/<short_name>?startapp=<id>`, яке відкривається прямо в **Telegram Web** і на телефоні!

---

## 3. Швидкий статичний деплой на GitHub Pages (без бекенду і бота)

У репозиторії вже є готовий workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):
1. Запуш проєкт у GitHub-репозиторій (гілка `main`).
2. У налаштуваннях репозиторію: **Settings → Pages → Source: GitHub Actions**.
3. Готово! У статичному режимі всі тексти, етапи, тема й квиток кодуються прямо в посиланні (`#data=...`).

> Примітка: завантаження власних фото, голосових і відео-кружків та push-сповіщення в Telegram працюють у повному режимі **Cloudflare Workers** (або локально через `npm run dev`).
