# Technical Specification (SPEC): Лендинг салона красоты и Telegram-бот (Node.js)

**Версия:** 1.0  
**Основано на:** `beauty_salon_landing_prd.md`  
**Стек бэкенда и бота:** Node.js (LTS 20+), Express, grammY (или Telegraf)

---

## 1. Архитектура системы

Система состоит из двух основных компонентов, взаимодействующих по протоколу HTTPS:
1. **Frontend (Landing Page + Quiz Engine):** Статический сайт (HTML5/CSS3/Vanilla JS или SPA на React/Vue), отвечающий за отображение контента, логику ветвления квиза и отправку данных.
2. **Backend + Telegram Bot (Node.js):** Единый сервис (или два модуля в одном процессе), который:
   - Принимает HTTP POST-запросы с заявками от фронтенда.
   - Валидирует данные и отсеивает спам.
   - Сохраняет резервную копию заявки (локальная БД SQLite / JSON-лог / Google Sheets).
   - Отправляет отформатированное сообщение в Telegram-чат администратора.
   - Обрабатывает нажатия inline-кнопок администратором в Telegram (смена статуса заявки).

```
[Клиент (Браузер)] 
       │ (HTTPS POST /api/v1/leads)
       ▼
[Nginx Reverse Proxy (SSL)]
       │
       ▼
[Node.js Server (Express + Validation + Rate Limit)]
       ├──► [Резервное хранилище (SQLite / Логи)]
       └──► [Telegram Bot Module (grammY)] ──► [Telegram Bot API] ──► [Чат Администратора]
```

---

## 2. Технологический стек (Node.js)

* **Runtime:** Node.js v20+ (ES Modules)
* **Web Framework:** `express` (легковесный REST API)
* **Telegram Bot Framework:** `grammy` (современный, типизированный, отличная поддержка middleware и retry)
* **Валидация данных:** `zod` (строгая проверка входящего JSON)
* **Безопасность:** `helmet`, `cors`, `express-rate-limit`
* **Логирование:** `pino` (структурированные JSON-логи)
* **Резервное хранение:** `better-sqlite3` (легкая файловая БД для хранения истории лидов без поднятия отдельного сервера БД)
* **Управление переменными окружения:** `dotenv`

---

## 3. Структура проекта (Backend)

```text
beauty-salon-backend/
├── src/
│   ├── config/
│   │   └── env.js              # Валидация и экспорт переменных окружения
│   ├── bot/
│   │   ├── bot.js              # Инициализация инстанса grammY
│   │   ├── formatter.js        # Форматирование HTML-сообщений и экранирование символов
│   │   └── callbacks.js        # Обработка inline-кнопок (Взять в работу / Записан)
│   ├── api/
│   │   ├── routes/
│   │   │   └── leads.route.js  # Роут POST /api/v1/leads
│   │   ├── validators/
│   │   │   └── lead.schema.js  # Zod-схемы для Ветки А и Ветки Б
│   │   └── middlewares/
│   │       ├── rateLimit.js    # Защита от спама (например, 5 запросов / 15 мин с 1 IP)
│   │       └── errorHandler.js # Глобальный обработчик ошибок
│   ├── db/
│   │   └── database.js         # Инициализация SQLite и сохранение лидов
│   └── app.js                  # Точка входа (запуск Express и Bot)
├── .env.example                # Шаблон переменных окружения
├── package.json
└── README.md
```

---

## 4. Спецификация API

### 4.1. Создание заявки
* **Endpoint:** `POST /api/v1/leads`
* **Content-Type:** `application/json`

#### Тело запроса (Payload)

**Общая структура:**
```json
{
  "branch": "fast_booking | smart_selection",
  "client": {
    "name": "Анна",
    "phone": "+998901234567",
    "telegramUsername": "@anna_beauty",
    "contactMethod": "telegram | whatsapp | call",
    "comment": "Волосы ниже плеч, недавно делала осветление."
  },
  "quizData": {
    "category": "Волосы",
    "service": "Спа-уход / Холодное восстановление",
    "goal": "Восстановить сухие и поврежденные волосы",
    "master": "Топ-мастер",
    "preferredDate": "Завтра",
    "preferredTime": "Вечер (17:00–21:00)"
  },
  "meta": {
    "bonus": "Скидка 10% на первый визит",
    "sourceUrl": "https://salon-domain.uz/",
    "honeypot": ""
  }
}
```

#### Правила валидации (Zod)
* `branch`: строго `'fast_booking'` или `'smart_selection'`.
* `client.name`: строка, 2–50 символов.
* `client.phone`: строка, соответствие регулярному выражению международного формата (очистка от лишних символов на бэкенде).
* `client.telegramUsername`: опционально, строка до 35 символов.
* `client.contactMethod`: `'telegram' | 'whatsapp' | 'call'`.
* `meta.honeypot`: **обязательно пустая строка** (если заполнено — тихо возвращаем `200 OK`, но в Telegram не отправляем, так как это бот-спамер).

