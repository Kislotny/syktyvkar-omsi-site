/* ==========================================================================
   admin-static.js — онлайн-админка для статической версии (GitHub Pages).
   Встраивается только в dist/admin.html. Подменяет /api/auth/* и /api/admin/*:
   читает content/data.json и сохраняет изменения (включая uploads/) в
   репозиторий GitHub через REST API. Токен хранится только в браузере.
   ========================================================================== */

(function () {
  'use strict';

  var OWNER = '__GH_OWNER__';
  var REPO = '__GH_REPO__';
  var API = '__GH_API__';
  var BRANCH = 'main';
  var DATA_PATH = 'content/data.json';
  var TOKEN_KEY = 'syktyvkar_gh_token';
  var LOGIN_KEY = 'syktyvkar_gh_login';

  var nativeFetch = window.fetch.bind(window);

  var PROJECTS = ['map', 'bus', 'project'];
  var STATUSES = ['ready', 'wip', 'planned'];
  var FEATURE_STATUSES = ['done', 'wip', 'planned'];
  var MAX_FILE = 10 * 1024 * 1024;

  var state = {
    token: readStorage(TOKEN_KEY),
    login: readStorage(LOGIN_KEY) || '',
    data: null
  };

  var TRANSLIT = {
    а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i',
    й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't',
    у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '',
    э: 'e', ю: 'yu', я: 'ya'
  };

  /* --------------------------------------------------------------------------
     Базовые помощники
     -------------------------------------------------------------------------- */
  function httpError(status, message) {
    var error = new Error(message);
    error.status = status;
    return error;
  }

  function ok(body, status) {
    return { status: status || 200, body: body };
  }

  function jsonResponse(body, status) {
    return Promise.resolve(new Response(JSON.stringify(body), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json' }
    }));
  }

  function readStorage(key) {
    try { return window.localStorage.getItem(key) || ''; } catch (_) { return ''; }
  }

  function writeStorage(key, value) {
    try {
      if (value) window.localStorage.setItem(key, value);
      else window.localStorage.removeItem(key);
    } catch (_) { /* приватный режим — токен живёт до перезагрузки */ }
  }

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function lower(value) {
    return String(value == null ? '' : value).toLocaleLowerCase('ru-RU');
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function nextId(list) {
    return (list || []).reduce(function (max, item) { return Math.max(max, Number(item.id) || 0); }, 0) + 1;
  }

  function text(value, label, options) {
    var opts = options || {};
    if (value === undefined || value === null) value = '';
    if (typeof value !== 'string') throw httpError(400, 'Поле «' + label + '» должно быть текстом.');
    var clean = value.replace(/\u0000/g, '').trim();
    var min = opts.min || 0;
    var max = opts.max || 1000;
    if (clean.length < min) throw httpError(400, 'Поле «' + label + '» не может быть короче ' + min + ' символов.');
    if (clean.length > max) throw httpError(400, 'Поле «' + label + '» слишком длинное (максимум ' + max + ' символов).');
    return clean;
  }

  function oneOf(value, allowed, label) {
    if (allowed.indexOf(value) === -1) throw httpError(400, 'Поле «' + label + '» содержит недопустимое значение.');
    return value;
  }

  function integer(value, label, min, max) {
    var number = typeof value === 'number' ? value : Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
      throw httpError(400, 'Поле «' + label + '» должно быть целым числом от ' + min + ' до ' + max + '.');
    }
    return number;
  }

  function isoDate(value, label) {
    if (value === undefined || value === null || value === '') return new Date().toISOString();
    var date = new Date(value);
    if (Number.isNaN(date.getTime())) throw httpError(400, 'Поле «' + label + '» содержит некорректную дату.');
    return date.toISOString();
  }

  function optionalHttpUrl(value, label) {
    var raw = text(value, label, { max: 500 });
    if (!raw) return '';
    var parsed;
    try { parsed = new URL(raw); } catch (_) { throw httpError(400, 'Поле «' + label + '» должно быть ссылкой.'); }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw httpError(400, 'Поле «' + label + '» должно начинаться с http:// или https://.');
    }
    return parsed.href;
  }

  function optionalEmail(value, label) {
    var raw = text(value, label, { max: 120 });
    if (!raw) return '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw)) throw httpError(400, 'Поле «' + label + '» должно быть e-mail адресом.');
    return raw;
  }

  function storedUrl(value) {
    var raw = String(value == null ? '' : value).trim();
    if (/^(uploads|assets)\//.test(raw)) return '/' + raw;
    return raw;
  }

  function clientUrl(value) {
    var url = String(value == null ? '' : value);
    return /^\/(uploads|assets)\//.test(url) ? url.slice(1) : url;
  }

  function mediaUrl(value, label) {
    var raw = text(value, label, { max: 500 });
    if (!raw) return '';
    var url = storedUrl(raw);
    var exists = state.data.media.some(function (item) { return item.url === url; });
    if (!exists) throw httpError(400, 'Изображение для поля «' + label + '» не найдено в медиатеке.');
    return url;
  }

  function stringList(value, label, maxItems, maxLength) {
    if (!Array.isArray(value)) throw httpError(400, 'Поле «' + label + '» должно быть списком.');
    if (value.length > maxItems) throw httpError(400, 'Список «' + label + '» слишком длинный (максимум ' + maxItems + ' пунктов).');
    return value
      .map(function (item) { return text(item, label, { max: maxLength }); })
      .filter(Boolean);
  }

  function slugify(value) {
    var source = String(value == null ? '' : value).toLowerCase();
    var out = '';
    for (var i = 0; i < source.length; i += 1) {
      var char = source.charAt(i);
      out += Object.prototype.hasOwnProperty.call(TRANSLIT, char) ? TRANSLIT[char] : char;
    }
    return out
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 70) || 'item';
  }

  function uniqueSlug(kind, base) {
    var root = slugify(base);
    var list = kind === 'news' ? state.data.news : state.data.categories;
    var taken = {};
    list.forEach(function (item) { taken[item.slug] = true; });
    var candidate = root;
    var counter = 2;
    while (taken[candidate]) {
      candidate = root.slice(0, 62) + '-' + counter;
      counter += 1;
    }
    return candidate;
  }

  /* --------------------------------------------------------------------------
     Нормализация данных (повторяет server.js)
     -------------------------------------------------------------------------- */
  function normalizeSite(input) {
    if (!isObject(input)) throw httpError(400, 'Некорректные данные раздела «Сайт».');
    var hero = isObject(input.hero) ? input.hero : {};
    var about = isObject(input.about) ? input.about : {};
    var contacts = isObject(input.contacts) ? input.contacts : {};
    var socials = isObject(input.socials) ? input.socials : {};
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
      specs: input.specs.map(function (item) {
        if (!isObject(item)) throw httpError(400, 'Некорректная характеристика автобуса.');
        return {
          label: text(item.label, 'Название характеристики', { min: 1, max: 60 }),
          value: text(item.value, 'Значение характеристики', { min: 1, max: 140 })
        };
      }),
      features: input.features.map(function (item) {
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
    var title = text(body.title, 'Заголовок', { min: 3, max: 160 });
    var excerpt = text(body.excerpt, 'Краткое описание', { max: 420 });
    var content = text(body.body, 'Текст публикации', { max: 20000 });
    var categoryId = integer(body.categoryId, 'Категория', 1, Number.MAX_SAFE_INTEGER);
    var category = state.data.categories.find(function (item) { return item.id === categoryId; });
    if (!category) throw httpError(400, 'Выбранная категория не найдена.');
    var project = oneOf(body.project, PROJECTS, 'Проект');
    var cover = mediaUrl(body.cover, 'Обложка');
    if (!Array.isArray(body.gallery)) throw httpError(400, 'Галерея должна быть списком изображений.');
    if (body.gallery.length > 16) throw httpError(400, 'В галерее может быть не больше 16 изображений.');
    var seen = {};
    var gallery = [];
    body.gallery.forEach(function (item) {
      var url = mediaUrl(item, 'Галерея');
      if (!seen[url]) { seen[url] = true; gallery.push(url); }
    });
    var status = oneOf(body.status, ['draft', 'published'], 'Статус');
    var publishedAt = isoDate(body.publishedAt, 'Дата и время публикации');
    return { title: title, excerpt: excerpt, body: content, categoryId: categoryId, project: project, cover: cover, gallery: gallery, status: status, publishedAt: publishedAt };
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

  function categoryInfo(id) {
    var item = state.data.categories.find(function (cat) { return cat.id === id; });
    return item ? { id: item.id, name: item.name, slug: item.slug } : { id: id, name: '', slug: '' };
  }

  function categoryAdmin(item) {
    return {
      id: item.id,
      name: item.name,
      slug: item.slug,
      usageCount: state.data.news.filter(function (news) { return news.categoryId === item.id; }).length
    };
  }

  function categoryNameTaken(name, excludeId) {
    var target = lower(name);
    return state.data.categories.some(function (row) {
      return row.id !== Number(excludeId || 0) && lower(row.name) === target;
    });
  }

  function mediaUsage(url) {
    var usedIn = [];
    var needle = String(url || '').replace(/^\//, '');
    var hasRef = function (value) { return String(value || '').indexOf(needle) !== -1; };
    var inNews = state.data.news.some(function (news) {
      return news.cover === url || (news.gallery || []).indexOf(url) !== -1 || hasRef(news.body);
    });
    if (inNews) usedIn.push('публикациях');
    if (state.data.locations.some(function (loc) { return loc.image === url || hasRef(loc.description); })) usedIn.push('локациях');
    if (state.data.faqs.some(function (faq) { return hasRef(faq.answer); })) usedIn.push('FAQ');
    var settingsText = JSON.stringify([state.data.site, state.data.map, state.data.bus]);
    if (settingsText.indexOf(JSON.stringify(url)) !== -1 || settingsText.indexOf(needle) !== -1) usedIn.push('настройках сайта');
    return usedIn;
  }

  /* --------------------------------------------------------------------------
     Ответы админке (URL картинок — относительные, как на GitHub Pages)
     -------------------------------------------------------------------------- */
  function adminNews(item) {
    var now = new Date().toISOString();
    var effective = item.status === 'draft' ? 'draft' : (item.publishedAt > now ? 'scheduled' : 'published');
    return {
      id: item.id,
      title: item.title,
      slug: item.slug,
      excerpt: item.excerpt,
      body: item.body,
      categoryId: item.categoryId,
      category: categoryInfo(item.categoryId),
      project: item.project,
      cover: clientUrl(item.cover),
      gallery: (item.gallery || []).map(clientUrl),
      status: item.status,
      effectiveStatus: effective,
      publishedAt: item.publishedAt,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt
    };
  }

  function adminMediaItem(item) {
    return {
      id: item.id,
      title: item.title,
      url: clientUrl(item.url),
      project: item.project,
      size: item.size || 0,
      builtin: Boolean(item.builtin),
      createdAt: item.createdAt
    };
  }

  function adminLocation(item) {
    return {
      id: item.id,
      name: item.name,
      tag: item.tag,
      status: item.status,
      description: item.description,
      image: clientUrl(item.image),
      sortOrder: item.sortOrder
    };
  }

  function clientSite(site) {
    var copy = clone(site || {});
    if (copy.hero && copy.hero.image) copy.hero.image = clientUrl(copy.hero.image);
    return copy;
  }

  /* --------------------------------------------------------------------------
     GitHub API
     -------------------------------------------------------------------------- */
  function writeAccessHint() {
    if (/^github_pat_/.test(state.token)) {
      return 'Токен GitHub не может сохранять: у него нет права Contents: Read and write. Откройте github.com/settings/personal-access-tokens, выберите токен для ' +
        OWNER + '/' + REPO + ', в Repository permissions поставьте Contents → Read and write, нажмите Save и повторите сохранение.';
    }
    return 'Токен GitHub не может сохранять: ему не хватает прав на запись. Выйдите и войдите с fine-grained токеном для ' +
      OWNER + '/' + REPO + ' с правом Contents: Read and write (ссылка «Создать токен на GitHub» есть на экране входа).';
  }

  function apiCall(method, endpoint, body) {
    var headers = {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + state.token,
      'X-GitHub-Api-Version': '2022-11-28'
    };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    return nativeFetch(API + endpoint, {
      method: method,
      headers: headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store'
    }).then(function (response) {
      return response.text().then(function (raw) {
        var data = null;
        try { data = raw ? JSON.parse(raw) : null; } catch (_) { data = null; }
        if (response.ok) return data;
        var message = (data && data.message) || ('код ' + response.status);
        if (response.status === 401) throw httpError(401, 'Токен GitHub недействителен или истёк. Войдите заново.');
        if (response.status === 403) {
          if (/rate limit/i.test(message)) throw httpError(429, 'Превышен лимит запросов GitHub. Попробуйте через несколько минут.');
          if (/personal access token|not accessible|forbidden/i.test(message) || method !== 'GET') {
            throw httpError(403, writeAccessHint());
          }
          throw httpError(403, 'GitHub отклонил запрос: ' + message + '. Проверьте, что у токена есть доступ к репозиторию и право Contents: Read and write.');
        }
        if (response.status === 404) throw httpError(404, 'Не найдено в GitHub: ' + message + '. Проверьте доступ токена к репозиторию ' + OWNER + '/' + REPO + '.');
        if (response.status === 409 || response.status === 422) throw httpError(409, 'Репозиторий изменился во время сохранения или запрос отклонён (' + message + '). Обновите страницу и повторите.');
        throw httpError(502, 'Ошибка GitHub API: ' + message + '.');
      });
    }, function () {
      throw httpError(502, 'Не удалось связаться с GitHub. Проверьте интернет-соединение.');
    });
  }

  function bytesToBase64(bytes) {
    var binary = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function textToBase64(value) {
    return bytesToBase64(new TextEncoder().encode(value));
  }

  function base64ToText(value) {
    var binary = atob(String(value || '').replace(/\s+/g, ''));
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function normalizeDataShape(parsed) {
    var data = isObject(parsed) ? parsed : {};
    return {
      site: isObject(data.site) ? data.site : {},
      map: isObject(data.map) ? data.map : {},
      bus: isObject(data.bus) ? data.bus : {},
      categories: Array.isArray(data.categories) ? data.categories : [],
      faqs: Array.isArray(data.faqs) ? data.faqs : [],
      news: Array.isArray(data.news) ? data.news : [],
      locations: Array.isArray(data.locations) ? data.locations : [],
      media: Array.isArray(data.media) ? data.media : []
    };
  }

  function ensureData() {
    if (state.data) return Promise.resolve(state.data);
    if (!state.token) return Promise.reject(httpError(401, 'Требуется авторизация.'));
    return apiCall('GET', '/repos/' + OWNER + '/' + REPO + '/contents/' + DATA_PATH + '?ref=' + encodeURIComponent(BRANCH))
      .then(function (file) {
        if (!file || typeof file.content !== 'string') throw httpError(502, 'Не удалось прочитать content/data.json из репозитория.');
        var parsed;
        try { parsed = JSON.parse(base64ToText(file.content)); } catch (_) { throw httpError(502, 'Файл content/data.json повреждён.'); }
        state.data = normalizeDataShape(parsed);
        return state.data;
      });
  }

  function createBlob(base64) {
    return apiCall('POST', '/repos/' + OWNER + '/' + REPO + '/git/blobs', { content: base64, encoding: 'base64' })
      .then(function (blob) {
        if (!blob || !blob.sha) throw httpError(502, 'GitHub не вернул SHA файла.');
        return blob.sha;
      });
  }

  function commitData(nextData, message, extraFiles, deletedPaths) {
    var headSha = '';
    var baseTree = '';
    var entries = [];
    return apiCall('GET', '/repos/' + OWNER + '/' + REPO + '/git/ref/heads/' + BRANCH)
      .then(function (ref) {
        if (!ref || !ref.object || !ref.object.sha) throw httpError(502, 'Не удалось получить ветку ' + BRANCH + '.');
        headSha = ref.object.sha;
        return apiCall('GET', '/repos/' + OWNER + '/' + REPO + '/git/commits/' + headSha);
      })
      .then(function (commit) {
        if (!commit || !commit.tree || !commit.tree.sha) throw httpError(502, 'Не удалось получить дерево репозитория.');
        baseTree = commit.tree.sha;
        var chain = Promise.resolve();
        (extraFiles || []).forEach(function (file) {
          chain = chain.then(function () {
            return createBlob(file.base64).then(function (sha) {
              entries.push({ path: file.path, mode: '100644', type: 'blob', sha: sha });
            });
          });
        });
        return chain;
      })
      .then(function () {
        return createBlob(textToBase64(JSON.stringify(nextData, null, 2) + '\n'));
      })
      .then(function (sha) {
        entries.unshift({ path: DATA_PATH, mode: '100644', type: 'blob', sha: sha });
        var tree = entries.slice();
        (deletedPaths || []).forEach(function (filePath) {
          tree.push({ path: filePath, mode: '100644', type: 'blob', sha: null });
        });
        return apiCall('POST', '/repos/' + OWNER + '/' + REPO + '/git/trees', { base_tree: baseTree, tree: tree });
      })
      .then(function (tree) {
        if (!tree || !tree.sha) throw httpError(502, 'GitHub не создал дерево коммита.');
        return apiCall('POST', '/repos/' + OWNER + '/' + REPO + '/git/commits', { message: message, tree: tree.sha, parents: [headSha] });
      })
      .then(function (commit) {
        if (!commit || !commit.sha) throw httpError(502, 'GitHub не создал коммит.');
        return apiCall('PATCH', '/repos/' + OWNER + '/' + REPO + '/git/refs/heads/' + BRANCH, { sha: commit.sha, force: false });
      })
      .then(function () {
        state.data = nextData;
        return nextData;
      });
  }

  /* --------------------------------------------------------------------------
     Авторизация
     -------------------------------------------------------------------------- */
  function verifyToken(token) {
    state.token = token;
    return apiCall('GET', '/user').then(function (user) {
      if (!user || !user.login) throw httpError(502, 'GitHub не вернул данные пользователя.');
      return apiCall('GET', '/repos/' + OWNER + '/' + REPO + '/contents/' + DATA_PATH + '?ref=' + encodeURIComponent(BRANCH))
        .then(function () {
          // Проверяем право записи сразу при входе, иначе сохранение упадёт только после долгого редактирования.
          return apiCall('POST', '/repos/' + OWNER + '/' + REPO + '/git/blobs', { content: 'write-check', encoding: 'utf-8' });
        })
        .then(function () { return user.login; });
    });
  }

  async function login(payload) {
    var json = payload && payload.json ? payload.json : {};
    var token = String(json.password || '').trim();
    if (!token) throw httpError(400, 'Введите GitHub-токен.');
    var previous = state.token;
    try {
      var loginName = await verifyToken(token);
      state.token = token;
      state.login = loginName;
      state.data = null;
      writeStorage(TOKEN_KEY, token);
      writeStorage(LOGIN_KEY, loginName);
      return ok({ ok: true, login: loginName });
    } catch (error) {
      state.token = previous;
      if (error.status === 401) throw httpError(401, 'Неверный или истёкший токен GitHub.');
      if (error.status === 404) throw httpError(403, 'У токена нет доступа к репозиторию ' + OWNER + '/' + REPO + ' или к файлу content/data.json.');
      throw error;
    }
  }

  async function me() {
    if (!state.token) throw httpError(401, 'Требуется авторизация.');
    var user = await apiCall('GET', '/user');
    // Токен из localStorage тоже проверяем на запись, чтобы сразу показать экран с инструкцией.
    await apiCall('POST', '/repos/' + OWNER + '/' + REPO + '/git/blobs', { content: 'write-check', encoding: 'utf-8' });
    state.login = user && user.login ? user.login : (state.login || 'admin');
    writeStorage(LOGIN_KEY, state.login);
    return ok({ ok: true, login: state.login });
  }

  function logout() {
    state.token = '';
    state.login = '';
    state.data = null;
    writeStorage(TOKEN_KEY, '');
    writeStorage(LOGIN_KEY, '');
    return ok({ ok: true });
  }

  /* --------------------------------------------------------------------------
     Загрузка изображений
     -------------------------------------------------------------------------- */
  function sniffImage(buffer) {
    if (!buffer || buffer.length < 12) return null;
    if (buffer[0] === 0xFF && buffer[1] === 0xD8 && buffer[2] === 0xFF) return 'jpg';
    var png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    var isPng = true;
    for (var i = 0; i < png.length; i += 1) if (buffer[i] !== png[i]) { isPng = false; break; }
    if (isPng) return 'png';
    var head6 = String.fromCharCode(buffer[0], buffer[1], buffer[2], buffer[3], buffer[4], buffer[5]);
    if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'gif';
    if (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
        buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50) return 'webp';
    if (buffer[4] === 0x66 && buffer[5] === 0x74 && buffer[6] === 0x79 && buffer[7] === 0x70) {
      var brand = String.fromCharCode(buffer[8], buffer[9], buffer[10], buffer[11]);
      if (['avif', 'avis', 'mif1', 'msf1'].indexOf(brand) !== -1) return 'avif';
    }
    return null;
  }

  function randomId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (char) {
      var r = Math.random() * 16 | 0;
      var v = char === 'x' ? r : (r & 0x3 | 0x8);
      return v.toString(16);
    });
  }

  function titleFromFilename(originalName) {
    var source = String(originalName || 'image');
    var base = source.split(/[\\/]/).pop()
      .replace(/\.[^.]+$/, '')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/_+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90);
    return base || 'Изображение';
  }

  /* --------------------------------------------------------------------------
     Маршруты API
     -------------------------------------------------------------------------- */
  async function dispatch(route, method, _query, payload) {
    if (route === '/api/auth/login' && method === 'POST') return login(payload);
    if (route === '/api/auth/logout' && method === 'POST') return logout();
    if (route === '/api/auth/me' && method === 'GET') return me();
    if (route.indexOf('/api/admin/') !== 0) throw httpError(404, 'Не найдено.');
    if (!state.token) throw httpError(401, 'Требуется авторизация.');
    await ensureData();
    const data = state.data;

    if (route === '/api/admin/overview' && method === 'GET') {
      const now = new Date().toISOString();
      const publishedNow = data.news.filter(function (item) { return item.status === 'published' && item.publishedAt <= now; });
      const stats = {
        newsTotal: data.news.length,
        published: publishedNow.length,
        scheduled: data.news.filter(function (item) { return item.status === 'published' && item.publishedAt > now; }).length,
        drafts: data.news.filter(function (item) { return item.status === 'draft'; }).length,
        updates: publishedNow.filter(function (item) { return categoryInfo(item.categoryId).slug === 'updates'; }).length,
        locations: data.locations.length,
        media: data.media.length,
        faqs: data.faqs.length,
        messages: 0,
        unreadMessages: 0
      };
      const recentNews = data.news.slice().sort(function (a, b) {
        if (a.updatedAt !== b.updatedAt) return a.updatedAt < b.updatedAt ? 1 : -1;
        return b.id - a.id;
      }).slice(0, 5).map(adminNews);
      return ok({ stats: stats, recentNews: recentNews, recentMessages: [] });
    }

    if (route === '/api/admin/news' && method === 'GET') {
      const items = data.news.slice().sort(function (a, b) {
        if (a.publishedAt !== b.publishedAt) return a.publishedAt < b.publishedAt ? 1 : -1;
        return b.id - a.id;
      }).slice(0, 300).map(adminNews);
      return ok({ items: items });
    }

    if (route === '/api/admin/news' && method === 'POST') {
      const input = normalizeNews(payload.json);
      const stamp = new Date().toISOString();
      const next = clone(data);
      const item = {
        id: nextId(next.news),
        title: input.title,
        slug: uniqueSlug('news', input.title),
        excerpt: input.excerpt,
        body: input.body,
        categoryId: input.categoryId,
        project: input.project,
        cover: input.cover,
        gallery: input.gallery,
        status: input.status,
        publishedAt: input.publishedAt,
        createdAt: stamp,
        updatedAt: stamp
      };
      next.news.push(item);
      await commitData(next, 'Админка: новая публикация «' + input.title + '»', [], []);
      return ok({ item: adminNews(item) }, 201);
    }

    const newsMatch = /^\/api\/admin\/news\/(\d+)$/.exec(route);
    if (newsMatch) {
      const id = Number(newsMatch[1]);
      const existing = data.news.find(function (item) { return item.id === id; });
      if (method === 'GET') {
        if (!existing) throw httpError(404, 'Публикация не найдена.');
        return ok({ item: adminNews(existing) });
      }
      if (method === 'PUT') {
        if (!existing) throw httpError(404, 'Публикация не найдена.');
        const input = normalizeNews(payload.json);
        const next = clone(data);
        const target = next.news.find(function (item) { return item.id === id; });
        target.title = input.title;
        target.excerpt = input.excerpt;
        target.body = input.body;
        target.categoryId = input.categoryId;
        target.project = input.project;
        target.cover = input.cover;
        target.gallery = input.gallery;
        target.status = input.status;
        target.publishedAt = input.publishedAt;
        target.updatedAt = new Date().toISOString();
        await commitData(next, 'Админка: изменена публикация «' + input.title + '»', [], []);
        return ok({ item: adminNews(target) });
      }
      if (method === 'DELETE') {
        if (!existing) throw httpError(404, 'Публикация не найдена.');
        const next = clone(data);
        next.news = next.news.filter(function (item) { return item.id !== id; });
        await commitData(next, 'Админка: удалена публикация «' + existing.title + '»', [], []);
        return ok({ ok: true });
      }
    }

    if (route === '/api/admin/categories' && method === 'GET') {
      const items = data.categories.slice().sort(function (a, b) { return a.id - b.id; }).map(categoryAdmin);
      return ok({ items: items });
    }

    if (route === '/api/admin/categories' && method === 'POST') {
      const body = isObject(payload.json) ? payload.json : {};
      const name = text(body.name, 'Название категории', { min: 2, max: 40 });
      if (categoryNameTaken(name)) throw httpError(409, 'Категория с таким названием уже существует.');
      const slug = uniqueSlug('categories', name);
      const next = clone(data);
      const item = { id: nextId(data.categories), name: name, slug: slug };
      next.categories.push(item);
      await commitData(next, 'Админка: новая категория «' + name + '»', [], []);
      return ok({ item: { id: item.id, name: item.name, slug: item.slug, usageCount: 0 } }, 201);
    }

    const categoryMatch = /^\/api\/admin\/categories\/(\d+)$/.exec(route);
    if (categoryMatch) {
      const id = Number(categoryMatch[1]);
      const existing = data.categories.find(function (item) { return item.id === id; });
      if (method === 'PUT') {
        if (!existing) throw httpError(404, 'Категория не найдена.');
        const body = isObject(payload.json) ? payload.json : {};
        const name = text(body.name, 'Название категории', { min: 2, max: 40 });
        if (categoryNameTaken(name, id)) throw httpError(409, 'Категория с таким названием уже существует.');
        const next = clone(data);
        next.categories.find(function (item) { return item.id === id; }).name = name;
        await commitData(next, 'Админка: переименована категория «' + name + '»', [], []);
        return ok({ item: { id: id, name: name, slug: existing.slug, usageCount: data.news.filter(function (news) { return news.categoryId === id; }).length } });
      }
      if (method === 'DELETE') {
        if (!existing) throw httpError(404, 'Категория не найдена.');
        const used = data.news.filter(function (news) { return news.categoryId === id; }).length;
        if (used > 0) throw httpError(409, 'Категория используется в ' + used + ' публикациях. Сначала перенесите их в другую категорию.');
        if (data.categories.length <= 1) throw httpError(409, 'В системе должна остаться хотя бы одна категория.');
        const next = clone(data);
        next.categories = next.categories.filter(function (item) { return item.id !== id; });
        await commitData(next, 'Админка: удалена категория «' + existing.name + '»', [], []);
        return ok({ ok: true });
      }
    }

    if (route === '/api/admin/media' && method === 'GET') {
      const items = data.media.slice().sort(function (a, b) {
        if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
        return b.id - a.id;
      }).map(adminMediaItem);
      return ok({ items: items });
    }

    if (route === '/api/admin/media' && method === 'POST') {
      const form = payload.form;
      if (!form) throw httpError(400, 'Файлы не выбраны.');
      const project = oneOf(String(form.get('project') || 'project'), PROJECTS, 'Раздел');
      const files = form.getAll('files').filter(function (file) {
        return file && typeof file === 'object' && typeof file.arrayBuffer === 'function';
      });
      if (!files.length) throw httpError(400, 'Файлы не выбраны.');
      if (files.length > 12) throw httpError(400, 'За один раз можно загрузить не больше 12 файлов.');
      const next = clone(data);
      const uploaded = [];
      const extraFiles = [];
      let skipped = 0;
      let id = nextId(next.media);
      for (const file of files) {
        if (file.size > MAX_FILE) throw httpError(400, 'Файл «' + (file.name || 'изображение') + '» больше 10 МБ.');
        const buffer = new Uint8Array(await file.arrayBuffer());
        const kind = sniffImage(buffer);
        if (!kind) { skipped += 1; continue; }
        const filename = randomId() + '.' + kind;
        const mime = kind === 'jpg' ? 'image/jpeg' : 'image/' + kind;
        const title = titleFromFilename(file.name);
        const url = '/uploads/' + filename;
        const item = {
          id: id,
          title: title,
          filename: filename,
          url: url,
          project: project,
          mime: mime,
          size: file.size || buffer.length,
          builtin: false,
          createdAt: new Date().toISOString()
        };
        id += 1;
        next.media.push(item);
        uploaded.push(item);
        extraFiles.push({ path: 'uploads/' + filename, base64: bytesToBase64(buffer) });
      }
      if (!uploaded.length) throw httpError(400, 'Среди файлов нет изображений поддерживаемого формата.');
      await commitData(next, 'Админка: загружено изображений — ' + uploaded.length, extraFiles, []);
      return ok({ items: uploaded.map(adminMediaItem), skipped: skipped }, 201);
    }

    const mediaMatch = /^\/api\/admin\/media\/(\d+)$/.exec(route);
    if (mediaMatch) {
      const id = Number(mediaMatch[1]);
      const existing = data.media.find(function (item) { return item.id === id; });
      if (method === 'PATCH') {
        if (!existing) throw httpError(404, 'Изображение не найдено.');
        const body = isObject(payload.json) ? payload.json : {};
        const title = text(body.title, 'Название изображения', { min: 1, max: 100 });
        const project = oneOf(body.project, PROJECTS, 'Раздел');
        const next = clone(data);
        const target = next.media.find(function (item) { return item.id === id; });
        target.title = title;
        target.project = project;
        await commitData(next, 'Админка: изменено изображение «' + title + '»', [], []);
        return ok({ item: adminMediaItem(target) });
      }
      if (method === 'DELETE') {
        if (!existing) throw httpError(404, 'Изображение не найдено.');
        if (existing.builtin) throw httpError(403, 'Встроенную иллюстрацию удалить нельзя.');
        const usedIn = mediaUsage(existing.url);
        if (usedIn.length) throw httpError(409, 'Изображение используется: ' + usedIn.join(', ') + '. Сначала замените его в этих разделах.');
        const next = clone(data);
        next.media = next.media.filter(function (item) { return item.id !== id; });
        const deleted = [];
        if (existing.filename) deleted.push('uploads/' + String(existing.filename).split('/').pop());
        else if (/^\/uploads\//.test(existing.url)) deleted.push(existing.url.slice(1));
        await commitData(next, 'Админка: удалено изображение «' + existing.title + '»', [], deleted);
        return ok({ ok: true });
      }
    }

    if (route === '/api/admin/locations' && method === 'GET') {
      const items = data.locations.slice().sort(function (a, b) {
        return ((Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)) || (a.id - b.id);
      }).map(adminLocation);
      return ok({ items: items });
    }

    if (route === '/api/admin/locations' && method === 'POST') {
      const loc = normalizeLocation(payload.json);
      const next = clone(data);
      const item = {
        id: nextId(data.locations),
        name: loc.name,
        tag: loc.tag,
        status: loc.status,
        description: loc.description,
        image: loc.image,
        sortOrder: loc.sortOrder
      };
      next.locations.push(item);
      await commitData(next, 'Админка: новая локация «' + item.name + '»', [], []);
      return ok({ item: adminLocation(item) }, 201);
    }

    const locationMatch = /^\/api\/admin\/locations\/(\d+)$/.exec(route);
    if (locationMatch) {
      const id = Number(locationMatch[1]);
      const existing = data.locations.find(function (item) { return item.id === id; });
      if (method === 'PUT') {
        if (!existing) throw httpError(404, 'Локация не найдена.');
        const loc = normalizeLocation(payload.json);
        const next = clone(data);
        const target = next.locations.find(function (item) { return item.id === id; });
        target.name = loc.name;
        target.tag = loc.tag;
        target.status = loc.status;
        target.description = loc.description;
        target.image = loc.image;
        target.sortOrder = loc.sortOrder;
        await commitData(next, 'Админка: изменена локация «' + loc.name + '»', [], []);
        return ok({ item: adminLocation(target) });
      }
      if (method === 'DELETE') {
        if (!existing) throw httpError(404, 'Локация не найдена.');
        const next = clone(data);
        next.locations = next.locations.filter(function (item) { return item.id !== id; });
        await commitData(next, 'Админка: удалена локация «' + existing.name + '»', [], []);
        return ok({ ok: true });
      }
    }

    if (route === '/api/admin/settings' && method === 'GET') {
      return ok({ site: clientSite(data.site), map: clone(data.map), bus: clone(data.bus) });
    }

    const settingsMatch = /^\/api\/admin\/settings\/([a-z]+)$/.exec(route);
    if (settingsMatch && method === 'PUT') {
      const section = settingsMatch[1];
      const normalizers = { site: normalizeSite, map: normalizeMap, bus: normalizeBus };
      if (!normalizers[section]) throw httpError(404, 'Неизвестный раздел настроек.');
      const normalized = normalizers[section](payload.json);
      const next = clone(data);
      next[section] = normalized;
      const titles = { site: 'настройки сайта', map: 'настройки карты', bus: 'настройки автобуса' };
      await commitData(next, 'Админка: ' + titles[section], [], []);
      const result = {};
      if (section === 'site') result.site = clientSite(normalized);
      else if (section === 'map') result.map = clone(normalized);
      else result.bus = clone(normalized);
      return ok(result);
    }

    if (route === '/api/admin/faqs' && method === 'GET') {
      const items = data.faqs.slice().sort(function (a, b) {
        return ((Number(a.sortOrder) || 0) - (Number(b.sortOrder) || 0)) || (a.id - b.id);
      }).map(function (item) { return { id: item.id, question: item.question, answer: item.answer }; });
      return ok({ items: items });
    }

    if (route === '/api/admin/faqs' && method === 'POST') {
      const body = isObject(payload.json) ? payload.json : {};
      const question = text(body.question, 'Вопрос', { min: 5, max: 200 });
      const answer = text(body.answer, 'Ответ', { min: 10, max: 3000 });
      const maxOrder = data.faqs.reduce(function (max, item) { return Math.max(max, Number(item.sortOrder) || 0); }, 0);
      const sortOrder = body.sortOrder === undefined || body.sortOrder === '' ? maxOrder + 10 : integer(body.sortOrder, 'Порядок', 0, 99999);
      const next = clone(data);
      const item = { id: nextId(data.faqs), question: question, answer: answer, sortOrder: sortOrder };
      next.faqs.push(item);
      await commitData(next, 'Админка: новый вопрос FAQ', [], []);
      return ok({ item: { id: item.id, question: item.question, answer: item.answer } }, 201);
    }

    const faqMatch = /^\/api\/admin\/faqs\/(\d+)$/.exec(route);
    if (faqMatch) {
      const id = Number(faqMatch[1]);
      const existing = data.faqs.find(function (item) { return item.id === id; });
      if (method === 'PUT') {
        if (!existing) throw httpError(404, 'Вопрос не найден.');
        const body = isObject(payload.json) ? payload.json : {};
        const question = text(body.question, 'Вопрос', { min: 5, max: 200 });
        const answer = text(body.answer, 'Ответ', { min: 10, max: 3000 });
        const sortOrder = body.sortOrder === undefined || body.sortOrder === '' ? (Number(existing.sortOrder) || 0) : integer(body.sortOrder, 'Порядок', 0, 99999);
        const next = clone(data);
        const target = next.faqs.find(function (item) { return item.id === id; });
        target.question = question;
        target.answer = answer;
        target.sortOrder = sortOrder;
        await commitData(next, 'Админка: изменён вопрос FAQ', [], []);
        return ok({ item: { id: id, question: question, answer: answer } });
      }
      if (method === 'DELETE') {
        if (!existing) throw httpError(404, 'Вопрос не найден.');
        const next = clone(data);
        next.faqs = next.faqs.filter(function (item) { return item.id !== id; });
        await commitData(next, 'Админка: удалён вопрос FAQ', [], []);
        return ok({ ok: true });
      }
    }

    if (route === '/api/admin/messages' && method === 'GET') {
      return ok({ items: [], unread: 0 });
    }
    if (/^\/api\/admin\/messages\/\d+$/.test(route) && (method === 'PATCH' || method === 'DELETE')) {
      throw httpError(404, 'Сообщение не найдено.');
    }

    throw httpError(404, 'Не найдено.');
  }

  /* --------------------------------------------------------------------------
     Интерфейс входа и подмена fetch
     -------------------------------------------------------------------------- */
  function setupStaticUi() {
    var form = document.getElementById('loginForm');
    if (!form) return;
    var hint = form.querySelector('.login-hint');
    if (hint) {
      hint.innerHTML = 'Вход по токену GitHub. Нужен fine-grained токен для репозитория <strong>' +
        escapeHtml(OWNER + '/' + REPO) + '</strong>: Repository access → Only select repositories → этот репозиторий, ' +
        'Repository permissions → Contents → <strong>Read and write</strong>. Токен сохранится только в этом браузере, ' +
        'а изменения появятся на сайте и на других устройствах через 1–2 минуты после сохранения.';
    }
    var user = form.querySelector('#loginUser');
    if (user) {
      user.required = false;
      var field = user.closest('.form-field');
      if (field) field.style.display = 'none';
    }
    var pass = form.querySelector('#loginPass');
    if (pass) {
      pass.autocomplete = 'off';
      pass.placeholder = 'github_pat_…';
    }
    var label = form.querySelector('label[for="loginPass"]');
    if (label) label.textContent = 'GitHub-токен';
    var tokenLink = document.createElement('a');
    tokenLink.className = 'login-back';
    tokenLink.href = 'https://github.com/settings/personal-access-tokens/new';
    tokenLink.target = '_blank';
    tokenLink.rel = 'noopener';
    tokenLink.textContent = 'Создать токен на GitHub ↗';
    tokenLink.style.marginTop = '0';
    var editLink = document.createElement('a');
    editLink.className = 'login-back';
    editLink.href = 'https://github.com/settings/personal-access-tokens';
    editLink.target = '_blank';
    editLink.rel = 'noopener';
    editLink.textContent = 'Изменить права существующего токена ↗';
    editLink.style.marginTop = '0';
    var back = form.querySelector('.login-back');
    if (back && back.parentNode) {
      back.parentNode.insertBefore(editLink, back);
      back.parentNode.insertBefore(tokenLink, editLink);
    } else {
      form.appendChild(tokenLink);
      form.appendChild(editLink);
    }
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/api/') !== 0) return nativeFetch(input, init);
    var opts = init || {};
    var method = String(opts.method || 'GET').toUpperCase();
    var parts = url.split('?');
    var route = parts[0];
    var query = {};
    new URLSearchParams(parts[1] || '').forEach(function (value, key) { query[key] = value; });
    var bodyPromise;
    if (typeof FormData !== 'undefined' && opts.body instanceof FormData) {
      bodyPromise = Promise.resolve({ form: opts.body, json: {} });
    } else if (typeof opts.body === 'string' && opts.body) {
      bodyPromise = Promise.resolve().then(function () {
        try { return { json: JSON.parse(opts.body), form: null }; }
        catch (_) { throw httpError(400, 'Некорректный JSON в запросе.'); }
      });
    } else {
      bodyPromise = Promise.resolve({ json: {}, form: null });
    }
    return bodyPromise
      .then(function (payload) { return dispatch(route, method, query, payload); })
      .then(function (result) { return jsonResponse(result.body, result.status); })
      .catch(function (error) {
        return jsonResponse({ error: (error && error.message) || 'Ошибка запроса.' }, error && error.status ? error.status : 502);
      });
  };

  setupStaticUi();
})();
