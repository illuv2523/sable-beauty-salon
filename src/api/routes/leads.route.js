import { Router } from 'express';
import { formatZodErrors, leadSchema } from '../validators/lead.schema.js';

export function createLeadsRouter({ db, telegramService, logger }) {
  const router = Router();

  router.post('/', async (req, res, next) => {
    try {
      const honeypotValue = req.body?.meta?.honeypot;
      if (typeof honeypotValue === 'string' && honeypotValue.trim().length > 0) {
        logger.warn({ ip: req.ip }, 'Honeypot triggered; silently discarding spam lead');
        return res.status(200).json({
          success: true,
          leadId: 0,
          message: 'Заявка успешно отправлена',
        });
      }

      const parsed = leadSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          errors: formatZodErrors(parsed.error),
        });
      }

      const lead = await db.createLead(parsed.data);
      logger.info({ leadId: lead.id, branch: lead.branch, driver: db.driver }, 'Lead saved to database backup');

      const delivery = await telegramService.sendLeadWithRetry(lead);

      return res.status(200).json({
        success: true,
        leadId: lead.id,
        delivered: Boolean(delivery.delivered),
        message: 'Заявка успешно отправлена',
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
