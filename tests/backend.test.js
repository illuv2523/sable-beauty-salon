import test from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from '../src/db/database.js';
import { formatLeadMessage, escapeHtml, buildLeadKeyboard } from '../src/bot/formatter.js';
import { createTelegramService } from '../src/bot/bot.js';
import { registerCallbacks } from '../src/bot/callbacks.js';
import { createApp } from '../src/app.js';

const silentLogger = {
  info() {},
  warn() {},
  error() {},
  writeErrorLog() {},
};

const validSmartPayload = {
  branch: 'smart_selection',
  client: {
    name: 'Анна <script>alert(1)</script>',
    phone: '+998 (90) 123-45-67',
    telegramUsername: 'anna_beauty',
    contactMethod: 'telegram',
    comment: 'Волосы ниже плеч & недавно делала осветление > 2 мес.',
  },
  quizData: {
    category: 'Волосы',
    service: 'Спа-уход / Холодное восстановление',
    goal: 'Восстановить сухие и поврежденные волосы',
    master: 'Топ-мастер',
    preferredDate: 'Завтра',
    preferredTime: 'Вечер (17:00–21:00)',
  },
  meta: {
    bonus: 'Скидка 10% на первый визит',
    sourceUrl: 'https://salon-domain.uz/',
    honeypot: '',
  },
};

test('escapeHtml escapes &, <, > safely for Telegram HTML parse_mode', () => {
  assert.equal(
    escapeHtml('<b>Анна & Co</b>'),
    '&lt;b&gt;Анна &amp; Co&lt;/b&gt;',
  );
});

