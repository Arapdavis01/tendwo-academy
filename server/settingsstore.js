// School profile details the Administrator can change in Settings. They override the defaults in school.json.
const { db, school } = require('./db');
const KEYS = ['name', 'short', 'tagline', 'address', 'phone', 'email', 'whatsapp', 'mapQuery'];
let overrides = {};
async function loadSettings() {
  overrides = Object.fromEntries((await db.all('SELECT key, value FROM school_settings')).map((r) => [r.key, r.value]));
}
const profile = () => Object.fromEntries(KEYS.map((k) => [k, overrides[k] !== undefined ? overrides[k] : (school[k] ?? '')]));
module.exports = { loadSettings, profile, KEYS };
