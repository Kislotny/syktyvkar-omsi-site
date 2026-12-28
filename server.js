/* ==========================================================================
   server.js — бэкенд официального сайта проекта «Сыктывкар» для OMSI 2.
   Express + SQLite (node:sqlite) + JWT-авторизация + загрузка изображений.
   Запуск: npm start
   ========================================================================== */

'use strict';

require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');

const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const multer = require('multer');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const { db, DB_PATH, DATA_DIR, ROOT, slugify, lower, readJson, writeJson, uniqueSlug, seedDatabase } = require('./db');

const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const ASSETS_DIR = path.join(ROOT, 'assets');

const PORT = Number(process.env.PORT) || 8080;
const ADMIN_LOGIN = (process.env.ADMIN_LOGIN || '').trim();
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const JWT_SECRET = process.env.JWT_SECRET || '';
const COOKIE_NAME = process.env.COOKIE_NAME || 'syktyvkar_admin';
const TOKEN_TTL = process.env.TOKEN_TTL || '12h';
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';
const TRUST_PROXY = process.env.TRUST_PROXY === 'true';

if (!ADMIN_LOGIN || !ADMIN_PASSWORD || !JWT_SECRET) {
  console.error('\n[ОШИБКА] Заполните .env: ADMIN_LOGIN, ADMIN_PASSWORD и JWT_SECRET.\n');
  process.exit(1);
}
if (JWT_SECRET.length < 32) {
  console.warn('[ВНИМАНИЕ] JWT_SECRET короче 32 символов. Используйте длинную случайную строку.');
}

const PROJECTS = ['map', 'bus', 'project'];
const STATUSES = ['ready', 'wip', 'planned'];
const FEATURE_STATUSES = ['done', 'wip', 'planned'];
const IMAGE_MIMES = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['image/avif', 'avif']
]);

/* --------------------------------------------------------------------------
   ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
   -------------------------------------------------------------------------- */
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  error.expose = true;
  return error;
}

const wrap = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function text(value, label, options) {
  const opts = options || {};
  if (value === undefined || value === null) value = '';
  if (typeof value !== 'string') throw httpError(400, `Поле «${label}» должно быть текстом.`);
  const clean = value.replace(/\u0000/g, '').trim();
  const min = opts.min || 0;
  const max = opts.max || 1000;
  if (clean.length < min) throw httpError(400, `Поле «${label}» не может быть короче ${min} символов.`);
  if (clean.length > max) throw httpError(400, `Поле «${label}» слишком длинное (максимум ${max} символов).`);
  return clean;
}

function oneOf(value, allowed, label) {
  if (!allowed.includes(value)) throw httpError(400, `Поле «${label}» содержит недопустимое значение.`);
  return value;
}

function integer(value, label, min, max) {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw httpError(400, `Поле «${label}» должно быть целым числом от ${min} до ${max}.`);
  }
  return number;
}

function isoDate(value, label) {
  if (value === undefined || value === null || value === '') return new Date().toISOString();
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw httpError(400, `Поле «${label}» содержит некорректную дату.`);
  return date.toISOString();
}

function optionalHttpUrl(value, label) {
  const raw = text(value, label, { max: 500 });
  if (!raw) return '';
  let parsed;
  try { parsed = new URL(raw); } catch (_) { throw httpError(400, `Поле «${label}» должно быть ссылкой.`); }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw httpError(400, `Поле «${label}» должно начинаться с http:// или https://.`);
  }
  return parsed.href;
}

function optionalEmail(value, label) {
  const raw = text(value, label, { max: 120 });
  if (!raw) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw)) throw httpError(400, `Поле «${label}» должно быть e-mail адресом.`);
  return raw;
}

function mediaUrl(value, label) {
  const raw = text(value, label, { max: 500 });
  if (!raw) return '';
  const row = db.prepare('SELECT url FROM media WHERE url = ?').get(raw);
  if (!row) throw httpError(400, `Изображение для поля «${label}» не найдено в медиатеке.`);
  return row.url;
}

function parseJsonArray(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) {
    return [];
  }
}

function stringList(value, label, maxItems, maxLength) {
  if (!Array.isArray(value)) throw httpError(400, `Поле «${label}» должно быть списком.`);
  if (value.length > maxItems) throw httpError(400, `Список «${label}» слишком длинный (максимум ${maxItems} пунктов).`);
  return value
    .map((item) => text(item, label, { max: maxLength }))
    .filter(Boolean);
}

/* --------------------------------------------------------------------------
   ПРИЛОЖЕНИЕ И БЕЗОПАСНОСТЬ
   -------------------------------------------------------------------------- */
const app = express();
app.set('trust proxy', TRUST_PROXY ? 1 : false);
app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      scriptSrcAttr: ["'none'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
      upgradeInsecureRequests: null
    }
  },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
}));

app.use(express.json({ limit: '512kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(cookieParser());

app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Слишком много попыток входа. Попробуйте через 15 минут.' }
});

const contactLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Слишком много сообщений подряд. Попробуйте немного позже.' }
});

function sameOrigin(req, res, next) {
  const origin = req.get('origin');
  if (!origin) return next();
  try {
    if (new URL(origin).host !== req.get('host')) {
      return res.status(403).json({ error: 'Запрос с чужого источника отклонён.' });
    }
  } catch (_) {
    return res.status(403).json({ error: 'Некорректный источник запроса.' });
  }
  return next();
}

function safeEqual(a, b) {
  const left = crypto.createHash('sha256').update(String(a)).digest();
  const right = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(left, right) && String(a) === String(b);
}

