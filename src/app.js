import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { env } from './config/env.js';
import { logger as defaultLogger } from './utils/logger.js';
import { createDatabase } from './db/database.js';
import { createTelegramService } from './bot/bot.js';
import { createLeadsRateLimiter } from './api/middlewares/rateLimit.js';
import { createErrorHandler } from './api/middlewares/errorHandler.js';
import { createLeadsRouter } from './api/routes/leads.route.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.resolve(__dirname, '..', 'public');

export function createApp({
  config = env,
  db = createDatabase(config.isNeonConfigured ? config.databaseUrl : config.dbPath),
  logger = defaultLogger,
  telegramService = null,
} = {}) {
  const tgService = telegramService || createTelegramService({ config, db, logger });
  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          connectSrc: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (
          config.allowedOrigins.includes(origin) ||
          config.allowedOrigins.includes('*') ||
          config.nodeEnv !== 'production' ||
          /\.vercel\.app$/i.test(new URL(origin).hostname)
        ) {
          return callback(null, true);
        }
        return callback(new Error('Not allowed by CORS'));
      },
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type'],
    }),
  );

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', async (_req, res, next) => {
    try {
      const leadsCount = await db.getLeadsCount();
      res.status(200).json({
        status: 'ok',
        database: db.driver,
        telegramConfigured: config.isTelegramConfigured,
        leadsCount,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/config', (_req, res) => {
    res.status(200).json({
      adminTelegramUsername: config.adminTelegramUsername,
    });
  });

  const webhookMiddleware = tgService.getWebhookMiddleware?.();
  if (webhookMiddleware) {
    app.post('/api/v1/telegram/webhook', webhookMiddleware);
  }

  const leadsLimiter = createLeadsRateLimiter(config);
  app.use('/api/v1/leads', leadsLimiter, createLeadsRouter({ db, telegramService: tgService, logger }));

  app.use(
    express.static(publicDir, {
      maxAge: config.nodeEnv === 'production' ? '7d' : 0,
      etag: true,
    }),
  );

  app.get('/', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ success: false, message: 'Endpoint not found' });
  });

  app.use(createErrorHandler(logger));

  return { app, db, telegramService: tgService };
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectExecution) {
  const { app, db, telegramService } = createApp();
  telegramService.start();

  const server = app.listen(env.port, () => {
    defaultLogger.info(
      {
        port: env.port,
        nodeEnv: env.nodeEnv,
        database: db.driver,
        telegramConfigured: env.isTelegramConfigured,
      },
      `SABLE Beauty Salon server listening on http://localhost:${env.port}`,
    );
  });

  const shutdown = async (signal) => {
    defaultLogger.info({ signal }, 'Shutting down gracefully');
    await telegramService.stop();
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

const vercelApp = env.isVercel ? createApp().app : null;
export default vercelApp;
