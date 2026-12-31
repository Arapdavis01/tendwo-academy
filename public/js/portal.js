'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => 'KES ' + Math.round(Number(n || 0)).toLocaleString('en-KE');
const YEAR = new Date().getFullYear();
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const fmtTime = (d) => (d ? new Date(d).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const fd = (form) => Object.fromEntries(new FormData(form).entries());
const opts = (arr, sel = '', v = 'id', l = 'name') => arr.map((o) => `<option value="${esc(o[v])}"${String(o[v]) === String(sel) ? ' selected' : ''}>${esc(o[l])}</option>`).join('');
const strOpts = (arr, sel = '') => arr.map((o) => `<option${o === sel ? ' selected' : ''}>${esc(o)}</option>`).join('');
const termOpts = (sel, all) => (all ? `<option value="0"${sel == 0 ? ' selected' : ''}>All terms</option>` : '') + [1, 2, 3].map((t) => `<option value="${t}"${t == sel ? ' selected' : ''}>Term ${t}</option>`).join('');
const contact = (p) => (p.phone ? `+${esc(p.phone)}` : esc(p.email || ''));
// Everything a person can sign in with, one per line
const loginIds = (u) => [u.email, u.phone && '+' + u.phone, u.id_number && 'ID ' + u.id_number, u.staff_no && 'Staff no. ' + u.staff_no, u.tsc_no && 'TSC ' + u.tsc_no].filter(Boolean).map(esc).join('<br>');
const TSC_ROLES = ['teacher', 'principal', 'headteacher', 'deputy'];
const badge = (s) => `<span class="badge st-${esc(String(s).replace(/\s/g, ''))}">${esc(s)}</span>`;
const empty = (msg) => `<p class="empty">${msg}</p>`;

// CBC performance levels for primary marks (adjust the cut-offs here if the school uses different ones)
const level = (m) => (m >= 75 ? 'EE' : m >= 50 ? 'ME' : m >= 30 ? 'AE' : 'BE');
const LEVEL_NAME = { EE: 'Exceeding expectations', ME: 'Meeting expectations', AE: 'Approaching expectations', BE: 'Below expectations' };
const EXAM_ORDER = ['Opener', 'Mid-term', 'End of term'];
const ROLE_PLURAL = { admin: 'Administrators', director: 'Directors', manager: 'Managers', principal: 'Principals', headteacher: 'Head teachers', deputy: 'Deputy head teachers', secretary: 'Secretaries', bursar: 'Bursars', teacher: 'Teachers', staff: 'Support staff', parent: 'Parents' };
const ROLE_LABEL = { admin: 'Administrator', director: 'Director', manager: 'Manager', principal: 'Principal', headteacher: 'Head teacher', deputy: 'Deputy head teacher', secretary: 'Secretary', bursar: 'Bursar', teacher: 'Teacher', staff: 'Support staff', parent: 'Parent' };
const ROLE_ORDER = ['director', 'manager', 'principal', 'headteacher', 'deputy', 'secretary', 'bursar', 'teacher', 'staff', 'parent', 'admin'];

const state = { user: null, items: [], school: null, current: null, notes: null, poll: null, tabKeys: [] };
const DEFAULT_NAME = 'A.C.K. St. Andrews Tendwo Academy';
const curYear = () => (state.current && state.current.year) || YEAR;
const curTerm = () => (state.current && state.current.term) || 1;
const MORE = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>';
const can = (p) => !!state.user && state.user.permissions.includes(p);
const root = $('#root');

// Password field with a show/hide eye button (inline SVG icons)
const ICON = (d) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const EYE = ICON('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>');
const EYE_OFF = ICON('<path d="M3 3l18 18"/><path d="M10.6 6.1A10.5 10.5 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.2"/><path d="M6.7 6.7C3.9 8.5 2 12 2 12s3.6 7 10 7c1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>');
const LOGOUT = ICON('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>');
const BELL = ICON('<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/>');
const NAVICON = {
  overview: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  children: '<circle cx="9" cy="7" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17.5" cy="9" r="2.5"/><path d="M17 14.2a5 5 0 0 1 4.5 5"/>',
  students: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>',
  people: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="11" r="2.5"/><path d="M5.5 17c.5-2 2-3 3.5-3s3 1 3.5 3"/><path d="M15 9h3M15 13h3"/>',
  staffatt: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 3v3M16 3v3"/><path d="M9 15l2 2 4-4"/>',
  applications: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  messages: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  news: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  class: '<path d="M2 5.5C4 4.5 7 4.5 12 7c5-2.5 8-2.5 10-1.5V19c-2-1-5-1-10 1.5C7 18 4 18 2 19z"/><path d="M12 7v13"/>',
  attendance: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 13l2 2 4-4"/>',
  marks: '<path d="M4 20h16"/><rect x="5" y="11" width="3.5" height="7" rx=".5"/><rect x="10.25" y="6" width="3.5" height="12" rx=".5"/><rect x="15.5" y="9" width="3.5" height="9" rx=".5"/>',
  discipline: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M12 8v5M12 16.5v.01"/>',
  fees: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 9.5v.01M17.5 14.5v.01"/>',
  finance: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  purchases: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20 7H6"/>',
  suppliers: '<rect x="2" y="6" width="12" height="10" rx="1"/><path d="M14 9h4l3 3.5V16h-7"/><circle cx="7" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
  store: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
  visitors: '<path d="M4 21h16M6 21V4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v17"/><path d="M13 12v.01"/>',
  roles: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  audit: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
};
const navIcon = (k) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAVICON[k] || ''}</svg>`;
const CHEVRON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
const initials = (n) => String(n).split(/\s+/).filter((w) => w && !/^(mr|mrs|ms|dr|prof)\.?$/i.test(w)).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const closedGroups = () => { try { return JSON.parse(localStorage.getItem('school_nav_closed') || '[]'); } catch { return []; } };
const saveClosed = (a) => { try { localStorage.setItem('school_nav_closed', JSON.stringify(a)); } catch { /* storage unavailable */ } };
document.addEventListener('click', (e) => {
  const h = e.target.closest('.navhead'); if (!h) return;
  const open = h.getAttribute('aria-expanded') === 'true';
  h.setAttribute('aria-expanded', String(!open)); h.nextElementSibling.hidden = open;
  const closed = closedGroups().filter((g) => g !== h.dataset.group); if (open) closed.push(h.dataset.group); saveClosed(closed);
});
const pw = (label, name, auto, extra = '') => `<label>${label}<span class="pw"><input type="password" name="${name}" autocomplete="${auto}" ${extra} required><button type="button" class="eye" aria-label="Show password" aria-pressed="false">${EYE}</button></span></label>`;
document.addEventListener('click', (e) => {
  const b = e.target.closest('.eye'); if (!b) return;
  const input = $('input', b.parentElement), show = input.type === 'password';
  input.type = show ? 'text' : 'password';
  b.innerHTML = show ? EYE_OFF : EYE;
  b.setAttribute('aria-pressed', String(show));
  b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});
document.addEventListener('click', (e) => { if (e.target.closest('[data-signout]')) signOut(); });

function toast(msg, bad) {
  const t = document.createElement('div');
  t.className = 'toast' + (bad ? ' bad' : ''); t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.append(t); setTimeout(() => t.remove(), 3500);
}
async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch('/api' + path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, credentials: 'same-origin' });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && state.user && path !== '/auth/login') { state.user = null; showLogin('Your session ended. Please sign in again.'); }
    throw new Error(data.error || 'Something went wrong. Please try again.');
  }
  return data;
}
// Runs an action, shows errors as a toast, and keeps the button from being pressed twice.
async function act(btn, fn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (e) { toast(e.message, true); }
  if (btn && btn.isConnected) btn.disabled = false;
}
async function signOut() { await api('/auth/logout', { method: 'POST' }).catch(() => {}); clearInterval(state.poll); state.poll = null; state.user = null; location.hash = ''; showLogin(); }

/* ---------- Sign in ---------- */
function showLogin(msg) {
  document.title = 'Sign in | A.C.K. St. Andrews Tendwo Academy';
  root.innerHTML = `<div class="login-split">
    <aside class="login-art" style="--bg:url('/img/courtyard.jpg')">
      <a class="login-brand" href="/"><img src="/logo.png" alt="" width="52" height="60"><span><b>A.C.K. St. Andrews Tendwo Academy</b><small>Kobujoi, Nandi County</small></span></a>
      <div class="login-art-copy">
        <h2>Welcome to the school portal</h2>
        <ul class="art-list"><li>Parents follow marks, attendance and fees</li><li>Teachers take attendance and enter marks</li><li>Staff and school management run the school day</li></ul>
      </div>
      <p class="login-motto">Godliness is the foundation of knowledge.</p>
    </aside>
    <section class="login-panel"><div class="login-card">
      <h1>Sign in</h1>
      <p class="muted">One sign-in for everyone. The portal works out who you are.</p>
      ${msg ? `<p class="notice err">${esc(msg)}</p>` : ''}
      <form class="stack" id="lf">
        <label>Email, ID number, admission number, staff number or TSC number<input name="identifier" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
        ${pw('Password', 'password', 'current-password')}
        <p class="notice err" id="le" hidden></p>
        <button class="btn" type="submit">Sign in</button>
      </form>
      <details class="whatuse"><summary>What can I sign in with?</summary>
        <dl><dt>Parents</dt><dd>A child's admission number, your ID number or your email</dd>
        <dt>Teachers</dt><dd>TSC number, staff number, ID number or email</dd>
        <dt>Support staff</dt><dd>Staff number, ID number or email</dd></dl></details>
      <div class="help">
        <button type="button" class="linkbtn big" id="forgot-open" aria-expanded="false">Forgot your password?</button>
        <form class="stack" id="ff" hidden>
          <p class="muted">Tell the school office who you are. They will send you a new temporary password.</p>
          <label>The email, ID number, admission number, staff number or TSC number you sign in with<input name="identifier" autocapitalize="none" spellcheck="false" required></label>
          <label>A phone number the school can reach you on (optional)<input name="contact" type="tel" autocomplete="tel"></label>
          <p class="notice err" id="fe" hidden></p>
          <button class="btn ghost" type="submit">Send request to the school office</button>
        </form>
        <p class="notice" id="fok" hidden>Request sent. The school office will contact you with a new temporary password.</p>
      </div>
      <p class="help" id="support">Need help signing in? Contact the school office.</p>
      <a class="login-back" href="/">Back to the school website</a>
    </div></section></div>`;
  fetch('/api/school').then((r) => r.json()).then((s) => {
    const bits = [s.phone && `call <a href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">${esc(s.phone)}</a>`, s.email && `email <a href="mailto:${esc(s.email)}">${esc(s.email)}</a>`].filter(Boolean);
    if (s.name) { $('.login-brand b').textContent = s.name; document.title = 'Sign in | ' + s.name; }
    if (bits.length) $('#support').innerHTML = 'Need help signing in? ' + bits.join(' or ') + '.';
  }).catch(() => {});
  $('#lf').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button[type=submit]', e.target), err = $('#le'); err.hidden = true; btn.disabled = true;
    try { state.user = (await api('/auth/login', { method: 'POST', body: fd(e.target) })).user; await Promise.all([loadSchool(), loadCurrent()]); renderApp(); }
    catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; }
  });
  $('#forgot-open').addEventListener('click', (e) => {
    const f = $('#ff'), open = f.hidden; f.hidden = !open; e.target.setAttribute('aria-expanded', String(open));
    if (open) { const typed = $('#lf [name=identifier]').value; if (typed) $('#ff [name=identifier]').value = typed; $('#ff [name=identifier]').focus(); }
  });
  $('#ff').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button[type=submit]', e.target), err = $('#fe'); err.hidden = true; btn.disabled = true;
    try { await api('/auth/forgot', { method: 'POST', body: fd(e.target) }); e.target.hidden = true; $('#forgot-open').hidden = true; $('#fok').hidden = false; }
    catch (ex) { err.textContent = ex.message; err.hidden = false; btn.disabled = false; }
  });
}

