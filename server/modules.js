// Operations modules: overview, suppliers, purchases, store, visitors, discipline, staff attendance, finance, roles, activity log.
const express = require('express');
const { db, normPhone, normEmail } = require('./db');
const { ROLES, ROLE_INFO, PERMS, LOCKED_ROLES, LOCKED_PERMS, SENSITIVE, isLocked, rolesFor, can, requirePerm } = require('./permissions');
const { loadPermissions } = require('./permstore');
const { loadSettings, profile, KEYS: SETTING_KEYS } = require('./settingsstore');
const { audit } = require('./audit');
const { clean, isDate, bad } = require('./util');

const router = express.Router();
const kenyaNow = () => new Date(Date.now() + 3 * 3600 * 1000);
const today = () => kenyaNow().toISOString().slice(0, 10);
const money = (n) => 'KES ' + Math.round(n).toLocaleString('en-KE');
const PURCHASE_CATEGORIES = ['Food', 'Stationery', 'Cleaning', 'Maintenance', 'Utilities', 'Transport', 'Sports', 'Learning materials', 'Furniture', 'Other'];
const STORE_CATEGORIES = ['Food', 'Stationery', 'Cleaning', 'Sports', 'Learning materials', 'Maintenance', 'Other'];
const INCIDENT_CATEGORIES = ['Late coming', 'Absenteeism', 'Uniform', 'Disrespect', 'Fighting', 'Bullying', 'Damaging property', 'Other'];

router.get('/meta', requirePerm(...Object.keys(PERMS).filter((p) => p !== 'parent.portal')), (req, res) =>
  res.json({ purchaseCategories: PURCHASE_CATEGORIES, storeCategories: STORE_CATEGORIES, incidentCategories: INCIDENT_CATEGORIES }));

// ---------- Overview tiles (only what the person's role may see)
router.get('/overview', requirePerm('dashboard'), async (req, res) => {
  const u = req.user, tiles = [], n = (sql, ...p) => db.val(sql, ...p);
  if (can(u, 'people.view')) tiles.push({ label: 'Parent accounts', value: await n("SELECT COUNT(*)::int FROM users WHERE active = 1 AND role = 'parent'") });
  if (can(u, 'people.manage')) tiles.push({ label: 'Password help requests', value: await n('SELECT COUNT(*)::int FROM password_requests WHERE handled = 0') });
  if (can(u, 'applications.view')) tiles.push({ label: 'New applications', value: await n("SELECT COUNT(*)::int FROM applications WHERE status = 'New'") });
  if (can(u, 'messages.view')) tiles.push({ label: 'Open messages', value: await n('SELECT COUNT(*)::int FROM messages WHERE handled = 0') });
  if (can(u, 'fees.view')) tiles.push({ label: 'Fees owed, all terms', value: await n("SELECT COALESCE(SUM(CASE kind WHEN 'charge' THEN amount ELSE -amount END), 0) FROM fee_entries"), money: true });
  if (can(u, 'purchases.approve')) tiles.push({ label: 'Purchases awaiting approval', value: await n("SELECT COUNT(*)::int FROM purchases WHERE status = 'Requested'") });
  if (can(u, 'purchases.pay')) tiles.push({ label: 'Approved, awaiting payment', value: await n("SELECT COUNT(*)::int FROM purchases WHERE status = 'Approved'") });
  if (can(u, 'store.view')) tiles.push({ label: 'Store items running low', value: await n('SELECT COUNT(*)::int FROM store_items WHERE active = 1 AND reorder_level > 0 AND quantity <= reorder_level') });
  if (can(u, 'visitors.view')) tiles.push({ label: 'Visitors on site now', value: await n('SELECT COUNT(*)::int FROM visitors WHERE time_out IS NULL') });
  res.json({ tiles });
});

