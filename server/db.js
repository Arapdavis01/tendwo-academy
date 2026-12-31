const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const school = require('./school.json');
const { ROLES } = require('./permissions');

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is missing. Put your Supabase connection string in the .env file (see README).');
}
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  max: 5,
  connectionTimeoutMillis: 15000, // give up after 15 seconds instead of waiting forever
  idleTimeoutMillis: 30000,
  keepAlive: true,
});
// Without this listener, a dropped idle connection (Supabase closes them) would crash the whole server.
pool.on('error', (e) => console.error('Database connection error:', e.message));

// Small query helpers. Write SQL with ? placeholders; they become $1, $2 ... for Postgres.
const toPg = (sql) => { let i = 0; return sql.replace(/\?/g, () => '$' + (++i)); };
const make = (r) => ({
  all: async (sql, ...p) => (await r.query(toPg(sql), p)).rows,
  get: async (sql, ...p) => (await r.query(toPg(sql), p)).rows[0],
  val: async (sql, ...p) => { const row = (await r.query(toPg(sql), p)).rows[0]; return row ? Object.values(row)[0] : undefined; },
  run: async (sql, ...p) => (await r.query(toPg(sql), p)).rowCount,
  insert: async (sql, ...p) => (await r.query(toPg(sql) + ' RETURNING id', p)).rows[0].id,
});
const db = make(pool);
db.tx = async (fn) => {
  const c = await pool.connect();
  try { await c.query('BEGIN'); const out = await fn(make(c)); await c.query('COMMIT'); return out; }
  catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; }
  finally { c.release(); }
};

const TABLES = ['classes', 'users', 'students', 'results', 'attendance', 'fee_entries', 'news', 'applications', 'messages',
  'suppliers', 'purchases', 'store_items', 'store_moves', 'visitors', 'incidents', 'staff_attendance', 'audit_log', 'role_permissions', 'password_requests', 'school_settings', 'academic_years', 'terms'];
const SCHEMA = `
CREATE TABLE IF NOT EXISTS classes (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name TEXT UNIQUE NOT NULL, sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT UNIQUE,
  role TEXT NOT NULL,
  password_hash TEXT NOT NULL, class_id INTEGER REFERENCES classes(id),
  active INTEGER NOT NULL DEFAULT 1, must_change INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS students (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, adm_no TEXT UNIQUE NOT NULL, name TEXT NOT NULL, gender TEXT,
  class_id INTEGER NOT NULL REFERENCES classes(id), parent_id INTEGER REFERENCES users(id),
  active INTEGER NOT NULL DEFAULT 1, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS results (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  subject TEXT NOT NULL, term INTEGER NOT NULL, year INTEGER NOT NULL, exam TEXT NOT NULL,
  marks DOUBLE PRECISION NOT NULL, UNIQUE (student_id, subject, term, year, exam));
CREATE TABLE IF NOT EXISTS attendance (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  date TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('P','A','L')), UNIQUE (student_id, date));
CREATE TABLE IF NOT EXISTS fee_entries (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  term INTEGER NOT NULL, year INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('charge','payment')),
  amount DOUBLE PRECISION NOT NULL CHECK (amount > 0), ref TEXT, note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS news (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'News', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, child_name TEXT NOT NULL, dob TEXT, gender TEXT,
  class_applying TEXT NOT NULL, parent_name TEXT NOT NULL, phone TEXT NOT NULL, email TEXT, notes TEXT,
  status TEXT NOT NULL DEFAULT 'New', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name TEXT, phone TEXT, email TEXT, message TEXT NOT NULL,
  handled INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS suppliers (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name TEXT NOT NULL, contact_person TEXT, phone TEXT, email TEXT,
  category TEXT, address TEXT, notes TEXT, active INTEGER NOT NULL DEFAULT 1, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, supplier_id INTEGER REFERENCES suppliers(id),
  description TEXT NOT NULL, category TEXT NOT NULL, amount DOUBLE PRECISION NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'Requested' CHECK (status IN ('Requested','Approved','Rejected','Paid','Cancelled')),
  requested_by INTEGER REFERENCES users(id), decided_by INTEGER REFERENCES users(id), decided_at TIMESTAMPTZ, decision_note TEXT,
  paid_by INTEGER REFERENCES users(id), paid_at TIMESTAMPTZ, pay_ref TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS store_items (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name TEXT UNIQUE NOT NULL, category TEXT NOT NULL DEFAULT 'Other',
  unit TEXT NOT NULL DEFAULT 'pcs', quantity DOUBLE PRECISION NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  reorder_level DOUBLE PRECISION NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS store_moves (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, item_id INTEGER NOT NULL REFERENCES store_items(id) ON DELETE CASCADE,
  change DOUBLE PRECISION NOT NULL, reason TEXT, by_user INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS visitors (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name TEXT NOT NULL, phone TEXT, purpose TEXT NOT NULL, visiting TEXT,
  time_in TIMESTAMPTZ NOT NULL DEFAULT now(), time_out TIMESTAMPTZ, recorded_by INTEGER REFERENCES users(id));
CREATE TABLE IF NOT EXISTS incidents (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  date TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL, action_taken TEXT,
  reported_by INTEGER REFERENCES users(id), created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS staff_attendance (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('P','A','L','V')), UNIQUE (user_id, date));
CREATE TABLE IF NOT EXISTS school_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS academic_years (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, year INTEGER UNIQUE NOT NULL, is_current INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS terms (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, year_id INTEGER NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  number INTEGER NOT NULL CHECK (number BETWEEN 1 AND 3), opens TEXT, closes TEXT, is_current INTEGER NOT NULL DEFAULT 0, UNIQUE (year_id, number));
CREATE TABLE IF NOT EXISTS password_requests (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, identifier TEXT NOT NULL, contact TEXT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, handled INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS role_permissions (
  role TEXT NOT NULL, permission TEXT NOT NULL, allowed BOOLEAN NOT NULL, PRIMARY KEY (role, permission));
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id INTEGER, user_name TEXT, role TEXT, action TEXT NOT NULL,
  detail TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
`;