/* ---------- App shell: menu is built from the person's permissions ---------- */
// [key, label, permission(s) needed (none = everybody), sidebar group]
const NAV = [
  ['overview', 'Overview', 'dashboard', 'School'],
  ['children', 'My children', 'parent.portal', 'School'],
  ['class', 'My class', 'class.work', 'Classroom'],
  ['attendance', 'Attendance', 'class.work', 'Classroom'],
  ['marks', 'Marks', 'class.work', 'Classroom'],
  ['discipline', 'Discipline', ['discipline.view', 'discipline.report'], 'Classroom'],
  ['students', 'Students', 'students.view', 'School'],
  ['people', 'Staff and parents', 'people.view', 'School'],
  ['staffatt', 'Staff attendance', 'staffatt.view', 'School'],
  ['applications', 'Applications', 'applications.view', 'School'],
  ['messages', 'Messages', 'messages.view', 'School'],
  ['news', 'Notices', null, 'School'],
  ['fees', 'Fees', 'fees.view', 'Money'],
  ['finance', 'Finance', 'finance.view', 'Money'],
  ['purchases', 'Purchases', ['purchases.view', 'purchases.request'], 'Money'],
  ['suppliers', 'Suppliers', 'suppliers.view', 'Operations'],
  ['store', 'Store', 'store.view', 'Operations'],
  ['visitors', 'Visitors', 'visitors.view', 'Operations'],
  ['roles', 'Roles', 'roles.view', 'System'],
  ['settings', 'Settings', 'settings.manage', 'System'],
  ['audit', 'Activity log', 'audit.view', 'System'],
  ['account', 'Account', null, 'System'],
];

// Which pages are shown as tabs on a phone (the rest are under "More")
const HOME_ORDER = ['overview', 'children', 'class', 'visitors', 'news'];
const PRIMARY_STAFF = ['overview', 'children', 'students', 'fees', 'purchases', 'visitors', 'store', 'news', 'class', 'attendance'];
const PRIMARY_TEACHER = ['class', 'attendance', 'marks', 'news', 'overview'];

function renderApp() {
  state.items = NAV.filter(([, , perm]) => !perm || [].concat(perm).some(can));
  state.home = HOME_ORDER.find((k) => state.items.some((i) => i[0] === k)) || state.items[0][0];
  const groups = [...new Set(state.items.map((i) => i[3]))], closed = closedGroups(), name = (state.school && state.school.name) || DEFAULT_NAME;
  const links = groups.map((g) => `<section class="navgroup${groups.length === 1 ? ' single' : ''}">
    <button type="button" class="navhead" data-group="${g}" aria-expanded="${!closed.includes(g)}">${g}${CHEVRON}</button>
    <div class="navlinks"${closed.includes(g) ? ' hidden' : ''}>${state.items.filter((i) => i[3] === g).map(([k, l]) => `<a href="#/${k}" data-k="${k}">${navIcon(k)}<span>${l}</span></a>`).join('')}</div></section>`).join('');
  const hasMore = state.items.length > 5;
  const tabs = hasMore ? (state.user.role === 'teacher' ? PRIMARY_TEACHER : PRIMARY_STAFF).map((k) => state.items.find((i) => i[0] === k)).filter(Boolean).slice(0, 4) : state.items;
  state.tabKeys = tabs.map((t) => t[0]);
  const sheet = groups.map((g) => `<div class="sgroup"><p>${g}</p><div class="slinks">${state.items.filter((i) => i[3] === g).map(([k, l]) => `<a class="slink" href="#/${k}" data-k="${k}">${navIcon(k)}<span>${l}</span></a>`).join('')}</div></div>`).join('');
  const role = state.user.job_title || state.user.role_label;
  root.innerHTML = `<div class="app">
    <aside class="side"><a class="brand" href="/"><img src="/logo.png" alt="" width="40" height="46"><span class="brand-text"><b>${esc(name)}</b><small>School portal</small></span></a>
      <nav aria-label="Portal">${links}</nav>
      <div class="who"><div class="whocard"><span class="avatar" aria-hidden="true">${esc(initials(state.user.name))}</span>
        <span class="whoinfo"><b>${esc(state.user.name)}</b><span>${esc(role)}</span></span></div>
        <button type="button" class="signout" data-signout>${LOGOUT}Sign out</button></div></aside>
    <div class="main">
      <header class="appbar">
        <a class="appbar-brand" href="/" aria-label="School website"><img src="/logo.png" alt="" width="32" height="37"></a>
        <div class="appbar-title"><h2 id="ptitle"></h2><small id="pchip"></small></div>
        <div class="appbar-actions">
          <div class="menuwrap"><button type="button" class="icon-btn" id="bell" aria-label="Notifications" aria-haspopup="true" aria-expanded="false">${BELL}<span class="dot" id="bell-n" hidden></span></button>
            <div class="pop" id="notif" hidden></div></div>
          <div class="menuwrap"><button type="button" class="avatar-btn" id="prof" aria-label="Account menu" aria-haspopup="true" aria-expanded="false">${esc(initials(state.user.name))}</button>
            <div class="pop" id="profmenu" hidden><div class="pop-head"><b>${esc(state.user.name)}</b><span>${esc(role)}</span></div>
              <a class="pitem" href="#/account">Account settings</a><button type="button" class="pitem" data-signout>Sign out</button></div></div>
        </div>
      </header>
      <main class="view" id="view" tabindex="-1"></main>
    </div>
    <nav class="tabbar" aria-label="Main menu">${tabs.map(([k, l]) => `<a class="tab" href="#/${k}" data-k="${k}">${navIcon(k)}<span>${l}</span></a>`).join('')}${hasMore ? `<button type="button" class="tab" id="more-open" aria-haspopup="dialog">${MORE}<span>More</span></button>` : ''}</nav>
    <div class="sheet" id="sheet" hidden><div class="sheet-card" role="dialog" aria-modal="true" aria-label="Menu">
      <div class="sheet-head"><div><b>${esc(state.user.name)}</b><small>${esc(role)}</small></div><button type="button" class="icon-btn" id="sheet-close" aria-label="Close menu">&times;</button></div>
      ${sheet}<button type="button" class="signout wide" data-signout>${LOGOUT}Sign out</button></div></div>
  </div>`;
  if (state.mo) state.mo.disconnect();
  let frame = 0; state.mo = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(enhanceTables); });
  state.mo.observe($('#view'), { childList: true, subtree: true });
  if (!state.poll) state.poll = setInterval(() => { if (state.user) loadNotes(); }, 90000);
  window.onhashchange = route; route();
}

// On a phone, tables turn into stacked cards: each cell is labelled with its column heading.
function enhanceTables() {
  $$('#view table:not(.mtable)').forEach((t) => {
    const heads = $$('thead th', t).map((h) => h.textContent.trim());
    t.classList.add('rt');
    $$('tbody tr', t).forEach((tr) => $$(':scope > td', tr).forEach((td, i) => { if (td.dataset.label === undefined) td.dataset.label = heads[i] || ''; }));
  });
}

function closePops() { $$('.pop').forEach((p) => { p.hidden = true; }); $$('#bell, #prof').forEach((b) => b.setAttribute('aria-expanded', 'false')); }
function togglePop(btn, pop) { const p = $(pop), open = p.hidden; closePops(); if (open) { p.hidden = false; $(btn).setAttribute('aria-expanded', 'true'); } return open; }
function openSheet(open) { const s = $('#sheet'); if (s) { s.hidden = !open; document.body.classList.toggle('noscroll', open); } }
document.addEventListener('click', (e) => {
  if (e.target.closest('#bell')) { if (togglePop('#bell', '#notif')) loadNotes(); return; }
  if (e.target.closest('#prof')) { togglePop('#prof', '#profmenu'); return; }
  if (!e.target.closest('.pop')) closePops(); else if (e.target.closest('a.pitem, [data-signout]')) closePops();
  if (e.target.closest('#more-open')) openSheet(true);
  else if (e.target.closest('#sheet-close') || e.target.id === 'sheet' || e.target.closest('.slink') || e.target.closest('#sheet [data-signout]')) openSheet(false);
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePops(); openSheet(false); } });

// Notifications are worked out by the server from what needs this person's attention.
async function loadNotes() {
  let d; try { d = await api('/notifications'); } catch { return; }
  state.notes = d;
  const dot = $('#bell-n'); if (dot) { dot.hidden = !d.count; dot.textContent = d.count > 9 ? '9+' : d.count; }
  const pop = $('#notif'); if (!pop) return;
  pop.innerHTML = `<div class="pop-head"><b>Notifications</b><span>${d.count ? d.count + (d.count === 1 ? ' item' : ' items') : 'All caught up'}</span></div>` +
    (d.items.length ? d.items.map((i) => `<a class="pitem nitem ${esc(i.level)}" href="${esc(i.href)}"><b>${esc(i.title)}</b><small>${esc(i.detail || '')}</small></a>`).join('') : '<p class="empty">Nothing needs your attention right now.</p>');
}