// ---------- Dashboard figures (each section only for roles allowed to see it)
const levelOf = (m) => (m >= 75 ? 'EE' : m >= 50 ? 'ME' : m >= 30 ? 'AE' : 'BE');
const TEACHING_ROLES = ['teacher', 'principal', 'headteacher', 'deputy'];
const NON_TEACHING_ROLES = ['director', 'manager', 'bursar', 'secretary', 'staff'];
const daysAgo = (d) => new Date(Date.now() + 3 * 3600 * 1000 - d * 864e5).toISOString().slice(0, 10);
router.get('/dashboard', requirePerm('dashboard'), async (req, res) => {
  const u = req.user, out = {}, n = (sql, ...p) => db.val(sql, ...p);
  if (can(u, 'students.view')) {
    out.counts = {
      students: await n('SELECT COUNT(*)::int FROM students WHERE active = 1'),
      teaching: await n('SELECT COUNT(*)::int FROM users WHERE active = 1 AND role = ANY(?::text[])', TEACHING_ROLES),
      nonTeaching: await n('SELECT COUNT(*)::int FROM users WHERE active = 1 AND role = ANY(?::text[])', NON_TEACHING_ROLES),
      classes: await n('SELECT COUNT(DISTINCT class_id)::int FROM students WHERE active = 1'),
    };
    const day = today(), cnt = { P: 0, A: 0, L: 0 };
    (await db.all('SELECT status, COUNT(*)::int AS n FROM attendance WHERE date = ? GROUP BY status', day)).forEach((r) => { cnt[r.status] = r.n; });
    const recorded = cnt.P + cnt.A + cnt.L;
    const week = await db.all(`SELECT date, COUNT(*)::int AS total, SUM(CASE WHEN status IN ('P','L') THEN 1 ELSE 0 END)::int AS present
      FROM attendance WHERE date >= ? GROUP BY date ORDER BY date DESC LIMIT 7`, daysAgo(21));
    out.attendance = { date: day, present: cnt.P, absent: cnt.A, late: cnt.L, recorded, pct: recorded ? Math.round(((cnt.P + cnt.L) / recorded) * 100) : null,
      week: week.reverse().map((w) => ({ date: w.date, pct: Math.round((w.present / w.total) * 100) })) };
    const latest = await db.get(`SELECT year, term, exam FROM results GROUP BY year, term, exam
      ORDER BY year DESC, term DESC, CASE exam WHEN 'End of term' THEN 3 WHEN 'Mid-term' THEN 2 ELSE 1 END DESC LIMIT 1`);
    if (latest) {
      const rows = await db.all(`SELECT c.name AS class_name, c.sort, r.marks FROM results r JOIN students s ON s.id = r.student_id JOIN classes c ON c.id = s.class_id
        WHERE r.year = ? AND r.term = ? AND r.exam = ?`, latest.year, latest.term, latest.exam);
      const levels = { EE: 0, ME: 0, AE: 0, BE: 0 }, by = {};
      rows.forEach((r) => { levels[levelOf(r.marks)]++; (by[r.class_name] ||= { name: r.class_name, sort: r.sort, sum: 0, n: 0 }); by[r.class_name].sum += r.marks; by[r.class_name].n++; });
      out.performance = { ...latest, entries: rows.length, levels,
        byClass: Object.values(by).sort((a, b) => a.sort - b.sort).map((c) => ({ name: c.name, avg: Math.round(c.sum / c.n) })) };
    } else out.performance = null;
  }
  if (can(u, 'audit.view')) out.activity = await db.all('SELECT user_name, role, action, detail, created_at FROM audit_log ORDER BY created_at DESC, id DESC LIMIT 8');
  res.json(out);
});