function ttlMilliseconds(value) {
  const match = /^(\d+)\s*([smhd])$/.exec(String(value).trim());
  if (!match) return 12 * 60 * 60 * 1000;
  const unit = { s: 1000, m: 60000, h: 3600000, d: 86400000 }[match[2]];
  return Number(match[1]) * unit;
}

function cookieOptions() {
  return { httpOnly: true, sameSite: 'strict', secure: COOKIE_SECURE, path: '/' };
}

function issueToken() {
  return jwt.sign({ role: 'admin', login: ADMIN_LOGIN }, JWT_SECRET, {
    expiresIn: TOKEN_TTL,
    issuer: 'syktyvkar-admin'
  });
}

function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : null;
  const token = req.cookies[COOKIE_NAME] || bearer;
  if (!token) return res.status(401).json({ error: 'Требуется авторизация.' });
  try {
    req.admin = jwt.verify(token, JWT_SECRET, { issuer: 'syktyvkar-admin' });
    return next();
  } catch (_) {
    res.clearCookie(COOKIE_NAME, cookieOptions());
    return res.status(401).json({ error: 'Сессия истекла. Войдите заново.' });
  }
}

/* --------------------------------------------------------------------------
   ДАННЫЕ: ЧТЕНИЕ, СТАТИСТИКА, ВАЛИДАЦИЯ
   -------------------------------------------------------------------------- */
function getCategories() {
  return db.prepare('SELECT id, name, slug FROM categories ORDER BY id').all().map((row) => ({ ...row }));
}

function getFaqs() {
  return db.prepare('SELECT id, question, answer FROM faqs ORDER BY sort_order, id').all().map((row) => ({ ...row }));
}

function getLocations() {
  return db.prepare('SELECT id, name, tag, status, description, image, sort_order, created_at FROM locations ORDER BY sort_order, id')
    .all()
    .map((row) => ({
      id: row.id,
      name: row.name,
      tag: row.tag,
      status: row.status,
      description: row.description,
      image: row.image,
      sortOrder: row.sort_order
    }));
}

function getPublicMedia(project) {
  return db.prepare('SELECT id, title, url, project, is_builtin, created_at FROM media WHERE project = ? ORDER BY created_at ASC, id ASC')
    .all(project)
    .map((row) => ({
      id: row.id,
      title: row.title,
      url: row.url,
      project: row.project,
      builtin: Boolean(row.is_builtin)
    }));
}

function getAdminMedia() {
  return db.prepare('SELECT id, title, url, project, size, is_builtin, created_at FROM media ORDER BY created_at DESC, id DESC')
    .all()
    .map((row) => ({
      id: row.id,
      title: row.title,
      url: row.url,
      project: row.project,
      size: row.size,
      builtin: Boolean(row.is_builtin),
      createdAt: row.created_at
    }));
}

const NEWS_SELECT = `
  SELECT n.id, n.title, n.slug, n.excerpt, n.body, n.category_id, n.project, n.cover, n.gallery,
         n.status, n.published_at, n.created_at, n.updated_at,
         c.name AS category_name, c.slug AS category_slug
  FROM news n JOIN categories c ON c.id = n.category_id
`;

function newsCard(row) {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    project: row.project,
    cover: row.cover,
    category: { id: row.category_id, name: row.category_name, slug: row.category_slug },
    publishedAt: row.published_at
  };
}