async function route() {
  if (!state.user) return;
  // If the Administrator changed this person's permissions, refresh their menu without them signing in again.
  api('/auth/me').then(({ user }) => {
    if (state.user && JSON.stringify(user.permissions) !== JSON.stringify(state.user.permissions)) { state.user = user; renderApp(); }
  }).catch(() => {});
  let key = location.hash.replace('#/', '').split('?')[0] || state.home;
  if (!state.items.some(([k]) => k === key)) key = state.home;
  if (state.user.must_change) key = 'account';
  $$('[data-k]').forEach((a) => (a.dataset.k === key ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  const more = $('#more-open'); if (more) (state.tabKeys.includes(key) ? more.removeAttribute('aria-current') : more.setAttribute('aria-current', 'page'));
  const cur = $('.side nav a[aria-current="page"]'), box = cur && cur.closest('.navlinks');
  if (box && box.hidden) { box.hidden = false; box.previousElementSibling.setAttribute('aria-expanded', 'true'); }
  const label = state.items.find(([k]) => k === key)[1];
  document.title = label + ' | ' + ((state.school && state.school.short) || 'Tendwo Academy');
  $('#ptitle').textContent = label;
  $('#pchip').textContent = state.current ? `Term ${state.current.term}, ${state.current.year}` : '';
  loadNotes(); openSheet(false); closePops();
  const el = $('#view'); el.innerHTML = '<p class="empty">Loading.</p>'; window.scrollTo(0, 0);
  try { await VIEWS[key](el); } catch (e) { el.innerHTML = `<p class="notice err">${esc(e.message)}</p>`; }
}
const reload = () => route();

/* ---------- Everyone ---------- */
async function account(el) {
  el.innerHTML = `<h1>Account</h1>
    ${state.user.must_change ? '<p class="notice err">Choose a new password before you continue.</p>' : ''}
    <div class="card" style="max-width:420px"><p><b>${esc(state.user.name)}</b><br><span class="muted">${esc(state.user.role_label)}${state.user.job_title ? ', ' + esc(state.user.job_title) : ''}<br>${loginIds(state.user)}</span></p>
    <h2 style="margin-top:1rem">Change password</h2>
    <form class="stack" id="pf">
      ${pw('Current password', 'current', 'current-password')}
      ${pw('New password (8 or more characters)', 'next', 'new-password', 'minlength="8"')}
      <button class="btn" type="submit">Save new password</button></form></div>
    <p style="margin-top:1.5rem"><button type="button" class="btn ghost" data-signout>Sign out</button></p>`;
  $('#pf').addEventListener('submit', (e) => { e.preventDefault(); act($('button[type=submit]', e.target), async () => {
    await api('/auth/password', { method: 'POST', body: fd(e.target) }); state.user.must_change = false; toast('Password saved.'); location.hash = '#/' + state.home; reload(); }); });
}

async function news(el) {
  const manage = can('news.manage'), list = await api('/news');
  el.innerHTML = `<h1>Notices</h1>${manage ? `<details class="add"><summary>Post news, an event or a notice</summary><form class="stack" id="nf">
    <div class="row2"><label>Title<input name="title" required></label><label>Type<select name="category"><option>News</option><option>Event</option><option>Notice</option></select></label></div>
    <label>Text<textarea name="body" required></textarea></label><button class="btn" type="submit">Publish</button></form></details>` : ''}
    ${list.length ? `<div class="news-list">${list.map((n) => `<article class="news-item"><div><span class="tag">${esc(n.category)}</span><br><small class="muted">${esc(fmtDate(n.created_at))}</small></div>
      <div><h3>${esc(n.title)}</h3><p>${esc(n.body)}</p>${manage ? `<button class="btn danger small" data-del="${n.id}">Delete</button>` : ''}</div></article>`).join('')}</div>` : empty('No notices yet.')}`;
  if (manage) {
    $('#nf').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => { await api('/admin/news', { method: 'POST', body: fd(e.target) }); toast('Published.'); reload(); }); });
    $$('[data-del]', el).forEach((b) => b.addEventListener('click', () => { if (!confirm('Delete this post?')) return;
      act(b, async () => { await api('/admin/news/' + b.dataset.del, { method: 'DELETE' }); reload(); }); }));
  }
}

/* ---------- Leadership and office ---------- */
const LV_COLORS = { EE: '#1f7a45', ME: '#2f6f9f', AE: '#b07d00', BE: '#b3261e' };
const QUICK = [['students.manage', 'Add a student', '#/students', 'students'], ['people.manage', 'Add an account', '#/people', 'people'], ['fees.manage', 'Record a payment', '#/fees', 'fees'],
  ['class.work', 'Take attendance', '#/attendance', 'attendance'], ['news.manage', 'Post a notice', '#/news', 'news'], ['purchases.request', 'Request a purchase', '#/purchases', 'purchases'],
  ['visitors.record', 'Record a visitor', '#/visitors', 'visitors'], ['settings.manage', 'School settings', '#/settings', 'settings']];
async function overview(el) {
  const [{ tiles }, d, apps] = await Promise.all([api('/overview'), api('/dashboard'), can('applications.view') ? api('/admin/applications') : []]);
  const c = d.counts, a = d.attendance, p = d.performance, cur = state.current;
  const stat = (k, n, label) => `<div class="stat"><span class="sicon">${navIcon(k)}</span><div><b>${n}</b><span>${label}</span></div></div>`;
  const today = new Date().toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const closes = cur && cur.closes ? `, closes ${fmtDate(cur.closes)}` : '';
  const attendanceCard = a && `<section class="dcard"><h2>Attendance today</h2>
    ${a.recorded ? `<div class="bignum">${a.pct}%</div><p class="muted">present or late, ${a.recorded} learners recorded</p>
      <div class="legend"><span style="color:#1f7a45">Present ${a.present}</span><span style="color:#b07d00">Late ${a.late}</span><span style="color:#b3261e">Absent ${a.absent}</span></div>`
      : '<p class="muted">No attendance has been recorded yet today.</p>'}
    ${a.week.length ? `<div class="bars" role="img" aria-label="Percent present on recent school days">${a.week.map((w) => `<div class="bar" title="${esc(w.date)}: ${w.pct}%"><em>${w.pct}</em><i style="height:${w.pct}%"></i><small>${esc(new Date(w.date + 'T00:00:00').toLocaleDateString('en-KE', { weekday: 'short' }))}</small></div>`).join('')}</div>
      <p class="muted tiny">Percent present on recent school days</p>` : ''}</section>`;
  const perfCard = c && (p ? `<section class="dcard"><h2>Academic performance</h2><p class="muted">${esc(p.exam)}, Term ${p.term} ${p.year}. ${p.entries} marks recorded.</p>
      <div class="stackbar">${['EE', 'ME', 'AE', 'BE'].map((l) => (p.levels[l] ? `<i style="width:${(p.levels[l] / p.entries) * 100}%;background:${LV_COLORS[l]}" title="${l}: ${p.levels[l]}"></i>` : '')).join('')}</div>
      <div class="legend">${['EE', 'ME', 'AE', 'BE'].map((l) => `<span style="color:${LV_COLORS[l]}" title="${LEVEL_NAME[l]}">${l} ${p.levels[l]}</span>`).join('')}</div>
      <h3 class="mini">Average mark by class</h3>${p.byClass.map((x) => `<div class="hrow"><span>${esc(x.name)}</span><span class="track"><i style="width:${x.avg}%"></i></span><b>${x.avg}</b></div>`).join('')}</section>`
    : '<section class="dcard"><h2>Academic performance</h2><p class="muted">No marks have been entered yet.</p></section>');
  const qa = QUICK.filter(([perm]) => can(perm)).slice(0, 6);
  el.innerHTML = `<div class="dash-head"><h1>Welcome back, ${esc(state.user.name.split(/\s+/)[0])}</h1><p class="muted">${esc(today)}${cur ? ` &middot; Term ${cur.term}, ${cur.year}${esc(closes)}` : ''}</p></div>
    ${c ? `<div class="statgrid">${stat('students', c.students, 'Students')}${stat('people', c.teaching, 'Teaching staff')}${stat('staffatt', c.nonTeaching, 'Non-teaching staff')}${stat('class', c.classes, 'Active classes')}</div>` : ''}
    ${tiles.length ? `<h2 class="sec">Needs attention</h2><div class="tiles">${tiles.map((t) => `<div class="tile"><b>${t.money ? money(t.value) : t.value}</b>${esc(t.label)}</div>`).join('')}</div>` : ''}
    <div class="dgrid">${attendanceCard || ''}${perfCard || ''}
      ${qa.length ? `<section class="dcard"><h2>Quick actions</h2><div class="qa">${qa.map(([, l, h, ic]) => `<a href="${h}">${navIcon(ic)}<span>${l}</span></a>`).join('')}</div></section>` : ''}
      ${d.activity ? `<section class="dcard"><h2>Recent activity</h2>${d.activity.length ? `<ul class="feed">${d.activity.map((r) => `<li><b>${esc(r.user_name || 'Someone')}</b> ${esc(r.action.replace(/_/g, ' '))}${r.detail ? ': ' + esc(r.detail) : ''}<br><small>${esc(fmtTime(r.created_at))}</small></li>`).join('')}</ul><a class="more" href="#/audit">See the full activity log</a>` : '<p class="muted">Nothing yet.</p>'}</section>` : ''}
    </div>
    ${apps.length ? `<h2 class="sec">Latest applications</h2>${appTable(apps.slice(0, 5), false)}` : ''}`;
}

function appTable(apps, editable) {
  if (!apps.length) return empty('No applications yet.');
  return `<div class="tablewrap"><table><thead><tr><th>Received</th><th>Child</th><th>Class</th><th>Parent</th><th>Status</th></tr></thead><tbody>
    ${apps.map((a) => `<tr><td>${esc(fmtDate(a.created_at))}</td>
      <td>${esc(a.child_name)}<br><small class="muted">${esc([a.gender, a.dob].filter(Boolean).join(', '))}</small></td><td>${esc(a.class_applying)}</td>
      <td>${esc(a.parent_name)}<br><a href="tel:+${esc(a.phone)}">+${esc(a.phone)}</a>${a.email ? `<br><small>${esc(a.email)}</small>` : ''}${a.notes ? `<br><small class="muted">${esc(a.notes)}</small>` : ''}</td>
      <td>${editable ? `<select data-app="${a.id}" aria-label="Status for ${esc(a.child_name)}">${strOpts(['New', 'Contacted', 'Admitted', 'Declined'], a.status)}</select>` : esc(a.status)}</td></tr>`).join('')}
    </tbody></table></div>`;
}
async function applications(el) {
  el.innerHTML = '<h1>Applications</h1>' + appTable(await api('/admin/applications'), can('applications.manage'));
  $$('[data-app]', el).forEach((s) => s.addEventListener('change', () => act(s, async () => {
    await api('/admin/applications/' + s.dataset.app, { method: 'PATCH', body: { status: s.value } }); toast('Status saved.'); })));
}