// ---------- Notifications: things that need this person's attention (worked out live, nothing stored)
router.get('/notifications', async (req, res) => {
  if (!req.user) return bad(res, 'Please sign in.', 401);
  const u = req.user, items = [], n = (sql, ...p) => db.val(sql, ...p);
  const add = (id, title, detail, href, level = 'info') => items.push({ id, title, detail, href, level });
  const plural = (c, one, many) => `${c} ${c === 1 ? one : many}`;
  if (can(u, 'people.manage')) { const c = await n('SELECT COUNT(*)::int FROM password_requests WHERE handled = 0'); if (c) add('pw', plural(c, 'password help request', 'password help requests'), 'Reset their passwords', '#/people', 'warn'); }
  if (can(u, 'applications.view')) { const c = await n("SELECT COUNT(*)::int FROM applications WHERE status = 'New'"); if (c) add('apps', plural(c, 'new application', 'new applications'), 'Call the parents', '#/applications', 'warn'); }
  if (can(u, 'messages.view')) { const c = await n('SELECT COUNT(*)::int FROM messages WHERE handled = 0'); if (c) add('msgs', plural(c, 'open message', 'open messages'), 'From the website', '#/messages', 'warn'); }
  if (can(u, 'purchases.approve')) { const c = await n("SELECT COUNT(*)::int FROM purchases WHERE status = 'Requested' AND requested_by <> ?", u.id); if (c) add('appr', plural(c, 'purchase', 'purchases') + ' waiting for approval', 'Review and approve', '#/purchases', 'warn'); }
  if (can(u, 'purchases.pay')) { const c = await n("SELECT COUNT(*)::int FROM purchases WHERE status = 'Approved'"); if (c) add('pay', plural(c, 'approved purchase', 'approved purchases') + ' to pay', 'Mark them as paid', '#/purchases', 'warn'); }
  if (can(u, 'store.view')) { const c = await n('SELECT COUNT(*)::int FROM store_items WHERE active = 1 AND reorder_level > 0 AND quantity <= reorder_level'); if (c) add('stock', plural(c, 'store item', 'store items') + ' running low', 'Time to reorder', '#/store', 'warn'); }
  if (can(u, 'class.work') && u.role === 'teacher' && u.class_id) {
    const dow = kenyaNow().getUTCDay();
    if (dow >= 1 && dow <= 5 && !(await n('SELECT 1 FROM attendance a JOIN students s ON s.id = a.student_id WHERE s.class_id = ? AND a.date = ? LIMIT 1', u.class_id, today()))) {
      add('att', 'Take today\u2019s attendance', (await n('SELECT name FROM classes WHERE id = ?', u.class_id)) + ' has none recorded yet', '#/attendance', 'warn');
    }
  }
  if (u.role === 'parent') {
    const owed = await n(`SELECT COALESCE(SUM(CASE f.kind WHEN 'charge' THEN f.amount ELSE -f.amount END), 0) FROM fee_entries f JOIN students s ON s.id = f.student_id WHERE s.parent_id = ? AND s.active = 1`, u.id);
    if (owed > 0) add('fees', 'Fee balance: ' + money(owed), 'See the statement', '#/children', 'warn');
  }
  (await db.all("SELECT id, title, category, created_at FROM news WHERE created_at > now() - interval '14 days' ORDER BY created_at DESC LIMIT 3"))
    .forEach((x) => add('news' + x.id, x.title, `${x.category} from the school`, '#/news'));
  res.json({ count: items.length, items });
});

// ---------- School settings and the academic calendar
router.get('/settings', requirePerm('settings.manage'), (req, res) => res.json(profile()));
router.put('/settings', requirePerm('settings.manage'), async (req, res) => {
  const b = req.body || {}, changed = [];
  for (const k of SETTING_KEYS) {
    if (b[k] === undefined) continue;
    const v = clean(b[k], k === 'name' || k === 'short' ? 120 : 200);
    if ((k === 'name' || k === 'short') && !v) return bad(res, 'The school name cannot be empty.');
    if (k === 'email' && v && !/^\S+@\S+\.\S+$/.test(v)) return bad(res, 'That email address does not look right.');
    await db.run('INSERT INTO school_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', k, v);
    changed.push(k);
  }
  await loadSettings();
  if (changed.length) await audit(req, 'settings_changed', changed.join(', '));
  res.json(profile());
});

const termsOf = () => db.all(`SELECT y.id AS year_id, y.year, y.is_current AS year_current, t.id, t.number, t.opens, t.closes, t.is_current
  FROM academic_years y JOIN terms t ON t.year_id = y.id ORDER BY y.year DESC, t.number`);