test('formatLeadMessage escapes user content and formats status transitions', () => {
  const html = formatLeadMessage({
    id: 42,
    branch: 'smart_selection',
    clientName: 'Анна <Test>',
    clientPhone: '+998901234567',
    telegramUsername: '@anna_beauty',
    contactMethod: 'telegram',
    comment: 'A & B < C',
    quizData: validSmartPayload.quizData,
    bonus: 'Скидка 10% на первый визит',
    status: 'in_progress',
    assignedAdmin: '@salon_admin',
    createdAt: '2026-12-03T10:25:00.000Z',
  });

  assert.match(html, /НОВАЯ ЗАЯВКА #42/);
  assert.match(html, /Анна &lt;Test&gt;/);
  assert.match(html, /A &amp; B &lt; C/);
  assert.match(html, /В работе у: @salon_admin/);

  const kbNew = buildLeadKeyboard(42, 'new').inline_keyboard;
  assert.equal(kbNew[0][0].callback_data, 'status:in_progress:42');
  assert.equal(kbNew[0][1].callback_data, 'status:cancelled:42');

  const kbInProgress = buildLeadKeyboard(42, 'in_progress').inline_keyboard;
  assert.equal(kbInProgress[0][0].callback_data, 'status:booked:42');
  assert.equal(kbInProgress[0][1].callback_data, 'status:cancelled:42');

  const kbBooked = buildLeadKeyboard(42, 'booked').inline_keyboard;
  assert.equal(kbBooked.length, 0);
});

test('POST /api/v1/leads validates, persists in DB, sends to Telegram, and handles honeypot', async () => {
  const db = createDatabase(':memory:');
  const sentMessages = [];

  const mockBot = {
    api: {
      async sendMessage(chatId, text, options) {
        sentMessages.push({ chatId, text, options });
        return { message_id: 901 };
      },
    },
  };

  const config = {
    port: 0,
    nodeEnv: 'test',
    allowedOrigins: ['http://localhost:3000'],
    botToken: 'test-token',
    adminChatId: '-100999888',
    adminTelegramUsername: 'sable_admin',
    rateLimitWindowMs: 60000,
    rateLimitMaxRequests: 20,
    dbPath: ':memory:',
    databaseUrl: '',
    retryIntervalMs: 0,
    hasBotToken: true,
    isTelegramConfigured: true,
    isNeonConfigured: false,
    isVercel: false,
  };

  const telegramService = createTelegramService({
    config,
    db,
    logger: silentLogger,
    botInstance: mockBot,
    retryDelaysMs: [10, 20, 30],
  });

  const { app } = createApp({ config, db, logger: silentLogger, telegramService });
  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Valid request succeeds and saves + delivers
    const okRes = await fetch(`${baseUrl}/api/v1/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(validSmartPayload),
    });
    const okBody = await okRes.json();

    assert.equal(okRes.status, 200);
    assert.equal(okBody.success, true);
    assert.equal(okBody.leadId, 1);
    assert.equal(okBody.delivered, true);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].chatId, '-100999888');
    assert.match(sentMessages[0].text, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

    const saved = await db.getLeadById(1);
    assert.equal(saved.clientPhone, '+998901234567');
    assert.equal(saved.telegramUsername, '@anna_beauty');
    assert.equal(saved.deliveryStatus, 'sent');
    assert.equal(saved.telegramMessageId, 901);

    // 2. Honeypot silently returns 200 without saving or sending
    const spamRes = await fetch(`${baseUrl}/api/v1/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...validSmartPayload,
        meta: { ...validSmartPayload.meta, honeypot: 'http://spam.bot' },
      }),
    });
    const spamBody = await spamRes.json();
    assert.equal(spamRes.status, 200);
    assert.equal(spamBody.success, true);
    assert.equal(spamBody.leadId, 0);
    assert.equal(sentMessages.length, 1);
    assert.equal(await db.getLeadsCount(), 1);

    // 3. Invalid phone returns 400 with field errors
    const badRes = await fetch(`${baseUrl}/api/v1/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...validSmartPayload,
        client: { ...validSmartPayload.client, phone: '123' },
      }),
    });
    const badBody = await badRes.json();
    assert.equal(badRes.status, 400);
    assert.equal(badBody.success, false);
    assert.ok(badBody.errors.some((e) => e.field === 'client.phone'));
  } finally {
    server.close();
    await db.close();
  }
});

test('Telegram retry mechanism marks delivery_failed after 3 errors and recovers on background retry', async () => {
  const db = createDatabase(':memory:');
  let shouldFail = true;
  let callCount = 0;

  const flakyBot = {
    api: {
      async sendMessage() {
        callCount += 1;
        if (shouldFail) {
          throw new Error('Telegram 503 temporary outage');
        }
        return { message_id: 777 };
      },
    },
  };

  const config = {
    adminChatId: '-100111222',
    isTelegramConfigured: true,
    retryIntervalMs: 0,
  };

  const tgService = createTelegramService({
    config,
    db,
    logger: silentLogger,
    botInstance: flakyBot,
    retryDelaysMs: [5, 5, 5],
  });

  const lead = await db.createLead({
    branch: 'fast_booking',
    client: {
      name: 'Екатерина',
      phone: '+998901112233',
      telegramUsername: '',
      contactMethod: 'whatsapp',
      comment: '',
    },
    quizData: {
      category: 'Волосы',
      service: 'Стрижка, уход и укладка',
      master: 'Елена Соколова',
      preferredDate: 'Сегодня',
      preferredTime: 'День (12:00–17:00)',
    },
    meta: { bonus: 'Скидка 10% на первый визит', sourceUrl: '' },
  });

  const firstAttempt = await tgService.sendLeadWithRetry(lead);
  assert.equal(firstAttempt.delivered, false);
  assert.equal(callCount, 3);
  assert.equal((await db.getLeadById(lead.id)).deliveryStatus, 'delivery_failed');
  assert.equal((await db.getFailedDeliveries()).length, 1);

  // Now Telegram recovers
  shouldFail = false;
  const recovered = await tgService.retryFailedDeliveries();
  assert.equal(recovered, 1);
  assert.equal((await db.getLeadById(lead.id)).deliveryStatus, 'sent');
  assert.equal((await db.getLeadById(lead.id)).telegramMessageId, 777);

  await db.close();
});

test('Telegram inline callback transitions lead status from new -> in_progress -> booked', async () => {
  const db = createDatabase(':memory:');
  const lead = await db.createLead({
    branch: 'fast_booking',
    client: {
      name: 'Динара',
      phone: '+998907778899',
      telegramUsername: '@dinara',
      contactMethod: 'telegram',
      comment: '',
    },
    quizData: {
      category: 'Ногтевой сервис',
      service: 'Японский / комбинированный маникюр без покрытия',
      master: 'Диана Каримова',
      preferredDate: 'Завтра',
      preferredTime: 'Утро (09:00–12:00)',
    },
    meta: { bonus: 'Скидка 10% на первый визит', sourceUrl: '' },
  });

  let registeredHandler = null;
  const mockBot = {
    callbackQuery(_pattern, handler) {
      registeredHandler = handler;
    },
  };

  registerCallbacks(mockBot, db, silentLogger);
  assert.ok(registeredHandler);

  let editedText = '';
  let answeredToast = '';

  await registeredHandler({
    match: ['status:in_progress:1', 'in_progress', String(lead.id)],
    from: { id: 101, username: 'admin_sable' },
    async editMessageText(text) {
      editedText = text;
    },
    async answerCallbackQuery(payload) {
      answeredToast = payload.text;
    },
  });

  assert.equal((await db.getLeadById(lead.id)).status, 'in_progress');
  assert.equal((await db.getLeadById(lead.id)).assignedAdmin, '@admin_sable');
  assert.match(editedText, /В работе у: @admin_sable/);
  assert.match(answeredToast, /взята в работу/i);

  await registeredHandler({
    match: ['status:booked:1', 'booked', String(lead.id)],
    from: { id: 101, username: 'admin_sable' },
    async editMessageText(text) {
      editedText = text;
    },
    async answerCallbackQuery(payload) {
      answeredToast = payload.text;
    },
  });

  assert.equal((await db.getLeadById(lead.id)).status, 'booked');
  assert.match(editedText, /Клиент записан/);

  await db.close();
});
