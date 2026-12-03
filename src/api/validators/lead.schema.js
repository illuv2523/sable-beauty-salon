import { z } from 'zod';

const PHONE_REGEX = /^\+?\d{9,15}$/;

export function normalizePhone(rawPhone) {
  if (typeof rawPhone !== 'string') return '';
  const trimmed = rawPhone.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : `+${digits}`;
}

export function normalizeTelegramUsername(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/^https?:\/\/t\.me\//i, '');
  if (!cleaned) return '';
  return cleaned.startsWith('@') ? cleaned : `@${cleaned}`;
}

const clientSchema = z.object({
  name: z
    .string({ required_error: 'Укажите ваше имя' })
    .trim()
    .min(2, 'Имя должно содержать от 2 до 50 символов')
    .max(50, 'Имя должно содержать от 2 до 50 символов'),
  phone: z
    .string({ required_error: 'Укажите номер телефона' })
    .transform((val) => normalizePhone(val))
    .refine((val) => PHONE_REGEX.test(val), {
      message: 'Некорректный формат телефона',
    }),
  telegramUsername: z
    .string()
    .trim()
    .max(35, 'Ник в Telegram не должен превышать 35 символов')
    .optional()
    .default('')
    .transform((val) => normalizeTelegramUsername(val)),
  contactMethod: z.enum(['telegram', 'whatsapp', 'call'], {
    errorMap: () => ({ message: 'Выберите способ связи' }),
  }),
  comment: z
    .string()
    .trim()
    .max(300, 'Комментарий не должен превышать 300 символов')
    .optional()
    .default(''),
});

const quizDataSchema = z.object({
  category: z.string().trim().min(1, 'Выберите направление').max(120),
  service: z.string().trim().max(200).optional().default(''),
  goal: z.string().trim().max(240).optional().default(''),
  master: z.string().trim().max(120).optional().default('Любой свободный мастер'),
  preferredDate: z.string().trim().max(80).optional().default('По согласованию'),
  preferredTime: z.string().trim().max(80).optional().default('По согласованию'),
});

const metaSchema = z
  .object({
    bonus: z
      .string()
      .trim()
      .max(120)
      .optional()
      .default('Скидка 10% на первый визит'),
    sourceUrl: z.string().trim().max(500).optional().default(''),
    honeypot: z.string().optional().default(''),
  })
  .optional()
  .default({
    bonus: 'Скидка 10% на первый визит',
    sourceUrl: '',
    honeypot: '',
  });

export const leadSchema = z.object({
  branch: z.enum(['fast_booking', 'smart_selection'], {
    errorMap: () => ({ message: 'Некорректная ветка квиза' }),
  }),
  client: clientSchema,
  quizData: quizDataSchema,
  meta: metaSchema,
});

export function formatZodErrors(zodError) {
  return zodError.issues.map((issue) => ({
    field: issue.path.join('.') || 'body',
    message: issue.message,
  }));
}