router.get('/calendar/current', async (req, res) => {
  if (!req.user) return bad(res, 'Please sign in.', 401);
  const cur = await db.get(`SELECT y.year, t.number AS term, t.opens, t.closes FROM terms t JOIN academic_years y ON y.id = t.year_id WHERE t.is_current = 1 LIMIT 1`);
  res.json(cur || { year: kenyaNow().getUTCFullYear(), term: 1, opens: null, closes: null });
});
router.get('/calendar', requirePerm('settings.manage'), async (req, res) => {
  const rows = await termsOf(), years = [];
  rows.forEach((r) => {
    let y = years.find((x) => x.id === r.year_id);
    if (!y) { y = { id: r.year_id, year: r.year, terms: [] }; years.push(y); }
    y.terms.push({ id: r.id, number: r.number, opens: r.opens, closes: r.closes, current: !!r.is_current });
  });
  res.json({ years });
});
router.post('/calendar/years', requirePerm('settings.manage'), async (req, res) => {
  const year = Number(req.body?.year);
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return bad(res, 'Enter a year such as 2027.');
  if (await db.get('SELECT 1 FROM academic_years WHERE year = ?', year)) return bad(res, `${year} is already in the calendar.`);
  await db.tx(async (t) => {
    const id = await t.insert('INSERT INTO academic_years (year, is_current) VALUES (?, 0)', year);
    for (const num of [1, 2, 3]) await t.run('INSERT INTO terms (year_id, number, is_current) VALUES (?, ?, 0)', id, num);
  });
  await audit(req, 'calendar_year_added', String(year));
  res.status(201).json({ ok: true });
});
router.put('/calendar/terms/:id', requirePerm('settings.manage'), async (req, res) => {
  const b = req.body || {}, ok = (v) => v === '' || v === null || isDate(v);
  if (!ok(b.opens) || !ok(b.closes)) return bad(res, 'Use a valid date.');
  if (b.opens && b.closes && b.closes < b.opens) return bad(res, 'The closing date cannot be before the opening date.');
  await db.run('UPDATE terms SET opens = ?, closes = ? WHERE id = ?', b.opens || null, b.closes || null, req.params.id);
  res.json({ ok: true });
});
router.post('/calendar/current', requirePerm('settings.manage'), async (req, res) => {
  const t = await db.get('SELECT t.id, t.number, t.year_id, y.year FROM terms t JOIN academic_years y ON y.id = t.year_id WHERE t.id = ?', Number(req.body?.term_id));
  if (!t) return bad(res, 'Choose a term.');
  await db.tx(async (x) => {
    await x.run('UPDATE terms SET is_current = 0'); await x.run('UPDATE terms SET is_current = 1 WHERE id = ?', t.id);
    await x.run('UPDATE academic_years SET is_current = 0'); await x.run('UPDATE academic_years SET is_current = 1 WHERE id = ?', t.year_id);
  });
  await audit(req, 'current_term_set', `Term ${t.number}, ${t.year}`);
  res.json({ ok: true });
});

// ---------- Suppliers
router.get('/suppliers/options', requirePerm('suppliers.view', 'purchases.request'), async (req, res) =>
  res.json(await db.all('SELECT id, name, category FROM suppliers WHERE active = 1 ORDER BY name')));

router.get('/suppliers', requirePerm('suppliers.view'), async (req, res) => res.json(await db.all(`
  SELECT s.*, COUNT(p.id)::int AS orders,
    COALESCE(SUM(CASE WHEN p.status = 'Paid' THEN p.amount END), 0) AS paid_total,
    COALESCE(SUM(CASE WHEN p.status = 'Approved' THEN p.amount END), 0) AS owed
  FROM suppliers s LEFT JOIN purchases p ON p.supplier_id = s.id GROUP BY s.id ORDER BY s.active DESC, s.name`)));

const supplierArgs = (b) => [clean(b.name, 120), clean(b.contact_person, 120), normPhone(clean(b.phone, 30)), normEmail(clean(b.email, 120)),
  clean(b.category, 60), clean(b.address, 200), clean(b.notes, 500)];
