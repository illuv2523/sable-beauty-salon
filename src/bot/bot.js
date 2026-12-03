import { Bot, webhookCallback } from 'grammy';
import { autoRetry } from '@grammyjs/auto-retry';
import { buildLeadKeyboard, formatLeadMessage } from './formatter.js';
import { registerCallbacks } from './callbacks.js';

const DEFAULT_RETRY_DELAYS_MS = [1000, 3000, 5000];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function createTelegramService({
  config,
  db,
  logger,
  botInstance = null,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
}) {
  let bot = botInstance;
  let retryTimer = null;
  let isPollingStarted = false;

  if (!bot && (config.hasBotToken || config.isTelegramConfigured)) {
    bot = new Bot(config.botToken);
    bot.api.config.use(
      autoRetry({
        maxRetryAttempts: 2,
        maxDelaySeconds: 5,
      }),
    );

    bot.command(['start', 'id'], async (ctx) => {
      const chatId = ctx.chat?.id;
      const chatType = ctx.chat?.type === 'private' ? 'личный чат' : 'группа';
      await ctx.reply(
        [
          '✨ <b>Бот салона SABLE подключён!</b>',
          '',
          `ID этого чата (${chatType}): <code>${chatId}</code>`,
          '',
          'Скопируйте это число и вставьте в файл <code>.env</code> в строку <code>ADMIN_CHAT_ID=...</code>.',
        ].join('\n'),
        { parse_mode: 'HTML' },
      );
    });

    registerCallbacks(bot, db, logger);

    bot.catch((err) => {
      logger.error({ err: err.error }, 'Unhandled grammY error');
      logger.writeErrorLog?.('Unhandled grammY error', {
        error: err.error?.message || String(err),
      });
    });
  }

  async function sendLeadWithRetry(lead) {
    if (!bot || !config.isTelegramConfigured || !config.adminChatId) {
      logger.warn(
        { leadId: lead.id },
        'Telegram bot is not configured (set BOT_TOKEN and ADMIN_CHAT_ID); lead saved in database backup only',
      );
      await db.markLeadDeliveryFailed(
        lead.id,
        'Telegram credentials not configured',
        0,
        'skipped_unconfigured',
      );
      return { delivered: false, skipped: true };
    }

    const html = formatLeadMessage(lead);
    const keyboard = buildLeadKeyboard(lead.id, lead.status);
    let lastError = null;

    for (let attempt = 1; attempt <= retryDelaysMs.length; attempt += 1) {
      try {
        const sentMessage = await bot.api.sendMessage(config.adminChatId, html, {
          parse_mode: 'HTML',
          reply_markup: keyboard,
        });

        await db.markLeadDelivered(lead.id, sentMessage?.message_id ?? null, attempt);
        logger.info(
          { leadId: lead.id, telegramMessageId: sentMessage?.message_id, attempt },
          'Lead delivered to Telegram',
        );
        return { delivered: true, messageId: sentMessage?.message_id ?? null, attempts: attempt };
      } catch (error) {
        lastError = error;
        logger.warn(
          { leadId: lead.id, attempt, err: error.message },
          'Telegram delivery attempt failed',
        );

        if (attempt < retryDelaysMs.length) {
          await sleep(retryDelaysMs[attempt - 1]);
        }
      }
    }

    const errorMessage = lastError?.message || 'Telegram delivery failed';
    await db.markLeadDeliveryFailed(lead.id, errorMessage, retryDelaysMs.length, 'delivery_failed');
    logger.error({ leadId: lead.id, err: errorMessage }, 'Lead delivery failed after retries');
    logger.writeErrorLog?.('Telegram lead delivery failed', {
      leadId: lead.id,
      attempts: retryDelaysMs.length,
      error: errorMessage,
    });

    return { delivered: false, error: errorMessage };
  }

  async function retryFailedDeliveries() {
    if (!bot || !config.adminChatId) return 0;
    const pendingLeads = await db.getFailedDeliveries(20);
    if (pendingLeads.length === 0) return 0;

    logger.info({ count: pendingLeads.length }, 'Retrying previously failed Telegram deliveries');
    let recovered = 0;

    for (const lead of pendingLeads) {
      const result = await sendLeadWithRetry(lead);
      if (result.delivered) {
        recovered += 1;
      }
    }

    return recovered;
  }

  function getWebhookMiddleware() {
    if (!bot || typeof bot.handleUpdate !== 'function') return null;
    return webhookCallback(bot, 'express', {
      secretToken: config.telegramWebhookSecret || undefined,
    });
  }

  function start() {
    if (!bot) {
      logger.warn(
        'Telegram Bot started in offline backup mode. Configure BOT_TOKEN and ADMIN_CHAT_ID in .env to activate Telegram delivery.',
      );
      return;
    }

    if (config.isVercel) {
      logger.info('Running on Vercel Serverless; Telegram updates are handled via webhook');
      return;
    }

    if (!isPollingStarted && typeof bot.start === 'function') {
      isPollingStarted = true;
      bot
        .start({
          onStart: (botInfo) => {
            logger.info({ botUsername: botInfo?.username }, 'Telegram bot long-polling started');
          },
        })
        .catch((err) => {
          isPollingStarted = false;
          logger.error({ err: err.message }, 'Telegram bot polling failed to start');
          logger.writeErrorLog?.('Telegram bot polling failed', { error: err.message });
        });
    }

    if (!retryTimer && config.retryIntervalMs > 0) {
      retryTimer = setInterval(() => {
        retryFailedDeliveries().catch((err) => {
          logger.error({ err: err.message }, 'Background retry worker failed');
        });
      }, config.retryIntervalMs);
      retryTimer.unref?.();
    }
  }

  async function stop() {
    if (retryTimer) {
      clearInterval(retryTimer);
      retryTimer = null;
    }
    if (bot && isPollingStarted && typeof bot.stop === 'function') {
      isPollingStarted = false;
      await bot.stop();
    }
  }

  return {
    bot,
    sendLeadWithRetry,
    retryFailedDeliveries,
    getWebhookMiddleware,
    start,
    stop,
  };
}
