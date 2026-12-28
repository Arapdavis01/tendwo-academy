// Builds the public website pages into /public from site/layout.html and site/pages/*.html.
// Run with:  npm run build:site      (edit files in /site, not the generated pages in /public)
const fs = require('fs');
const path = require('path');
const school = require('../server/school.json');

const NAV = [['home', 'Home', '/'], ['about', 'About', '/about'], ['academics', 'Academics', '/academics'], ['admissions', 'Admissions', '/admissions'],
  ['gallery', 'Gallery', '/gallery'], ['news', 'News', '/news'], ['contact', 'Contact', '/contact']];
const list = (a) => `<ul class="subjects">${a.map((s) => `<li>${s}</li>`).join('')}</ul>`;

const layout = fs.readFileSync(path.join(__dirname, 'layout.html'), 'utf8');
const dir = path.join(__dirname, 'pages');
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.html'))) {
  const raw = fs.readFileSync(path.join(dir, file), 'utf8');
  const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
  if (!m) throw new Error(`${file}: missing the --- header block`);
  const meta = Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
  const nav = NAV.map(([k, label, href]) => `<a href="${href}"${k === meta.nav ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  const vars = {
    title: meta.title, description: meta.description, page: meta.nav || 'none', nav, content: m[2],
    'subjects.ecd': list(school.subjects.ecd), 'subjects.lower': list(school.subjects.lower),
    'subjects.upper': list(school.subjects.upper), 'subjects.junior': list(school.subjects.junior),
    address: school.address, name: school.name, motto: school.tagline,
  };
  let html = layout;
  // content first, so placeholders inside pages are filled too
  html = html.replace('{{content}}', m[2]).replace(/\{\{([\w.]+)\}\}/g, (_, k) => (k in vars ? vars[k] : `{{${k}}}`));
  const out = file === 'index.html' ? 'index.html' : file;
  fs.writeFileSync(path.join(__dirname, '..', 'public', out), html);
  console.log('built', out);
}