router.post('/suppliers', requirePerm('suppliers.manage'), async (req, res) => {
  const a = supplierArgs(req.body || {});
  if (!a[0]) return bad(res, 'Enter the supplier\u2019s name.');
  const id = await db.insert('INSERT INTO suppliers (name, contact_person, phone, email, category, address, notes) VALUES (?, ?, ?, ?, ?, ?, ?)', ...a);
  await audit(req, 'supplier_added', a[0]);
  res.status(201).json({ id });
});
router.put('/suppliers/:id', requirePerm('suppliers.manage'), async (req, res) => {
  const cur = await db.get('SELECT * FROM suppliers WHERE id = ?', req.params.id);
  if (!cur) return bad(res, 'Supplier not found.', 404);
  const b = req.body || {};
  if (b.name !== undefined) {
    const a = supplierArgs(b);
    if (!a[0]) return bad(res, 'Enter the supplier\u2019s name.');
    await db.run('UPDATE suppliers SET name = ?, contact_person = ?, phone = ?, email = ?, category = ?, address = ?, notes = ? WHERE id = ?', ...a, cur.id);
    await audit(req, 'supplier_updated', a[0]);
  }
  if (b.active !== undefined) {
    await db.run('UPDATE suppliers SET active = ? WHERE id = ?', b.active ? 1 : 0, cur.id);
    await audit(req, b.active ? 'supplier_activated' : 'supplier_deactivated', cur.name);
  }
  res.json({ ok: true });
});

// ---------- Purchases: request, approve, pay
router.get('/purchases', requirePerm('purchases.view', 'purchases.request'), async (req, res) => {
  const all = can(req.user, 'purchases.view');
  res.json(await db.all(`SELECT p.*, s.name AS supplier_name, r.name AS requested_by_name, d.name AS decided_by_name, pb.name AS paid_by_name
    FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN users r ON r.id = p.requested_by
    LEFT JOIN users d ON d.id = p.decided_by LEFT JOIN users pb ON pb.id = p.paid_by
    WHERE (?::boolean OR p.requested_by = ?) ORDER BY p.created_at DESC, p.id DESC LIMIT 300`, all, req.user.id));
});
router.post('/purchases', requirePerm('purchases.request'), async (req, res) => {
  const b = req.body || {}, amount = Number(b.amount), description = clean(b.description, 300);
  if (!description || !(amount > 0) || !PURCHASE_CATEGORIES.includes(b.category)) return bad(res, 'Describe what is needed, choose a category and enter a positive amount.');
  const id = await db.insert('INSERT INTO purchases (supplier_id, description, category, amount, requested_by) VALUES (?, ?, ?, ?, ?)',
    b.supplier_id ? Number(b.supplier_id) : null, description, b.category, amount, req.user.id);
  await audit(req, 'purchase_requested', `${description}, ${money(amount)}`);
  res.status(201).json({ id });
});
async function purchaseOr404(req, res) {
  const p = await db.get('SELECT * FROM purchases WHERE id = ?', req.params.id);
  if (!p) bad(res, 'Purchase not found.', 404);
  return p;
}
router.post('/purchases/:id/decide', requirePerm('purchases.approve'), async (req, res) => {
  const p = await purchaseOr404(req, res); if (!p) return;
  if (p.status !== 'Requested') return bad(res, 'This request has already been decided.');
  if (p.requested_by === req.user.id) return bad(res, 'You cannot approve or reject your own request. Ask someone else to do it.');
  const approve = req.body?.decision === 'approve';
  await db.run('UPDATE purchases SET status = ?, decided_by = ?, decided_at = now(), decision_note = ? WHERE id = ?',
    approve ? 'Approved' : 'Rejected', req.user.id, clean(req.body?.note, 300) || null, p.id);
  await audit(req, approve ? 'purchase_approved' : 'purchase_rejected', `${p.description}, ${money(p.amount)}`);
  res.json({ ok: true });
});
router.post('/purchases/:id/pay', requirePerm('purchases.pay'), async (req, res) => {
  const p = await purchaseOr404(req, res); if (!p) return;
  if (p.status !== 'Approved') return bad(res, 'Only approved purchases can be marked as paid.');
  await db.run("UPDATE purchases SET status = 'Paid', paid_by = ?, paid_at = now(), pay_ref = ? WHERE id = ?", req.user.id, clean(req.body?.ref, 80) || null, p.id);
  await audit(req, 'purchase_paid', `${p.description}, ${money(p.amount)}${req.body?.ref ? ', ref ' + clean(req.body.ref, 80) : ''}`);
  res.json({ ok: true });
});
router.post('/purchases/:id/cancel', requirePerm('purchases.request'), async (req, res) => {
  const p = await purchaseOr404(req, res); if (!p) return;
  if (p.requested_by !== req.user.id || p.status !== 'Requested') return bad(res, 'Only your own pending requests can be cancelled.');
  await db.run("UPDATE purchases SET status = 'Cancelled' WHERE id = ?", p.id);
  await audit(req, 'purchase_cancelled', p.description);
  res.json({ ok: true });
});

