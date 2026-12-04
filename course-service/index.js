const express = require('express');
const { Pool } = require('pg');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const PORT = process.env.PORT || 4002;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const DATABASE_URL =
  process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/courses_db';
const NOTIFICATION_SERVICE_URL =
  process.env.NOTIFICATION_SERVICE_URL || 'http://localhost:4004';
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || 'internal-dev-key';

const pool = new Pool({ connectionString: DATABASE_URL });

async function init() {
  for (let i = 0; i < 30; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS courses (
          id UUID PRIMARY KEY,
          title TEXT NOT NULL,
          code TEXT,
          description TEXT DEFAULT '',
          credits INT DEFAULT 3,
          category TEXT NOT NULL DEFAULT 'General',
          schedule TEXT NOT NULL DEFAULT '',
          capacity INT NOT NULL DEFAULT 30,
          lecturer_id UUID,
          lecturer_name TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
      await pool.query("ALTER TABLE courses ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'General'");
      await pool.query("ALTER TABLE courses ADD COLUMN IF NOT EXISTS schedule TEXT NOT NULL DEFAULT ''");
      await pool.query("ALTER TABLE courses ADD COLUMN IF NOT EXISTS capacity INT NOT NULL DEFAULT 30");
      await pool.query(`
        CREATE TABLE IF NOT EXISTS enrollments (
          id UUID PRIMARY KEY,
          course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          user_id UUID NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (course_id, user_id)
        )
      `);
      return;
    } catch (e) {
      console.log('course-service waiting for database...', e.message);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('Could not initialise course-service database');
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
    console.error('course-service notification failed:', e.message);
  }
}

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'course-service' }));

// List courses with optional search (q) and category filter.
app.get('/api/courses', async (req, res) => {
  try {
    const { q, category } = req.query;
    const params = [];
    const conditions = [];
    if (q) {
      params.push(`%${q}%`);
      conditions.push(
        `(c.title ILIKE $${params.length} OR c.code ILIKE $${params.length} OR c.description ILIKE $${params.length})`
      );
    }
    if (category) {
      params.push(category);
      conditions.push(`c.category = $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await pool.query(
      `SELECT c.*, COUNT(e.id)::int AS enrolled_count
       FROM courses c
       LEFT JOIN enrollments e ON e.course_id = c.id
       ${where}
       GROUP BY c.id
       ORDER BY c.created_at DESC`,
      params
    );
    res.json(result.rows);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'internal error' });
  }
});

// Courses created by the current lecturer/admin.
app.get('/api/courses/mine/created', auth, requireRole('lecturer', 'admin'), async (req, res) => {
  const result = await pool.query(
    `SELECT c.*, COUNT(e.id)::int AS enrolled_count
     FROM courses c
     LEFT JOIN enrollments e ON e.course_id = c.id
     WHERE c.lecturer_id = $1
     GROUP BY c.id
     ORDER BY c.created_at DESC`,
    [req.user.sub]
  );
  res.json(result.rows);
});

app.get('/api/courses/:id', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT c.*, (SELECT COUNT(*)::int FROM enrollments e WHERE e.course_id = c.id) AS enrolled_count
       FROM courses c WHERE c.id = $1`,
      [req.params.id]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'not found' });
    res.json(result.rows[0]);
  } catch (e) {
    res.status(404).json({ error: 'not found' });
  }
});

app.post('/api/courses', auth, requireRole('lecturer', 'admin'), async (req, res) => {
  try {
    const { title, code, description, credits, category, schedule, capacity } = req.body || {};
    if (!title) return res.status(400).json({ error: 'title required' });
    const id = crypto.randomUUID();
    const result = await pool.query(
      `INSERT INTO courses
        (id, title, code, description, credits, category, schedule, capacity, lecturer_id, lecturer_name)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
      [
        id,
        title,
        code || null,
        description || '',
        Number(credits) || 3,
        category || 'General',
        schedule || '',
        Number(capacity) || 30,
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

app.post('/api/courses/:id/enroll', auth, async (req, res) => {
  try {
    const course = await pool.query('SELECT * FROM courses WHERE id = $1', [req.params.id]);
    if (!course.rows.length) return res.status(404).json({ error: 'course not found' });

    const count = await pool.query(
      'SELECT COUNT(*)::int AS count FROM enrollments WHERE course_id = $1',
      [req.params.id]
    );
    if (count.rows[0].count >= course.rows[0].capacity) {
      return res.status(409).json({ error: 'course is full' });
    }

    const id = crypto.randomUUID();
    try {
      await pool.query(
        'INSERT INTO enrollments (id, course_id, user_id) VALUES ($1, $2, $3)',
        [id, req.params.id, req.user.sub]
      );
    } catch (e) {
      if (e.code === '23505') return res.status(409).json({ error: 'already enrolled' });
      throw e;
    }
    await notify(
      req.user.sub,
      'enrollment',
      'Enrollment confirmed',
      `You are now enrolled in ${course.rows[0].title}.`
    );
    res.status(201).json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'internal error' });
  }
});

app.delete('/api/courses/:id/enroll', auth, async (req, res) => {
  await pool.query('DELETE FROM enrollments WHERE course_id = $1 AND user_id = $2', [
    req.params.id,
    req.user.sub,
  ]);
  res.json({ ok: true });
});

app.get('/api/enrollments/mine', auth, async (req, res) => {
  const result = await pool.query(
    `SELECT c.*, e.created_at AS enrolled_at,
            (SELECT COUNT(*)::int FROM enrollments x WHERE x.course_id = c.id) AS enrolled_count
     FROM enrollments e
     JOIN courses c ON c.id = e.course_id
     WHERE e.user_id = $1
     ORDER BY e.created_at DESC`,
    [req.user.sub]
  );
  res.json(result.rows);
});

init().then(() => {
  app.listen(PORT, () => console.log(`course-service listening on ${PORT}`));
});
