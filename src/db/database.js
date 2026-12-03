import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { neon } from '@neondatabase/serverless';

const require = createRequire(import.meta.url);

function mapLeadRow(row) {
  if (!row) return null;
  let quizData = {};
  if (typeof row.quiz_data === 'object' && row.quiz_data !== null) {
    quizData = row.quiz_data;
  } else {
    try {
      quizData = JSON.parse(row.quiz_data || '{}');
    } catch {
      quizData = {};
    }
  }

  return {
    id: Number(row.id),
    branch: row.branch,
    clientName: row.client_name,
    clientPhone: row.client_phone,
    telegramUsername: row.telegram_username || '',
    contactMethod: row.contact_method,
    comment: row.comment || '',
    quizData,
    bonus: row.bonus || '',
    sourceUrl: row.source_url || '',
    status: row.status,
    deliveryStatus: row.delivery_status,
    deliveryAttempts: Number(row.delivery_attempts || 0),
    lastError: row.last_error || '',
    telegramMessageId: row.telegram_message_id ? Number(row.telegram_message_id) : null,
    assignedAdmin: row.assigned_admin || '',
    createdAt:
      row.created_at instanceof Date ? row.created_at.toISOString() : String(row.created_at),
    updatedAt:
      row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
  };
}

function createNeonDatabase(databaseUrl) {
  const sql = neon(databaseUrl);
  let schemaPromise = null;

  async function ensureSchema() {
    if (!schemaPromise) {
      schemaPromise = (async () => {
        await sql`
          CREATE TABLE IF NOT EXISTS leads (
            id BIGSERIAL PRIMARY KEY,
            branch TEXT NOT NULL,
            client_name TEXT NOT NULL,
            client_phone TEXT NOT NULL,
            telegram_username TEXT NOT NULL DEFAULT '',
            contact_method TEXT NOT NULL,
            comment TEXT NOT NULL DEFAULT '',
            quiz_data JSONB NOT NULL DEFAULT '{}'::jsonb,
            bonus TEXT NOT NULL DEFAULT '',
            source_url TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'new',
            delivery_status TEXT NOT NULL DEFAULT 'pending',
            delivery_attempts INTEGER NOT NULL DEFAULT 0,
            last_error TEXT NOT NULL DEFAULT '',
            telegram_message_id BIGINT,
            assigned_admin TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
          )
        `;
        await sql`
          CREATE INDEX IF NOT EXISTS idx_leads_delivery_status
            ON leads (delivery_status, created_at)
        `;
      })().catch((err) => {
        schemaPromise = null;
        throw err;
      });
    }
    return schemaPromise;
  }

  return {
    driver: 'neon_postgres',

    async init() {
      await ensureSchema();
    },

    async createLead(payload) {
      await ensureSchema();
      const now = new Date().toISOString();
      const rows = await sql`
        INSERT INTO leads (
          branch, client_name, client_phone, telegram_username,
          contact_method, comment, quiz_data, bonus, source_url,
          status, delivery_status, delivery_attempts, created_at, updated_at
        ) VALUES (
          ${payload.branch},
          ${payload.client.name},
          ${payload.client.phone},
          ${payload.client.telegramUsername || ''},
          ${payload.client.contactMethod},
          ${payload.client.comment || ''},
          ${JSON.stringify(payload.quizData)}::jsonb,
          ${payload.meta?.bonus || ''},
          ${payload.meta?.sourceUrl || ''},
          'new',
          'pending',
          0,
          ${now}::timestamptz,
          ${now}::timestamptz
        )
        RETURNING *
      `;
      return mapLeadRow(rows[0]);
    },

    async getLeadById(id) {
      await ensureSchema();
      const rows = await sql`SELECT * FROM leads WHERE id = ${Number(id)} LIMIT 1`;
      return mapLeadRow(rows[0]);
    },

    async markLeadDelivered(id, telegramMessageId, attempts = 1) {
      await ensureSchema();
      const now = new Date().toISOString();
      const rows = await sql`
        UPDATE leads
        SET delivery_status = 'sent',
            telegram_message_id = ${telegramMessageId ?? null},
            delivery_attempts = delivery_attempts + ${Number(attempts)},
            last_error = '',
            updated_at = ${now}::timestamptz
        WHERE id = ${Number(id)}
        RETURNING *
      `;
      return mapLeadRow(rows[0]);
    },

    async markLeadDeliveryFailed(id, errorMessage, attempts = 1, deliveryStatus = 'delivery_failed') {
      await ensureSchema();
      const now = new Date().toISOString();
      const safeErr = String(errorMessage || 'Unknown Telegram API error').slice(0, 500);
      const rows = await sql`
        UPDATE leads
        SET delivery_status = ${deliveryStatus},
            delivery_attempts = delivery_attempts + ${Number(attempts)},
            last_error = ${safeErr},
            updated_at = ${now}::timestamptz
        WHERE id = ${Number(id)}
        RETURNING *
      `;
      return mapLeadRow(rows[0]);
    },

    async updateLeadStatus(id, status, assignedAdmin = '') {
      await ensureSchema();
      const now = new Date().toISOString();
      const rows = await sql`
        UPDATE leads
        SET status = ${status},
            assigned_admin = ${assignedAdmin},
            updated_at = ${now}::timestamptz
        WHERE id = ${Number(id)}
        RETURNING *
      `;
      return mapLeadRow(rows[0]);
    },

    async getFailedDeliveries(limit = 20) {
      await ensureSchema();
      const rows = await sql`
        SELECT * FROM leads
        WHERE delivery_status = 'delivery_failed'
        ORDER BY id ASC
        LIMIT ${Number(limit)}
      `;
      return rows.map(mapLeadRow);
    },

    async getLeadsCount() {
      await ensureSchema();
      const rows = await sql`SELECT COUNT(*)::int AS total FROM leads`;
      return Number(rows[0]?.total || 0);
    },

    async close() {
      // Stateless HTTP serverless driver does not hold open sockets
    },
  };
}