// ---------- Store
router.get('/store', requirePerm('store.view'), async (req, res) => res.json(await db.all(
  'SELECT *, (reorder_level > 0 AND quantity <= reorder_level) AS low FROM store_items WHERE active = 1 ORDER BY category, name')));
router.get('/store/moves', requirePerm('store.view'), async (req, res) => res.json(await db.all(`
  SELECT m.id, m.change, m.reason, m.created_at, i.name AS item, i.unit, u.name AS by_name FROM store_moves m
  JOIN store_items i ON i.id = m.item_id LEFT JOIN users u ON u.id = m.by_user ORDER BY m.created_at DESC, m.id DESC LIMIT 40`)));
router.post('/store/items', requirePerm('store.manage'), async (req, res) => {
  const b = req.body || {}, name = clean(b.name, 100), qty = Number(b.quantity) || 0, reorder = Number(b.reorder_level) || 0;
  if (!name || qty < 0 || reorder < 0) return bad(res, 'Enter the item name. Quantities cannot be negative.');
  const id = await db.tx(async (t) => {
    const itemId = await t.insert('INSERT INTO store_items (name, category, unit, quantity, reorder_level) VALUES (?, ?, ?, ?, ?)',
      name, STORE_CATEGORIES.includes(b.category) ? b.category : 'Other', clean(b.unit, 20) || 'pcs', qty, reorder);
    if (qty > 0) await t.run('INSERT INTO store_moves (item_id, change, reason, by_user) VALUES (?, ?, ?, ?)', itemId, qty, 'Opening stock', req.user.id);
    return itemId;
  });
  await audit(req, 'store_item_added', name);
  res.status(201).json({ id });
});
router.post('/store/move', requirePerm('store.move'), async (req, res) => {
  const b = req.body || {}, q = Number(b.quantity), item = await db.get('SELECT * FROM store_items WHERE id = ? AND active = 1', Number(b.item_id));
  if (!item || !(q > 0) || !['in', 'out'].includes(b.kind)) return bad(res, 'Choose an item, in or out, and a quantity above zero.');
  const change = b.kind === 'in' ? q : -q;
  const ok = await db.tx(async (t) => {
    const changed = await t.run('UPDATE store_items SET quantity = quantity + ? WHERE id = ? AND quantity + ? >= 0', change, item.id, change);
    if (!changed) return false;
    await t.run('INSERT INTO store_moves (item_id, change, reason, by_user) VALUES (?, ?, ?, ?)', item.id, change, clean(b.reason, 200) || null, req.user.id);
    return true;
  });
  if (!ok) return bad(res, `There is not enough ${item.name} in the store.`);
  await audit(req, b.kind === 'in' ? 'store_in' : 'store_out', `${item.name}: ${q} ${item.unit}${b.reason ? ', ' + clean(b.reason, 200) : ''}`);
  res.json({ ok: true });
});

// ---------- Visitors
router.get('/visitors', requirePerm('visitors.view'), async (req, res) => res.json(await db.all(`
  SELECT v.*, u.name AS recorded_by_name FROM visitors v LEFT JOIN users u ON u.id = v.recorded_by
  ORDER BY (v.time_out IS NULL) DESC, v.time_in DESC LIMIT 120`)));
