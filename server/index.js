require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');
const { init } = require('./db');
const { loadPermissions } = require('./permstore');
const { loadSettings } = require('./settingsstore');
const { authRouter, loadUser } = require('./auth');

const app = express();
app.disable('x-powered-by');
// Behind Render (and Vercel's proxy) the real visitor address is in X-Forwarded-For.
// TRUST_PROXY is how many proxy hops to trust. See the README.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  next();
});

// The server opens its port straight away and sets up the database in the background. If the database is slow or
// unreachable, the website still loads, the problem is written to the logs, and /api/health reports it.
let ready = false, startError = null;
app.get('/api/health', (req, res) => res.status(startError ? 503 : 200).json({ ok: !startError, ready, ...(startError ? { error: 'The database is not reachable.' } : {}) }));
app.use('/api', (req, res, next) => (ready ? next() : res.status(503).json({ error: 'The school system is starting up. Please try again in a moment.' })));

app.use('/api', loadUser);
app.use('/api', require('./public'));
app.use('/api/auth', authRouter);
app.use('/api/admin', require('./admin'));
app.use('/api/staff', require('./staff'));
app.use('/api/parent', require('./parent'));
app.use('/api', require('./modules'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

const PUBLIC = path.join(__dirname, '..', 'public');
app.use(express.static(PUBLIC, { extensions: ['html'] }));
app.use((req, res) => res.status(404).sendFile(path.join(PUBLIC, '404.html')));

app.use((err, req, res, next) => {
  if (err.code === '23505') return res.status(409).json({ error: 'That already exists (for example the same admission number, email, phone, staff number or TSC number).' });
  if (err.code === '23503' || err.code === '22P02' || err.code === '22003') return res.status(400).json({ error: 'Some of the information sent is not valid.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request could not be read.' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server.' });
});

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';

async function start() {
  for (let attempt = 1; ; attempt++) {
    try {
      console.log(`Connecting to the database (attempt ${attempt})...`);
      await init();
      await loadPermissions();
      await loadSettings();
      ready = true; startError = null;
      console.log('Database ready. The school system is running.');
      setInterval(() => Promise.all([loadPermissions(), loadSettings()]).catch((e) => console.error('permission refresh failed:', e.message)), 30000).unref();
      return;
    } catch (e) {
      startError = e.message;
      console.error(`Database start failed (attempt ${attempt}): ${e.message}`);
      console.error('Check DATABASE_URL on Render and that the Supabase project is not paused.');
      await new Promise((r) => setTimeout(r, Math.min(30000, attempt * 5000)));
    }
  }
}

app.listen(PORT, HOST, () => {
  console.log(`Tendwo Academy is listening on port ${PORT}`);
  start();
});
