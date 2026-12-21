/* ==========================================================================
   db.js — база данных SQLite (встроенный модуль node:sqlite).
   Создаёт site.db и один раз заполняет её стартовым содержимым из seed.js.
   ========================================================================== */

'use strict';

const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { buildSeed } = require('./seed');

const ROOT = __dirname;
// DATA_DIR позволяет хранить базу и загрузки на постоянном диске (например, /data на хостинге).
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : ROOT;
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_PATH = path.join(DATA_DIR, 'site.db');

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA busy_timeout = 5000;');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE
  );

  CREATE TABLE IF NOT EXISTS media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    filename TEXT,
    url TEXT NOT NULL UNIQUE,
    project TEXT NOT NULL DEFAULT 'project',
    mime TEXT NOT NULL DEFAULT '',
    size INTEGER NOT NULL DEFAULT 0,
    is_builtin INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS news (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    excerpt TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL DEFAULT '',
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    project TEXT NOT NULL DEFAULT 'project',
    cover TEXT NOT NULL DEFAULT '',
    gallery TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'draft',
    published_at TEXT NOT NULL,
    search_text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_news_public ON news(status, published_at DESC);
  CREATE INDEX IF NOT EXISTS idx_news_project ON news(project, status, published_at DESC);
  CREATE INDEX IF NOT EXISTS idx_news_category ON news(category_id, status, published_at DESC);

  CREATE TABLE IF NOT EXISTS locations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    tag TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'ready',
    description TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS faqs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    contact TEXT NOT NULL,
    body TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at DESC);
`);

const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
  й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
  у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
  э: 'e', ю: 'yu', я: 'ya'
};

function slugify(value) {
  const source = String(value == null ? '' : value).toLowerCase();
  let out = '';
  for (const char of source) out += Object.prototype.hasOwnProperty.call(TRANSLIT, char) ? TRANSLIT[char] : char;
  return out
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70) || 'item';
}

function lower(value) {
  return String(value == null ? '' : value).toLocaleLowerCase('ru-RU');
}

function readJson(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback === undefined ? null : fallback;
  try { return JSON.parse(row.value); } catch (_) { return fallback === undefined ? null : fallback; }
}

function writeJson(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

function uniqueSlug(table, base, excludeId) {
  const allowed = { news: 'news', categories: 'categories' };
  const tableName = allowed[table];
  if (!tableName) throw new Error('uniqueSlug: неизвестная таблица');
  const root = slugify(base);
  const find = tableName === 'news'
    ? db.prepare('SELECT id FROM news WHERE slug = ?')
    : db.prepare('SELECT id FROM categories WHERE slug = ?');
  let candidate = root;
  let counter = 2;
  while (true) {
    const row = find.get(candidate);
    if (!row || (excludeId && row.id === Number(excludeId))) return candidate;
    candidate = `${root.slice(0, 62)}-${counter}`;
    counter += 1;
  }
}

function seedDatabase() {
  const existing = db.prepare('SELECT COUNT(*) AS count FROM settings').get();
  if (existing.count > 0) return false;

  const seed = buildSeed();
  db.exec('BEGIN');
  try {
    writeJson('site', seed.site);
    writeJson('map', seed.map);
    writeJson('bus', seed.bus);

    const insertCategory = db.prepare('INSERT INTO categories (name, slug) VALUES (?, ?)');
    const categoryIds = {};
    for (const category of seed.categories) {
      const result = insertCategory.run(category.name, category.slug);
      categoryIds[category.slug] = Number(result.lastInsertRowid);
    }

    const insertMedia = db.prepare(
      'INSERT INTO media (title, filename, url, project, mime, size, is_builtin, created_at) VALUES (?, NULL, ?, ?, ?, 0, 1, ?)'
    );
    for (const item of seed.media) {
      insertMedia.run(item.title, item.url, item.project, item.mime, seed.createdAt);
    }

    const insertLocation = db.prepare(
      'INSERT INTO locations (name, tag, status, description, image, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const item of seed.locations) {
      insertLocation.run(item.name, item.tag, item.status, item.description, item.image, item.sortOrder, seed.createdAt);
    }

    const insertNews = db.prepare(`
      INSERT INTO news
        (title, slug, excerpt, body, category_id, project, cover, gallery, status, published_at, search_text, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?, ?)
    `);
    for (const item of seed.news) {
      const slug = uniqueSlug('news', item.title);
      insertNews.run(
        item.title, slug, item.excerpt, item.body, categoryIds[item.categorySlug], item.project,
        item.cover, JSON.stringify(item.gallery || []), item.publishedAt,
        lower(`${item.title} ${item.excerpt} ${item.body}`), item.publishedAt, item.publishedAt
      );
    }

    const insertFaq = db.prepare('INSERT INTO faqs (question, answer, sort_order, created_at) VALUES (?, ?, ?, ?)');
    seed.faqs.forEach((item, index) => {
      insertFaq.run(item.question, item.answer, (index + 1) * 10, seed.createdAt);
    });

    db.exec('COMMIT');
    return true;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

module.exports = { db, DB_PATH, DATA_DIR, ROOT, slugify, lower, readJson, writeJson, uniqueSlug, seedDatabase };