router.post('/visitors', requirePerm('visitors.record'), async (req, res) => {
  const b = req.body || {}, name = clean(b.name, 120), purpose = clean(b.purpose, 200);
  if (!name || !purpose) return bad(res, 'Enter the visitor\u2019s name and the reason for the visit.');
  const id = await db.insert('INSERT INTO visitors (name, phone, purpose, visiting, recorded_by) VALUES (?, ?, ?, ?, ?)',
    name, normPhone(clean(b.phone, 30)), purpose, clean(b.visiting, 120), req.user.id);
  await audit(req, 'visitor_in', `${name}, ${purpose}`);
  res.status(201).json({ id });
});
router.post('/visitors/:id/out', requirePerm('visitors.record'), async (req, res) => {
  await db.run('UPDATE visitors SET time_out = now() WHERE id = ? AND time_out IS NULL', req.params.id);
  res.json({ ok: true });
});

// ---------- Discipline
router.get('/incidents', requirePerm('discipline.view', 'discipline.report'), async (req, res) => {
  const all = can(req.user, 'discipline.view');
  res.json(await db.all(`SELECT i.*, s.name AS student_name, s.adm_no, c.name AS class_name, u.name AS reported_by_name
    FROM incidents i JOIN students s ON s.id = i.student_id JOIN classes c ON c.id = s.class_id LEFT JOIN users u ON u.id = i.reported_by
    WHERE (?::boolean OR i.reported_by = ?) ORDER BY i.date DESC, i.id DESC LIMIT 300`, all, req.user.id));
});
router.post('/incidents', requirePerm('discipline.report'), async (req, res) => {
  const b = req.body || {}, student = await db.get('SELECT * FROM students WHERE id = ? AND active = 1', Number(b.student_id));
  const description = clean(b.description, 1000), date = isDate(b.date) ? b.date : today();
  if (!student || !INCIDENT_CATEGORIES.includes(b.category) || !description) return bad(res, 'Choose a student and a type, and describe what happened.');
  if (req.user.role === 'teacher' && student.class_id !== req.user.class_id) return bad(res, 'You can only report students in your own class.', 403);
  const id = await db.insert('INSERT INTO incidents (student_id, date, category, description, action_taken, reported_by) VALUES (?, ?, ?, ?, ?, ?)',
    student.id, date, b.category, description, clean(b.action_taken, 500) || null, req.user.id);
  await audit(req, 'incident_reported', `${student.name}: ${b.category}`);
  res.status(201).json({ id });
});

// ---------- Staff attendance
router.get('/staff-attendance', requirePerm('staffatt.view'), async (req, res) => {
  const date = isDate(req.query.date) ? req.query.date : today();
  res.json(await db.all(`SELECT u.id, u.name, u.role, u.job_title, a.status FROM users u
    LEFT JOIN staff_attendance a ON a.user_id = u.id AND a.date = ?
    WHERE u.active = 1 AND u.role NOT IN ('parent','admin') ORDER BY u.role, u.name`, date));
});
router.post('/staff-attendance', requirePerm('staffatt.manage'), async (req, res) => {
  const { date, marks } = req.body || {};
  if (!isDate(date) || !Array.isArray(marks)) return bad(res, 'Choose a date.');
  let saved = 0;
  await db.tx(async (t) => {
    for (const m of marks) {
      if (['P', 'A', 'L', 'V'].includes(m.status) && Number(m.user_id)) {
        await t.run(`INSERT INTO staff_attendance (user_id, date, status) VALUES (?, ?, ?)
          ON CONFLICT (user_id, date) DO UPDATE SET status = excluded.status`, Number(m.user_id), date, m.status);
        saved++;
      }
    }
  });
  await audit(req, 'staff_attendance_saved', date);
  res.json({ saved });
});

