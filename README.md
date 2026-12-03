# SABLE — Лендинг салона красоты с интерактивным квизом и Telegram-ботом

Веб-приложение салона эстетики и ухода **SABLE**, реализованное по `prd.md`, `spec.md` и `design.md` (журнальная дизайн-система Anti-Slop + Node.js API + Telegram-бот на `grammY` + резервное хранилище SQLite).

## Возможности

- **Editorial Landing Page (Mobile-First):**
  - Асимметричный Hero-экран с арочной фотографией и мягким комплиментом на первый визит (`−10%`).
  - Меню услуг с табами категорий и мгновенной передачей выбранной услуги в квиз.
  - Галерея мастеров (`scroll-snap` на мобильных, асимметричная сетка на десктопе) с автоподстановкой имени мастера в квиз (`openQuizWithMaster`).
  - Интерактивный слайдер **До / После**, фильтруемое портфолио (WebP + lazy loading) с лайтбоксом и кнопкой *«Хочу так же»*, отзывы, атмосфера интерьера, FAQ-аккордеон и карта проезда.
- **Интерактивный входной квиз (Drawer на десктопе / Bottom Sheet со свайпом на мобильных):**
  - Деликатный автозапуск через 4.5 секунды или при прокрутке на 25%, сохранение закрытия в `sessionStorage` (не открывается повторно) и сворачивание в компактную кнопку.
  - Две полноценные ветки без тупиков: **Быстрая запись (Ветка А)** и **Умный подбор услуги с экраном рекомендации (Ветка Б)** + история переходов для кнопки «Назад».
  - Автомаска телефона (`+998`), выбор канала связи (`Telegram / WhatsApp / Звонок`), Focus Trap, `Esc`, защита от двойной отправки и фолбэк-ссылка на прямой чат в Telegram при сетевой ошибке.
- **Backend + Telegram Bot (Node.js ESM):**
  - `POST /api/v1/leads` с `zod`-валидацией, `helmet`, `cors`, `express-rate-limit` и тихим `honeypot`-фильтром спама.
  - Обязательное резервное сохранение каждой заявки в SQLite (`node:sqlite`, WAL-режим).
  - Безопасное HTML-экранирование пользовательских строк, retry с экспоненциальной паузой (`1с → 3с → 5с`), запись сбоев в `logs/error.log` и фоновая доотправка неотправленных заявок каждые 5 минут.
  - Inline-кнопки администратора в Telegram: `⏳ Взять в работу` → `✅ Клиент записан` / `❌ Отмена / Спам` с обновлением статуса в сообщении и БД.

## Быстрый старт

1. Установите зависимости (требуется Node.js 22.5+ / 24 LTS):
   ```bash
   npm install
   ```

2. Создайте файл `.env` на основе `.env.example` и укажите реальные `BOT_TOKEN` и `ADMIN_CHAT_ID`:
   ```bash
   cp .env.example .env
   ```

3. Запустите сервер разработки:
   ```bash
   npm run dev
   ```
   Откройте [http://localhost:3000](http://localhost:3000).
   > Если `BOT_TOKEN` еще не заполнен, сервер запустится в локальном режиме с сохранением всех заявок в SQLite (`./data/leads.db`) без падения — после добавления `BOT_TOKEN` и `ADMIN_CHAT_ID` заявки сразу начнут приходить в Telegram.

4. Запустите автотесты:
   ```bash
   npm test
   ```

## Структура проекта

```text
├── public/                 # Статический фронтенд (HTML/CSS/JS + WebP изображения)
│   ├── css/                # tokens.css, main.css, quiz.css
│   ├── js/                 # data.js, analytics.js, quiz.js, main.js
│   ├── images/             # Оптимизированные WebP-фотографии + og-preview.jpg
│   └── index.html
├── src/
│   ├── api/
│   │   ├── middlewares/    # rateLimit.js, errorHandler.js
│   │   ├── routes/         # leads.route.js
│   │   └── validators/     # lead.schema.js
│   ├── bot/                # bot.js, formatter.js, callbacks.js
│   ├── config/             # env.js
│   ├── db/                 # database.js (SQLite backup)
│   ├── utils/              # logger.js (Pino + error.log)
│   └── app.js
├── tests/                  # Автотесты API, валидации, HTML-экранирования, retry и callbacks
├── deploy/                 # nginx.conf.example
├── ecosystem.config.cjs    # PM2 конфигурация
└── .env.example
```

## Развертывание (VPS Ubuntu + PM2 + Nginx)

```bash
pm2 start ecosystem.config.cjs
pm2 save
```
Пример конфигурации Reverse Proxy с SSL (Certbot) находится в `deploy/nginx.conf.example`.