function adminNews(row) {
  const gallery = parseJsonArray(row.gallery);
  const effective = row.status === 'draft' ? 'draft' : (row.published_at > new Date().toISOString() ? 'scheduled' : 'published');
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    body: row.body,
    categoryId: row.category_id,
    category: { id: row.category_id, name: row.category_name, slug: row.category_slug },
    project: row.project,
    cover: row.cover,
    gallery,
    status: row.status,
    effectiveStatus: effective,
    publishedAt: row.published_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

function queryPublicNews(options) {
  const opts = options || {};
  const now = new Date().toISOString();
  const where = ["n.status = 'published'", 'n.published_at <= ?'];
  const params = [now];
  if (opts.project) { where.push('n.project = ?'); params.push(opts.project); }
  if (opts.category) { where.push('c.slug = ?'); params.push(opts.category); }
  if (opts.q) {
    where.push("n.search_text LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(lower(opts.q))}%`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = db.prepare(`SELECT COUNT(*) AS count FROM news n JOIN categories c ON c.id = n.category_id ${whereSql}`).get(...params).count;
  const page = opts.page || 1;
  const limit = opts.limit || 9;
  const offset = (page - 1) * limit;
  const rows = db.prepare(`${NEWS_SELECT} ${whereSql} ORDER BY n.published_at DESC, n.id DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);
  return {
    items: rows.map(newsCard),
    total,
    page,
    pages: Math.ceil(total / limit),
    limit
  };
}

function getPublicStats() {
  const now = new Date().toISOString();
  const bus = readJson('bus', {});
  return {
    news: db.prepare("SELECT COUNT(*) AS count FROM news WHERE status = 'published' AND published_at <= ?").get(now).count,
    updates: db.prepare(`
      SELECT COUNT(*) AS count FROM news n JOIN categories c ON c.id = n.category_id
      WHERE n.status = 'published' AND n.published_at <= ? AND c.slug = 'updates'
    `).get(now).count,
    locationsReady: db.prepare("SELECT COUNT(*) AS count FROM locations WHERE status = 'ready'").get().count,
    locationsWip: db.prepare("SELECT COUNT(*) AS count FROM locations WHERE status = 'wip'").get().count,
    locationsPlanned: db.prepare("SELECT COUNT(*) AS count FROM locations WHERE status = 'planned'").get().count,
    locationsTotal: db.prepare('SELECT COUNT(*) AS count FROM locations').get().count,
    busReady: Number(bus.progress) || 0
  };
}

function normalizeSite(input) {
  if (!isObject(input)) throw httpError(400, 'Некорректные данные раздела «Сайт».');
  const hero = isObject(input.hero) ? input.hero : {};
  const about = isObject(input.about) ? input.about : {};
  const contacts = isObject(input.contacts) ? input.contacts : {};
  const socials = isObject(input.socials) ? input.socials : {};
  return {
    brandTitle: text(input.brandTitle, 'Название проекта', { min: 1, max: 50 }),
    brandSub: text(input.brandSub, 'Подпись под названием', { max: 80 }),
    hero: {
      eyebrow: text(hero.eyebrow, 'Надзаголовок', { max: 120 }),
      title: text(hero.title, 'Заголовок первого экрана', { min: 1, max: 50 }),
      accent: text(hero.accent, 'Акцентная строка', { max: 60 }),
      subtitle: text(hero.subtitle, 'Подзаголовок', { max: 160 }),
      description: text(hero.description, 'Описание на первом экране', { max: 900 }),
      image: mediaUrl(hero.image, 'Фон первого экрана'),
      primaryLabel: text(hero.primaryLabel, 'Кнопка «Карта»', { min: 1, max: 40 }),
      secondaryLabel: text(hero.secondaryLabel, 'Кнопка «Автобус»', { min: 1, max: 50 })
    },
    about: {
      title: text(about.title, 'Заголовок «О проекте»', { min: 1, max: 120 }),
      text: text(about.text, 'Текст «О проекте»', { max: 2000 })
    },
    contacts: {
      email: optionalEmail(contacts.email, 'E-mail для связи'),
      note: text(contacts.note, 'Примечание в контактах', { max: 500 })
    },
    socials: {
      vk: optionalHttpUrl(socials.vk, 'Ссылка ВКонтакте'),
      telegram: optionalHttpUrl(socials.telegram, 'Ссылка Telegram')
    },
    disclaimer: text(input.disclaimer, 'Дисклеймер', { max: 700 })
  };
}

function normalizeMap(input) {
  if (!isObject(input)) throw httpError(400, 'Некорректные данные раздела «Карта».');
  return {
    title: text(input.title, 'Название карты', { min: 1, max: 100 }),
    tagline: text(input.tagline, 'Подзаголовок карты', { max: 180 }),
    description: text(input.description, 'Описание карты', { max: 2500 }),
    version: text(input.version, 'Версия карты', { max: 30 }),
    status: text(input.status, 'Статус карты', { max: 80 }),
    progress: integer(input.progress, 'Готовность карты', 0, 100),
    downloadUrl: optionalHttpUrl(input.downloadUrl, 'Ссылка на скачивание карты'),
    downloadNote: text(input.downloadNote, 'Примечание к скачиванию карты', { max: 400 }),
    plans: stringList(input.plans, 'Планы по карте', 20, 180)
  };
}

function normalizeBus(input) {
  if (!isObject(input)) throw httpError(400, 'Некорректные данные раздела «Автобус».');
  if (!Array.isArray(input.specs)) throw httpError(400, 'Характеристики автобуса должны быть списком.');
  if (!Array.isArray(input.features)) throw httpError(400, 'Функции автобуса должны быть списком.');
  if (input.specs.length > 20) throw httpError(400, 'Слишком много характеристик (максимум 20).');
  if (input.features.length > 30) throw httpError(400, 'Слишком много функций (максимум 30).');
  return {
    name: text(input.name, 'Название автобуса', { min: 1, max: 80 }),
    tagline: text(input.tagline, 'Подзаголовок автобуса', { max: 180 }),
    description: text(input.description, 'Описание автобуса', { max: 3000 }),
    version: text(input.version, 'Версия автобуса', { max: 30 }),
    status: text(input.status, 'Статус автобуса', { max: 80 }),
    progress: integer(input.progress, 'Готовность автобуса', 0, 100),
    process: text(input.process, 'Описание процесса разработки', { max: 2000 }),
    downloadUrl: optionalHttpUrl(input.downloadUrl, 'Ссылка на скачивание автобуса'),
    downloadNote: text(input.downloadNote, 'Примечание к скачиванию автобуса', { max: 400 }),
    specs: input.specs.map((item) => {
      if (!isObject(item)) throw httpError(400, 'Некорректная характеристика автобуса.');
      return {
        label: text(item.label, 'Название характеристики', { min: 1, max: 60 }),
        value: text(item.value, 'Значение характеристики', { min: 1, max: 140 })
      };
    }),
    features: input.features.map((item) => {
      if (!isObject(item)) throw httpError(400, 'Некорректная функция автобуса.');
      return {
        title: text(item.title, 'Название функции', { min: 1, max: 120 }),
        status: oneOf(item.status, FEATURE_STATUSES, 'Статус функции'),
        note: text(item.note, 'Комментарий к функции', { max: 300 })
      };
    })
  };
}

function normalizeNews(body) {
  if (!isObject(body)) throw httpError(400, 'Некорректные данные публикации.');
  const title = text(body.title, 'Заголовок', { min: 3, max: 160 });
  const excerpt = text(body.excerpt, 'Краткое описание', { max: 420 });
  const content = text(body.body, 'Текст публикации', { max: 20000 });
  const categoryId = integer(body.categoryId, 'Категория', 1, Number.MAX_SAFE_INTEGER);
  const category = db.prepare('SELECT id FROM categories WHERE id = ?').get(categoryId);
  if (!category) throw httpError(400, 'Выбранная категория не найдена.');
  const project = oneOf(body.project, PROJECTS, 'Проект');
  const cover = mediaUrl(body.cover, 'Обложка');
  if (!Array.isArray(body.gallery)) throw httpError(400, 'Галерея должна быть списком изображений.');
  if (body.gallery.length > 16) throw httpError(400, 'В галерее может быть не больше 16 изображений.');
  const gallery = [...new Set(body.gallery.map((item) => mediaUrl(item, 'Галерея')))];
  const status = oneOf(body.status, ['draft', 'published'], 'Статус');
  const publishedAt = isoDate(body.publishedAt, 'Дата и время публикации');
  return { title, excerpt, body: content, categoryId, project, cover, gallery, status, publishedAt };
}

function normalizeLocation(body) {
  if (!isObject(body)) throw httpError(400, 'Некорректные данные локации.');
  return {
    name: text(body.name, 'Название локации', { min: 2, max: 120 }),
    tag: text(body.tag, 'Метка локации', { max: 50 }),
    status: oneOf(body.status, STATUSES, 'Статус локации'),
    description: text(body.description, 'Описание локации', { max: 1200 }),
    image: mediaUrl(body.image, 'Изображение локации'),
    sortOrder: integer(body.sortOrder === undefined || body.sortOrder === '' ? 0 : body.sortOrder, 'Порядок', 0, 99999)
  };
}

function categoryNameTaken(name, excludeId) {
  const target = lower(name);
  return db.prepare('SELECT id, name FROM categories').all()
    .some((row) => row.id !== Number(excludeId || 0) && lower(row.name) === target);
}

function mediaUsage(url) {
  const usedIn = [];
  const needle = String(url || '').replace(/^\//, '');
  const like = `%${escapeLike(needle)}%`;
  const newsRow = db.prepare('SELECT COUNT(*) AS count FROM news WHERE cover = ? OR gallery LIKE ? OR body LIKE ?').get(url, like, like);
  if (newsRow.count > 0) usedIn.push('публикациях');
  const locationRow = db.prepare('SELECT COUNT(*) AS count FROM locations WHERE image = ? OR description LIKE ?').get(url, like);
  if (locationRow.count > 0) usedIn.push('локациях');
  const faqRow = db.prepare('SELECT COUNT(*) AS count FROM faqs WHERE answer LIKE ?').get(like);
  if (faqRow.count > 0) usedIn.push('FAQ');
  const settingsRows = db.prepare('SELECT key, value FROM settings').all();
  if (settingsRows.some((row) => row.value.includes(JSON.stringify(url)) || row.value.includes(needle))) usedIn.push('настройках сайта');
  return usedIn;
}

/* --------------------------------------------------------------------------
   ЗАГРУЗКА ИЗОБРАЖЕНИЙ
   -------------------------------------------------------------------------- */
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, _file, cb) => cb(null, `.pending-${crypto.randomUUID()}`)
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 12 },
  fileFilter: (_req, file, cb) => {
    if (!IMAGE_MIMES.has(file.mimetype)) {
      const error = new Error('Недопустимый тип файла. Загружайте JPG, PNG, WebP, GIF или AVIF.');
      error.status = 400;
      error.expose = true;
      return cb(error);
    }
    return cb(null, true);
  }
});

async function removeFiles(files) {
  await Promise.all((files || []).map((file) => fsp.unlink(file.path || file).catch(() => {})));
}

function uploadMiddleware(req, res, next) {
  upload.array('files', 12)(req, res, (error) => {
    if (error) {
      removeFiles(req.files).finally(() => next(error));
      return;
    }
    next();
  });
}

function sniffImage(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return 'jpg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))) return 'png';
  const head6 = buffer.subarray(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'gif';
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (['avif', 'avis', 'mif1', 'msf1'].includes(brand)) return 'avif';
  }
  return null;
}

function fixOriginalName(name) {
  const source = String(name || 'image');
  if (/[^\u0000-\u00ff]/.test(source)) return source;
  try {
    const decoded = Buffer.from(source, 'latin1').toString('utf8');
    return decoded.includes('\uFFFD') ? source : decoded;
  } catch (_) {
    return source;
  }
}

function titleFromFilename(originalName) {
  const source = fixOriginalName(originalName);
  const base = path.basename(source, path.extname(source))
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/[_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 90);
  return base || 'Изображение';
}

/* --------------------------------------------------------------------------
   ПУБЛИЧНОЕ API
   -------------------------------------------------------------------------- */
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'syktyvkar-omsi', time: new Date().toISOString() });
});

app.get('/api/site', (_req, res) => {
  res.json({
    site: readJson('site', {}),
    map: readJson('map', {}),
    bus: readJson('bus', {}),
    categories: getCategories(),
    faqs: getFaqs(),
    stats: getPublicStats(),
    latestNews: queryPublicNews({ limit: 3 }).items
  });
});

app.get('/api/news', (req, res) => {
  const project = req.query.project ? oneOf(String(req.query.project), PROJECTS, 'Проект') : '';
  const category = req.query.category ? text(String(req.query.category), 'Категория', { max: 80 }) : '';
  const q = req.query.q ? text(String(req.query.q), 'Поисковый запрос', { max: 100 }) : '';
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(24, Math.max(1, Number.parseInt(req.query.limit, 10) || 9));
  res.json(queryPublicNews({ project, category, q, page, limit }));
});

app.get('/api/news/:slug', (req, res) => {
  const slug = String(req.params.slug || '');
  const now = new Date().toISOString();
  const row = db.prepare(`${NEWS_SELECT} WHERE n.slug = ? AND n.status = 'published' AND n.published_at <= ?`).get(slug, now);
  if (!row) throw httpError(404, 'Публикация не найдена или ещё не опубликована.');
  const item = {
    ...newsCard(row),
    body: row.body,
    gallery: parseJsonArray(row.gallery),
    updatedAt: row.updated_at
  };
  const related = db.prepare(`
    ${NEWS_SELECT}
    WHERE n.status = 'published' AND n.published_at <= ? AND n.id != ?
      AND (n.project = ? OR n.category_id = ?)
    ORDER BY (n.category_id = ?) DESC, n.published_at DESC
    LIMIT 3
  `).all(now, row.id, row.project, row.category_id, row.category_id).map(newsCard);
  res.json({ item, related });
});

app.get('/api/locations', (_req, res) => {
  res.json({ items: getLocations() });
});

app.get('/api/media', (req, res) => {
  const project = oneOf(String(req.query.project || 'project'), PROJECTS, 'Проект');
  res.json({ items: getPublicMedia(project) });
});

app.post('/api/contact', contactLimiter, sameOrigin, wrap(async (req, res) => {
  const body = isObject(req.body) ? req.body : {};
  if (typeof body.website === 'string' && body.website.trim()) {
    return res.status(201).json({ ok: true });
  }
  const name = text(body.name, 'Имя', { min: 2, max: 80 });
  const contact = text(body.contact, 'Контакт для связи', { min: 3, max: 160 });
  const message = text(body.message, 'Сообщение', { min: 10, max: 4000 });
  db.prepare('INSERT INTO messages (name, contact, body, created_at) VALUES (?, ?, ?, ?)')
    .run(name, contact, message, new Date().toISOString());
  return res.status(201).json({ ok: true });
}));

/* --------------------------------------------------------------------------
   АВТОРИЗАЦИЯ
   -------------------------------------------------------------------------- */
app.post('/api/auth/login', loginLimiter, sameOrigin, (req, res) => {
  const body = isObject(req.body) ? req.body : {};
  const loginOk = safeEqual(String(body.login || '').trim(), ADMIN_LOGIN);
  const passwordOk = safeEqual(String(body.password || ''), ADMIN_PASSWORD);
  if (!loginOk || !passwordOk) {
    return res.status(401).json({ error: 'Неверный логин или пароль.' });
  }
  const token = issueToken();
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: ttlMilliseconds(TOKEN_TTL) });
  return res.json({ ok: true, login: ADMIN_LOGIN });
});

app.post('/api/auth/logout', sameOrigin, (_req, res) => {
  res.clearCookie(COOKIE_NAME, cookieOptions());
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ ok: true, login: req.admin.login });
});

/* --------------------------------------------------------------------------
   АДМИН-ПАНЕЛЬ: ОБЗОР
   -------------------------------------------------------------------------- */
app.get('/api/admin/overview', requireAuth, (_req, res) => {
  const now = new Date().toISOString();
  const count = (sql, ...params) => db.prepare(sql).get(...params).count;
  const stats = {
    newsTotal: count('SELECT COUNT(*) AS count FROM news'),
    published: count("SELECT COUNT(*) AS count FROM news WHERE status = 'published' AND published_at <= ?", now),
    scheduled: count("SELECT COUNT(*) AS count FROM news WHERE status = 'published' AND published_at > ?", now),
    drafts: count("SELECT COUNT(*) AS count FROM news WHERE status = 'draft'"),
    updates: count(`
      SELECT COUNT(*) AS count FROM news n JOIN categories c ON c.id = n.category_id
      WHERE n.status = 'published' AND n.published_at <= ? AND c.slug = 'updates'
    `, now),
    locations: count('SELECT COUNT(*) AS count FROM locations'),
    media: count('SELECT COUNT(*) AS count FROM media'),
    faqs: count('SELECT COUNT(*) AS count FROM faqs'),
    messages: count('SELECT COUNT(*) AS count FROM messages'),
    unreadMessages: count('SELECT COUNT(*) AS count FROM messages WHERE is_read = 0')
  };
  const recentNews = db.prepare(`${NEWS_SELECT} ORDER BY n.updated_at DESC, n.id DESC LIMIT 5`).all().map(adminNews);
  const recentMessages = db.prepare('SELECT id, name, contact, body, is_read, created_at FROM messages ORDER BY created_at DESC LIMIT 3')
    .all()
    .map((row) => ({ id: row.id, name: row.name, contact: row.contact, body: row.body, isRead: Boolean(row.is_read), createdAt: row.created_at }));
  res.json({ stats, recentNews, recentMessages });
});

/* --------------------------------------------------------------------------
   АДМИН-ПАНЕЛЬ: НОВОСТИ
   -------------------------------------------------------------------------- */
app.get('/api/admin/news', requireAuth, (req, res) => {
  const now = new Date().toISOString();
  const where = [];
  const params = [];
  if (req.query.project) { where.push('n.project = ?'); params.push(oneOf(String(req.query.project), PROJECTS, 'Проект')); }
  if (req.query.status) {
    const status = oneOf(String(req.query.status), ['draft', 'published', 'scheduled'], 'Статус');
    if (status === 'draft') where.push("n.status = 'draft'");
    if (status === 'published') { where.push("n.status = 'published'"); where.push('n.published_at <= ?'); params.push(now); }
    if (status === 'scheduled') { where.push("n.status = 'published'"); where.push('n.published_at > ?'); params.push(now); }
  }
  if (req.query.q) {
    where.push("n.search_text LIKE ? ESCAPE '\\'");
    params.push(`%${escapeLike(lower(text(String(req.query.q), 'Поиск', { max: 100 })))}%`);
  }
  const sql = `${NEWS_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY n.published_at DESC, n.id DESC LIMIT 300`;
  res.json({ items: db.prepare(sql).all(...params).map(adminNews) });
});

app.get('/api/admin/news/:id', requireAuth, (req, res) => {
  const row = db.prepare(`${NEWS_SELECT} WHERE n.id = ?`).get(Number(req.params.id));
  if (!row) throw httpError(404, 'Публикация не найдена.');
  res.json({ item: adminNews(row) });
});

app.post('/api/admin/news', sameOrigin, requireAuth, wrap(async (req, res) => {
  const data = normalizeNews(req.body);
  const now = new Date().toISOString();
  const slug = uniqueSlug('news', data.title);
  const search = lower(`${data.title} ${data.excerpt} ${data.body}`);
  const result = db.prepare(`
    INSERT INTO news
      (title, slug, excerpt, body, category_id, project, cover, gallery, status, published_at, search_text, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    data.title, slug, data.excerpt, data.body, data.categoryId, data.project, data.cover,
    JSON.stringify(data.gallery), data.status, data.publishedAt, search, now, now
  );
  const row = db.prepare(`${NEWS_SELECT} WHERE n.id = ?`).get(Number(result.lastInsertRowid));
  res.status(201).json({ item: adminNews(row) });
}));

app.put('/api/admin/news/:id', sameOrigin, requireAuth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM news WHERE id = ?').get(id);
  if (!existing) throw httpError(404, 'Публикация не найдена.');
  const data = normalizeNews(req.body);
  const search = lower(`${data.title} ${data.excerpt} ${data.body}`);
  db.prepare(`
    UPDATE news SET
      title = ?, excerpt = ?, body = ?, category_id = ?, project = ?, cover = ?, gallery = ?,
      status = ?, published_at = ?, search_text = ?, updated_at = ?
    WHERE id = ?
  `).run(
    data.title, data.excerpt, data.body, data.categoryId, data.project, data.cover,
    JSON.stringify(data.gallery), data.status, data.publishedAt, search, new Date().toISOString(), id
  );
  const row = db.prepare(`${NEWS_SELECT} WHERE n.id = ?`).get(id);
  res.json({ item: adminNews(row) });
}));

app.delete('/api/admin/news/:id', sameOrigin, requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const result = db.prepare('DELETE FROM news WHERE id = ?').run(id);
  if (result.changes === 0) throw httpError(404, 'Публикация не найдена.');
  res.json({ ok: true });
});