// ---------- Finance summary
router.get('/finance/summary', requirePerm('finance.view'), async (req, res) => {
  const year = Number(req.query.year) || kenyaNow().getUTCFullYear();
  const fees = await db.get(`SELECT COALESCE(SUM(CASE WHEN kind = 'charge' THEN amount END), 0) AS charged,
    COALESCE(SUM(CASE WHEN kind = 'payment' THEN amount END), 0) AS collected FROM fee_entries WHERE year = ?`, year);
  const spend = await db.get(`SELECT COALESCE(SUM(CASE WHEN status = 'Paid' THEN amount END), 0) AS paid,
    COALESCE(SUM(CASE WHEN status = 'Approved' THEN amount END), 0) AS approved,
    COALESCE(SUM(CASE WHEN status = 'Requested' THEN amount END), 0) AS requested
    FROM purchases WHERE EXTRACT(YEAR FROM created_at)::int = ?`, year);
  const byCategory = await db.all(`SELECT category, SUM(amount) AS total FROM purchases WHERE status = 'Paid' AND EXTRACT(YEAR FROM created_at)::int = ?
    GROUP BY category ORDER BY total DESC`, year);
  const bySupplier = await db.all(`SELECT COALESCE(s.name, 'No supplier') AS name, SUM(p.amount) AS total FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id
    WHERE p.status = 'Paid' AND EXTRACT(YEAR FROM p.created_at)::int = ? GROUP BY 1 ORDER BY total DESC LIMIT 8`, year);
  res.json({ year, ...fees, spentPaid: spend.paid, approvedUnpaid: spend.approved, pendingApproval: spend.requested, byCategory, bySupplier });
});

// ---------- Roles and permissions (read only), activity log
router.get('/roles', requirePerm('roles.view'), async (req, res) => {
  const counts = Object.fromEntries((await db.all('SELECT role, COUNT(*)::int AS n FROM users WHERE active = 1 GROUP BY role')).map((r) => [r.role, r.n]));
  res.json({
    editable: can(req.user, 'roles.edit'),
    lockedRoles: LOCKED_ROLES,
    roles: Object.keys(ROLES).map((k) => ({ key: k, label: ROLES[k], info: ROLE_INFO[k], accounts: counts[k] || 0 })),
    permissions: Object.entries(PERMS).map(([key, [label, defaults, group]]) => ({
      key, label, group, defaults, roles: rolesFor(key), locked: LOCKED_PERMS.includes(key), sensitive: SENSITIVE.includes(key) })),
  });
});
router.put('/roles/permissions', requirePerm('roles.edit'), async (req, res) => {
  const { role, permission, allowed } = req.body || {};
  if (!ROLES[role] || !PERMS[permission]) return bad(res, 'Unknown role or permission.');
  if (isLocked(role, permission)) return bad(res, 'This setting is fixed for safety and cannot be changed.');
  const isDefault = PERMS[permission][1].includes(role);
  if (!!allowed === isDefault) await db.run('DELETE FROM role_permissions WHERE role = ? AND permission = ?', role, permission);
  else await db.run(`INSERT INTO role_permissions (role, permission, allowed) VALUES (?, ?, ?)
    ON CONFLICT (role, permission) DO UPDATE SET allowed = excluded.allowed`, role, permission, !!allowed);
  await loadPermissions();
  await audit(req, 'role_permission_changed', `${ROLES[role]}: ${PERMS[permission][0]} turned ${allowed ? 'on' : 'off'}`);
  res.json({ ok: true });
});
router.post('/roles/reset', requirePerm('roles.edit'), async (req, res) => {
  const role = req.body?.role;
  if (role && !ROLES[role]) return bad(res, 'Unknown role.');
  if (role) await db.run('DELETE FROM role_permissions WHERE role = ?', role); else await db.run('DELETE FROM role_permissions');
  await loadPermissions();
  await audit(req, 'role_permissions_reset', role ? ROLES[role] : 'All roles');
  res.json({ ok: true });
});
router.get('/audit', requirePerm('audit.view'), async (req, res) => {
  const q = clean(req.query.q, 60) || null, like = q ? `%${q}%` : null;
  res.json(await db.all(`SELECT * FROM audit_log WHERE (?::text IS NULL OR action ILIKE ? OR detail ILIKE ? OR user_name ILIKE ?)
    ORDER BY created_at DESC, id DESC LIMIT 200`, q, like, like, like));
});

module.exports = router;