async function students(el) {
  const manage = can('students.manage');
  const [list, classes, parents] = await Promise.all([api('/admin/students'), api('/admin/classes'), manage ? api('/admin/users?role=parent') : []]);
  const plist = parents.filter((p) => p.active).map((p) => ({ id: p.id, name: `${p.name} (${p.phone ? '+' + p.phone : p.email})` }));
  el.innerHTML = `<h1>Students</h1>
    ${manage ? `<details class="add"><summary>Add a student</summary><form class="stack" id="sf">
      <div class="row2"><label>Full name<input name="name" required></label><label>Admission number (optional)<input name="adm_no"></label></div>
      <div class="row2"><label>Class<select name="class_id" required>${opts(classes)}</select></label>
        <label>Gender<select name="gender"><option value="">Not set</option><option>Girl</option><option>Boy</option></select></label></div>
      <label>Parent account<select name="parent_id"><option value="">Not linked yet</option>${opts(plist)}</select></label>
      <button class="btn" type="submit">Add student</button></form></details>` : ''}
    <div class="toolbar"><label>Show<select id="cf"><option value="">All classes</option>${opts(classes)}</select></label></div>
    <div class="tablewrap" id="tb"></div>`;
  const draw = () => {
    const f = $('#cf').value, rows = list.filter((s) => !f || String(s.class_id) === f);
    $('#tb').innerHTML = rows.length ? `<table><thead><tr><th>Adm no</th><th>Name</th><th>Class</th><th>Parent</th>${manage ? '<th></th>' : ''}</tr></thead><tbody>
      ${rows.map((s) => manage ? `<tr><td>${esc(s.adm_no)}</td><td>${esc(s.name)}</td>
        <td><select data-sid="${s.id}" data-f="class_id" aria-label="Class for ${esc(s.name)}">${opts(classes, s.class_id)}</select></td>
        <td><select data-sid="${s.id}" data-f="parent_id" aria-label="Parent of ${esc(s.name)}"><option value="">Not linked</option>${opts(plist, s.parent_id)}</select></td>
        <td><button class="btn danger small" data-arch="${s.id}">Archive</button></td></tr>`
        : `<tr><td>${esc(s.adm_no)}</td><td>${esc(s.name)}</td><td>${esc(s.class_name)}</td><td>${esc(s.parent_name || '')}</td></tr>`).join('')}</tbody></table>` : empty('No students here yet.');
    $$('[data-sid]', el).forEach((s) => s.addEventListener('change', () => act(s, async () => {
      await api('/admin/students/' + s.dataset.sid, { method: 'PUT', body: { [s.dataset.f]: s.value } }); toast('Saved.');
      const st = list.find((x) => x.id == s.dataset.sid); st[s.dataset.f] = s.value ? Number(s.value) : null; })));
    $$('[data-arch]', el).forEach((b) => b.addEventListener('click', () => {
      if (!confirm('Archive this student? They will no longer appear in class lists.')) return;
      act(b, async () => { await api('/admin/students/' + b.dataset.arch, { method: 'PUT', body: { active: false } }); toast('Student archived.'); reload(); }); }));
  };
  $('#cf').addEventListener('change', draw); draw();
  if (manage) $('#sf').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => {
    const r = await api('/admin/students', { method: 'POST', body: fd(e.target) }); toast('Student added, admission number ' + r.adm_no + '.'); reload(); }); });
}

