/* ==========================================================================
   build-static.js — собирает статическую версию сайта в dist/ для GitHub Pages.
   Источник данных — content/data.json (снимок базы). Если файла нет или передан
   --refresh, снимок заново экспортируется из локальной базы site.db.
   Публичные JSON в dist/api/ и страницы admin.html строятся из content/data.json.
   ========================================================================== */

'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { execSync } = require('child_process');

const ROOT = __dirname;
const CONTENT_FILE = path.join(ROOT, 'content', 'data.json');
const OUT = path.join(ROOT, 'dist');
const REFRESH = process.argv.includes('--refresh');

const lower = (value) => String(value == null ? '' : value).toLocaleLowerCase('ru-RU');

/* --------------------------------------------------------------------------
   Экспорт из локальной базы SQLite в content/data.json
   -------------------------------------------------------------------------- */
function exportContent() {
  const { db, seedDatabase } = require('./db');
  seedDatabase();
  const setting = (key) => {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? JSON.parse(row.value) : {};
  };
  const data = {
    site: setting('site'),
    map: setting('map'),
    bus: setting('bus'),
    categories: db.prepare('SELECT id, name, slug FROM categories ORDER BY id').all().map((r) => ({ ...r })),
    faqs: db.prepare('SELECT id, question, answer, sort_order FROM faqs ORDER BY sort_order, id').all()
      .map((r) => ({ id: r.id, question: r.question, answer: r.answer, sortOrder: r.sort_order })),
    news: db.prepare(`
      SELECT id, title, slug, excerpt, body, category_id, project, cover, gallery, status, published_at, created_at, updated_at
      FROM news ORDER BY published_at DESC, id DESC
    `).all().map((r) => ({
      id: r.id, title: r.title, slug: r.slug, excerpt: r.excerpt, body: r.body, categoryId: r.category_id,
      project: r.project, cover: r.cover, gallery: JSON.parse(r.gallery || '[]'), status: r.status,
      publishedAt: r.published_at, createdAt: r.created_at, updatedAt: r.updated_at
    })),
    locations: db.prepare('SELECT id, name, tag, status, description, image, sort_order FROM locations ORDER BY sort_order, id').all()
      .map((r) => ({ id: r.id, name: r.name, tag: r.tag, status: r.status, description: r.description, image: r.image, sortOrder: r.sort_order })),
    media: db.prepare('SELECT id, title, filename, url, project, mime, size, is_builtin, created_at FROM media ORDER BY created_at DESC, id DESC').all()
      .map((r) => ({ id: r.id, title: r.title, filename: r.filename, url: r.url, project: r.project, mime: r.mime, size: r.size, builtin: Boolean(r.is_builtin), createdAt: r.created_at }))
  };

  fs.mkdirSync(path.dirname(CONTENT_FILE), { recursive: true });
  fs.writeFileSync(CONTENT_FILE, JSON.stringify(data, null, 2) + '\n');
}

function readData() {
  return JSON.parse(fs.readFileSync(CONTENT_FILE, 'utf8'));
}

/* --------------------------------------------------------------------------
   Публичное API из content/data.json (повторяет логику server.js)
   -------------------------------------------------------------------------- */
function buildPublicApi(data) {
  const now = new Date().toISOString();
  const catById = {};
  for (const c of data.categories) catById[c.id] = c;
  const card = (item) => {
    const cat = catById[item.categoryId] || { id: item.categoryId, name: '', slug: '' };
    return {
      id: item.id, title: item.title, slug: item.slug, excerpt: item.excerpt, project: item.project,
      cover: item.cover, category: { id: cat.id, name: cat.name, slug: cat.slug }, publishedAt: item.publishedAt
    };
  };
  const published = data.news
    .filter((n) => n.status === 'published' && n.publishedAt <= now)
    .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : b.id - a.id));

  const locations = [...data.locations]
    .sort((a, b) => (a.sortOrder - b.sortOrder) || (a.id - b.id))
    .map((l) => ({ id: l.id, name: l.name, tag: l.tag, status: l.status, description: l.description, image: l.image, sortOrder: l.sortOrder }));

  const faqs = [...data.faqs]
    .sort((a, b) => ((a.sortOrder || 0) - (b.sortOrder || 0)) || (a.id - b.id))
    .map((f) => ({ id: f.id, question: f.question, answer: f.answer }));

  const media = (project) => [...data.media]
    .filter((m) => m.project === project)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id - b.id))
    .map((m) => ({ id: m.id, title: m.title, url: m.url, project: m.project, builtin: Boolean(m.builtin) }));

  const stats = {
    news: published.length,
    updates: published.filter((n) => (catById[n.categoryId] || {}).slug === 'updates').length,
    locationsReady: data.locations.filter((l) => l.status === 'ready').length,
    locationsWip: data.locations.filter((l) => l.status === 'wip').length,
    locationsPlanned: data.locations.filter((l) => l.status === 'planned').length,
    locationsTotal: data.locations.length,
    busReady: Number(data.bus.progress) || 0
  };

  const api = {};
  api.site = {
    site: data.site, map: data.map, bus: data.bus, categories: data.categories, faqs,
    stats, latestNews: published.slice(0, 3).map(card)
  };
  api.locations = { items: locations };
  api['media-map'] = { items: media('map') };
  api['media-bus'] = { items: media('bus') };
  api.news = {
    items: published.map((n) => ({ ...card(n), search: lower(`${n.title} ${n.excerpt} ${n.body}`) }))
  };
  api.articles = {};
  for (const n of published) {
    const related = published
      .filter((other) => other.id !== n.id && (other.project === n.project || other.categoryId === n.categoryId))
      .sort((a, b) => {
        const sameA = a.categoryId === n.categoryId ? 1 : 0;
        const sameB = b.categoryId === n.categoryId ? 1 : 0;
        if (sameA !== sameB) return sameB - sameA;
        return a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : b.id - a.id;
      })
      .slice(0, 3)
      .map(card);
    api.articles[n.slug] = {
      item: { ...card(n), body: n.body, gallery: n.gallery || [], updatedAt: n.updatedAt },
      related
    };
  }
  return api;
}

