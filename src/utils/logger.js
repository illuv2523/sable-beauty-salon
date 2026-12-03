import fs from 'node:fs';
import path from 'node:path';
import pino from 'pino';

const logsDir = path.resolve(process.cwd(), 'logs');
const errorLogPath = path.join(logsDir, 'error.log');

function ensureLogsDir() {
  if (!fs.existsSync(logsDir)) {
    fs.mkdirSync(logsDir, { recursive: true });
  }
}

export function createLogger(level = process.env.LOG_LEVEL || 'info') {
  const logger = pino({
    level,
    base: { service: 'sable-beauty-salon' },
    timestamp: pino.stdTimeFunctions.isoTime,
  });

  logger.writeErrorLog = (message, details = {}) => {
    try {
      ensureLogsDir();
      const entry = JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'error',
        message,
        ...details,
      });
      fs.appendFileSync(errorLogPath, `${entry}\n`, 'utf8');
    } catch {
      // Avoid crashing app if file logging fails
    }
  };

  return logger;
}

export const logger = createLogger();
