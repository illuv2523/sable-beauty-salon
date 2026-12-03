import { buildLeadKeyboard, formatLeadMessage } from './formatter.js';

const CALLBACK_PATTERN = /^status:(in_progress|booked|cancelled):(\d+)$/;

const STATUS_TOASTS = {
  in_progress: 'Заявка взята в работу',
  booked: 'Отмечено: клиент записан',
  cancelled: 'Заявка отменена',
};

function getAdminLabel(from) {
  if (!from) return 'Администратор';
  if (from.username) return `@${from.username}`;
  return [from.first_name, from.last_name].filter(Boolean).join(' ') || `ID:${from.id}`;
}

export function registerCallbacks(bot, db, logger) {
  bot.callbackQuery(CALLBACK_PATTERN, async (ctx) => {
    const [, nextStatus, leadIdRaw] = ctx.match;
    const leadId = Number(leadIdRaw);
    const adminLabel = getAdminLabel(ctx.from);

    try {
      const existing = await db.getLeadById(leadId);
      if (!existing) {
        await ctx.answerCallbackQuery({
          text: `Заявка #${leadId} не найдена в базе`,
          show_alert: true,
        });
        return;
      }

      const updated = await db.updateLeadStatus(leadId, nextStatus, adminLabel);
      const html = formatLeadMessage(updated);
      const keyboard = buildLeadKeyboard(leadId, nextStatus);

      await ctx.editMessageText(html, {
        parse_mode: 'HTML',
        reply_markup: keyboard,
      });

      await ctx.answerCallbackQuery({
        text: STATUS_TOASTS[nextStatus] || 'Статус обновлён',
      });

      logger.info(
        { leadId, status: nextStatus, admin: adminLabel },
        'Lead status updated via Telegram inline keyboard',
      );
    } catch (error) {
      logger.error({ err: error, leadId, nextStatus }, 'Failed to handle callback query');
      logger.writeErrorLog?.('Telegram callback error', {
        leadId,
        nextStatus,
        error: error.message,
      });

      try {
        await ctx.answerCallbackQuery({
          text: 'Не удалось обновить статус. Попробуйте ещё раз.',
          show_alert: true,
        });
      } catch {
        // Ignore secondary callback answer errors
      }
    }
  });
}