/* --------------------------------------------------------------------------
   АДМИН-ПАНЕЛЬ: КАТЕГОРИИ
   -------------------------------------------------------------------------- */
app.get('/api/admin/categories', requireAuth, (_req, res) => {
  const rows = db.prepare(`
    SELECT c.id, c.name, c.slug, COUNT(n.id) AS usage_count
    FROM categories c LEFT JOIN news n ON n.category_id = c.id
    GROUP BY c.id ORDER BY c.id
  `).all();
  res.json({ items: rows.map((row) => ({ id: row.id, name: row.name, slug: row.slug, usageCount: row.usage_count })) });
});

app.post('/api/admin/categories', sameOrigin, requireAuth, (req, res) => {
  const body = isObject(req.body) ? req.body : {};
  const name = text(body.name, 'Название категории', { min: 2, max: 40 });
  if (categoryNameTaken(name)) throw httpError(409, 'Категория с таким названием уже существует.');
  const slug = uniqueSlug('categories', name);
  const result = db.prepare('INSERT INTO categories (name, slug) VALUES (?, ?)').run(name, slug);
  res.status(201).json({ item: { id: Number(result.lastInsertRowid), name, slug, usageCount: 0 } });
});

app.put('/api/admin/categories/:id', sameOrigin, requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, slug FROM categories WHERE id = ?').get(id);
  if (!existing) throw httpError(404, 'Категория не найдена.');
  const body = isObject(req.body) ? req.body : {};
  const name = text(body.name, 'Название категории', { min: 2, max: 40 });
  if (categoryNameTaken(name, id)) throw httpError(409, 'Категория с таким названием уже существует.');
  db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, id);
  const usage = db.prepare('SELECT COUNT(*) AS count FROM news WHERE category_id = ?').get(id).count;
  res.json({ item: { id, name, slug: existing.slug, usageCount: usage } });
});

