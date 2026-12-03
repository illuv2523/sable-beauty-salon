import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  ALLOWED_ORIGINS: z
    .string()
    .default('http://localhost:3000,http://localhost:5173'),
  BOT_TOKEN: z.string().optional().default(''),
  ADMIN_CHAT_ID: z.string().optional().default(''),
  ADMIN_TELEGRAM_USERNAME: z.string().optional().default('sable_atelier_admin'),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional().default(''),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().default(5),
  DB_PATH: z.string().default('./data/leads.db'),
  DATABASE_URL: z.string().optional().default(''),
  RETRY_INTERVAL_MS: z.coerce.number().int().positive().default(300000),
});

export function loadEnv(source = process.env) {
  const parsed = envSchema.safeParse(source);

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const data = parsed.data;
  const allowedOrigins = data.ALLOWED_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  const isPlaceholderToken =
    !data.BOT_TOKEN ||
    data.BOT_TOKEN.includes('xxxx') ||
    data.BOT_TOKEN === '1234567890:AAHxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
  const isPlaceholderChat =
    !data.ADMIN_CHAT_ID || data.ADMIN_CHAT_ID === '-1001234567890';

  const hasBotToken = !isPlaceholderToken;
  const isTelegramConfigured = !isPlaceholderToken && !isPlaceholderChat;
  const databaseUrl = data.DATABASE_URL.trim();
  const isNeonConfigured = /^postgres(ql)?:\/\//i.test(databaseUrl);

  return {
    port: data.PORT,
    nodeEnv: data.NODE_ENV,
    allowedOrigins,
    botToken: data.BOT_TOKEN.trim(),
    adminChatId: data.ADMIN_CHAT_ID.trim(),
    adminTelegramUsername: data.ADMIN_TELEGRAM_USERNAME.trim().replace(/^@/, ''),
    telegramWebhookSecret: data.TELEGRAM_WEBHOOK_SECRET.trim(),
    rateLimitWindowMs: data.RATE_LIMIT_WINDOW_MS,
    rateLimitMaxRequests: data.RATE_LIMIT_MAX_REQUESTS,
    dbPath: data.DB_PATH,
    databaseUrl,
    retryIntervalMs: data.RETRY_INTERVAL_MS,
    hasBotToken,
    isTelegramConfigured,
    isNeonConfigured,
    isVercel: Boolean(source.VERCEL),
  };
}

export const env = loadEnv();
