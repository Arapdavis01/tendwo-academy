// Fills the database with sample people and records so you can try every screen.
// WARNING: it writes to whatever database DATABASE_URL points at. Use it on a test database.
// Run with: npm run seed:demo
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { db, init, pool, subjectsFor, school } = require('./db');

(async () => {
  await init();
  const hash = bcrypt.hashSync('Demo1234!', 10);
  const year = new Date().getFullYear();
  if (await db.get("SELECT 1 FROM users WHERE email = 'director@demo.tendwo'")) { console.log('Demo data is already loaded.'); return; }
  const haveBase = !!(await db.get("SELECT 1 FROM users WHERE email = 'teacher4@demo.tendwo'"));
  if (!haveBase) await db.tx(async (t) => {
    const cls = (n) => t.get('SELECT * FROM classes WHERE name = ?', n);
    const addUser = (name, email, phone, role, classId) =>
      t.insert('INSERT INTO users (name, email, phone, role, password_hash, class_id) VALUES (?, ?, ?, ?, ?, ?)', name, email, phone, role, hash, classId);
    await addUser('Mr. Kiprop (Grade 4)', 'teacher4@demo.tendwo', null, 'teacher', (await cls('Grade 4')).id);
    await addUser('Ms. Chebet (PP2)', 'teacher.pp2@demo.tendwo', null, 'teacher', (await cls('PP2')).id);
    const p1 = await addUser('Mercy Jeptoo', 'parent1@demo.tendwo', '254711000001', 'parent', null);
    const p2 = await addUser('Joseph Kibet', null, '254711000002', 'parent', null);
    const kids = [];
    for (const [a, n, g, c, p] of [
      ['101', 'Faith Jeptoo', 'Girl', 'Grade 4', p1], ['102', 'Brian Kibet', 'Boy', 'Grade 4', p2],
      ['103', 'Cynthia Chepkoech', 'Girl', 'Grade 4', null], ['104', 'Dennis Kiplagat', 'Boy', 'Grade 4', null],
      ['105', 'Ivy Jeptoo', 'Girl', 'PP2', p1], ['106', 'Samuel Rotich', 'Boy', 'PP2', null]]) {
      kids.push({ id: await t.insert('INSERT INTO students (adm_no, name, gender, class_id, parent_id) VALUES (?, ?, ?, ?, ?)', a, n, g, (await cls(c)).id, p), c });
    }
    for (const [i, k] of kids.entries()) {
      for (const [j, s] of subjectsFor(k.c).entries()) for (const [x, e] of school.exams.slice(0, 2).entries()) {
        await t.run('INSERT INTO results (student_id, subject, term, year, exam, marks) VALUES (?, ?, 3, ?, ?, ?)', k.id, s, year, e, 35 + ((i * 17 + j * 11 + x * 7) % 60));
      }
      for (let d = 1; d <= 10; d++) {
        await t.run('INSERT INTO attendance (student_id, date, status) VALUES (?, ?, ?)', k.id, new Date(Date.now() - d * 864e5).toISOString().slice(0, 10), (i + d) % 9 === 0 ? 'A' : 'P');
      }
      await t.run("INSERT INTO fee_entries (student_id, term, year, kind, amount, note) VALUES (?, 3, ?, 'charge', 12000, 'School fees')", k.id, year);
      if (i % 2 === 0) await t.run("INSERT INTO fee_entries (student_id, term, year, kind, amount, ref, note) VALUES (?, 3, ?, 'payment', 8000, ?, 'Paid via M-Pesa')", k.id, year, 'MPESA-DEMO' + i);
    }
    await t.run('INSERT INTO news (title, body, category) VALUES (?, ?, ?)', 'Welcome to the new Tendwo Academy website', 'Parents can now apply online and follow marks, attendance and fees from the portal.', 'News');
    await t.run('INSERT INTO news (title, body, category) VALUES (?, ?, ?)', 'Parents meeting', 'All parents are invited to the school for the end of term meeting. Please check the date with the class teacher.', 'Event');
  });

  // Staff accounts for every role, plus sample suppliers, purchases, store stock and a visitor
  await db.tx(async (t) => {
    const add = (name, email, phone, role, title) =>
      t.insert('INSERT INTO users (name, email, phone, role, job_title, password_hash) VALUES (?, ?, ?, ?, ?, ?)', name, email, phone, role, title, hash);
    const director = await add('Dr. Director', 'director@demo.tendwo', null, 'director', 'Director');
    const manager = await add('Mr. Manager', 'manager@demo.tendwo', null, 'manager', 'School manager');
    const principal = await add('Mrs. Principal', 'principal@demo.tendwo', null, 'principal', 'Principal');
    await add('Mr. Headteacher', 'head@demo.tendwo', null, 'headteacher', 'Head teacher');
    await add('Ms. Deputy', 'deputy@demo.tendwo', null, 'deputy', 'Deputy head teacher');
    await add('Mrs. Secretary', 'secretary@demo.tendwo', null, 'secretary', 'School secretary');
    const bursar = await add('Mr. Bursar', 'bursar@demo.tendwo', null, 'bursar', 'Bursar');
    await add('Joel Security', 'security@demo.tendwo', null, 'staff', 'Security guard');
    await add('Agnes Cook', 'cook@demo.tendwo', null, 'staff', 'Cook');
    const sup = (n, c, p, cat) => t.insert('INSERT INTO suppliers (name, contact_person, phone, category) VALUES (?, ?, ?, ?)', n, c, p, cat);
    const s1 = await sup('Nandi Fresh Produce', 'Peter Koech', '254722000111', 'Food');
    const s2 = await sup('Kobujoi Stationers', 'Ruth Cherono', '254733000222', 'Stationery');
    await sup('Highland Hardware', 'Samson Rono', '254711000333', 'Maintenance');
    const buy = (sid, d, c, a, st, by) => t.insert('INSERT INTO purchases (supplier_id, description, category, amount, status, requested_by) VALUES (?, ?, ?, ?, ?, ?)', sid, d, c, a, st, by);
    await buy(s1, 'Maize, beans and vegetables for the term', 'Food', 48000, 'Requested', bursar);
    await buy(s2, 'Exercise books and chalk', 'Stationery', 15500, 'Requested', principal);
    const paid = await buy(s1, 'Cooking gas refill', 'Utilities', 6200, 'Paid', manager);
    await t.run("UPDATE purchases SET decided_by = ?, decided_at = now(), paid_by = ?, paid_at = now(), pay_ref = 'MPESA-DEMO-GAS' WHERE id = ?", director, bursar, paid);
    const item = (n, c, u, q, r) => t.insert('INSERT INTO store_items (name, category, unit, quantity, reorder_level) VALUES (?, ?, ?, ?, ?)', n, c, u, q, r);
    await item('Maize flour', 'Food', 'kg', 120, 50); await item('Beans', 'Food', 'kg', 30, 40);
    await item('Chalk boxes', 'Stationery', 'boxes', 12, 5); await item('Detergent', 'Cleaning', 'litres', 8, 10);
    await t.run("INSERT INTO visitors (name, phone, purpose, visiting, recorded_by) VALUES ('Grace Chebet', '254700555666', 'Collect report form', 'Class teacher', 1)");
  });
  // Sign-in identifiers for the demo accounts: [email, ID number, staff number, TSC number]
  for (const [email, idn, staff, tsc] of [
    ['teacher4@demo.tendwo', '30000001', 'T001', 'TSC100200'], ['teacher.pp2@demo.tendwo', '30000002', 'T002', 'TSC100201'],
    ['parent1@demo.tendwo', '22222221', null, null], ['director@demo.tendwo', '10000001', 'D001', null], ['manager@demo.tendwo', '10000002', 'M001', null],
    ['principal@demo.tendwo', '10000003', 'P001', 'TSC200100'], ['head@demo.tendwo', '10000004', 'H001', 'TSC200101'], ['deputy@demo.tendwo', '10000005', 'DH001', 'TSC200102'],
    ['bursar@demo.tendwo', '10000006', 'B001', null], ['secretary@demo.tendwo', '10000007', 'SEC01', null], ['security@demo.tendwo', '33333331', 'S001', null], ['cook@demo.tendwo', '33333332', 'S002', null],
  ]) await db.run('UPDATE users SET id_number = ?, staff_no = ?, tsc_no = ? WHERE email = ?', idn, staff, tsc, email);
  await db.run("UPDATE users SET id_number = '22222222' WHERE phone = '254711000002'");
  console.log('Demo data loaded. Password for every demo account: Demo1234!');
  console.log('  Sign in with email, ID number (e.g. 30000001), staff number (T001), TSC number (TSC100200) or a child admission number (101).');
  console.log('  director@demo.tendwo  manager@demo.tendwo  principal@demo.tendwo  head@demo.tendwo  deputy@demo.tendwo  bursar@demo.tendwo');
  console.log('  teacher4@demo.tendwo  security@demo.tendwo  cook@demo.tendwo  parent1@demo.tendwo (or phone 0711000001)');
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => pool.end());