// Safe to run on every start: widens the role list and adds columns on databases made by an earlier version.
const roleList = Object.keys(ROLES).map((r) => `'${r}'`).join(',');
const MIGRATE = `
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN (${roleList}));
ALTER TABLE users ADD COLUMN IF NOT EXISTS job_title TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS id_number TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS staff_no TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS tsc_no TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS users_staff_no_uq ON users (upper(replace(staff_no, ' ', ''))) WHERE staff_no IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_tsc_no_uq ON users (upper(replace(tsc_no, ' ', ''))) WHERE tsc_no IS NOT NULL;
CREATE INDEX IF NOT EXISTS users_id_number_ix ON users (upper(replace(id_number, ' ', ''))) WHERE id_number IS NOT NULL;
`;

// Phone numbers are stored as 2547XXXXXXXX so "0712 345 678" and "+254712345678" match.
function normPhone(p) {
  if (!p) return null;
  const d = String(p).replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('254')) return d;
  if (d.startsWith('0')) return '254' + d.slice(1);
  if (d.length === 9) return '254' + d;
  return d;
}
// ID, staff, TSC and admission numbers are compared without spaces and ignoring upper/lower case.
const normKey = (v) => (v && String(v).trim() ? String(v).trim().replace(/\s+/g, '').toUpperCase() : null);
const normEmail = (e) => (e && String(e).trim() ? String(e).trim().toLowerCase() : null);

function bandFor(className) {
  if (/^(pp|baby|play|nursery)/i.test(className)) return 'ecd';
  const m = /(\d+)/.exec(className);
  const n = m ? Number(m[1]) : 4;
  return n <= 3 ? 'lower' : n <= 6 ? 'upper' : 'junior';
}
const subjectsFor = (className) => school.subjects[bandFor(className)];

// Runs once at start-up: creates tables, classes and the first administrator.
async function init() {
  console.log('Setting up the database tables...');
  await pool.query(SCHEMA);
  await pool.query(MIGRATE);
  console.log('Securing the tables...');
  // Supabase exposes public tables through its own REST API. Row Level Security with no policies
  // blocks that route completely. This server connects as the database owner, so it is not affected.
  for (const t of TABLES) await pool.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
  // Databases made by the first version named the classes "Class 1" to "Class 7". Rename them to "Grade n"
  // (same records, so students and marks stay attached), then make sure every class in school.json exists.
  await pool.query(`UPDATE classes SET name = 'Grade ' || substr(name, 7) WHERE name ~ '^Class [0-9]+$'
    AND NOT EXISTS (SELECT 1 FROM classes c2 WHERE c2.name = 'Grade ' || substr(classes.name, 7))`);
  for (const [i, n] of school.classes.entries()) {
    await db.run('INSERT INTO classes (name, sort) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET sort = excluded.sort', n, i);
  }
  // First run: create this year's calendar. The current term is a guess from the month; the Administrator sets the real dates in Settings.
  if (!(await db.get('SELECT 1 FROM academic_years'))) {
    const now = new Date(Date.now() + 3 * 3600 * 1000), month = now.getUTCMonth() + 1, cur = month <= 4 ? 1 : month <= 8 ? 2 : 3;
    const yid = await db.insert('INSERT INTO academic_years (year, is_current) VALUES (?, 1)', now.getUTCFullYear());
    for (const n of [1, 2, 3]) await db.run('INSERT INTO terms (year_id, number, is_current) VALUES (?, ?, ?)', yid, n, n === cur ? 1 : 0);
  }
  if (!(await db.get("SELECT 1 FROM users WHERE role = 'admin'"))) {
    const email = normEmail(process.env.ADMIN_EMAIL) || 'admin@tendwo.example';
    await db.run("INSERT INTO users (name, email, role, password_hash, must_change) VALUES (?, ?, 'admin', ?, 1)",
      process.env.ADMIN_NAME || 'School Administrator', email, bcrypt.hashSync(process.env.ADMIN_PASSWORD || 'ChangeMe123!', 10));
    console.log(`First run: administrator created. Sign in with ${email} and your ADMIN_PASSWORD.`);
  }
}

module.exports = { db, pool, init, school, normPhone, normEmail, normKey, bandFor, subjectsFor };