async function people(el, note) {
  const manage = can('people.manage'), mayTouch = (u) => manage && state.user.creatable.includes(u.role);
  const [users, classes, requests] = await Promise.all([api('/admin/users'), api('/admin/classes'), manage ? api('/admin/password-requests') : []]);
  const detail = (u) => u.role === 'teacher'
    ? (mayTouch(u) ? `<select data-uid="${u.id}" aria-label="Class for ${esc(u.name)}"><option value="">No class</option>${opts(classes, u.class_id)}</select>` : esc(u.class_name || 'No class'))
    : u.role === 'parent' ? `${u.children} ${u.children === 1 ? 'child' : 'children'}` : esc(u.job_title || '');
  const table = (rows) => `<div class="tablewrap"><table><thead><tr><th>Name</th><th>Role or class</th><th>Sign-in details</th>${manage ? '<th></th>' : ''}</tr></thead><tbody>
    ${rows.map((u) => `<tr><td>${esc(u.name)}${u.active ? '' : ' <small class="muted">(inactive)</small>'}</td><td>${detail(u)}</td><td><small>${loginIds(u)}</small></td>
      ${manage ? `<td>${mayTouch(u) ? `<button class="btn ghost small" data-edit="${u.id}">Edit</button>
        <button class="btn ghost small" data-reset="${u.id}" data-n="${esc(u.name)}">Reset password</button>
        ${u.id !== state.user.id ? `<button class="btn ghost small" data-act="${u.id}" data-on="${u.active ? 1 : 0}">${u.active ? 'Deactivate' : 'Activate'}</button>` : ''}` : ''}</td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  const groups = ROLE_ORDER.map((r) => [r, users.filter((u) => u.role === r)]).filter(([, rows]) => rows.length);
  const open = requests.filter((r) => !r.handled);
  const fields = (p) => `<div class="row2"><label>Phone number<input name="phone" type="tel" placeholder="0712 345 678"></label><label>Email<input name="email" type="email"></label></div>
      <div class="row2"><label>ID number<input name="id_number"></label><label id="${p}sn">Staff number<input name="staff_no"></label></div>
      <label id="${p}tsc">TSC number<input name="tsc_no"></label>
      <label id="${p}jt">Job title (for example Security guard, Cook, Accountant)<input name="job_title"></label>`;
  el.innerHTML = `<h1>Staff and parents</h1>${note ? `<p class="notice">${note}</p>` : ''}
    ${open.length ? `<h2>Password help requests <span class="badge st-Requested">${open.length}</span></h2>
      <div class="tablewrap"><table><thead><tr><th>When</th><th>They typed</th><th>Account found</th><th>Contact</th><th></th></tr></thead><tbody>
      ${open.map((r) => `<tr><td>${esc(fmtTime(r.created_at))}</td><td>${esc(r.identifier)}</td>
        <td>${r.user_name ? `${esc(r.user_name)}<br><small class="muted">${esc(ROLE_LABEL[r.user_role] || '')}</small>` : '<small class="muted">No account matches. Check the spelling.</small>'}</td>
        <td>${esc(r.contact || '')}</td>
        <td>${r.user_id && state.user.creatable.includes(r.user_role) ? `<button class="btn small" data-reset="${r.user_id}" data-n="${esc(r.user_name)}">Reset password</button> ` : ''}<button class="btn ghost small" data-rdone="${r.id}">Mark as done</button></td></tr>`).join('')}</tbody></table></div>` : ''}
    ${manage ? `<details class="add"><summary>Add an account</summary><form class="stack" id="uf">
      <div class="row2"><label>Full name<input name="name" required></label>
        <label>Role<select name="role" id="role">${state.user.creatable.map((r) => `<option value="${r}">${ROLE_LABEL[r]}</option>`).join('')}</select></label></div>
      ${fields('a')}
      <label id="cl" hidden>Class taught<select name="class_id"><option value="">None</option>${opts(classes)}</select></label>
      <p class="muted">Enter at least one way to sign in. Parents can also sign in with any of their children's admission numbers once the children are linked.</p>
      <button class="btn" type="submit">Create account</button></form></details>
    <dialog class="editdlg" id="ed"><form class="stack" id="edf"><h3 id="edt">Edit account</h3>
      <label>Full name<input name="name" required></label>${fields('e')}
      <div class="actions"><button class="btn" type="submit">Save changes</button><button class="btn ghost" type="button" data-close>Cancel</button></div></form></dialog>` : ''}
    ${groups.map(([r, rows]) => `<h2>${ROLE_PLURAL[r]}</h2>${table(rows)}`).join('') || empty('Nobody added yet.')}`;
  if (!manage) return;
  const showFor = (p, role) => { $('#' + p + 'sn').hidden = role === 'parent'; $('#' + p + 'tsc').hidden = !TSC_ROLES.includes(role); $('#' + p + 'jt').hidden = role === 'parent' || role === 'teacher'; };
  const sync = () => { const r = $('#role').value; $('#cl').hidden = r !== 'teacher'; showFor('a', r); };
  $('#role').addEventListener('change', sync); sync();
  $('#uf').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => {
    const d = fd(e.target), r = await api('/admin/users', { method: 'POST', body: d });
    people(el, `Account created for ${esc(d.name)}. Temporary password: <b>${esc(r.temp_password)}</b>. Give it to them privately. They must choose a new one at first sign-in.`); }); });
  let editing = null;
  $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => {
    const u = users.find((x) => x.id == b.dataset.edit), f = $('#edf').elements; editing = u;
    $('#edt').textContent = 'Edit ' + ROLE_LABEL[u.role] + ' account'; showFor('e', u.role);
    f.name.value = u.name; f.phone.value = u.phone ? '+' + u.phone : ''; f.email.value = u.email || ''; f.id_number.value = u.id_number || '';
    f.staff_no.value = u.staff_no || ''; f.tsc_no.value = u.tsc_no || ''; f.job_title.value = u.job_title || ''; $('#ed').showModal();
  }));
  $('#ed').addEventListener('click', (e) => { if (e.target === $('#ed') || e.target.closest('[data-close]')) $('#ed').close(); });
  $('#edf').addEventListener('submit', (e) => { e.preventDefault(); act($('button[type=submit]', e.target), async () => {
    const d = fd(e.target); if (editing.role === 'parent') { delete d.staff_no; delete d.tsc_no; delete d.job_title; } else if (!TSC_ROLES.includes(editing.role)) delete d.tsc_no;
    await api('/admin/users/' + editing.id, { method: 'PUT', body: d }); $('#ed').close(); toast('Details saved.'); reload(); }); });
  $$('[data-uid]', el).forEach((s) => s.addEventListener('change', () => act(s, async () => { await api('/admin/users/' + s.dataset.uid, { method: 'PUT', body: { class_id: s.value } }); toast('Class saved.'); })));
  $$('[data-reset]', el).forEach((b) => b.addEventListener('click', () => { if (!confirm('Reset the password for ' + b.dataset.n + '? They will be signed out everywhere.')) return;
    act(b, async () => { const r = await api('/admin/users/' + b.dataset.reset, { method: 'PUT', body: { reset: true } });
      people(el, `New temporary password for ${esc(b.dataset.n)}: <b>${esc(r.temp_password)}</b>. Give it to them privately.`); }); }));
  $$('[data-rdone]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { await api('/admin/password-requests/' + b.dataset.rdone, { method: 'PATCH', body: {} }); reload(); })));
  $$('[data-act]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => {
    await api('/admin/users/' + b.dataset.act, { method: 'PUT', body: { active: b.dataset.on !== '1' } }); reload(); })));
}

async function messages(el) {
  const list = await api('/admin/messages'), manage = can('messages.manage');
  el.innerHTML = '<h1>Messages</h1>' + (list.length ? list.map((m) => `<div class="card" style="margin-bottom:1rem${m.handled ? ';opacity:.65' : ''}">
    <p><b>${esc(m.name || 'No name given')}</b> <span class="muted">${esc(fmtTime(m.created_at))}</span><br>
    ${m.phone ? `<a href="tel:+${esc(m.phone)}">+${esc(m.phone)}</a> ` : ''}${m.email ? `<a href="mailto:${esc(m.email)}">${esc(m.email)}</a>` : ''}</p>
    <p>${esc(m.message)}</p>${manage ? `<button class="btn ghost small" data-m="${m.id}" data-h="${m.handled ? 0 : 1}">${m.handled ? 'Reopen' : 'Mark as handled'}</button>` : ''}</div>`).join('') : empty('No messages yet.'));
  $$('[data-m]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => {
    await api('/admin/messages/' + b.dataset.m, { method: 'PATCH', body: { handled: b.dataset.h === '1' } }); reload(); })));
}

async function fees(el, q = { term: 0, year: curYear() }) {
  const manage = can('fees.manage');
  const [rows, classes] = await Promise.all([api(`/admin/fees/balances?term=${q.term}&year=${q.year}`), manage ? api('/admin/classes') : []]);
  const studs = rows.map((s) => ({ id: s.id, name: `${s.name} (${s.class_name})` }));
  el.innerHTML = `<h1>Fees</h1>
    <div class="toolbar"><label>Term<select id="ft">${termOpts(q.term, true)}</select></label>
      <label>Year<input id="fy" type="number" value="${q.year}" min="2020" max="2100"></label></div>
    <div class="tablewrap">${rows.length ? `<table><thead><tr><th>Adm no</th><th>Student</th><th>Class</th><th>Charged</th><th>Paid</th><th>Balance</th></tr></thead><tbody>
      ${rows.map((s) => { const b = s.charged - s.paid; return `<tr><td>${esc(s.adm_no)}</td><td>${esc(s.name)}</td><td>${esc(s.class_name)}</td><td>${money(s.charged)}</td><td>${money(s.paid)}</td>
        <td class="${b > 0 ? 'money-due' : 'money-ok'}">${money(b)}</td></tr>`; }).join('')}</tbody></table>` : empty('Add students first.')}</div>
    ${manage ? `<details class="add"><summary>Record a payment</summary><form class="stack" id="pf">
      <label>Student<select name="student_id" required>${opts(studs)}</select></label>
      <div class="row2"><label>Amount (KES)<input name="amount" type="number" min="1" step="1" required></label><label>M-Pesa code or receipt no<input name="ref"></label></div>
      <div class="row2"><label>Term<select name="term">${termOpts(q.term || curTerm())}</select></label><label>Year<input name="year" type="number" value="${q.year}"></label></div>
      <input type="hidden" name="kind" value="payment"><button class="btn" type="submit">Save payment</button></form></details>
    <details class="add"><summary>Charge fees to a whole class</summary><form class="stack" id="cf">
      <label>Class<select name="class_id" required>${opts(classes)}</select></label>
      <div class="row2"><label>Amount per student (KES)<input name="amount" type="number" min="1" step="1" required></label><label>Description<input name="note" placeholder="School fees"></label></div>
      <div class="row2"><label>Term<select name="term">${termOpts(q.term || curTerm())}</select></label><label>Year<input name="year" type="number" value="${q.year}"></label></div>
      <button class="btn" type="submit">Charge class</button></form></details>` : ''}`;
  const again = () => fees(el, { term: Number($('#ft').value), year: Number($('#fy').value) || YEAR });
  $('#ft').addEventListener('change', again); $('#fy').addEventListener('change', again);
  if (manage) {
    $('#pf').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => { await api('/admin/fees', { method: 'POST', body: fd(e.target) }); toast('Payment saved.'); again(); }); });
    $('#cf').addEventListener('submit', (e) => { e.preventDefault(); if (!confirm('Add this charge to every student in the class?')) return;
      act($('button', e.target), async () => { const r = await api('/admin/fees/charge-class', { method: 'POST', body: fd(e.target) }); toast(`Charged ${r.students} students.`); again(); }); });
  }
}

/* ---------- Classroom: teachers, and leaders who work across classes ---------- */
async function classPicker(el) {
  const ctx = await api('/staff/context');
  if (!ctx.classes.length) { el.innerHTML = '<p class="notice err">No class is assigned to you yet. Ask the school office to assign one.</p>'; return null; }
  return ctx;
}
async function classView(el) {
  const ctx = await classPicker(el); if (!ctx) return;
  const show = async (cid) => {
    const r = await api('/staff/roster?class_id=' + cid);
    $('#roster').innerHTML = r.students.length ? `<table><thead><tr><th>Adm no</th><th>Name</th><th>Gender</th></tr></thead><tbody>${r.students.map((s) => `<tr><td>${esc(s.adm_no)}</td><td>${esc(s.name)}</td><td>${esc(s.gender || '')}</td></tr>`).join('')}</tbody></table>` : empty('No students in this class yet.');
  };
  el.innerHTML = `<h1>My class</h1>${ctx.classes.length > 1 ? `<div class="toolbar"><label>Class<select id="cs">${opts(ctx.classes)}</select></label></div>` : `<p class="muted">${esc(ctx.classes[0].name)}</p>`}<div class="tablewrap" id="roster"></div>`;
  if ($('#cs')) $('#cs').addEventListener('change', (e) => show(e.target.value));
  show(ctx.classes[0].id);
}

async function attendance(el) {
  const ctx = await classPicker(el); if (!ctx) return;
  el.innerHTML = `<h1>Attendance</h1><div class="toolbar">
    ${ctx.classes.length > 1 ? `<label>Class<select id="cs">${opts(ctx.classes)}</select></label>` : ''}
    <label>Date<input type="date" id="dt" value="${today()}" max="${today()}"></label></div>
    <p class="muted">Everyone starts as present. Change only the children who are absent or late.</p>
    <form id="af"><div class="tablewrap" id="at"></div><p><button class="btn" type="submit">Save attendance</button></p></form>`;
  const cid = () => ($('#cs') ? $('#cs').value : ctx.classes[0].id);
  const load = async () => {
    const [r, saved] = await Promise.all([api('/staff/roster?class_id=' + cid()), api(`/staff/attendance?class_id=${cid()}&date=${$('#dt').value}`)]);
    const by = Object.fromEntries(saved.map((x) => [x.student_id, x.status]));
    $('#at').innerHTML = r.students.length ? `<table><thead><tr><th>Name</th><th>Status</th></tr></thead><tbody>${r.students.map((s) => `<tr><td>${esc(s.name)}</td><td><div class="seg" role="radiogroup" aria-label="${esc(s.name)}">
      ${[['P', 'Present'], ['A', 'Absent'], ['L', 'Late']].map(([v, l]) => `<label title="${l}"><input type="radio" name="s${s.id}" value="${v}"${(by[s.id] || 'P') === v ? ' checked' : ''}><span>${v}</span></label>`).join('')}</div></td></tr>`).join('')}</tbody></table>` : empty('No students in this class yet.');
    el._students = r.students;
  };
  if ($('#cs')) $('#cs').addEventListener('change', load);
  $('#dt').addEventListener('change', load);
  $('#af').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => {
    const marks = (el._students || []).map((s) => ({ student_id: s.id, status: (e.target.querySelector(`input[name="s${s.id}"]:checked`) || {}).value || 'P' }));
    const r = await api('/staff/attendance', { method: 'POST', body: { class_id: cid(), date: $('#dt').value, marks } }); toast(`Attendance saved for ${r.saved} children.`); }); });
  await load();
}

async function marks(el) {
  const ctx = await classPicker(el); if (!ctx) return;
  el.innerHTML = `<h1>Marks</h1><div class="toolbar">
    ${ctx.classes.length > 1 ? `<label>Class<select id="cs">${opts(ctx.classes)}</select></label>` : ''}
    <label>Subject<select id="sb"></select></label>
    <label>Exam<select id="ex">${strOpts(ctx.exams)}</select></label>
    <label>Term<select id="tm">${termOpts(curTerm())}</select></label>
    <label>Year<input id="yr" type="number" value="${curYear()}" min="2020" max="2100"></label></div>
    <p class="muted">Enter marks out of 100. Leave a box empty if the child did not sit the test.</p>
    <form id="mf"><div class="tablewrap" id="mt"></div><p><button class="btn" type="submit">Save marks</button></p></form>`;
  const cid = () => ($('#cs') ? $('#cs').value : ctx.classes[0].id);
  const q = () => `class_id=${cid()}&subject=${encodeURIComponent($('#sb').value)}&term=${$('#tm').value}&year=${$('#yr').value}&exam=${encodeURIComponent($('#ex').value)}`;
  const loadMarks = async () => {
    const [r, saved] = await Promise.all([api('/staff/roster?class_id=' + cid()), api('/staff/results?' + q())]);
    const by = Object.fromEntries(saved.map((x) => [x.student_id, x.marks]));
    $('#mt').innerHTML = r.students.length ? `<table><thead><tr><th>Name</th><th>Marks</th><th>Level</th></tr></thead><tbody>${r.students.map((s) => `<tr><td>${esc(s.name)}</td>
      <td><input class="mark" type="number" min="0" max="100" step="0.5" inputmode="decimal" data-sid="${s.id}" value="${by[s.id] ?? ''}" aria-label="Marks for ${esc(s.name)}"></td>
      <td data-lv="${s.id}">${by[s.id] != null ? `<span class="badge ${level(by[s.id])}">${level(by[s.id])}</span>` : ''}</td></tr>`).join('')}</tbody></table>` : empty('No students in this class yet.');
    $$('input.mark', el).forEach((i) => i.addEventListener('input', () => {
      const v = i.value === '' ? null : Number(i.value);
      $(`[data-lv="${i.dataset.sid}"]`).innerHTML = v == null || v < 0 || v > 100 ? '' : `<span class="badge ${level(v)}">${level(v)}</span>`; }));
  };
  const loadClass = async () => { const r = await api('/staff/roster?class_id=' + cid()); $('#sb').innerHTML = strOpts(r.subjects); await loadMarks(); };
  if ($('#cs')) $('#cs').addEventListener('change', loadClass);
  ['#sb', '#ex', '#tm', '#yr'].forEach((s) => $(s).addEventListener('change', loadMarks));
  $('#mf').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => {
    const m = $$('input.mark', el).map((i) => ({ student_id: Number(i.dataset.sid), marks: i.value }));
    const r = await api('/staff/results', { method: 'POST', body: { class_id: cid(), subject: $('#sb').value, exam: $('#ex').value, term: $('#tm').value, year: $('#yr').value, marks: m } });
    toast(`Marks saved for ${r.saved} children.`); }); });
  await loadClass();
}

/* ---------- Parent ---------- */
async function children(el) {
  const kids = await api('/parent/children');
  if (!kids.length) { el.innerHTML = '<h1>My children</h1>' + empty('No children are linked to your account yet. Please contact the school office.'); return; }
  el.innerHTML = `<h1>My children</h1><div class="tabs" role="group" aria-label="Choose a child">${kids.map((k, i) => `<button data-kid="${k.id}" aria-pressed="${i === 0}">${esc(k.name)}</button>`).join('')}</div><div id="kid"></div>`;
  const select = async (id) => {
    $$('[data-kid]', el).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.kid === String(id))));
    $('#kid').innerHTML = '<p class="empty">Loading.</p>';
    const k = kids.find((x) => x.id == id);
    const [res, att, fee] = await Promise.all([api(`/parent/children/${id}/results`), api(`/parent/children/${id}/attendance`), api(`/parent/children/${id}/fees`)]);
    $('#kid').innerHTML = `<p class="muted">${esc(k.class_name)}, admission number ${esc(k.adm_no)}</p>${resultsHTML(res)}${attendanceHTML(att)}${feesHTML(fee)}`;
    const sel = $('#rt'); if (sel) sel.addEventListener('change', () => { $('#rbox').innerHTML = resultsTable(res, sel.value); });
  };
  $$('[data-kid]', el).forEach((b) => b.addEventListener('click', () => select(b.dataset.kid).catch((e) => toast(e.message, true))));
  await select(kids[0].id);
}
function resultsTable(rows, key) {
  const [year, term] = key.split('-').map(Number);
  const mine = rows.filter((r) => r.year === year && r.term === term);
  const exams = [...new Set(mine.map((r) => r.exam))].sort((a, b) => EXAM_ORDER.indexOf(a) - EXAM_ORDER.indexOf(b));
  const subjects = [...new Set(mine.map((r) => r.subject))];
  if (!subjects.length) return empty('No marks recorded for this term yet.');
  return `<div class="tablewrap"><table><thead><tr><th>Subject</th>${exams.map((e) => `<th>${esc(e)}</th>`).join('')}<th>Level</th></tr></thead><tbody>
    ${subjects.map((s) => { const m = exams.map((e) => mine.find((r) => r.subject === s && r.exam === e)?.marks);
      const last = [...m].reverse().find((v) => v != null);
      return `<tr><td>${esc(s)}</td>${m.map((v) => `<td>${v ?? '-'}</td>`).join('')}<td>${last != null ? `<span class="badge ${level(last)}" title="${LEVEL_NAME[level(last)]}">${level(last)}</span>` : ''}</td></tr>`; }).join('')}
    </tbody></table></div><p class="muted" style="margin-top:.6rem">Level shows the latest test. EE exceeding, ME meeting, AE approaching, BE below expectations.</p>`;
}
function resultsHTML(rows) {
  const keys = [...new Set(rows.map((r) => `${r.year}-${r.term}`))];
  if (!keys.length) return '<h2>Results</h2>' + empty('No marks recorded yet.');
  return `<h2>Results</h2><div class="toolbar"><label>Term<select id="rt">${keys.map((k) => { const [y, t] = k.split('-'); return `<option value="${k}">Term ${t}, ${y}</option>`; }).join('')}</select></label></div><div id="rbox">${resultsTable(rows, keys[0])}</div>`;
}
function attendanceHTML({ counts, recent }) {
  const n = (s) => counts.find((c) => c.status === s)?.n || 0, total = n('P') + n('A') + n('L');
  if (!total) return '<h2>Attendance</h2>' + empty('No attendance recorded yet.');
  return `<h2>Attendance</h2><p>Present or late on <b>${n('P') + n('L')}</b> of <b>${total}</b> recorded days (${Math.round(((n('P') + n('L')) / total) * 100)}%). Absent: ${n('A')}. Late: ${n('L')}.</p>
    <p>${recent.map((r) => `<span class="tag" style="margin:0 .3rem .4rem 0" title="${{ P: 'Present', A: 'Absent', L: 'Late' }[r.status]}">${esc(r.date.slice(5))} ${r.status}</span>`).join('')}</p>`;
}
function feesHTML({ entries, balance }) {
  return `<h2>Fees</h2><p>Balance: <span class="${balance > 0 ? 'money-due' : 'money-ok'}">${money(balance)}</span>${balance > 0 ? ' still to pay' : ''}</p>
    ${entries.length ? `<div class="tablewrap"><table><thead><tr><th>Date</th><th>Term</th><th>Details</th><th>Amount</th></tr></thead><tbody>${entries.map((e) => `<tr><td>${esc(fmtDate(e.created_at))}</td><td>${e.term}, ${e.year}</td>
      <td>${e.kind === 'payment' ? 'Payment' : 'Charge'}${e.ref ? ' ' + esc(e.ref) : ''}${e.note ? `<br><small class="muted">${esc(e.note)}</small>` : ''}</td>
      <td class="${e.kind === 'payment' ? 'money-ok' : ''}">${e.kind === 'payment' ? '-' : ''}${money(e.amount)}</td></tr>`).join('')}</tbody></table></div>` : empty('No fee records yet.')}`;
}

/* ================= Operations ================= */

async function suppliers(el) {
  const manage = can('suppliers.manage');
  const [list, meta] = await Promise.all([api('/suppliers'), api('/meta')]);
  el.innerHTML = `<h1>Suppliers</h1>
    ${manage ? `<details class="add" id="sd"><summary id="ss">Add a supplier</summary><form class="stack" id="sf">
      <input type="hidden" name="id">
      <div class="row2"><label>Supplier name<input name="name" required></label><label>What they supply<select name="category"><option value="">Choose</option>${strOpts(meta.purchaseCategories)}</select></label></div>
      <div class="row2"><label>Contact person<input name="contact_person"></label><label>Phone number<input name="phone" type="tel"></label></div>
      <div class="row2"><label>Email<input name="email" type="email"></label><label>Address or town<input name="address"></label></div>
      <label>Notes (payment terms, delivery days)<textarea name="notes" style="min-height:70px"></textarea></label>
      <button class="btn" type="submit">Save supplier</button></form></details>` : ''}
    ${list.length ? `<div class="tablewrap"><table><thead><tr><th>Supplier</th><th>Contact</th><th>Orders</th><th>Paid so far</th><th>Approved, not paid</th>${manage ? '<th></th>' : ''}</tr></thead><tbody>
      ${list.map((s) => `<tr${s.active ? '' : ' style="opacity:.6"'}><td><b>${esc(s.name)}</b>${s.active ? '' : ' <small class="muted">(inactive)</small>'}<br><small class="muted">${esc(s.category || '')}${s.address ? ', ' + esc(s.address) : ''}</small></td>
        <td>${esc(s.contact_person || '')}${s.phone ? `<br><a href="tel:+${esc(s.phone)}">+${esc(s.phone)}</a>` : ''}${s.email ? `<br><small>${esc(s.email)}</small>` : ''}</td>
        <td>${s.orders}</td><td>${money(s.paid_total)}</td><td>${money(s.owed)}</td>
        ${manage ? `<td><button class="btn ghost small" data-edit="${s.id}">Edit</button> <button class="btn ghost small" data-sact="${s.id}" data-on="${s.active ? 1 : 0}">${s.active ? 'Deactivate' : 'Activate'}</button></td>` : ''}</tr>`).join('')}</tbody></table></div>` : empty('No suppliers yet.')}`;
  if (!manage) return;
  $('#sf').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => {
    const d = fd(e.target), id = d.id; delete d.id;
    await api(id ? '/suppliers/' + id : '/suppliers', { method: id ? 'PUT' : 'POST', body: d }); toast('Supplier saved.'); reload(); }); });
  $$('[data-edit]', el).forEach((b) => b.addEventListener('click', () => {
    const s = list.find((x) => x.id == b.dataset.edit), f = $('#sf').elements;  // form.name and form.id would clash with the fields
    f.id.value = s.id; f.name.value = s.name; f.category.value = s.category || ''; f.contact_person.value = s.contact_person || '';
    f.phone.value = s.phone ? '+' + s.phone : ''; f.email.value = s.email || ''; f.address.value = s.address || ''; f.notes.value = s.notes || '';
    $('#ss').textContent = 'Edit ' + s.name; $('#sd').open = true; $('#sd').scrollIntoView({ behavior: 'smooth', block: 'start' }); }));
  $$('[data-sact]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => {
    await api('/suppliers/' + b.dataset.sact, { method: 'PUT', body: { active: b.dataset.on !== '1' } }); reload(); })));
}

async function purchases(el, filter = '') {
  const [rows, meta] = await Promise.all([api('/purchases'), api('/meta')]);
  const sup = can('purchases.request') ? await api('/suppliers/options') : [];
  const me = state.user.id, shown = rows.filter((r) => !filter || r.status === filter);
  const people = (r) => [`Asked: ${esc(r.requested_by_name || '')}`, r.decided_by_name ? `${r.status === 'Rejected' ? 'Rejected' : 'Approved'}: ${esc(r.decided_by_name)}` : '', r.paid_by_name ? `Paid: ${esc(r.paid_by_name)}${r.pay_ref ? ' (' + esc(r.pay_ref) + ')' : ''}` : '']
    .filter(Boolean).join('<br>');
  const actions = (r) => {
    const out = [];
    if (r.status === 'Requested' && can('purchases.approve') && r.requested_by !== me) out.push(`<button class="btn small" data-p="approve" data-id="${r.id}">Approve</button> <button class="btn danger small" data-p="reject" data-id="${r.id}">Reject</button>`);
    if (r.status === 'Requested' && r.requested_by === me) out.push(`<button class="btn ghost small" data-p="cancel" data-id="${r.id}">Cancel request</button>`);
    if (r.status === 'Approved' && can('purchases.pay')) out.push(`<button class="btn small" data-p="pay" data-id="${r.id}">Mark as paid</button>`);
    return out.join(' ');
  };
  el.innerHTML = `<h1>Purchases</h1>
    <p class="muted">Anyone allowed to request can ask for a purchase. A different person approves it, then the bursar pays it.</p>
    ${can('purchases.request') ? `<details class="add"><summary>Request a purchase</summary><form class="stack" id="rf">
      <label>What is needed<input name="description" required placeholder="For example: 20 bags of maize flour"></label>
      <div class="row2"><label>Category<select name="category">${strOpts(meta.purchaseCategories)}</select></label><label>Estimated cost (KES)<input name="amount" type="number" min="1" step="1" required></label></div>
      <label>Supplier<select name="supplier_id"><option value="">Not decided or not listed</option>${opts(sup)}</select></label>
      <button class="btn" type="submit">Send request</button></form></details>` : ''}
    <div class="toolbar"><label>Show<select id="pf"><option value="">All</option>${strOpts(['Requested', 'Approved', 'Paid', 'Rejected', 'Cancelled'], filter)}</select></label></div>
    ${shown.length ? `<div class="tablewrap"><table><thead><tr><th>Date</th><th>What</th><th>Supplier</th><th>Amount</th><th>Status</th><th>People</th><th></th></tr></thead><tbody>
      ${shown.map((r) => `<tr><td>${esc(fmtDate(r.created_at))}</td><td>${esc(r.description)}<br><small class="muted">${esc(r.category)}${r.decision_note ? ', note: ' + esc(r.decision_note) : ''}</small></td>
        <td>${esc(r.supplier_name || '')}</td><td>${money(r.amount)}</td><td>${badge(r.status)}</td><td><small>${people(r)}</small></td><td>${actions(r)}</td></tr>`).join('')}</tbody></table></div>` : empty('No purchase requests here.')}`;
  $('#pf').addEventListener('change', (e) => purchases(el, e.target.value));
  if (can('purchases.request')) $('#rf').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => {
    await api('/purchases', { method: 'POST', body: fd(e.target) }); toast('Request sent for approval.'); purchases(el, filter); }); });
  $$('[data-p]', el).forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.id, kind = b.dataset.p; let url = `/purchases/${id}/decide`, body = {};
    if (kind === 'approve') body = { decision: 'approve' };
    else if (kind === 'reject') { const note = prompt('Reason for rejecting (optional)'); if (note === null) return; body = { decision: 'reject', note }; }
    else if (kind === 'pay') { const ref = prompt('Payment reference, for example an M-Pesa code or cheque number (optional)'); if (ref === null) return; url = `/purchases/${id}/pay`; body = { ref }; }
    else if (kind === 'cancel') { if (!confirm('Cancel this request?')) return; url = `/purchases/${id}/cancel`; }
    act(b, async () => { await api(url, { method: 'POST', body }); toast('Done.'); purchases(el, filter); });
  }));
}

async function store(el) {
  const [items, moves, meta] = await Promise.all([api('/store'), api('/store/moves'), api('/meta')]);
  const move = can('store.move'), manage = can('store.manage');
  const qty = (n) => Number(n).toLocaleString('en-KE', { maximumFractionDigits: 2 });
  el.innerHTML = `<h1>Store</h1>
    ${move ? `<details class="add" open><summary>Record stock in or out</summary><form class="stack" id="mf">
      <div class="row2"><label>Item<select name="item_id" required>${items.map((i) => `<option value="${i.id}">${esc(i.name)} (${qty(i.quantity)} ${esc(i.unit)})</option>`).join('')}</select></label>
        <label>Movement<select name="kind"><option value="out">Taken out (used)</option><option value="in">Brought in (delivered)</option></select></label></div>
      <div class="row2"><label>Quantity<input name="quantity" type="number" min="0.01" step="any" required></label><label>Reason or note<input name="reason" placeholder="For example: lunch, delivery from supplier"></label></div>
      <button class="btn" type="submit">Save</button></form></details>` : ''}
    ${manage ? `<details class="add"><summary>Add a new store item</summary><form class="stack" id="af">
      <div class="row2"><label>Item name<input name="name" required></label><label>Category<select name="category">${strOpts(meta.storeCategories)}</select></label></div>
      <div class="row2"><label>Unit (kg, litres, boxes, pcs)<input name="unit" value="pcs"></label><label>Stock now<input name="quantity" type="number" min="0" step="any" value="0"></label></div>
      <label>Warn me when stock is at or below<input name="reorder_level" type="number" min="0" step="any" value="0"></label>
      <button class="btn" type="submit">Add item</button></form></details>` : ''}
    ${items.length ? `<div class="tablewrap"><table><thead><tr><th>Item</th><th>Category</th><th>In stock</th><th>Reorder at</th><th>Status</th></tr></thead><tbody>
      ${items.map((i) => `<tr><td>${esc(i.name)}</td><td>${esc(i.category)}</td><td><b>${qty(i.quantity)}</b> ${esc(i.unit)}</td><td>${i.reorder_level ? qty(i.reorder_level) : '-'}</td><td>${i.low ? badge('Low') : badge('OK')}</td></tr>`).join('')}</tbody></table></div>` : empty('No items in the store yet.')}
    <h2>Recent movements</h2>
    ${moves.length ? `<div class="tablewrap"><table><thead><tr><th>When</th><th>Item</th><th>Change</th><th>Reason</th><th>By</th></tr></thead><tbody>
      ${moves.map((m) => `<tr><td>${esc(fmtTime(m.created_at))}</td><td>${esc(m.item)}</td><td class="${m.change > 0 ? 'money-ok' : 'money-due'}">${m.change > 0 ? '+' : ''}${qty(m.change)} ${esc(m.unit)}</td><td>${esc(m.reason || '')}</td><td>${esc(m.by_name || '')}</td></tr>`).join('')}</tbody></table></div>` : empty('Nothing recorded yet.')}`;
  if (move) $('#mf').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => { await api('/store/move', { method: 'POST', body: fd(e.target) }); toast('Stock updated.'); reload(); }); });
  if (manage) $('#af').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => { await api('/store/items', { method: 'POST', body: fd(e.target) }); toast('Item added.'); reload(); }); });
}

async function visitors(el) {
  const list = await api('/visitors'), rec = can('visitors.record');
  el.innerHTML = `<h1>Visitors</h1>
    ${rec ? `<details class="add" open><summary>Record a visitor arriving</summary><form class="stack" id="vf">
      <div class="row2"><label>Visitor name<input name="name" required></label><label>Phone number<input name="phone" type="tel"></label></div>
      <div class="row2"><label>Reason for the visit<input name="purpose" required></label><label>Who they are visiting<input name="visiting"></label></div>
      <button class="btn" type="submit">Record arrival</button></form></details>` : ''}
    ${list.length ? `<div class="tablewrap"><table><thead><tr><th>Visitor</th><th>Reason</th><th>Visiting</th><th>Arrived</th><th>Left</th><th>Recorded by</th></tr></thead><tbody>
      ${list.map((v) => `<tr><td>${esc(v.name)}${v.phone ? `<br><small class="muted">+${esc(v.phone)}</small>` : ''}</td><td>${esc(v.purpose)}</td><td>${esc(v.visiting || '')}</td><td>${esc(fmtTime(v.time_in))}</td>
        <td>${v.time_out ? esc(fmtTime(v.time_out)) : (rec ? `<button class="btn small" data-out="${v.id}">Mark as left</button>` : badge('On site'))}</td><td>${esc(v.recorded_by_name || '')}</td></tr>`).join('')}</tbody></table></div>` : empty('No visitors recorded yet.')}`;
  if (rec) {
    $('#vf').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => { await api('/visitors', { method: 'POST', body: fd(e.target) }); toast('Visitor recorded.'); reload(); }); });
    $$('[data-out]', el).forEach((b) => b.addEventListener('click', () => act(b, async () => { await api(`/visitors/${b.dataset.out}/out`, { method: 'POST' }); reload(); })));
  }
}

async function discipline(el) {
  const report = can('discipline.report');
  const [rows, meta, kids] = await Promise.all([api('/incidents'), api('/meta'),
    report ? (state.user.role === 'teacher' ? api('/staff/roster').then((r) => r.students) : api('/admin/students')) : []]);
  const label = (s) => (s.class_name ? `${s.name} (${s.class_name})` : s.name);
  el.innerHTML = `<h1>Discipline</h1>
    ${report ? `<details class="add"><summary>Report an incident</summary><form class="stack" id="df">
      <label>Student<select name="student_id" required>${kids.map((s) => `<option value="${s.id}">${esc(label(s))}</option>`).join('')}</select></label>
      <div class="row2"><label>Type<select name="category">${strOpts(meta.incidentCategories)}</select></label><label>Date<input type="date" name="date" value="${today()}" max="${today()}"></label></div>
      <label>What happened<textarea name="description" required style="min-height:80px"></textarea></label>
      <label>Action taken (optional)<input name="action_taken"></label>
      <button class="btn" type="submit">Save report</button></form></details>` : ''}
    ${state.user.role === 'teacher' ? '<p class="muted">You can see the reports you made.</p>' : ''}
    ${rows.length ? `<div class="tablewrap"><table><thead><tr><th>Date</th><th>Student</th><th>Type</th><th>Details</th><th>Reported by</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.student_name)}<br><small class="muted">${esc(r.class_name)}</small></td><td>${esc(r.category)}</td>
        <td>${esc(r.description)}${r.action_taken ? `<br><small class="muted">Action: ${esc(r.action_taken)}</small>` : ''}</td><td>${esc(r.reported_by_name || '')}</td></tr>`).join('')}</tbody></table></div>` : empty('No incidents recorded.')}`;
  if (report) $('#df').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => { await api('/incidents', { method: 'POST', body: fd(e.target) }); toast('Report saved.'); reload(); }); });
}