/* --------------------------------------------------------------------------
   Сборка dist/
   -------------------------------------------------------------------------- */
/* Ссылки вида /assets/... на GitHub Pages живут в подпапке репозитория. */
function relativeUrls(value) {
  if (typeof value === 'string') return /^\/(uploads|assets)\//.test(value) ? value.slice(1) : value;
  if (Array.isArray(value)) return value.map(relativeUrls);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) out[key] = relativeUrls(item);
    return out;
  }
  return value;
}

async function copyDir(from, to, skip) {
  const entries = await fsp.readdir(from, { withFileTypes: true });
  await fsp.mkdir(to, { recursive: true });
  for (const entry of entries) {
    if (skip && skip(entry.name)) continue;
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    if (entry.isDirectory()) await copyDir(source, target, skip);
    else await fsp.copyFile(source, target);
  }
}

function detectRepo() {
  if (process.env.GITHUB_REPOSITORY && process.env.GITHUB_REPOSITORY.includes('/')) {
    const [owner, repo] = process.env.GITHUB_REPOSITORY.split('/');
    return { owner, repo };
  }
  try {
    const url = execSync('git remote get-url origin', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const match = /github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/.exec(url);
    if (match) return { owner: match[1], repo: match[2] };
  } catch (_) { /* не git-репозиторий — возьмём из адреса страницы */ }
  return { owner: '', repo: '' };
}

async function buildDist() {
  fs.rmSync(OUT, { recursive: true, force: true });
  await fsp.mkdir(path.join(OUT, 'api', 'news'), { recursive: true });

  const data = readData();
  const api = buildPublicApi(data);
  const write = (name, value) => fsp.writeFile(path.join(OUT, name), JSON.stringify(relativeUrls(value)));

  await write('api/site.json', api.site);
  await write('api/locations.json', api.locations);
  await write('api/media-map.json', api['media-map']);
  await write('api/media-bus.json', api['media-bus']);
  await write('api/news.json', api.news);
  for (const [slug, article] of Object.entries(api.articles)) {
    await write(`api/news/${slug}.json`, article);
  }

  const html = await fsp.readFile(path.join(ROOT, 'index.html'), 'utf8');
  const shim = await fsp.readFile(path.join(ROOT, 'static-api.js'), 'utf8');
  await fsp.writeFile(
    path.join(OUT, 'index.html'),
    html.replace('<script src="app.js" defer></script>', `<script>\n${shim}\n</script>\n  <script src="app.js" defer></script>`)
  );

  const repo = detectRepo();
  const apiBase = process.env.GH_API_BASE || 'https://api.github.com';
  const adminShim = (await fsp.readFile(path.join(ROOT, 'admin-static.js'), 'utf8'))
    .replaceAll('__GH_OWNER__', repo.owner)
    .replaceAll('__GH_REPO__', repo.repo)
    .replaceAll('__GH_API__', apiBase);
  const adminHtml = (await fsp.readFile(path.join(ROOT, 'admin.html'), 'utf8'))
    .replaceAll('href="/"', 'href="index.html"')
    .replaceAll('href="/admin.css"', 'href="admin.css"')
    .replaceAll('href="/assets/', 'href="assets/')
    .replaceAll('href="/admin"', 'href="admin.html"')
    .replace('<script src="/admin.js" defer></script>', `<script>\n${adminShim}\n</script>\n  <script src="admin.js" defer></script>`);
  await fsp.writeFile(path.join(OUT, 'admin.html'), adminHtml);
  await fsp.copyFile(path.join(ROOT, 'admin.js'), path.join(OUT, 'admin.js'));
  await fsp.copyFile(path.join(ROOT, 'admin.css'), path.join(OUT, 'admin.css'));

  const appJs = (await fsp.readFile(path.join(ROOT, 'app.js'), 'utf8')).replaceAll('href="/admin"', 'href="admin.html"');
  await fsp.writeFile(path.join(OUT, 'app.js'), appJs);
  await fsp.copyFile(path.join(ROOT, 'style.css'), path.join(OUT, 'style.css'));
  await copyDir(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));
  if (fs.existsSync(path.join(ROOT, 'uploads'))) {
    await copyDir(path.join(ROOT, 'uploads'), path.join(OUT, 'uploads'), (name) => name === '.gitkeep');
  }
  await fsp.writeFile(path.join(OUT, '.nojekyll'), '');
}

(async () => {
  if (REFRESH || !fs.existsSync(CONTENT_FILE)) {
    console.log('Экспортирую контент из локальной базы…');
    exportContent();
  }
  await buildDist();
  console.log('Готово: dist/');
})().catch((error) => {
  console.error('Сборка не удалась:', error.message);
  process.exit(1);
});
