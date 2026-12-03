import { InlineKeyboard } from 'grammy';

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const CONTACT_METHOD_LABELS = {
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  call: 'Звонок',
};

const BRANCH_LABELS = {
  fast_booking: 'Быстрая запись',
  smart_selection: 'Подбор услуги',
};

export function formatTimestamp(isoString) {
  const date = isoString ? new Date(isoString) : new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const day = pad(date.getDate());
  const month = pad(date.getMonth() + 1);
  const year = date.getFullYear();
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${day}.${month}.${year} ${hours}:${minutes}`;
}

export function formatLeadMessage(lead) {
  const branchLabel = BRANCH_LABELS[lead.branch] || 'Заявка с сайта';
  const contactLabel = CONTACT_METHOD_LABELS[lead.contactMethod] || lead.contactMethod;
  const telegramPart = lead.telegramUsername
    ? ` (${escapeHtml(lead.telegramUsername)})`
    : '';

  const quiz = lead.quizData || {};
  const lines = [
    `✨ <b>НОВАЯ ЗАЯВКА #${escapeHtml(lead.id)} (${escapeHtml(branchLabel)})</b>`,
    '',
    `👤 <b>Клиент:</b> ${escapeHtml(lead.clientName)}`,
    `📞 <b>Телефон:</b> <a href="tel:${escapeHtml(lead.clientPhone)}">${escapeHtml(lead.clientPhone)}</a>`,
    `💬 <b>Связь:</b> ${escapeHtml(contactLabel)}${telegramPart}`,
    '',
    '🎯 <b>Результаты квиза:</b>',
    `• Направление: ${escapeHtml(quiz.category || 'Не указано')}`,
  ];

  if (lead.branch === 'smart_selection') {
    if (quiz.goal) {
      lines.push(`• Цель: ${escapeHtml(quiz.goal)}`);
    }
    if (quiz.service) {
      lines.push(`• Рекомендация системы: ${escapeHtml(quiz.service)}`);
    }
  } else if (quiz.service) {
    lines.push(`• Услуга: ${escapeHtml(quiz.service)}`);
  }

  lines.push(`• Мастер: ${escapeHtml(quiz.master || 'Любой свободный мастер')}`);

  const timingParts = [quiz.preferredDate, quiz.preferredTime].filter(Boolean);
  if (timingParts.length > 0) {
    lines.push(`• Удобное время: ${escapeHtml(timingParts.join(', '))}`);
  }

  lines.push('');

  if (lead.comment) {
    lines.push(`📝 <b>Комментарий:</b> ${escapeHtml(lead.comment)}`);
  }

  if (lead.bonus) {
    lines.push(`🎁 <b>Бонус:</b> ${escapeHtml(lead.bonus)}`);
  }

  lines.push(`🕒 <b>Время заявки:</b> ${escapeHtml(formatTimestamp(lead.createdAt))}`);

  if (lead.status === 'in_progress') {
    const admin = lead.assignedAdmin ? escapeHtml(lead.assignedAdmin) : 'администратор';
    lines.push('', `⏳ <i>В работе у: ${admin}</i>`);
  } else if (lead.status === 'booked') {
    const admin = lead.assignedAdmin ? ` (${escapeHtml(lead.assignedAdmin)})` : '';
    lines.push('', `✅ <b>Статус: Клиент записан</b>${admin}`);
  } else if (lead.status === 'cancelled') {
    const admin = lead.assignedAdmin ? ` (${escapeHtml(lead.assignedAdmin)})` : '';
    lines.push('', `❌ <b>Статус: Отмена / Спам</b>${admin}`);
  }

  return lines.join('\n');
}

export function buildLeadKeyboard(leadId, status = 'new') {
  if (status === 'booked' || status === 'cancelled') {
    return { inline_keyboard: [] };
  }

  if (status === 'in_progress') {
    return new InlineKeyboard()
      .text('✅ Клиент записан', `status:booked:${leadId}`)
      .text('❌ Отмена', `status:cancelled:${leadId}`);
  }

  return new InlineKeyboard()
    .text('⏳ Взять в работу', `status:in_progress:${leadId}`)
    .text('❌ Отмена / Спам', `status:cancelled:${leadId}`);
}