async function staffatt(el) {
  const manage = can('staffatt.manage');
  el.innerHTML = `<h1>Staff attendance</h1><div class="toolbar"><label>Date<input type="date" id="dt" value="${today()}" max="${today()}"></label></div>
    ${manage ? '<p class="muted">Everyone starts as present. P present, A absent, L late, V on leave.</p>' : ''}
    <form id="sa"><div class="tablewrap" id="st"></div>${manage ? '<p><button class="btn" type="submit">Save attendance</button></p>' : ''}</form>`;
  const NAMES = { P: 'Present', A: 'Absent', L: 'Late', V: 'On leave' };
  const load = async () => {
    const rows = await api('/staff-attendance?date=' + $('#dt').value); el._rows = rows;
    $('#st').innerHTML = rows.length ? `<table><thead><tr><th>Name</th><th>Role</th><th>Status</th></tr></thead><tbody>${rows.map((u) => `<tr><td>${esc(u.name)}</td><td>${esc(u.job_title || ROLE_LABEL[u.role])}</td>
      <td>${manage ? `<div class="seg" role="radiogroup" aria-label="${esc(u.name)}">${['P', 'A', 'L', 'V'].map((v) => `<label title="${NAMES[v]}"><input type="radio" name="u${u.id}" value="${v}"${(u.status || 'P') === v ? ' checked' : ''}><span>${v}</span></label>`).join('')}</div>` : esc(NAMES[u.status] || 'Not recorded')}</td></tr>`).join('')}</tbody></table>` : empty('No staff accounts yet.');
  };
  $('#dt').addEventListener('change', load);
  if (manage) $('#sa').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => {
    const marks = (el._rows || []).map((u) => ({ user_id: u.id, status: (e.target.querySelector(`input[name="u${u.id}"]:checked`) || {}).value || 'P' }));
    const r = await api('/staff-attendance', { method: 'POST', body: { date: $('#dt').value, marks } }); toast(`Attendance saved for ${r.saved} staff.`); }); });
  await load();
}