app.delete('/api/admin/categories/:id', sameOrigin, requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM categories WHERE id = ?').get(id);
  if (!existing) throw httpError(404, 'Категория не найдена.');
  const used = db.prepare('SELECT COUNT(*) AS count FROM news WHERE category_id = ?').get(id).count;
  if (used > 0) throw httpError(409, `Категория используется в ${used} публикациях. Сначала перенесите их в другую категорию.`);
  const total = db.prepare('SELECT COUNT(*) AS count FROM categories').get().count;
  if (total <= 1) throw httpError(409, 'В системе должна остаться хотя бы одна категория.');
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.json({ ok: true });
});

/* --------------------------------------------------------------------------
   АДМИН-ПАНЕЛЬ: МЕДИАТЕКА
   -------------------------------------------------------------------------- */
app.get('/api/admin/media', requireAuth, (_req, res) => {
  res.json({ items: getAdminMedia() });
});

app.post('/api/admin/media', sameOrigin, requireAuth, uploadMiddleware, wrap(async (req, res) => {
  const project = oneOf(String(req.body.project || 'project'), PROJECTS, 'Раздел');
  const files = req.files || [];
  if (!files.length) throw httpError(400, 'Файлы не выбраны.');

  const items = [];
  let skipped = 0;
  const insert = db.prepare(
    'INSERT INTO media (title, filename, url, project, mime, size, is_builtin, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)'
  );

  try {
    for (const file of files) {
      const handle = await fsp.open(file.path, 'r');
      const buffer = Buffer.alloc(32);
      let bytesRead = 0;
      try { bytesRead = (await handle.read(buffer, 0, 32, 0)).bytesRead; } finally { await handle.close(); }
      const kind = sniffImage(buffer.subarray(0, bytesRead));
      if (!kind) {
        await fsp.unlink(file.path).catch(() => {});
        skipped += 1;
        continue;
      }
      const filename = `${crypto.randomUUID()}.${kind}`;
      const finalPath = path.join(UPLOADS_DIR, filename);
      await fsp.rename(file.path, finalPath);
      const mime = kind === 'jpg' ? 'image/jpeg' : `image/${kind}`;
      const title = titleFromFilename(file.originalname);
      const url = `/uploads/${filename}`;
      const result = insert.run(title, filename, url, project, mime, file.size, new Date().toISOString());
      items.push({ id: Number(result.lastInsertRowid), title, url, project, size: file.size, builtin: false });
    }
    if (!items.length) throw httpError(400, 'Среди файлов нет изображений поддерживаемого формата.');
    res.status(201).json({ items, skipped });
  } catch (error) {
    await removeFiles(files);
    throw error;
  }
}));

