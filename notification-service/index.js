const express = require('express');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const PORT = process.env.PORT || 4004;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const DATABASE_URL =
  process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/notifications_db';
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || 'internal-dev-key';

const pool = new Pool({ connectionString: DATABASE_URL });

async function init() {
  for (let i = 0; i < 30; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS notifications (
          id UUID PRIMARY KEY,
          user_id UUID NOT NULL,
          type TEXT NOT NULL DEFAULT 'info',
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          read BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
      await pool.query(
        'CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id)'
      );
      return;
    } catch (e) {
      console.log('notification-service waiting for database...', e.message);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('Could not initialise notification-service database');
}

const app = express();
app.use(express.json());

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'missing token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'invalid token' });
  }
}

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'notification-service' }));

// Internal endpoint: only other backend services may create notifications.
app.post('/api/notifications', async (req, res) => {
  try {
    if (req.headers['x-internal-key'] !== INTERNAL_API_KEY) {
      return res.status(401).json({ error: 'unauthorized' });
    }
    const { user_id, type, title, message } = req.body || {};
    if (!user_id || !title || !message) {
      return res.status(400).json({ error: 'user_id, title and message are required' });
    }
    const id = crypto.randomUUID();
    const result = await pool.query(
      `INSERT INTO notifications (id, user_id, type, title, message)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [id, user_id, type || 'info', title, message]
    );
    res.status(201).json(result.rows[0]);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'internal error' });
  }
});

app.get('/api/notifications', auth, async (req, res) => {
  const result = await pool.query(
    'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC',
    [req.user.sub]
  );
  res.json(result.rows);
});

app.get('/api/notifications/unread-count', auth, async (req, res) => {
  const result = await pool.query(
    'SELECT COUNT(*)::int AS count FROM notifications WHERE user_id = $1 AND read = false',
    [req.user.sub]
  );
  res.json({ count: result.rows[0].count });
});

app.patch('/api/notifications/read-all', auth, async (req, res) => {
  await pool.query(
    'UPDATE notifications SET read = true WHERE user_id = $1 AND read = false',
    [req.user.sub]
  );
  res.json({ ok: true });
});

app.patch('/api/notifications/:id/read', auth, async (req, res) => {
  const result = await pool.query(
    'UPDATE notifications SET read = true WHERE id = $1 AND user_id = $2 RETURNING *',
    [req.params.id, req.user.sub]
  );
  if (!result.rows.length) return res.status(404).json({ error: 'not found' });
  res.json(result.rows[0]);
});

init().then(() => {
  app.listen(PORT, () => console.log(`notification-service listening on ${PORT}`));
});