async function finance(el, year = YEAR) {
  const f = await api('/finance/summary?year=' + year);
  const tile = (n, l, cls = '') => `<div class="tile"><b class="${cls}">${money(n)}</b>${l}</div>`;
  const list = (rows, key) => rows.length ? `<div class="tablewrap"><table><tbody>${rows.map((r) => `<tr><td>${esc(r[key])}</td><td style="text-align:right">${money(r.total)}</td></tr>`).join('')}</tbody></table></div>` : empty('Nothing paid yet this year.');
  el.innerHTML = `<h1>Finance</h1><div class="toolbar"><label>Year<input id="fy" type="number" value="${f.year}" min="2020" max="2100"></label></div>
    <h2>Money in</h2><div class="tiles">${tile(f.charged, 'Fees charged')}${tile(f.collected, 'Fees collected', 'money-ok')}${tile(f.charged - f.collected, 'Fees still owed', f.charged - f.collected > 0 ? 'money-due' : 'money-ok')}</div>
    <h2>Money out (purchases)</h2><div class="tiles">${tile(f.spentPaid, 'Paid to suppliers')}${tile(f.approvedUnpaid, 'Approved, not yet paid')}${tile(f.pendingApproval, 'Waiting for approval')}</div>
    <h2>Fees collected less purchases paid</h2><div class="tiles">${tile(f.collected - f.spentPaid, 'Balance', f.collected - f.spentPaid >= 0 ? 'money-ok' : 'money-due')}</div>
    <p class="muted">This is based on fee payments and purchases recorded in this system, not on bank statements.</p>
    <div class="split" style="margin-top:1rem"><div><h2>Spending by category</h2>${list(f.byCategory, 'category')}</div><div><h2>Top suppliers paid</h2>${list(f.bySupplier, 'name')}</div></div>`;
  $('#fy').addEventListener('change', (e) => finance(el, Number(e.target.value) || YEAR));
}