app.patch('/api/admin/media/:id', sameOrigin, requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM media WHERE id = ?').get(id);
  if (!existing) throw httpError(404, 'Изображение не найдено.');
  const body = isObject(req.body) ? req.body : {};
  const title = text(body.title, 'Название изображения', { min: 1, max: 100 });
  const project = oneOf(body.project, PROJECTS, 'Раздел');
  db.prepare('UPDATE media SET title = ?, project = ? WHERE id = ?').run(title, project, id);
  const full = getAdminMedia().find((item) => item.id === id);
  res.json({ item: full });
});

app.delete('/api/admin/media/:id', sameOrigin, requireAuth, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const row = db.prepare('SELECT id, filename, url, is_builtin FROM media WHERE id = ?').get(id);
  if (!row) throw httpError(404, 'Изображение не найдено.');
  if (row.is_builtin) throw httpError(403, 'Встроенную иллюстрацию удалить нельзя.');
  const usedIn = mediaUsage(row.url);
  if (usedIn.length) {
    throw httpError(409, `Изображение используется: ${usedIn.join(', ')}. Сначала замените его в этих разделах.`);
  }
  db.prepare('DELETE FROM media WHERE id = ?').run(id);
  if (row.filename) {
    await fsp.unlink(path.join(UPLOADS_DIR, path.basename(row.filename))).catch(() => {});
  }
  res.json({ ok: true });
}));

