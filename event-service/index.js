const express = require('express');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const PORT = process.env.PORT || 4003;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const DATABASE_URL =
  process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/events_db';
const NOTIFICATION_SERVICE_URL =
  process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:4004';
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || 'internal-dev-key';

const pool = new Pool({ connectionString: DATABASE_URL });

async function init() {
  for (let i = 0; i < 30; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS events (
          id UUID PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT DEFAULT '',
          location TEXT DEFAULT '',
          category TEXT NOT NULL DEFAULT 'General',
          capacity INT NOT NULL DEFAULT 100,
          starts_at TIMESTAMPTZ,
          created_by UUID,
          created_by_name TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
      await pool.query("ALTER TABLE events ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'General'");
      await pool.query("ALTER TABLE events ADD COLUMN IF NOT EXISTS capacity INT NOT NULL DEFAULT 100");
      await pool.query(`
        CREATE TABLE IF NOT EXISTS rsvps (
          id UUID PRIMARY KEY,
          event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
          user_id UUID NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (event_id, user_id)
        )
      `);
      return;
    } catch (e) {
      console.log('event-service waiting for database...', e.message);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('Could not initialise event-service database');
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

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'forbidden' });
    }
    next();
  };
}

async function notify(userId, type, title, message) {
  try {
    await fetch(`${NOTIFICATION_SERVICE_URL}/api/notifications`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-key': INTERNAL_API_KEY,
      },
      body: JSON.stringify({ user_id: userId, type, title, message }),
    });
  } catch (e) {
    console.error('event-service notification failed:', e.message);
  }
}

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'event-service' }));

app.get('/api/events', async (req, res) => {
  try {
    const { q, category } = req.query;
    const params = [];
    const conditions = [];
    if (q) {
      params.push(`%${q}%`);
      conditions.push(
        `(e.title ILIKE $${params.length} OR e.description ILIKE $${params.length} OR e.location ILIKE $${params.length})`
      );
    }
    if (category) {
      params.push(category);
      conditions.push(`e.category = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT e.*, COUNT(r.id)::int AS rsvp_count
       FROM events e
       LEFT JOIN rsvps r ON r.event_id = e.id
       ${where}
       GROUP BY e.id
       ORDER BY e.starts_at ASC NULLS LAST`,
      params
    );
    res.json(result.rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'internal error' });
  }
});

app.get('/api/events/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT e.*, (SELECT COUNT(*)::int FROM rsvps r WHERE r.event_id = e.id) AS rsvp_count
       FROM events e WHERE e.id = $1`,
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'not found' });
    res.json(result.rows[0]);
  } catch (e) {
    res.status(404).json({ error: 'not found' });
  }
});

app.post('/api/events', auth, requireRole('lecturer', 'admin'), async (req, res) => {
  try {
    const { title, description, location, category, capacity, starts_at } = req.body || {};
    if (!title) return res.status(400).json({ error: 'title required' });
    const id = crypto.randomUUID();
    const result = await pool.query(
      `INSERT INTO events
        (id, title, description, location, category, capacity, starts_at, created_by, created_by_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [
        id,
        title,
        description || '',
        location || '',
        category || 'General',
        Number(capacity) || 100,
        starts_at || null,
        req.user.sub,
        req.user.name || null,
      ]
    );
    res.status(201).json(result.rows[0]);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'internal error' });
  }
});

app.post('/api/events/:id/rsvp', auth, async (req, res) => {
  try {
    const event = await pool.query('SELECT * FROM events WHERE id = $1', [req.params.id]);
    if (!event.rows.length) return res.status(404).json({ error: 'event not found' });

    const count = await pool.query(
      'SELECT COUNT(*)::int AS count FROM rsvps WHERE event_id = $1',
      [req.params.id]
    );
    if (count.rows[0].count >= event.rows[0].capacity) {
      return res.status(409).json({ error: 'event is full' });
    }

    const id = crypto.randomUUID();
    try {
      await pool.query('INSERT INTO rsvps (id, event_id, user_id) VALUES ($1, $2, $3)', [
        id,
        req.params.id,
        req.user.sub,
      ]);
    } catch (e) {
      if (e.code === '23505') return res.status(409).json({ error: 'already registered' });
      throw e;
    }
    await notify(
      req.user.sub,
      'rsvp',
      'RSVP confirmed',
      `Your spot at ${event.rows[0].title} is confirmed.`
    );
    res.status(201).json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'internal error' });
  }
});

app.get('/api/rsvps/mine', auth, async (req, res) => {
  const result = await pool.query(
    `SELECT e.*, r.created_at AS rsvp_at,
            (SELECT COUNT(*)::int FROM rsvps x WHERE x.event_id = e.id) AS rsvp_count
     FROM rsvps r
     JOIN events e ON e.id = r.event_id
     WHERE r.user_id = $1
     ORDER BY e.starts_at ASC NULLS LAST`,
    [req.user.sub]
  );
  res.json(result.rows);
});

init().then(() => {
  app.listen(PORT, () => console.log(`event-service listening on ${PORT}`));
});
