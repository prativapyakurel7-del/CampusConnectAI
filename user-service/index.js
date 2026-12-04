const express = require('express');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const PORT = process.env.PORT || 4001;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const DATABASE_URL =
  process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/users_db';

const pool = new Pool({ connectionString: DATABASE_URL });

async function init() {
  for (let i = 0; i < 30; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id UUID PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'student',
          department TEXT NOT NULL DEFAULT '',
          bio TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
      // Safe upgrades for databases created by earlier versions.
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS department TEXT NOT NULL DEFAULT ''");
      await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT NOT NULL DEFAULT ''");
      return;
    } catch (e) {
      console.log('user-service waiting for database...', e.message);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('Could not initialise user-service database');
}

const app = express();
app.use(express.json());

const USER_FIELDS = 'id, name, email, role, department, bio, created_at';

function sign(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role, name: user.name },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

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

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'user-service' }));

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, role, department } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email and password are required' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'password must be at least 6 characters' });
    }
    const lowerEmail = String(email).toLowerCase();
    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [lowerEmail]);
    if (existing.rows.length) {
      return res.status(409).json({ error: 'email already registered' });
    }
    const id = crypto.randomUUID();
    const passwordHash = await bcrypt.hash(password, 10);
    // Self-registration may only create students or lecturers (never admins).
    const allowedRoles = ['student', 'lecturer'];
    const safeRole = allowedRoles.includes(role) ? role : 'student';
    const result = await pool.query(
      `INSERT INTO users (id, name, email, password_hash, role, department)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING ${USER_FIELDS}`,
      [id, name, lowerEmail, passwordHash, safeRole, department || '']
    );
    const user = result.rows[0];
    res.status(201).json({ token: sign(user), user });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'internal error' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [
      String(email || '').toLowerCase(),
    ]);
    if (!result.rows.length) {
      return res.status(401).json({ error: 'invalid credentials' });
    }
    const user = result.rows[0];
    const ok = await bcrypt.compare(password || '', user.password_hash);
    if (!ok) return res.status(401).json({ error: 'invalid credentials' });
    res.json({
      token: sign(user),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        department: user.department,
        bio: user.bio,
        created_at: user.created_at,
      },
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'internal error' });
  }
});

app.get('/api/auth/me', auth, async (req, res) => {
  const result = await pool.query(`SELECT ${USER_FIELDS} FROM users WHERE id = $1`, [
    req.user.sub,
  ]);
  if (!result.rows.length) return res.status(404).json({ error: 'not found' });
  res.json(result.rows[0]);
});

app.patch('/api/auth/me', auth, async (req, res) => {
  try {
    const { name, department, bio } = req.body || {};
    const result = await pool.query(
      `UPDATE users
       SET name = COALESCE($1, name),
           department = COALESCE($2, department),
           bio = COALESCE($3, bio)
       WHERE id = $4
       RETURNING ${USER_FIELDS}`,
      [name ?? null, department ?? null, bio ?? null, req.user.sub]
    );
    if (!result.rows.length) return res.status(404).json({ error: 'not found' });
    res.json(result.rows[0]);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'internal error' });
  }
});

// Lightweight lookup used by other services / the frontend to show names.
app.get('/api/users/:id', async (req, res) => {
  const result = await pool.query(
    'SELECT id, name, email, role, department FROM users WHERE id = $1',
    [req.params.id]
  );
  if (!result.rows.length) return res.status(404).json({ error: 'not found' });
  res.json(result.rows[0]);
});

init().then(() => {
  app.listen(PORT, () => console.log(`user-service listening on ${PORT}`));
});