/* --------------------------------------------------------------------------
   АДМИН-ПАНЕЛЬ: ЛОКАЦИИ
   -------------------------------------------------------------------------- */
app.get('/api/admin/locations', requireAuth, (_req, res) => {
  res.json({ items: getLocations() });
});

app.post('/api/admin/locations', sameOrigin, requireAuth, (req, res) => {
  const data = normalizeLocation(req.body);
  const result = db.prepare(
    'INSERT INTO locations (name, tag, status, description, image, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(data.name, data.tag, data.status, data.description, data.image, data.sortOrder, new Date().toISOString());
  const item = getLocations().find((loc) => loc.id === Number(result.lastInsertRowid));
  res.status(201).json({ item });
});

app.put('/api/admin/locations/:id', sameOrigin, requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM locations WHERE id = ?').get(id);
  if (!existing) throw httpError(404, 'Локация не найдена.');
  const data = normalizeLocation(req.body);
  db.prepare('UPDATE locations SET name = ?, tag = ?, status = ?, description = ?, image = ?, sort_order = ? WHERE id = ?')
    .run(data.name, data.tag, data.status, data.description, data.image, data.sortOrder, id);
  res.json({ item: getLocations().find((loc) => loc.id === id) });
});

app.delete('/api/admin/locations/:id', sameOrigin, requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const result = db.prepare('DELETE FROM locations WHERE id = ?').run(id);
  if (result.changes === 0) throw httpError(404, 'Локация не найдена.');
  res.json({ ok: true });
});

/* --------------------------------------------------------------------------
   АДМИН-ПАНЕЛЬ: НАСТРОЙКИ РАЗДЕЛОВ
   -------------------------------------------------------------------------- */
app.get('/api/admin/settings', requireAuth, (_req, res) => {
  res.json({ site: readJson('site', {}), map: readJson('map', {}), bus: readJson('bus', {}) });
});

app.put('/api/admin/settings/:section', sameOrigin, requireAuth, (req, res) => {
  const section = req.params.section;
  const normalizers = { site: normalizeSite, map: normalizeMap, bus: normalizeBus };
  if (!normalizers[section]) throw httpError(404, 'Неизвестный раздел настроек.');
  const normalized = normalizers[section](req.body);
  writeJson(section, normalized);
  res.json({ [section]: normalized });
});

/* --------------------------------------------------------------------------
   АДМИН-ПАНЕЛЬ: FAQ
   -------------------------------------------------------------------------- */
app.get('/api/admin/faqs', requireAuth, (_req, res) => {
  res.json({ items: getFaqs() });
});

app.post('/api/admin/faqs', sameOrigin, requireAuth, (req, res) => {
  const body = isObject(req.body) ? req.body : {};
  const question = text(body.question, 'Вопрос', { min: 5, max: 200 });
  const answer = text(body.answer, 'Ответ', { min: 10, max: 3000 });
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS value FROM faqs').get().value;
  const sortOrder = body.sortOrder === undefined || body.sortOrder === '' ? Number(maxOrder) + 10 : integer(body.sortOrder, 'Порядок', 0, 99999);
  const result = db.prepare('INSERT INTO faqs (question, answer, sort_order, created_at) VALUES (?, ?, ?, ?)')
    .run(question, answer, sortOrder, new Date().toISOString());
  res.status(201).json({ item: { id: Number(result.lastInsertRowid), question, answer } });
});