#### Коды ответов
* `200 OK`: Заявка принята, сохранена в БД и отправлена в Telegram.
  ```json
  { "success": true, "leadId": 1042, "message": "Заявка успешно отправлена" }
  ```
* `400 Bad Request`: Ошибка валидации полей.
  ```json
  { "success": false, "errors": [{ "field": "client.phone", "message": "Некорректный формат телефона" }] }
  ```
* `429 Too Many Requests`: Превышен лимит запросов с одного IP.
* `500 Internal Server Error`: Внутренняя ошибка сервера (при этом заявка всё равно должна быть залогирована).

---

## 5. Спецификация Telegram-бота (Node.js)

### 5.1. Безопасность форматирования
Все пользовательские строки (`name`, `comment`, `telegramUsername`) перед вставкой в HTML-шаблон сообщения **обязаны** проходить экранирование символов `<`, `>`, `&`, чтобы избежать ошибок парсинга Telegram API (`400 Bad Request: can't parse entities`).

### 5.2. Интерактивные кнопки для администратора (Inline Keyboard)
Чтобы администратор мог удобно управлять потоком заявок прямо в Telegram, к каждому сообщению прикрепляется клавиатура:

* Начальное состояние:
  * `[ ⏳ Взять в работу ]` (`callback_data: "status:in_progress:<leadId>"`)
  * `[ ❌ Отмена / Спам ]` (`callback_data: "status:cancelled:<leadId>"`)
* После нажатия «Взять в работу» бот редактирует сообщение (добавляет внизу: *«В работе у: @admin_username»*) и меняет кнопки на:
  * `[ ✅ Клиент записан ]` (`callback_data: "status:booked:<leadId>"`)
  * `[ ❌ Отмена ]` (`callback_data: "status:cancelled:<leadId>"`)

### 5.3. Надежность доставки (Retry-механизм)
При отправке сообщения через `bot.api.sendMessage`:
* Использовать плагин `@grammyjs/auto-retry` (или собственный цикл с экспоненциальной задержкой: 1с -> 3с -> 5с).
* Если Telegram API недоступен после 3 попыток, заявка помечается в SQLite со статусом `delivery_failed`, а ошибка пишется в `error.log`. Фоновый процесс (cron/interval раз в 5 минут) пытается доотправить неотправленные заявки.

---

## 6. Спецификация Frontend-интеграции

### 6.1. Управление состоянием квиза (Quiz State)
На клиенте состояние хранится в едином JS-объекте:
```javascript
const quizState = {
  currentStep: 0,
  history: [], // стек для работы кнопки "Назад"
  branch: null,
  answers: {},
  preselectedMaster: null // заполняется при клике "Записаться к этому мастеру" на лендинге
};
```

### 6.2. Логика предвыбора мастера
При клике на карточку мастера на лендинге вызывается функция `openQuizWithMaster(masterName, category)`:
1. Устанавливается `branch = 'fast_booking'`.
2. Предзаполняются `answers.category` и `answers.master`.
3. Квиз открывается сразу на шаге выбора конкретной услуги или времени.

### 6.3. UX при отправке формы
* При клике на «Отправить заявку» кнопка переходит в состояние `disabled` со спиннером (защита от двойного клика).
* При получении `200 OK` срабатывают события аналитики (`quiz_lead_sent`) и показывается экран благодарности.
* При сетевой ошибке выводится понятное сообщение с резервной ссылкой на прямой чат в Telegram (`https://t.me/<salon_admin>`).

---

## 7. Переменные окружения (`.env`)

```env
# Server
PORT=3000
NODE_ENV=production
ALLOWED_ORIGINS=https://your-salon-domain.uz,http://localhost:5173

# Telegram Bot
BOT_TOKEN=1234567890:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
ADMIN_CHAT_ID=-1001234567890

# Security
RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUESTS=5
```

---

## 8. Развертывание (Deployment)

1. **Сервер:** VPS (Ubuntu 22.04/24.04) с установленным Node.js 20 LTS.
2. **Процесс-менеджер:** `PM2` для автоматического перезапуска Node.js приложения при сбоях и перезагрузке сервера (`pm2 start src/app.js --name beauty-bot`).
3. **Веб-сервер:** `Nginx` в качестве Reverse Proxy (проксирование `/api/` на `localhost:3000`, раздача статики лендинга напрямую) с бесплатным SSL-сертификатом от Let's Encrypt (`Certbot`).