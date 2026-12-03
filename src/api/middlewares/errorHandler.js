export function createErrorHandler(logger) {
  return function errorHandler(err, req, res, _next) {
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({
        success: false,
        errors: [{ field: 'body', message: 'Некорректный формат JSON' }],
      });
    }

    logger.error(
      {
        err,
        method: req.method,
        url: req.originalUrl,
      },
      'Unhandled API error',
    );
    logger.writeErrorLog?.('Unhandled API error', {
      method: req.method,
      url: req.originalUrl,
      error: err?.message || String(err),
    });

    return res.status(500).json({
      success: false,
      message: 'Внутренняя ошибка сервера. Пожалуйста, свяжитесь с администратором напрямую в Telegram.',
    });
  };
}
