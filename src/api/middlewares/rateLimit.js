import rateLimit from 'express-rate-limit';

export function createLeadsRateLimiter(config) {
  return rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMaxRequests,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({
        success: false,
        message: 'Слишком много заявок с одного адреса. Пожалуйста, подождите несколько минут или напишите нам напрямую в Telegram.',
      });
    },
  });
}