async function roles(el) {
  const { roles: rs, permissions, editable, lockedRoles } = await api('/roles');
  const short = { admin: 'Admin', director: 'Dir.', manager: 'Mgr.', principal: 'Prin.', headteacher: 'Head', deputy: 'Dep.', secretary: 'Secr.', bursar: 'Burs.', teacher: 'Tchr.', staff: 'Staff', parent: 'Parent' };
  const groups = [...new Set(permissions.map((p) => p.group))];
  const isChanged = (p, r) => p.roles.includes(r) !== p.defaults.includes(r);
  const roleChanged = (r) => permissions.some((p) => isChanged(p, r));
  const anyChanged = rs.some((r) => roleChanged(r.key));
  const cell = (p, r) => {
    const on = p.roles.includes(r.key), locked = p.locked || lockedRoles.includes(r.key), ch = isChanged(p, r.key);
    if (editable && !locked) return `<td class="${ch ? 'changed' : ''}"><input type="checkbox" data-role="${r.key}" data-perm="${p.key}"${on ? ' checked' : ''} aria-label="${esc(r.label)}: ${esc(p.label)}"></td>`;
    return `<td class="${ch ? 'changed' : ''}${locked ? ' fixed' : ''}">${on ? '<span class="tick" role="img" aria-label="Yes"></span>' : ''}</td>`;
  };
  el.innerHTML = `<h1>Roles</h1>
    <p class="muted">${editable ? 'Tick or untick a box to change what a role can do. The change applies straight away. The Administrator and Parent columns are fixed for safety, and so are two settings: the parent portal and changing roles.'
      : 'What each kind of account can do. Only the Administrator can change this.'}</p>
    <div class="rolegrid">${rs.map((r) => `<div class="card"><h3>${esc(r.label)}</h3><p>${esc(r.info)}</p><small class="muted">${r.accounts} active ${r.accounts === 1 ? 'account' : 'accounts'}</small></div>`).join('')}</div>
    <h2>Permissions</h2>
    <div class="toolbar"><span class="legend"><span class="swatch"></span> Different from the default</span>
      ${editable && anyChanged ? '<button type="button" class="btn ghost small" id="resetall">Reset everything to defaults</button>' : ''}</div>
    <div class="tablewrap"><table class="mtable"><thead><tr><th>What it allows</th>${rs.map((r) => `<th title="${esc(r.label)}">${short[r.key]}${editable && !lockedRoles.includes(r.key) && roleChanged(r.key) ? `<br><button type="button" class="linkbtn" data-reset-role="${r.key}">Reset</button>` : ''}</th>`).join('')}</tr></thead><tbody>
    ${groups.map((g) => `<tr class="grouprow"><th colspan="${rs.length + 1}">${esc(g)}</th></tr>` + permissions.filter((p) => p.group === g).map((p) => `<tr><td>${esc(p.label)}</td>${rs.map((r) => cell(p, r)).join('')}</tr>`).join('')).join('')}
    </tbody></table></div>`;
  if (!editable) return;
  const rerender = async () => {
    const sx = ($('.tablewrap', el) || {}).scrollLeft || 0, sy = window.scrollY;
    await roles(el); const w = $('.tablewrap', el); if (w) w.scrollLeft = sx; window.scrollTo(0, sy);
  };
  $$('input[data-perm]', el).forEach((c) => c.addEventListener('change', async () => {
    const p = permissions.find((x) => x.key === c.dataset.perm), r = rs.find((x) => x.key === c.dataset.role);
    if (c.checked && p.sensitive && !confirm(`Give the ${r.label} role this permission?\n\n"${p.label}" gives a lot of power.`)) { c.checked = false; return; }
    c.disabled = true;
    try {
      await api('/roles/permissions', { method: 'PUT', body: { role: r.key, permission: p.key, allowed: c.checked } });
      toast(`${r.label}: "${p.label}" turned ${c.checked ? 'on' : 'off'}.`); await rerender();
    } catch (e) { c.checked = !c.checked; c.disabled = false; toast(e.message, true); }
  }));
  $$('[data-reset-role]', el).forEach((b) => b.addEventListener('click', () => {
    const r = rs.find((x) => x.key === b.dataset.resetRole);
    if (!confirm(`Put the ${r.label} role back to its default permissions?`)) return;
    act(b, async () => { await api('/roles/reset', { method: 'POST', body: { role: r.key } }); toast(`${r.label} reset to defaults.`); await rerender(); });
  }));
  const all = $('#resetall'); if (all) all.addEventListener('click', () => {
    if (!confirm('Put every role back to its default permissions?')) return;
    act(all, async () => { await api('/roles/reset', { method: 'POST', body: {} }); toast('All roles reset to defaults.'); await rerender(); });
  });
}

async function settings(el) {
  const [prof, cal] = await Promise.all([api('/settings'), api('/calendar')]);
  const field = (k, label, extra = '') => `<label>${label}<input name="${k}" value="${esc(prof[k])}" ${extra}></label>`;
  el.innerHTML = `<h1>Settings</h1>
    <section class="dcard setcard"><h2>School profile</h2>
      <p class="muted">Contact details here appear on the school website and the login page straight away.</p>
      <form class="stack" id="sp">
        <div class="row2">${field('name', 'School name', 'required')}${field('short', 'Short name', 'required')}</div>
        ${field('tagline', 'Motto')}${field('address', 'Address')}
        <div class="row2">${field('phone', 'Phone number', 'type="tel"')}${field('email', 'Email', 'type="email"')}</div>
        <div class="row2">${field('whatsapp', 'WhatsApp number (digits, e.g. 2547XXXXXXXX)', 'inputmode="numeric"')}${field('mapQuery', 'Words to search on Google Maps')}</div>
        <button class="btn" type="submit">Save profile</button></form></section>
    <section class="dcard setcard"><h2>Academic calendar</h2>
      <p class="muted">Set the opening and closing dates of each term and choose the current term. Marks and fees open on the current term.</p>
      ${cal.years.map((y) => `<h3 class="mini">${y.year}</h3><div class="tablewrap"><table><thead><tr><th>Term</th><th>Opens</th><th>Closes</th><th>Current term</th></tr></thead><tbody>
        ${y.terms.map((t) => `<tr data-term="${t.id}"><td>Term ${t.number}</td><td><input type="date" name="opens" value="${esc(t.opens || '')}" aria-label="Term ${t.number} ${y.year} opens"></td>
          <td><input type="date" name="closes" value="${esc(t.closes || '')}" aria-label="Term ${t.number} ${y.year} closes"></td>
          <td><label class="radiorow"><input type="radio" name="current" value="${t.id}"${t.current ? ' checked' : ''}> ${t.current ? 'Current' : 'Make current'}</label></td></tr>`).join('')}</tbody></table></div>`).join('')}
      <form class="inline-form" id="yf"><label>Add a year<input name="year" type="number" min="2000" max="2100" value="${Math.max(...cal.years.map((y) => y.year)) + 1}"></label><button class="btn ghost" type="submit">Add year</button></form></section>
    <section class="dcard setcard"><h2>Branding</h2>
      <div class="brandrow"><img src="/logo.png" alt="School emblem" height="84"><p class="muted">The logo and colours are part of the website files. To change them, replace <code>public/logo.png</code>, <code>logo-192.png</code>, <code>logo-512.png</code> and the colours at the top of <code>public/css/styles.css</code>, then push to GitHub. Uploading a logo from this screen is planned for a later step.</p></div></section>`;
  $('#sp').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => {
    state.school = { ...state.school, ...(await api('/settings', { method: 'PUT', body: fd(e.target) })) }; toast('School profile saved.'); }); });
  $$('tr[data-term]', el).forEach((tr) => $$('input[type=date]', tr).forEach((i) => i.addEventListener('change', () => act(i, async () => {
    const v = (n) => $(`[name=${n}]`, tr).value; await api('/calendar/terms/' + tr.dataset.term, { method: 'PUT', body: { opens: v('opens'), closes: v('closes') } }); toast('Term dates saved.');
    state.current = await api('/calendar/current'); $('#pchip').textContent = `Term ${state.current.term}, ${state.current.year}`; }))));
  $$('input[name=current]', el).forEach((r) => r.addEventListener('change', () => act(r, async () => {
    await api('/calendar/current', { method: 'POST', body: { term_id: Number(r.value) } }); state.current = await api('/calendar/current'); toast('Current term updated.'); settings(el); $('#pchip').textContent = `Term ${state.current.term}, ${state.current.year}`; })));
  $('#yf').addEventListener('submit', (e) => { e.preventDefault(); act($('button', e.target), async () => { await api('/calendar/years', { method: 'POST', body: fd(e.target) }); toast('Year added.'); settings(el); }); });
}

async function audit(el) {
  el.innerHTML = `<h1>Activity log</h1><p class="muted">Who did what, and when. The latest 200 entries.</p>
    <div class="tabs" id="afilter" role="group" aria-label="Quick filters">
      <button type="button" data-q="" aria-pressed="true">Everything</button><button type="button" data-q="login" aria-pressed="false">Sign-ins</button>
      <button type="button" data-q="login_failed" aria-pressed="false">Failed sign-ins</button><button type="button" data-q="password" aria-pressed="false">Password changes</button></div>
    <div class="toolbar"><label>Search<input id="aq" placeholder="Name, action or detail"></label></div><div class="tablewrap" id="at"></div>`;
  const load = async () => {
    const rows = await api('/audit?q=' + encodeURIComponent($('#aq').value));
    $('#at').innerHTML = rows.length ? `<table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(fmtTime(r.created_at))}</td>
      <td>${esc(r.user_name || 'Not signed in')}${r.role ? `<br><small class="muted">${esc(ROLE_LABEL[r.role] || r.role)}</small>` : ''}</td><td>${esc(r.action.replace(/_/g, ' '))}</td><td>${esc(r.detail || '')}</td></tr>`).join('')}</tbody></table>` : empty('Nothing found.');
  };
  $$('#afilter button').forEach((b) => b.addEventListener('click', () => { $$('#afilter button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); $('#aq').value = b.dataset.q; load().catch((e) => toast(e.message, true)); }));
  let timer; $('#aq').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => load().catch((e) => toast(e.message, true)), 300); });
  await load();
}

const VIEWS = { settings, account, news, overview, applications, students, people, messages, fees, class: classView, attendance, marks, children,
  suppliers, purchases, store, visitors, discipline, staffatt, finance, roles, audit };

/* ---------- Start ---------- */
const loadSchool = () => fetch('/api/school').then((r) => r.json()).then((s) => { state.school = s; }).catch(() => {});
const loadCurrent = () => api('/calendar/current').then((c) => { state.current = c; }).catch(() => {});
(async () => {
  try { state.user = (await api('/auth/me')).user; await Promise.all([loadSchool(), loadCurrent()]); renderApp(); } catch { loadSchool(); showLogin(); }
})();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
