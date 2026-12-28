const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function getJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error(); return r.json(); }

const year = $('#year'); if (year) year.textContent = new Date().getFullYear();

// Mobile menu
const menu = $('#menu'), nav = $('#nav');
menu.addEventListener('click', () => { const open = nav.classList.toggle('open'); menu.setAttribute('aria-expanded', String(open)); });
nav.addEventListener('click', (e) => { if (e.target.tagName === 'A') { nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { nav.classList.remove('open'); menu.setAttribute('aria-expanded', 'false'); menu.focus(); } });

// School details from the server (edit server/school.json). Phone, email and WhatsApp stay hidden until they are filled in.
getJSON('/api/school').then((s) => {
  $$('[data-fill=address]').forEach((e) => { e.textContent = s.address; });
  if (s.phone) { $$('[data-fill=phone]').forEach((a) => { a.textContent = s.phone; a.href = 'tel:' + s.phone.replace(/[^\d+]/g, ''); }); $$('[data-show=phone]').forEach((e) => { e.hidden = false; }); }
  if (s.email) { $$('[data-fill=email]').forEach((a) => { a.textContent = s.email; a.href = 'mailto:' + s.email; }); $$('[data-show=email]').forEach((e) => { e.hidden = false; }); }
  $$('[data-fill=map]').forEach((a) => { a.href = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.mapQuery); });
  if (s.whatsapp) $$('[data-fill=whatsapp]').forEach((a) => { a.href = 'https://wa.me/' + s.whatsapp.replace(/\D/g, ''); a.hidden = false; });
  const sel = $('#class-select'); if (sel) sel.innerHTML += s.classes.map((c) => `<option>${esc(c)}</option>`).join('');
}).catch(() => {});

// Photo viewer (home preview and gallery page)
const lb = $('#lightbox');
$$('.gallery button').forEach((b) => b.addEventListener('click', () => {
  const img = $('img', lb); img.src = b.dataset.full; img.alt = $('img', b).alt; $('p', lb).textContent = b.dataset.cap; lb.showModal();
}));
lb.addEventListener('click', (e) => { if (e.target === lb || e.target.closest('[data-close]')) lb.close(); });

// News: latest three on the home page, everything with filters on the news page
const newsItem = (n) => `<article class="news-item">
  <div><span class="tag">${esc(n.category)}</span><br><small class="muted">${esc(n.created_at.slice(0, 10))}</small></div>
  <div><h3>${esc(n.title)}</h3><p>${esc(n.body)}</p></div></article>`;
if ($('#news-latest') || $('#news-list')) {
  getJSON('/api/news').then((items) => {
    const latest = $('#news-latest');
    if (latest) latest.innerHTML = items.length ? items.slice(0, 3).map(newsItem).join('') : '<p class="muted">No news yet. Check back soon.</p>';
    const all = $('#news-list');
    if (all) {
      const draw = (cat) => {
        const rows = items.filter((n) => !cat || n.category === cat);
        all.innerHTML = rows.length ? rows.map(newsItem).join('') : '<p class="muted">Nothing here yet. Check back soon.</p>';
      };
      draw('');
      $$('#news-filter button').forEach((b) => b.addEventListener('click', () => {
        $$('#news-filter button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(b.dataset.cat);
      }));
    }
  }).catch(() => { $$('#news-latest, #news-list').forEach((e) => { e.innerHTML = '<p class="muted">News could not be loaded.</p>'; }); });
}

// Forms
function handleForm(formId, endpoint, okId, errId, required) {
  const form = $(formId); if (!form) return;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = $(okId), err = $(errId), btn = $('button[type=submit]', form);
    ok.hidden = err.hidden = true;
    const data = Object.fromEntries(new FormData(form).entries());
    if (required.some((k) => !String(data[k] || '').trim())) { err.textContent = 'Please fill in all the required fields.'; err.hidden = false; return; }
    btn.disabled = true;
    try {
      const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Could not send. Please try again or call the school.');
      form.reset(); ok.hidden = false;
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
    btn.disabled = false;
  });
}
handleForm('#apply-form', '/api/applications', '#apply-ok', '#apply-err', ['child_name', 'class_applying', 'parent_name', 'phone']);
handleForm('#contact-form', '/api/contact', '#contact-ok', '#contact-err', ['message']);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
