/* ==========================================================================
   build-static.js — собирает статическую версию сайта в dist/ для GitHub Pages.
   Контент берётся из content/ (JSON-снимок публичного API). Если снимка нет
   или передан --refresh, он заново снимается с локальной базы через сервер.
   ========================================================================== */

'use strict';

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const ROOT = __dirname;
const CONTENT = path.join(ROOT, 'content');
const OUT = path.join(ROOT, 'dist');
const PORT = 8099;
const BASE = `http://127.0.0.1:${PORT}`;
const REFRESH = process.argv.includes('--refresh');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(url) {
  const response = await fetch(BASE + url);
  if (!response.ok) throw new Error(`${url} → HTTP ${response.status}`);
  return response.json();
}

/* Снимок публичного API в content/ — единственное место, где нужна база. */
async function exportContent() {
  const dataDir = path.join(os.tmpdir(), `omsi-content-${process.pid}`);
  fs.rmSync(dataDir, { recursive: true, force: true });
  fs.rmSync(CONTENT, { recursive: true, force: true });

  const child = spawn(process.execPath, [path.join(ROOT, 'server.js')], {
    cwd: ROOT,
    stdio: 'ignore',
    env: { ...process.env, PORT: String(PORT), DATA_DIR: dataDir, COOKIE_SECURE: 'false', TRUST_PROXY: 'false' }
  });

  try {
    let ready = false;
    for (let attempt = 0; attempt < 60 && !ready; attempt += 1) {
      try { ready = (await fetch(BASE + '/api/health')).ok; } catch (_) { await sleep(250); }
    }
    if (!ready) throw new Error('Сервер не запустился на порту ' + PORT);

    const site = await getJson('/api/site');
    const locations = await getJson('/api/locations');
    const mediaMap = await getJson('/api/media?project=map');
    const mediaBus = await getJson('/api/media?project=bus');

    const cards = [];
    let page = 1;
    let pages = 1;
    do {
      const chunk = await getJson(`/api/news?limit=24&page=${page}`);
      cards.push(...chunk.items);
      pages = chunk.pages || 1;
      page += 1;
    } while (page <= pages && page <= 40);

    await fsp.mkdir(path.join(CONTENT, 'api', 'news'), { recursive: true });
    const write = (name, value) => fsp.writeFile(path.join(CONTENT, name), JSON.stringify(value, null, 2) + '\n');

    await write('api/site.json', site);
    await write('api/locations.json', locations);
    await write('api/media-map.json', mediaMap);
    await write('api/media-bus.json', mediaBus);

    const items = [];
    for (const card of cards) {
      const article = await getJson('/api/news/' + encodeURIComponent(card.slug));
      await write(`api/news/${card.slug}.json`, article);
      const haystack = [card.title, card.excerpt, article.item.body, card.category && card.category.name].join(' ');
      items.push({ ...card, search: String(haystack || '').toLowerCase() });
    }
    await write('api/news.json', { items });
  } finally {
    child.kill();
    await sleep(300);
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

/* Ссылки вида /assets/... на GitHub Pages живут в подпапке репозитория. */
function relativeUrls(value) {
  if (typeof value === 'string') return value.startsWith('/') ? value.slice(1) : value;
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

async function buildDist() {
  fs.rmSync(OUT, { recursive: true, force: true });
  await fsp.mkdir(path.join(OUT, 'api', 'news'), { recursive: true });

  const files = ['api/site.json', 'api/locations.json', 'api/media-map.json', 'api/media-bus.json', 'api/news.json'];
  const slugs = (await fsp.readdir(path.join(CONTENT, 'api', 'news'))).filter((name) => name.endsWith('.json'));
  for (const name of files) {
    const data = JSON.parse(await fsp.readFile(path.join(CONTENT, name), 'utf8'));
    await fsp.writeFile(path.join(OUT, name), JSON.stringify(relativeUrls(data)));
  }
  for (const name of slugs) {
    const data = JSON.parse(await fsp.readFile(path.join(CONTENT, 'api', 'news', name), 'utf8'));
    await fsp.writeFile(path.join(OUT, 'api', 'news', name), JSON.stringify(relativeUrls(data)));
  }

  const html = await fsp.readFile(path.join(ROOT, 'index.html'), 'utf8');
  const shim = await fsp.readFile(path.join(ROOT, 'static-api.js'), 'utf8');
  await fsp.writeFile(
    path.join(OUT, 'index.html'),
    html.replace('<script src="app.js" defer></script>', `<script>\n${shim}\n</script>\n  <script src="app.js" defer></script>`)
  );

  for (const name of ['app.js', 'style.css']) {
    await fsp.copyFile(path.join(ROOT, name), path.join(OUT, name));
  }
  await copyDir(path.join(ROOT, 'assets'), path.join(OUT, 'assets'));
  if (fs.existsSync(path.join(ROOT, 'uploads'))) {
    await copyDir(path.join(ROOT, 'uploads'), path.join(OUT, 'uploads'), (name) => name === '.gitkeep');
  }
  await fsp.writeFile(path.join(OUT, '.nojekyll'), '');
}

(async () => {
  if (REFRESH || !fs.existsSync(path.join(CONTENT, 'api', 'site.json'))) {
    console.log('Снимаю контент с локальной базы…');
    await exportContent();
  }
  await buildDist();
  console.log('Готово: dist/');
})().catch((error) => {
  console.error('Сборка не удалась:', error.message);
  process.exit(1);
});