app.put('/api/admin/faqs/:id', sameOrigin, requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id, sort_order FROM faqs WHERE id = ?').get(id);
  if (!existing) throw httpError(404, 'Вопрос не найден.');
  const body = isObject(req.body) ? req.body : {};
  const question = text(body.question, 'Вопрос', { min: 5, max: 200 });
  const answer = text(body.answer, 'Ответ', { min: 10, max: 3000 });
  const sortOrder = body.sortOrder === undefined || body.sortOrder === '' ? existing.sort_order : integer(body.sortOrder, 'Порядок', 0, 99999);
  db.prepare('UPDATE faqs SET question = ?, answer = ?, sort_order = ? WHERE id = ?').run(question, answer, sortOrder, id);
  res.json({ item: { id, question, answer } });
});

app.delete('/api/admin/faqs/:id', sameOrigin, requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const result = db.prepare('DELETE FROM faqs WHERE id = ?').run(id);
  if (result.changes === 0) throw httpError(404, 'Вопрос не найден.');
  res.json({ ok: true });
});

/* --------------------------------------------------------------------------
   АДМИН-ПАНЕЛЬ: СООБЩЕНИЯ
   -------------------------------------------------------------------------- */
app.get('/api/admin/messages', requireAuth, (_req, res) => {
  const rows = db.prepare('SELECT id, name, contact, body, is_read, created_at FROM messages ORDER BY created_at DESC, id DESC LIMIT 300').all();
  res.json({
    items: rows.map((row) => ({
      id: row.id, name: row.name, contact: row.contact, body: row.body, isRead: Boolean(row.is_read), createdAt: row.created_at
    })),
    unread: rows.filter((row) => !row.is_read).length
  });
});

app.patch('/api/admin/messages/:id', sameOrigin, requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM messages WHERE id = ?').get(id);
  if (!existing) throw httpError(404, 'Сообщение не найдено.');
  const body = isObject(req.body) ? req.body : {};
  if (typeof body.isRead !== 'boolean') throw httpError(400, 'Поле isRead должно быть true или false.');
  db.prepare('UPDATE messages SET is_read = ? WHERE id = ?').run(body.isRead ? 1 : 0, id);
  res.json({ ok: true });
});

app.delete('/api/admin/messages/:id', sameOrigin, requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const result = db.prepare('DELETE FROM messages WHERE id = ?').run(id);
  if (result.changes === 0) throw httpError(404, 'Сообщение не найдено.');
  res.json({ ok: true });
});

/* --------------------------------------------------------------------------
   СТАТИЧЕСКИЕ ФАЙЛЫ
   -------------------------------------------------------------------------- */
function sendPage(name) {
  return (_req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(ROOT, name));
  };
}

app.get(['/', '/index.html'], sendPage('index.html'));
app.get(['/admin', '/admin.html'], sendPage('admin.html'));
app.get('/style.css', sendPage('style.css'));
app.get('/app.js', sendPage('app.js'));
app.get('/admin.css', sendPage('admin.css'));
app.get('/admin.js', sendPage('admin.js'));
app.get('/favicon.ico', (_req, res) => res.status(204).end());

app.use('/uploads', express.static(UPLOADS_DIR, {
  dotfiles: 'deny',
  fallthrough: true,
  maxAge: '30d',
  immutable: true,
  index: false
}));
app.use('/assets', express.static(ASSETS_DIR, {
  dotfiles: 'deny',
  fallthrough: true,
  maxAge: '1h',
  index: false
}));

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API-метод не найден.' });
});
app.use((_req, res) => {
  res.status(404).type('text/plain; charset=utf-8').send('404 — Страница не найдена');
});

/* --------------------------------------------------------------------------
   ОБРАБОТКА ОШИБОК
   -------------------------------------------------------------------------- */
app.use((error, _req, res, _next) => {
  if (res.headersSent) return;

  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Некорректный JSON в запросе.' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Слишком большой запрос.' });
  }
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Файл слишком большой. Максимум — 10 МБ.' });
    }
    if (error.code === 'LIMIT_FILE_COUNT') {
      return res.status(400).json({ error: 'Слишком много файлов за один раз. Максимум — 12.' });
    }
    return res.status(400).json({ error: 'Ошибка загрузки файла: ' + error.message });
  }
  if (error.status && error.expose) {
    return res.status(error.status).json({ error: error.message });
  }

  console.error('[Ошибка]', error);
  return res.status(500).json({ error: 'Внутренняя ошибка сервера.' });
});

/* --------------------------------------------------------------------------
   ЗАПУСК
   -------------------------------------------------------------------------- */
(async () => {
  try {
    await fsp.mkdir(UPLOADS_DIR, { recursive: true });
    await fsp.mkdir(ASSETS_DIR, { recursive: true });
    const seeded = seedDatabase();
    app.listen(PORT, '0.0.0.0', () => {
      console.log('');
      console.log('  «Сыктывкар» для OMSI 2 — сайт запущен');
      console.log('  ─────────────────────────────────────────');
      console.log(`  Сайт:      http://localhost:${PORT}/`);
      console.log(`  Админка:   http://localhost:${PORT}/admin`);
      console.log(`  Логин:     ${ADMIN_LOGIN}`);
      console.log(`  База:      ${DB_PATH}${seeded ? ' (создана и заполнена)' : ''}`);
      console.log('');
    });
  } catch (error) {
    console.error('Не удалось запустить сервер:', error);
    process.exit(1);
  }
})();