function createSqliteDatabase(dbPath = './data/leads.db') {
  const { DatabaseSync } = require('node:sqlite');
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const sqlite = new DatabaseSync(dbPath);
  if (dbPath !== ':memory:') {
    sqlite.exec('PRAGMA journal_mode = WAL;');
  }
  sqlite.exec('PRAGMA foreign_keys = ON;');

  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      branch TEXT NOT NULL,
      client_name TEXT NOT NULL,
      client_phone TEXT NOT NULL,
      telegram_username TEXT DEFAULT '',
      contact_method TEXT NOT NULL,
      comment TEXT DEFAULT '',
      quiz_data TEXT NOT NULL,
      bonus TEXT DEFAULT '',
      source_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'new',
      delivery_status TEXT NOT NULL DEFAULT 'pending',
      delivery_attempts INTEGER NOT NULL DEFAULT 0,
      last_error TEXT DEFAULT '',
      telegram_message_id INTEGER,
      assigned_admin TEXT DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_leads_delivery_status
      ON leads (delivery_status, created_at);
  `);

  const insertStmt = sqlite.prepare(`
    INSERT INTO leads (
      branch, client_name, client_phone, telegram_username,
      contact_method, comment, quiz_data, bonus, source_url,
      status, delivery_status, delivery_attempts, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      'new', 'pending', 0, ?, ?
    )
  `);

  const selectByIdStmt = sqlite.prepare('SELECT * FROM leads WHERE id = ?');

  const markSentStmt = sqlite.prepare(`
    UPDATE leads
    SET delivery_status = 'sent',
        telegram_message_id = ?,
        delivery_attempts = delivery_attempts + ?,
        last_error = '',
        updated_at = ?
    WHERE id = ?
  `);

  const markFailedStmt = sqlite.prepare(`
    UPDATE leads
    SET delivery_status = ?,
        delivery_attempts = delivery_attempts + ?,
        last_error = ?,
        updated_at = ?
    WHERE id = ?
  `);

  const updateStatusStmt = sqlite.prepare(`
    UPDATE leads
    SET status = ?,
        assigned_admin = ?,
        updated_at = ?
    WHERE id = ?
  `);

  const selectFailedStmt = sqlite.prepare(`
    SELECT * FROM leads
    WHERE delivery_status = 'delivery_failed'
    ORDER BY id ASC
    LIMIT ?
  `);

  const countAllStmt = sqlite.prepare('SELECT COUNT(*) as total FROM leads');

  return {
    driver: 'sqlite',

    async init() {},

    async createLead(payload) {
      const now = new Date().toISOString();
      const result = insertStmt.run(
        payload.branch,
        payload.client.name,
        payload.client.phone,
        payload.client.telegramUsername || '',
        payload.client.contactMethod,
        payload.client.comment || '',
        JSON.stringify(payload.quizData),
        payload.meta?.bonus || '',
        payload.meta?.sourceUrl || '',
        now,
        now,
      );

      return mapLeadRow(selectByIdStmt.get(Number(result.lastInsertRowid)));
    },

    async getLeadById(id) {
      return mapLeadRow(selectByIdStmt.get(Number(id)));
    },

    async markLeadDelivered(id, telegramMessageId, attempts = 1) {
      markSentStmt.run(telegramMessageId ?? null, attempts, new Date().toISOString(), Number(id));
      return mapLeadRow(selectByIdStmt.get(Number(id)));
    },

    async markLeadDeliveryFailed(id, errorMessage, attempts = 1, deliveryStatus = 'delivery_failed') {
      markFailedStmt.run(
        deliveryStatus,
        attempts,
        String(errorMessage || 'Unknown Telegram API error').slice(0, 500),
        new Date().toISOString(),
        Number(id),
      );
      return mapLeadRow(selectByIdStmt.get(Number(id)));
    },

    async updateLeadStatus(id, status, assignedAdmin = '') {
      updateStatusStmt.run(status, assignedAdmin, new Date().toISOString(), Number(id));
      return mapLeadRow(selectByIdStmt.get(Number(id)));
    },

    async getFailedDeliveries(limit = 20) {
      return selectFailedStmt.all(limit).map(mapLeadRow);
    },

    async getLeadsCount() {
      return Number(countAllStmt.get().total);
    },

    async close() {
      sqlite.close();
    },
  };
}

export function createDatabase(target = './data/leads.db') {
  if (typeof target === 'string' && /^postgres(ql)?:\/\//i.test(target)) {
    return createNeonDatabase(target);
  }
  return createSqliteDatabase(target);
}
