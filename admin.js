/* ==========================================================================
   admin.js — панель управления сайтом «Сыктывкар» для OMSI 2.
   Авторизация через HttpOnly-cookie, разделы: обзор, новости, медиатека,
   карта и локации, автобус, сайт и FAQ, сообщения.
   ========================================================================== */

(() => {
  'use strict';

  const PROJECT_LABEL = { map: 'Карта', bus: 'Автобус', project: 'Проект' };
  const LOC_STATUS = { ready: 'Готово', wip: 'В разработке', planned: 'В планах' };
  const LOC_BADGE = { ready: 'badge-green', wip: 'badge-amber', planned: 'badge-muted' };
  const FEATURE_STATUS = { done: 'Готово', wip: 'В работе', planned: 'В планах' };
  const NEWS_STATUS = {
    published: { label: 'Опубликовано', badge: 'badge-green' },
    scheduled: { label: 'Запланировано', badge: 'badge-amber' },
    draft: { label: 'Черновик', badge: 'badge-muted' }
  };
  const TABS = {
    overview: { title: 'Обзор', subtitle: 'Сводка по сайту и последние события' },
    news: { title: 'Новости', subtitle: 'Публикации, черновики, отложенные выходы и категории' },
    media: { title: 'Медиатека', subtitle: 'Загрузка изображений и управление файлами' },
    map: { title: 'Карта и локации', subtitle: 'Описание карты, готовность, ссылка на скачивание и локации' },
    bus: { title: 'Автобус', subtitle: 'Страница Lotus 105 C02: описание, характеристики и функции' },
    site: { title: 'Сайт и FAQ', subtitle: 'Первый экран, контакты, соцсети, дисклеймер и частые вопросы' },
    messages: { title: 'Сообщения', subtitle: 'Обращения, отправленные через форму на сайте' }
  };

  const state = {
    me: null,
    tab: 'overview',
    categories: [],
    news: [],
    media: [],
    locations: [],
    faqs: [],
    messages: [],
    settings: { site: {}, map: {}, bus: {} },
    editor: null,
    locEditor: null,
    faqEditor: null,
    picker: null,
    siteHero: ''
  };

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

  /* --------------------------------------------------------------------------
     Базовые помощники
     -------------------------------------------------------------------------- */
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function api(path, options) {
    const opts = Object.assign({ credentials: 'same-origin' }, options || {});
    const headers = Object.assign({ Accept: 'application/json' }, opts.headers || {});
    if (opts.body && typeof opts.body === 'string') headers['Content-Type'] = 'application/json';
    opts.headers = headers;
    const response = await fetch(path, opts);
    let data = null;
    try { data = await response.json(); } catch (_) { data = null; }
    if (!response.ok) {
      if (response.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/me') {
        showLogin('Сессия истекла. Войдите заново.');
      }
      const error = new Error((data && data.error) || ('Ошибка запроса (' + response.status + ').'));
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function toast(message) {
    const node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('show');
    window.clearTimeout(toast.timer);
    const duration = Math.max(3400, Math.min(12000, String(message || '').length * 80));
    toast.timer = window.setTimeout(() => node.classList.remove('show'), duration);
  }

  function fmtDateTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      .format(date).replace(/\s*г\./, '');
  }

  function fmtDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' })
      .format(date).replace(/\s*г\./, '');
  }

  function toLocalInput(iso) {
    const date = iso ? new Date(iso) : new Date();
    const safe = Number.isNaN(date.getTime()) ? new Date() : date;
    const pad = (value) => String(value).padStart(2, '0');
    return safe.getFullYear() + '-' + pad(safe.getMonth() + 1) + '-' + pad(safe.getDate()) + 'T' + pad(safe.getHours()) + ':' + pad(safe.getMinutes());
  }

  function fromLocalInput(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
  }

  function bytesLabel(size) {
    const bytes = Number(size) || 0;
    if (bytes < 1024) return bytes + ' Б';
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' КБ';
    return (bytes / (1024 * 1024)).toFixed(1) + ' МБ';
  }

  function safeUrl(url) {
    const value = String(url || '');
    if (/^\/?(uploads|assets)\/[A-Za-z0-9_\-./]+$/.test(value) && !value.includes('..')) return value;
    return '';
  }

  function updateUnread(count) {
    const badge = $('#messagesBadge');
    if (!badge) return;
    const value = Number(count) || 0;
    badge.hidden = value <= 0;
    badge.textContent = String(value);
  }

  function setPreview(slot, url, emptyText) {
    const node = $('[data-preview="' + slot + '"]');
    if (!node) return;
    const safe = safeUrl(url);
    node.innerHTML = safe
      ? `<img src="${esc(safe)}" alt="">`
      : `<span class="preview-empty">${esc(emptyText || 'Не выбрано')}</span>`;
  }

  function previewHtml(url, emptyText) {
    const safe = safeUrl(url);
    return safe
      ? `<img src="${esc(safe)}" alt="">`
      : `<span class="preview-empty">${esc(emptyText || 'Не выбрано')}</span>`;
  }

  /* --------------------------------------------------------------------------
     Модальные окна и оверлеи (оверлей открывается поверх модального окна)
     -------------------------------------------------------------------------- */
  function syncModalClass() {
    const root = $('#modalRoot');
    const overlay = $('#overlayRoot');
    const anyOpen = (root && !root.hidden) || (overlay && !overlay.hidden);
    document.body.classList.toggle('modal-open', Boolean(anyOpen));
  }

  function openModal(title, html) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = html;
    $('#modalRoot').hidden = false;
    syncModalClass();
    const body = $('#modalBody');
    if (body) body.scrollTop = 0;
  }

  function closeModal() {
    const root = $('#modalRoot');
    if (!root) return;
    root.hidden = true;
    $('#modalBody').innerHTML = '';
    state.editor = null;
    state.locEditor = null;
    state.faqEditor = null;
    syncModalClass();
  }

  function openOverlay(title, html, wide) {
    $('#overlayTitle').textContent = title;
    $('#overlayBody').innerHTML = html;
    $('#overlayDialog').classList.toggle('modal-wide', Boolean(wide));
    $('#overlayRoot').hidden = false;
    syncModalClass();
    const body = $('#overlayBody');
    if (body) body.scrollTop = 0;
  }

  function closeOverlay() {
    const root = $('#overlayRoot');
    if (!root) return;
    root.hidden = true;
    $('#overlayBody').innerHTML = '';
    state.picker = null;
    syncModalClass();
  }

  /* --------------------------------------------------------------------------
     Авторизация
     -------------------------------------------------------------------------- */
  function showLogin(message) {
    closeModal();
    closeOverlay();
    state.me = null;
    document.body.classList.remove('sidebar-open');
    const app = $('#adminApp');
    const login = $('#loginScreen');
    if (app) app.hidden = true;
    if (login) login.hidden = false;
    const error = $('#loginError');
    if (error) error.textContent = message || '';
    const user = $('#loginUser');
    if (user) user.focus();
  }

  function showApp() {
    const app = $('#adminApp');
    const login = $('#loginScreen');
    if (login) login.hidden = true;
    if (app) app.hidden = false;
    const badge = $('#adminLogin');
    if (badge) badge.textContent = state.me ? state.me.login : '';
    setTab('overview');
  }

  async function handleLogin(form) {
    const error = $('#loginError');
    if (error) error.textContent = '';
    const login = String(form.login.value || '').trim();
    const password = String(form.password.value || '');
    const data = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ login, password }) });
    state.me = { login: data.login || login };
    form.reset();
    showApp();
  }

  async function doLogout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } catch (_) { /* выходим в любом случае */ }
    showLogin('');
    toast('Вы вышли из панели управления');
  }

  /* --------------------------------------------------------------------------
     Навигация по разделам
     -------------------------------------------------------------------------- */
  const loaders = {
    overview: loadOverview,
    news: loadNews,
    media: loadMedia,
    map: loadMap,
    bus: loadBus,
    site: loadSite,
    messages: loadMessages
  };

  async function setTab(tab) {
    if (!TABS[tab] || !state.me) return;
    state.tab = tab;
    closeModal();
    closeOverlay();
    document.body.classList.remove('sidebar-open');
    $$('.side-link').forEach((button) => {
      const active = button.getAttribute('data-tab') === tab;
      button.classList.toggle('active', active);
      if (active) button.setAttribute('aria-current', 'page'); else button.removeAttribute('aria-current');
    });
    $('#pageTitle').textContent = TABS[tab].title;
    $('#pageSubtitle').textContent = TABS[tab].subtitle;
    const content = $('#adminContent');
    content.innerHTML = '<div class="admin-loading">Загрузка данных…</div>';
    try {
      await loaders[tab]();
    } catch (error) {
      content.innerHTML = `
        <div class="a-card">
          <div class="empty">
            <strong>Не удалось загрузить раздел</strong>
            ${esc(error.message || 'Попробуйте обновить страницу.')}
            <div style="margin-top:14px"><button class="btn btn-ghost btn-sm" type="button" data-action="retry-tab">Повторить</button></div>
          </div>
        </div>`;
    }
  }

  async function refreshCurrentTab() {
    try {
      await loaders[state.tab]();
    } catch (error) {
      toast(error.message || 'Не удалось обновить данные');
    }
  }

  /* --------------------------------------------------------------------------
     Обзор
     -------------------------------------------------------------------------- */
  function statTile(value, label) {
    return `<div class="stat-tile"><div class="stat-num">${Number(value) || 0}</div><div class="stat-name">${esc(label)}</div></div>`;
  }

  function newsStatusBadge(item) {
    const info = NEWS_STATUS[item.effectiveStatus] || NEWS_STATUS.draft;
    return `<span class="badge ${info.badge}">${esc(info.label)}</span>`;
  }

  function newsRow(item) {
    const cover = safeUrl(item.cover);
    const thumb = cover
      ? `<span class="thumb"><img src="${esc(cover)}" alt=""></span>`
      : `<span class="thumb">нет фото</span>`;
    const category = item.category && item.category.name ? item.category.name : 'Без категории';
    return `
      <tr>
        <td>
          <div class="cell-media">${thumb}<div><div class="cell-title">${esc(item.title)}</div><div class="cell-sub">${esc(category)}</div></div></div>
        </td>
        <td>${esc(PROJECT_LABEL[item.project] || 'Проект')}</td>
        <td>${newsStatusBadge(item)}</td>
        <td>${esc(fmtDateTime(item.publishedAt))}</td>
        <td class="col-actions">
          <div class="cell-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-action="edit-news" data-id="${item.id}">Изменить</button>
            <button class="btn btn-danger btn-sm" type="button" data-action="delete-news" data-id="${item.id}">Удалить</button>
          </div>
        </td>
      </tr>`;
  }

  function newsTable(items) {
    return `
      <div class="a-table-wrap">
        <table class="a-table">
          <thead><tr><th>Публикация</th><th>Проект</th><th>Статус</th><th>Дата публикации</th><th class="col-actions">Действия</th></tr></thead>
          <tbody>${items.map(newsRow).join('')}</tbody>
        </table>
      </div>`;
  }

  async function loadOverview() {
    const data = await api('/api/admin/overview');
    const s = data.stats || {};
    const news = data.recentNews || [];
    const messages = data.recentMessages || [];
    updateUnread(s.unreadMessages);
    const content = $('#adminContent');
    content.innerHTML = `
      <div class="stat-grid">
        ${statTile(s.newsTotal, 'Всего публикаций')}
        ${statTile(s.published, 'Опубликовано на сайте')}
        ${statTile(s.scheduled, 'Запланировано на будущее')}
        ${statTile(s.drafts, 'Черновиков')}
        ${statTile(s.updates, 'Обновлений проекта')}
        ${statTile(s.locations, 'Локаций карты')}
        ${statTile(s.media, 'Изображений в медиатеке')}
        ${statTile(s.unreadMessages, 'Непрочитанных сообщений')}
      </div>
      <div class="two-col">
        <div class="a-card">
          <div class="a-card-head">
            <div><h2>Последние публикации</h2><p>Недавно созданные и изменённые</p></div>
            <div class="a-card-actions">
              <button class="btn btn-ghost btn-sm" type="button" data-tab-jump="news">Все новости</button>
              <button class="btn btn-primary btn-sm" type="button" data-action="new-news">＋ Новая публикация</button>
            </div>
          </div>
          ${news.length ? newsTable(news) : '<div class="empty"><strong>Публикаций пока нет</strong>Создайте первую новость — она появится на сайте после публикации.</div>'}
        </div>
        <div class="a-card">
          <div class="a-card-head">
            <div><h2>Последние сообщения</h2><p>Обратная связь с сайта · всего: ${Number(s.messages) || 0}</p></div>
            <button class="btn btn-ghost btn-sm" type="button" data-tab-jump="messages">Все сообщения</button>
          </div>
          ${messages.length ? messages.map((message) => `
            <div class="msg-card${message.isRead ? '' : ' unread'}">
              <div class="msg-head">
                <span class="msg-name">${esc(message.name)}</span>
                <span class="msg-contact">${esc(message.contact)}</span>
                ${message.isRead ? '' : '<span class="badge">Новое</span>'}
                <span class="msg-date">${esc(fmtDateTime(message.createdAt))}</span>
              </div>
              <div class="msg-body">${esc(message.body)}</div>
            </div>`).join('') : '<div class="empty"><strong>Сообщений пока нет</strong>Когда посетитель напишет через форму на сайте, сообщение появится здесь.</div>'}
        </div>
      </div>`;
  }

  /* --------------------------------------------------------------------------
     Новости: список, редактор, категории
     -------------------------------------------------------------------------- */
  async function loadNews() {
    const [cats, list] = await Promise.all([api('/api/admin/categories'), api('/api/admin/news')]);
    state.categories = cats.items || [];
    state.news = list.items || [];
    renderNewsView();
  }

  function renderNewsView() {
    const content = $('#adminContent');
    content.innerHTML = `
      <div class="a-card">
        <div class="a-card-head">
          <div><h2>Все публикации</h2><p>Черновики видны только в панели, отложенные публикации появятся на сайте автоматически в указанное время.</p></div>
          <div class="a-card-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-action="open-categories">Категории</button>
            <button class="btn btn-primary btn-sm" type="button" data-action="new-news">＋ Новая публикация</button>
          </div>
        </div>
        ${state.news.length ? newsTable(state.news) : '<div class="empty"><strong>Публикаций пока нет</strong>Создайте первую новость — она появится на сайте сразу после публикации.</div>'}
      </div>`;
  }

  function renderCoverControls() {
    const box = $('#newsCoverActions');
    if (box) {
      box.innerHTML = `<button class="btn btn-ghost btn-sm" type="button" data-action="pick-cover">Выбрать из медиатеки</button>${state.editor && state.editor.cover ? '<button class="btn btn-danger btn-sm" type="button" data-action="clear-cover">Убрать</button>' : ''}`;
    }
    setPreview('newsCover', state.editor ? state.editor.cover : '', 'Обложка не выбрана');
  }

  function renderNewsGallery() {
    const box = $('#newsGalleryEdit');
    if (!box || !state.editor) return;
    const gallery = state.editor.gallery || [];
    box.innerHTML = gallery.length
      ? `<div class="gallery-edit">${gallery.map((url, index) => `
          <div class="gallery-thumb">
            <img src="${esc(safeUrl(url))}" alt="Иллюстрация ${index + 1}">
            <button type="button" data-action="remove-gallery" data-index="${index}" aria-label="Убрать изображение ${index + 1}">✕</button>
          </div>`).join('')}</div>`
      : '<div class="preview-box"><span class="preview-empty">Галерея пуста</span></div>';
  }

  async function openNewsEditor(id) {
    try {
      if (!state.categories.length) {
        state.categories = (await api('/api/admin/categories')).items || [];
      }
      let item = null;
      if (id) {
        const data = await api('/api/admin/news/' + id);
        item = data.item;
      }
      state.editor = {
        id: item ? item.id : null,
        cover: item ? item.cover || '' : '',
        gallery: item && Array.isArray(item.gallery) ? item.gallery.slice() : []
      };
      const categoryOptions = state.categories.map((category) => `<option value="${category.id}"${item && item.categoryId === category.id ? ' selected' : ''}>${esc(category.name)}</option>`).join('');
      const projectOptions = ['map', 'bus', 'project'].map((project) => `<option value="${project}"${(item ? item.project : 'project') === project ? ' selected' : ''}>${PROJECT_LABEL[project]}</option>`).join('');
      const html = `
        <form id="newsForm">
          <div class="form-grid">
            <div class="form-field form-field-full">
              <label for="nfTitle">Заголовок *</label>
              <input class="input" id="nfTitle" name="title" type="text" required minlength="3" maxlength="160" value="${esc(item ? item.title : '')}" placeholder="О чём публикация">
            </div>
            <div class="form-field">
              <label for="nfCategory">Категория *</label>
              <select class="select" id="nfCategory" name="categoryId" required>${categoryOptions}</select>
            </div>
            <div class="form-field">
              <label for="nfProject">Проект *</label>
              <select class="select" id="nfProject" name="project" required>${projectOptions}</select>
            </div>
            <div class="form-field form-field-full">
              <label for="nfExcerpt">Краткое описание <small>— для карточки и превью</small></label>
              <textarea class="textarea" id="nfExcerpt" name="excerpt" maxlength="420" rows="2" placeholder="1–2 предложения о главном">${esc(item ? item.excerpt : '')}</textarea>
            </div>
            <div class="form-field form-field-full">
              <label for="nfBody">Текст публикации</label>
              <textarea class="textarea textarea-lg" id="nfBody" name="body" maxlength="20000" placeholder="Абзацы разделяйте пустой строкой…">${esc(item ? item.body : '')}</textarea>
              <div class="preview-actions" style="margin-top:8px">
                <button class="btn btn-ghost btn-sm" type="button" data-action="insert-photo" data-target="nfBody">＋ Вставить фото</button>
              </div>
              <div class="hint">Форматирование: <code>## Заголовок</code> — подзаголовок, <code>- пункт</code> — пункт списка с новой строки, <code>**текст**</code> — жирный. Пустая строка разделяет абзацы. Кнопка «Вставить фото» добавляет фото из медиатеки или с устройства отдельной строкой между абзацами.</div>
            </div>
            <div class="form-field">
              <label for="nfStatus">Статус *</label>
              <select class="select" id="nfStatus" name="status">
                <option value="draft"${item && item.status === 'draft' ? ' selected' : ''}>Черновик (не виден на сайте)</option>
                <option value="published"${!item || item.status === 'published' ? ' selected' : ''}>Опубликовано</option>
              </select>
            </div>
            <div class="form-field">
              <label for="nfDate">Дата и время публикации *</label>
              <input class="input" id="nfDate" name="publishedAt" type="datetime-local" required value="${toLocalInput(item ? item.publishedAt : '')}">
              <div class="hint">Будущая дата — публикация появится на сайте автоматически в это время.</div>
            </div>
            <div class="form-field form-field-full">
              <label>Обложка</label>
              <div class="preview-box">
                <div data-preview="newsCover">${previewHtml(state.editor.cover, 'Обложка не выбрана')}</div>
                <div class="preview-actions" id="newsCoverActions"></div>
              </div>
            </div>
            <div class="form-field form-field-full">
              <label>Галерея <small>— дополнительные иллюстрации к публикации</small></label>
              <div id="newsGalleryEdit"></div>
              <div class="preview-actions" style="margin-top:10px">
                <button class="btn btn-ghost btn-sm" type="button" data-action="pick-gallery">Добавить изображения</button>
              </div>
            </div>
          </div>
          <div class="form-actions">
            <button class="btn btn-primary" type="submit">${item ? 'Сохранить изменения' : 'Создать публикацию'}</button>
            <button class="btn btn-ghost" type="button" data-action="close-modal">Отмена</button>
            ${item ? `<button class="btn btn-danger" type="button" data-action="delete-news" data-id="${item.id}" style="margin-left:auto">Удалить</button>` : ''}
          </div>
        </form>`;
      openModal(item ? 'Редактирование публикации' : 'Новая публикация', html);
      renderCoverControls();
      renderNewsGallery();
    } catch (error) {
      toast(error.message || 'Не удалось открыть редактор');
    }
  }

  async function saveNewsForm(form) {
    if (!state.editor) return;
    const data = new FormData(form);
    const payload = {
      title: String(data.get('title') || '').trim(),
      categoryId: Number(data.get('categoryId')),
      project: String(data.get('project') || 'project'),
      excerpt: String(data.get('excerpt') || '').trim(),
      body: String(data.get('body') || ''),
      status: String(data.get('status') || 'draft'),
      publishedAt: fromLocalInput(String(data.get('publishedAt') || '')),
      cover: state.editor.cover || '',
      gallery: state.editor.gallery || []
    };
    const id = state.editor.id;
    if (id) {
      await api('/api/admin/news/' + id, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await api('/api/admin/news', { method: 'POST', body: JSON.stringify(payload) });
    }
    closeModal();
    toast(id ? 'Публикация обновлена' : 'Публикация создана');
    await refreshCurrentTab();
  }

  async function deleteNews(id) {
    const item = (state.news || []).find((row) => row.id === id);
    const title = item ? '«' + item.title + '»' : '№ ' + id;
    if (!window.confirm('Удалить публикацию ' + title + '? Это действие нельзя отменить.')) return;
    await api('/api/admin/news/' + id, { method: 'DELETE' });
    if (!$('#modalRoot').hidden && state.editor && state.editor.id === id) closeModal();
    toast('Публикация удалена');
    await refreshCurrentTab();
  }

  function renderCategoriesOverlay() {
    const rows = state.categories.map((category) => `
      <div class="cat-row">
        <input class="input" type="text" value="${esc(category.name)}" data-cat-name="${category.id}" maxlength="40" aria-label="Название категории">
        <span class="cat-usage">публикаций: ${Number(category.usageCount) || 0}</span>
        <button class="btn btn-ghost btn-sm" type="button" data-action="cat-save" data-id="${category.id}">Сохранить</button>
        <button class="btn btn-danger btn-sm" type="button" data-action="cat-delete" data-id="${category.id}" aria-label="Удалить категорию">✕</button>
      </div>`).join('');
    openOverlay('Категории публикаций', `
      <p class="hint" style="margin-bottom:14px">Переименуйте категорию или добавьте новую. Удалить можно только категорию без публикаций; в системе должна остаться хотя бы одна категория.</p>
      <div>${rows || '<div class="empty">Категорий пока нет</div>'}</div>
      <div class="overlay-divider"></div>
      <form id="catAddForm" class="cat-row">
        <input class="input" name="name" type="text" required minlength="2" maxlength="40" placeholder="Название новой категории">
        <button class="btn btn-primary btn-sm" type="submit">Добавить</button>
      </form>`, true);
  }

  async function openCategoriesOverlay() {
    try {
      const data = await api('/api/admin/categories');
      state.categories = data.items || [];
      renderCategoriesOverlay();
    } catch (error) {
      toast(error.message);
    }
  }

  async function reloadCategories() {
    const data = await api('/api/admin/categories');
    state.categories = data.items || [];
    const select = $('#nfCategory');
    if (select) {
      const current = select.value;
      select.innerHTML = state.categories.map((category) => `<option value="${category.id}">${esc(category.name)}</option>`).join('');
      if (state.categories.some((category) => String(category.id) === String(current))) select.value = current;
    }
  }

  async function categoriesChanged() {
    renderCategoriesOverlay();
    if ($('#modalRoot').hidden && state.tab === 'news') {
      try { await loadNews(); } catch (_) { /* список обновится при следующем открытии */ }
    }
  }

  async function saveCategory(id) {
    const input = $('[data-cat-name="' + id + '"]');
    if (!input) return;
    const name = input.value.trim();
    if (name.length < 2) { toast('Название категории — от 2 до 40 символов'); input.focus(); return; }
    await api('/api/admin/categories/' + id, { method: 'PUT', body: JSON.stringify({ name }) });
    await reloadCategories();
    toast('Категория переименована');
    await categoriesChanged();
  }

  async function deleteCategory(id) {
    const category = state.categories.find((item) => item.id === id);
    if (!window.confirm('Удалить категорию «' + (category ? category.name : id) + '»?')) return;
    await api('/api/admin/categories/' + id, { method: 'DELETE' });
    await reloadCategories();
    toast('Категория удалена');
    await categoriesChanged();
  }

  async function addCategory(form) {
    const input = form.elements.name;
    const name = String(input.value || '').trim();
    if (name.length < 2) { toast('Название категории — от 2 до 40 символов'); input.focus(); return; }
    await api('/api/admin/categories', { method: 'POST', body: JSON.stringify({ name }) });
    await reloadCategories();
    toast('Категория добавлена');
    await categoriesChanged();
  }

  /* --------------------------------------------------------------------------
     Выбор изображений из медиатеки
     -------------------------------------------------------------------------- */
  async function openMediaPicker(options) {
    try {
      const data = await api('/api/admin/media');
      state.picker = {
        items: data.items || [],
        selected: new Set(),
        multiple: Boolean(options.multiple),
        filter: options.filter || 'all',
        onSelect: options.onSelect
      };
      renderPicker();
    } catch (error) {
      toast(error.message || 'Не удалось открыть медиатеку');
    }
  }

  function renderPicker() {
    const picker = state.picker;
    if (!picker) return;
    const items = picker.items.filter((item) => picker.filter === 'all' || item.project === picker.filter);
    const grid = items.length
      ? `<div class="picker-grid">${items.map((item) => `
          <button class="picker-item${picker.selected.has(item.id) ? ' selected' : ''}" type="button" data-action="pick-media-item" data-id="${item.id}">
            <img src="${esc(safeUrl(item.url))}" alt="${esc(item.title)}" loading="lazy">
            <span>${esc(item.title)}</span>
          </button>`).join('')}</div>`
      : '<div class="empty"><strong>В этом разделе пока нет изображений</strong>Загрузите файлы во вкладке «Медиатека» или выберите другой раздел в фильтре.</div>';
    openOverlay('Выбор изображения из медиатеки', `
      <div class="picker-bar">
        <span class="hint">${picker.multiple ? 'Отметьте одно или несколько изображений, затем нажмите «Выбрать отмеченные».' : 'Нажмите на изображение, чтобы выбрать его.'} Свои фото можно загрузить прямо здесь.</span>
        <div class="picker-actions">
          <label class="btn btn-ghost btn-sm picker-upload" for="pickerUpload">＋ Загрузить свои фото</label>
          <input id="pickerUpload" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" multiple hidden>
          <select class="select" id="pickerFilter" aria-label="Фильтр по разделу">
            <option value="all"${picker.filter === 'all' ? ' selected' : ''}>Все разделы</option>
            <option value="map"${picker.filter === 'map' ? ' selected' : ''}>Карта</option>
            <option value="bus"${picker.filter === 'bus' ? ' selected' : ''}>Автобус</option>
            <option value="project"${picker.filter === 'project' ? ' selected' : ''}>Проект</option>
          </select>
        </div>
      </div>
      ${grid}
      ${picker.multiple ? `<div class="picker-foot"><span class="picker-count" id="pickerCount">Выбрано: ${picker.selected.size}</span><button class="btn btn-primary btn-sm" type="button" data-action="confirm-media-pick">Выбрать отмеченные</button></div>` : ''}
    `, true);
  }

  function pickMediaItem(button, id) {
    const picker = state.picker;
    if (!picker) return;
    const item = picker.items.find((row) => row.id === id);
    if (!item) return;
    if (picker.multiple) {
      if (picker.selected.has(id)) picker.selected.delete(id); else picker.selected.add(id);
      button.classList.toggle('selected', picker.selected.has(id));
      const counter = $('#pickerCount');
      if (counter) counter.textContent = 'Выбрано: ' + picker.selected.size;
    } else {
      const callback = picker.onSelect;
      closeOverlay();
      callback(item);
    }
  }

  function confirmMediaPick() {
    const picker = state.picker;
    if (!picker) return;
    const items = picker.items.filter((item) => picker.selected.has(item.id));
    if (!items.length) { toast('Отметьте хотя бы одно изображение'); return; }
    const callback = picker.onSelect;
    closeOverlay();
    callback(items);
  }

  async function uploadFromPicker(fileList) {
    const picker = state.picker;
    if (!picker) return;
    const files = Array.from(fileList || []);
    if (!files.length) return;
    if (files.length > 12) { toast('За один раз можно загрузить не больше 12 файлов'); return; }
    const tooBig = files.find((file) => file.size > 10 * 1024 * 1024);
    if (tooBig) { toast('Файл «' + tooBig.name + '» больше 10 МБ'); return; }
    const input = $('#pickerUpload');
    if (input) input.disabled = true;
    const project = picker.filter !== 'all' ? picker.filter : 'project';
    const body = new FormData();
    files.forEach((file) => body.append('files', file, file.name));
    body.append('project', project);
    toast('Загружаем фото…');
    try {
      const data = await api('/api/admin/media', { method: 'POST', body });
      const uploaded = data.items || [];
      const skipped = Number(data.skipped) || 0;
      if (!uploaded.length) { toast('Среди файлов нет изображений поддерживаемого формата'); return; }
      picker.items = uploaded.concat(picker.items.filter((item) => !uploaded.some((row) => row.id === item.id)));
      if (picker.multiple) {
        uploaded.forEach((item) => picker.selected.add(item.id));
        renderPicker();
        toast('Загружено фото: ' + uploaded.length + (skipped ? '. Пропущено: ' + skipped : '') + '. Отмечено для выбора');
      } else if (uploaded.length === 1) {
        const callback = picker.onSelect;
        closeOverlay();
        callback(uploaded[0]);
        toast('Фото загружено и выбрано');
      } else {
        renderPicker();
        toast('Загружено фото: ' + uploaded.length + (skipped ? '. Пропущено: ' + skipped : '') + '. Выберите нужное из списка');
      }
    } catch (error) {
      toast(error.message || 'Не удалось загрузить фото');
      const uploadInput = $('#pickerUpload');
      if (uploadInput) { uploadInput.disabled = false; uploadInput.value = ''; }
    }
  }

  async function insertPhotoIntoField(targetId) {
    const textarea = document.getElementById(targetId);
    if (!textarea) { toast('Поле для вставки не найдено'); return; }
    await openMediaPicker({
      multiple: false,
      filter: 'all',
      onSelect: (item) => {
        const alt = String(item.title || 'Фото').replace(/[\[\]\r\n]+/g, ' ').trim() || 'Фото';
        const rawUrl = String(item.url || '');
        if (!rawUrl) { toast('Не удалось получить ссылку на фото'); return; }
        // В тексте ссылка должна быть относительной: так фото работает и на GitHub Pages, и локально.
        const url = rawUrl.replace(/^\/(uploads|assets)\//, '$1/');
        const value = textarea.value;
        const start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : value.length;
        const end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : start;
        const before = value.slice(0, start);
        const after = value.slice(end);
        const padBefore = before === '' || before.endsWith('\n\n') ? '' : (before.endsWith('\n') ? '\n' : '\n\n');
        const padAfter = after === '' || after.startsWith('\n\n') ? '' : (after.startsWith('\n') ? '\n' : '\n\n');
        const snippet = padBefore + '![' + alt + '](' + url + ')' + padAfter;
        textarea.value = before + snippet + after;
        const caret = before.length + snippet.length;
        textarea.focus();
        textarea.setSelectionRange(caret, caret);
        toast('Фото вставлено в текст');
      }
    });
  }

  /* --------------------------------------------------------------------------
     Медиатека
     -------------------------------------------------------------------------- */
  async function loadMedia() {
    const data = await api('/api/admin/media');
    state.media = data.items || [];
    renderMediaView();
  }

  function mediaCard(item) {
    const url = safeUrl(item.url);
    return `
      <article class="media-card">
        <div class="media-card-img">
          <img src="${esc(url)}" alt="${esc(item.title)}" loading="lazy">
          ${item.builtin ? '<span class="badge">Встроенная иллюстрация</span>' : ''}
        </div>
        <div class="media-card-body">
          <div class="media-card-title">${esc(item.title)}</div>
          <div class="media-card-meta">
            <span>${esc(PROJECT_LABEL[item.project] || 'Проект')}</span>
            ${item.builtin ? '' : `<span>${esc(bytesLabel(item.size))}</span>`}
            <span>${esc(fmtDate(item.createdAt))}</span>
          </div>
          <div class="media-card-actions">
            <button class="btn btn-ghost btn-sm" type="button" data-action="copy-media-url" data-url="${esc(url)}">Скопировать URL</button>
            <button class="btn btn-ghost btn-sm" type="button" data-action="edit-media" data-id="${item.id}">Изменить</button>
            ${item.builtin ? '' : `<button class="btn btn-danger btn-sm" type="button" data-action="delete-media" data-id="${item.id}">Удалить</button>`}
          </div>
        </div>
      </article>`;
  }

  function renderMediaView() {
    const content = $('#adminContent');
    content.innerHTML = `
      <div class="a-card">
        <div class="a-card-head">
          <div><h2>Загрузить изображения</h2><p>JPG, PNG, WebP, GIF или AVIF. До 10 МБ на файл и не больше 12 файлов за раз. Формат проверяется по содержимому файла.</p></div>
        </div>
        <form id="mediaUploadForm" class="upload-row">
          <div class="form-field">
            <label for="mediaFiles">Файлы изображений *</label>
            <input class="input" id="mediaFiles" name="files" type="file" multiple required accept="image/jpeg,image/png,image/webp,image/gif,image/avif">
          </div>
          <div class="form-field" style="max-width:220px">
            <label for="mediaProject">Раздел</label>
            <select class="select" id="mediaProject" name="project">
              <option value="map">Карта</option>
              <option value="bus">Автобус</option>
              <option value="project" selected>Проект</option>
            </select>
          </div>
          <button class="btn btn-primary" id="mediaUploadBtn" type="submit">Загрузить</button>
        </form>
        <div class="hint" id="mediaUploadNote" style="margin-top:10px">После загрузки изображения появятся в списке ниже и станут доступны для выбора в новостях, локациях и настройках сайта. Свои фото также можно загрузить прямо в окне выбора и вставить в текст кнопкой «Вставить фото».</div>
      </div>

      <div class="a-card">
        <div class="a-card-head">
          <div><h2>Все изображения</h2><p>Всего файлов: ${state.media.length}. Встроенные иллюстрации защищены от удаления, а используемые на сайте файлы удалить нельзя, пока вы их не замените.</p></div>
        </div>
        ${state.media.length
          ? `<div class="media-grid">${state.media.map(mediaCard).join('')}</div>`
          : '<div class="empty"><strong>Медиатека пуста</strong>Загрузите первое изображение через форму выше.</div>'}
      </div>`;
  }

  function openMediaEdit(id) {
    const item = (state.media || []).find((row) => row.id === id);
    if (!item) { toast('Изображение не найдено в списке'); return; }
    const html = `
      <form id="mediaEditForm" data-id="${item.id}">
        <div class="form-field">
          <label>Предпросмотр</label>
          <div class="preview-box"><img src="${esc(safeUrl(item.url))}" alt="${esc(item.title)}" style="width:200px;height:128px"></div>
        </div>
        <div class="form-field">
          <label for="meTitle">Название *</label>
          <input class="input" id="meTitle" name="title" type="text" required minlength="1" maxlength="100" value="${esc(item.title)}">
        </div>
        <div class="form-field">
          <label for="meProject">Раздел</label>
          <select class="select" id="meProject" name="project">
            <option value="map"${item.project === 'map' ? ' selected' : ''}>Карта</option>
            <option value="bus"${item.project === 'bus' ? ' selected' : ''}>Автобус</option>
            <option value="project"${item.project === 'project' ? ' selected' : ''}>Проект</option>
          </select>
        </div>
        <div class="form-actions">
          <button class="btn btn-primary" type="submit">Сохранить</button>
          <button class="btn btn-ghost" type="button" data-action="close-modal">Отмена</button>
        </div>
      </form>`;
    openModal(item.builtin ? 'Встроенная иллюстрация' : 'Редактирование изображения', html);
  }

  async function uploadMedia(form) {
    const input = form.elements.files;
    const files = input && input.files ? Array.from(input.files) : [];
    if (!files.length) { toast('Выберите файлы изображений'); return; }
    if (files.length > 12) { toast('За один раз можно загрузить не больше 12 файлов'); return; }
    const tooBig = files.find((file) => file.size > 10 * 1024 * 1024);
    if (tooBig) { toast('Файл «' + tooBig.name + '» больше 10 МБ'); return; }
    const body = new FormData();
    files.forEach((file) => body.append('files', file, file.name));
    body.append('project', String(form.elements.project.value || 'project'));
    const button = $('#mediaUploadBtn');
    if (button) { button.disabled = true; button.textContent = 'Загружаем…'; }
    try {
      const data = await api('/api/admin/media', { method: 'POST', body });
      const uploaded = (data.items || []).length;
      const skipped = Number(data.skipped) || 0;
      toast('Загружено изображений: ' + uploaded + (skipped ? '. Пропущено файлов: ' + skipped : ''));
      await loadMedia();
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Загрузить'; }
    }
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        try {
          await navigator.clipboard.writeText(text);
          toast('Ссылка скопирована');
          return;
        } catch (_) { /* переходим к запасному способу */ }
      }
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      toast(copied ? 'Ссылка скопирована' : 'Не удалось скопировать ссылку');
    } catch (_) {
      toast('Не удалось скопировать ссылку');
    }
  }

  /* --------------------------------------------------------------------------
     Карта и локации
     -------------------------------------------------------------------------- */
  async function loadMap() {
    const [media, settings, locations] = await Promise.all([
      api('/api/admin/media'),
      api('/api/admin/settings'),
      api('/api/admin/locations')
    ]);
    state.media = media.items || [];
    state.settings = settings;
    state.locations = locations.items || [];
    renderMapView();
  }

  function renderMapView() {
    const map = state.settings.map || {};
    const plans = Array.isArray(map.plans) ? map.plans.join('\n') : '';
    const content = $('#adminContent');
    content.innerHTML = `
      <div class="a-card">
        <div class="a-card-head">
          <div><h2>Страница карты</h2><p>Тексты, версия, готовность и ссылка на скачивание. Изменения появятся на сайте сразу после сохранения.</p></div>
        </div>
        <form id="mapForm">
          <div class="form-grid">
            <div class="form-field">
              <label for="mapTitle">Название карты *</label>
              <input class="input" id="mapTitle" name="title" type="text" required maxlength="100" value="${esc(map.title || '')}">
            </div>
            <div class="form-field">
              <label for="mapVersion">Версия</label>
              <input class="input" id="mapVersion" name="version" type="text" maxlength="30" value="${esc(map.version || '')}" placeholder="например, 0.4.2">
            </div>
            <div class="form-field">
              <label for="mapStatus">Статус</label>
              <input class="input" id="mapStatus" name="status" type="text" maxlength="80" value="${esc(map.status || '')}" placeholder="В разработке">
            </div>
            <div class="form-field">
              <label for="mapProgress">Готовность, % *</label>
              <input class="input" id="mapProgress" name="progress" type="number" required min="0" max="100" step="1" value="${Number.isFinite(Number(map.progress)) ? Number(map.progress) : 0}">
            </div>
            <div class="form-field form-field-full">
              <label for="mapTagline">Подзаголовок</label>
              <input class="input" id="mapTagline" name="tagline" type="text" maxlength="180" value="${esc(map.tagline || '')}">
            </div>
            <div class="form-field form-field-full">
              <label for="mapDescription">Описание</label>
              <textarea class="textarea" id="mapDescription" name="description" maxlength="2500" rows="4">${esc(map.description || '')}</textarea>
              <div class="preview-actions" style="margin-top:8px">
                <button class="btn btn-ghost btn-sm" type="button" data-action="insert-photo" data-target="mapDescription">＋ Вставить фото</button>
              </div>
            </div>
            <div class="form-field">
              <label for="mapDownloadUrl">Ссылка на скачивание <small>— оставьте пустой, если сборки ещё нет</small></label>
              <input class="input" id="mapDownloadUrl" name="downloadUrl" type="url" maxlength="500" value="${esc(map.downloadUrl || '')}" placeholder="https://…">
            </div>
            <div class="form-field">
              <label for="mapDownloadNote">Примечание к скачиванию</label>
              <input class="input" id="mapDownloadNote" name="downloadNote" type="text" maxlength="400" value="${esc(map.downloadNote || '')}">
            </div>
            <div class="form-field form-field-full">
              <label for="mapPlans">Планы развития <small>— по одному пункту на строку, максимум 20</small></label>
              <textarea class="textarea" id="mapPlans" name="plans" rows="5" placeholder="Что появится в следующих обновлениях">${esc(plans)}</textarea>
            </div>
          </div>
          <div class="form-actions">
            <button class="btn btn-primary" type="submit">Сохранить настройки карты</button>
          </div>
        </form>
      </div>

      <div class="a-card">
        <div class="a-card-head">
          <div><h2>Локации</h2><p>Готовые участки, территории в работе и планы. Порядок вывода — по возрастанию числа «Порядок».</p></div>
          <div class="a-card-actions">
            <button class="btn btn-primary btn-sm" type="button" data-action="new-location">＋ Новая локация</button>
          </div>
        </div>
        <div id="locationsBlock"></div>
      </div>`;
    renderLocationsBlock();
  }

  function renderLocationsBlock() {
    const block = $('#locationsBlock');
    if (!block) return;
    const items = state.locations || [];
    if (!items.length) {
      block.innerHTML = '<div class="empty"><strong>Локаций пока нет</strong>Добавьте первый участок карты — он появится в списке на странице «Карта».</div>';
      return;
    }
    block.innerHTML = `
      <div class="a-table-wrap">
        <table class="a-table">
          <thead><tr><th>Локация</th><th>Статус</th><th>Метка</th><th>Порядок</th><th class="col-actions">Действия</th></tr></thead>
          <tbody>${items.map((item) => `
            <tr>
              <td>
                <div class="cell-media">
                  <span class="thumb">${item.image ? `<img src="${esc(safeUrl(item.image))}" alt="">` : 'нет фото'}</span>
                  <div><div class="cell-title">${esc(item.name)}</div><div class="cell-sub">${esc(item.description || 'Без описания')}</div></div>
                </div>
              </td>
              <td><span class="badge ${LOC_BADGE[item.status] || 'badge-muted'}">${esc(LOC_STATUS[item.status] || item.status)}</span></td>
              <td>${esc(item.tag || '—')}</td>
              <td>${Number(item.sortOrder) || 0}</td>
              <td class="col-actions">
                <div class="cell-actions">
                  <button class="btn btn-ghost btn-sm" type="button" data-action="edit-location" data-id="${item.id}">Изменить</button>
                  <button class="btn btn-danger btn-sm" type="button" data-action="delete-location" data-id="${item.id}">Удалить</button>
                </div>
              </td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
  }

  async function reloadLocations() {
    const data = await api('/api/admin/locations');
    state.locations = data.items || [];
    renderLocationsBlock();
  }

  function openLocationEditor(id) {
    const item = id ? (state.locations || []).find((row) => row.id === id) : null;
    if (id && !item) { toast('Локация не найдена'); return; }
    state.locEditor = { id: item ? item.id : null, image: item ? item.image || '' : '' };
    const statusOptions = Object.keys(LOC_STATUS).map((key) => `<option value="${key}"${(item ? item.status : 'planned') === key ? ' selected' : ''}>${LOC_STATUS[key]}</option>`).join('');
    const html = `
      <form id="locationForm">
        <div class="form-grid">
          <div class="form-field form-field-full">
            <label for="locName">Название локации *</label>
            <input class="input" id="locName" name="name" type="text" required minlength="2" maxlength="120" value="${esc(item ? item.name : '')}" placeholder="например, Центр города">
          </div>
          <div class="form-field">
            <label for="locStatus">Статус *</label>
            <select class="select" id="locStatus" name="status" required>${statusOptions}</select>
          </div>
          <div class="form-field">
            <label for="locTag">Метка <small>— короткая подпись на карточке</small></label>
            <input class="input" id="locTag" name="tag" type="text" maxlength="50" value="${esc(item ? item.tag || '' : '')}" placeholder="Центр · Сысола">
          </div>
          <div class="form-field">
            <label for="locSort">Порядок вывода</label>
            <input class="input" id="locSort" name="sortOrder" type="number" min="0" max="99999" step="1" value="${item ? Number(item.sortOrder) || 0 : 0}">
          </div>
          <div class="form-field">
            <label>Изображение локации</label>
            <div class="preview-box">
              <div data-preview="locImage"></div>
              <div class="preview-actions" id="locImageActions"></div>
            </div>
          </div>
          <div class="form-field form-field-full">
            <label for="locDescription">Описание</label>
            <textarea class="textarea" id="locDescription" name="description" maxlength="1200" rows="3">${esc(item ? item.description || '' : '')}</textarea>
            <div class="preview-actions" style="margin-top:8px">
              <button class="btn btn-ghost btn-sm" type="button" data-action="insert-photo" data-target="locDescription">＋ Вставить фото</button>
            </div>
          </div>
        </div>
        <div class="form-actions">
          <button class="btn btn-primary" type="submit">${item ? 'Сохранить изменения' : 'Добавить локацию'}</button>
          <button class="btn btn-ghost" type="button" data-action="close-modal">Отмена</button>
          ${item ? `<button class="btn btn-danger" type="button" data-action="delete-location" data-id="${item.id}" style="margin-left:auto">Удалить</button>` : ''}
        </div>
      </form>`;
    openModal(item ? 'Редактирование локации' : 'Новая локация', html);
    renderLocationImageControls();
  }

  function renderLocationImageControls() {
    if (!state.locEditor) return;
    setPreview('locImage', state.locEditor.image, 'Изображение не выбрано');
    const box = $('#locImageActions');
    if (box) {
      box.innerHTML = `<button class="btn btn-ghost btn-sm" type="button" data-action="pick-location-image">Выбрать из медиатеки</button>${state.locEditor.image ? '<button class="btn btn-danger btn-sm" type="button" data-action="clear-location-image">Убрать</button>' : ''}`;
    }
  }

  async function saveLocationForm(form) {
    if (!state.locEditor) return;
    const data = new FormData(form);
    const payload = {
      name: String(data.get('name') || '').trim(),
      tag: String(data.get('tag') || '').trim(),
      status: String(data.get('status') || 'planned'),
      description: String(data.get('description') || '').trim(),
      image: state.locEditor.image || '',
      sortOrder: Number(data.get('sortOrder')) || 0
    };
    const id = state.locEditor.id;
    if (id) {
      await api('/api/admin/locations/' + id, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await api('/api/admin/locations', { method: 'POST', body: JSON.stringify(payload) });
    }
    closeModal();
    toast(id ? 'Локация обновлена' : 'Локация добавлена');
    await reloadLocations();
  }

  async function deleteLocation(id) {
    const item = (state.locations || []).find((row) => row.id === id);
    if (!window.confirm('Удалить локацию «' + (item ? item.name : id) + '»?')) return;
    await api('/api/admin/locations/' + id, { method: 'DELETE' });
    if (!$('#modalRoot').hidden && state.locEditor && state.locEditor.id === id) closeModal();
    toast('Локация удалена');
    await reloadLocations();
  }

  async function saveMapForm(form) {
    const data = new FormData(form);
    const payload = {
      title: String(data.get('title') || '').trim(),
      tagline: String(data.get('tagline') || '').trim(),
      description: String(data.get('description') || '').trim(),
      version: String(data.get('version') || '').trim(),
      status: String(data.get('status') || '').trim(),
      progress: Number(data.get('progress')),
      downloadUrl: String(data.get('downloadUrl') || '').trim(),
      downloadNote: String(data.get('downloadNote') || '').trim(),
      plans: String(data.get('plans') || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
    };
    const result = await api('/api/admin/settings/map', { method: 'PUT', body: JSON.stringify(payload) });
    state.settings.map = result.map;
    toast('Настройки карты сохранены');
  }

  /* --------------------------------------------------------------------------
     Автобус
     -------------------------------------------------------------------------- */
  async function loadBus() {
    const [media, settings] = await Promise.all([api('/api/admin/media'), api('/api/admin/settings')]);
    state.media = media.items || [];
    state.settings = settings;
    renderBusView();
  }

  function specRow(spec) {
    return `
      <div class="dyn-row">
        <input class="input" type="text" data-spec="label" maxlength="60" placeholder="Характеристика" aria-label="Название характеристики" value="${esc(spec.label || '')}">
        <input class="input wide" type="text" data-spec="value" maxlength="140" placeholder="Значение" aria-label="Значение характеристики" value="${esc(spec.value || '')}">
        <button class="icon-btn dyn-remove" type="button" data-action="remove-spec-row" aria-label="Убрать характеристику">✕</button>
      </div>`;
  }

  function featureRow(feature) {
    const status = feature.status || 'planned';
    const options = ['done', 'wip', 'planned'].map((key) => `<option value="${key}"${status === key ? ' selected' : ''}>${FEATURE_STATUS[key]}</option>`).join('');
    return `
      <div class="dyn-row">
        <input class="input wide" type="text" data-feature="title" maxlength="120" placeholder="Название функции" aria-label="Название функции" value="${esc(feature.title || '')}">
        <select class="select" data-feature="status" style="flex:0 0 150px" aria-label="Статус функции">${options}</select>
        <input class="input wide" type="text" data-feature="note" maxlength="300" placeholder="Комментарий (необязательно)" aria-label="Комментарий к функции" value="${esc(feature.note || '')}">
        <button class="icon-btn dyn-remove" type="button" data-action="remove-feature-row" aria-label="Убрать функцию">✕</button>
      </div>`;
  }

  function renderBusView() {
    const bus = state.settings.bus || {};
    const specs = Array.isArray(bus.specs) ? bus.specs : [];
    const features = Array.isArray(bus.features) ? bus.features : [];
    const content = $('#adminContent');
    content.innerHTML = `
      <form id="busForm">
        <div class="a-card">
          <div class="a-card-head">
            <div><h2>Страница автобуса</h2><p>Общие данные, версия, готовность, процесс разработки и ссылка на скачивание.</p></div>
          </div>
          <div class="form-grid">
            <div class="form-field">
              <label for="busName">Название автобуса *</label>
              <input class="input" id="busName" name="name" type="text" required minlength="1" maxlength="80" value="${esc(bus.name || '')}">
            </div>
            <div class="form-field">
              <label for="busTagline">Подзаголовок</label>
              <input class="input" id="busTagline" name="tagline" type="text" maxlength="180" value="${esc(bus.tagline || '')}">
            </div>
            <div class="form-field">
              <label for="busVersion">Версия</label>
              <input class="input" id="busVersion" name="version" type="text" maxlength="30" value="${esc(bus.version || '')}">
            </div>
            <div class="form-field">
              <label for="busStatus">Статус</label>
              <input class="input" id="busStatus" name="status" type="text" maxlength="80" value="${esc(bus.status || '')}">
            </div>
            <div class="form-field">
              <label for="busProgress">Готовность, % *</label>
              <input class="input" id="busProgress" name="progress" type="number" required min="0" max="100" step="1" value="${Number.isFinite(Number(bus.progress)) ? Number(bus.progress) : 0}">
            </div>
            <div class="form-field">
              <label for="busDownloadUrl">Ссылка на скачивание <small>— можно оставить пустой</small></label>
              <input class="input" id="busDownloadUrl" name="downloadUrl" type="url" maxlength="500" value="${esc(bus.downloadUrl || '')}" placeholder="https://…">
            </div>
            <div class="form-field form-field-full">
              <label for="busDescription">Описание</label>
              <textarea class="textarea" id="busDescription" name="description" maxlength="3000" rows="4">${esc(bus.description || '')}</textarea>
              <div class="preview-actions" style="margin-top:8px">
                <button class="btn btn-ghost btn-sm" type="button" data-action="insert-photo" data-target="busDescription">＋ Вставить фото</button>
              </div>
            </div>
            <div class="form-field">
              <label for="busProcess">Процесс разработки</label>
              <textarea class="textarea" id="busProcess" name="process" maxlength="2000" rows="4">${esc(bus.process || '')}</textarea>
              <div class="hint">Каждое предложение с точкой, вопросом или восклицательным знаком показывается отдельным шагом.</div>
            </div>
            <div class="form-field">
              <label for="busDownloadNote">Примечание к скачиванию</label>
              <textarea class="textarea" id="busDownloadNote" name="downloadNote" maxlength="400" rows="4">${esc(bus.downloadNote || '')}</textarea>
            </div>
          </div>
        </div>

        <div class="a-card">
          <div class="a-card-head">
            <div><h2>Характеристики</h2><p>Технический паспорт: пары «характеристика — значение». Не больше 20 строк.</p></div>
          </div>
          <div class="dyn-list" id="specsList">${specs.map(specRow).join('')}</div>
          <button class="btn btn-ghost btn-sm dyn-add" type="button" data-action="add-spec-row">＋ Добавить характеристику</button>
        </div>

        <div class="a-card">
          <div class="a-card-head">
            <div><h2>Функции и системы</h2><p>Что уже готово, что в работе и что в планах. Не больше 30 строк.</p></div>
          </div>
          <div class="dyn-list" id="featuresList">${features.map(featureRow).join('')}</div>
          <button class="btn btn-ghost btn-sm dyn-add" type="button" data-action="add-feature-row">＋ Добавить функцию</button>
        </div>

        <div class="form-actions" style="position:sticky;bottom:0;padding:14px 0;background:linear-gradient(180deg,transparent,rgba(4,8,17,.92) 35%);z-index:5">
          <button class="btn btn-primary" type="submit">Сохранить страницу автобуса</button>
        </div>
      </form>`;
    syncDynEmpty('specs');
    syncDynEmpty('features');
  }

  function syncDynEmpty(kind) {
    const list = $(kind === 'specs' ? '#specsList' : '#featuresList');
    if (!list) return;
    const empty = list.querySelector('.dyn-empty');
    const rows = list.querySelectorAll('.dyn-row').length;
    if (rows === 0 && !empty) {
      list.insertAdjacentHTML('beforeend', `<div class="dyn-empty">${kind === 'specs' ? 'Характеристик пока нет — добавьте первую.' : 'Функций пока нет — добавьте первую.'}</div>`);
    } else if (rows > 0 && empty) {
      empty.remove();
    }
  }

  function addBusRow(kind) {
    const list = $(kind === 'specs' ? '#specsList' : '#featuresList');
    if (!list) return;
    const max = kind === 'specs' ? 20 : 30;
    if (list.querySelectorAll('.dyn-row').length >= max) {
      toast('Достигнут лимит строк: ' + max);
      return;
    }
    const empty = list.querySelector('.dyn-empty');
    if (empty) empty.remove();
    const html = kind === 'specs' ? specRow({}) : featureRow({});
    list.insertAdjacentHTML('beforeend', html);
    const row = list.lastElementChild;
    const first = row && row.querySelector('input');
    if (first) first.focus();
  }

  function removeBusRow(button, kind) {
    const row = button.closest('.dyn-row');
    if (row) row.remove();
    syncDynEmpty(kind);
  }

  function collectSpecs() {
    return $$('#specsList .dyn-row').map((row) => ({
      label: String(row.querySelector('[data-spec="label"]').value || '').trim(),
      value: String(row.querySelector('[data-spec="value"]').value || '').trim()
    })).filter((item) => item.label || item.value);
  }

  function collectFeatures() {
    return $$('#featuresList .dyn-row').map((row) => ({
      title: String(row.querySelector('[data-feature="title"]').value || '').trim(),
      status: String(row.querySelector('[data-feature="status"]').value || 'planned'),
      note: String(row.querySelector('[data-feature="note"]').value || '').trim()
    })).filter((item) => item.title || item.note);
  }

  async function saveBusForm(form) {
    const data = new FormData(form);
    const payload = {
      name: String(data.get('name') || '').trim(),
      tagline: String(data.get('tagline') || '').trim(),
      description: String(data.get('description') || '').trim(),
      version: String(data.get('version') || '').trim(),
      status: String(data.get('status') || '').trim(),
      progress: Number(data.get('progress')),
      process: String(data.get('process') || '').trim(),
      downloadUrl: String(data.get('downloadUrl') || '').trim(),
      downloadNote: String(data.get('downloadNote') || '').trim(),
      specs: collectSpecs(),
      features: collectFeatures()
    };
    const result = await api('/api/admin/settings/bus', { method: 'PUT', body: JSON.stringify(payload) });
    state.settings.bus = result.bus;
    toast('Страница автобуса сохранена');
  }

  /* --------------------------------------------------------------------------
     Сайт и FAQ
     -------------------------------------------------------------------------- */
  async function loadSite() {
    const [settings, faqs, media] = await Promise.all([
      api('/api/admin/settings'),
      api('/api/admin/faqs'),
      api('/api/admin/media')
    ]);
    state.settings = settings;
    state.faqs = faqs.items || [];
    state.media = media.items || [];
    state.siteHero = (settings.site && settings.site.hero && settings.site.hero.image) || '';
    renderSiteView();
  }

  function renderSiteView() {
    const site = state.settings.site || {};
    const hero = site.hero || {};
    const about = site.about || {};
    const contacts = site.contacts || {};
    const socials = site.socials || {};
    const content = $('#adminContent');
    content.innerHTML = `
      <div class="a-card">
        <div class="a-card-head">
          <div><h2>Содержимое сайта</h2><p>Название, первый экран, блок «О проекте», контакты, соцсети и дисклеймер в подвале.</p></div>
        </div>
        <form id="siteForm">
          <div class="form-section-title">Название проекта</div>
          <div class="form-grid">
            <div class="form-field">
              <label for="siteBrandTitle">Название проекта *</label>
              <input class="input" id="siteBrandTitle" name="brandTitle" type="text" required maxlength="50" value="${esc(site.brandTitle || '')}">
            </div>
            <div class="form-field">
              <label for="siteBrandSub">Подпись под названием</label>
              <input class="input" id="siteBrandSub" name="brandSub" type="text" maxlength="80" value="${esc(site.brandSub || '')}">
            </div>
          </div>

          <div class="form-section-title">Первый экран</div>
          <div class="form-grid">
            <div class="form-field">
              <label for="siteHeroEyebrow">Надзаголовок</label>
              <input class="input" id="siteHeroEyebrow" name="heroEyebrow" type="text" maxlength="120" value="${esc(hero.eyebrow || '')}">
            </div>
            <div class="form-field">
              <label for="siteHeroTitle">Заголовок *</label>
              <input class="input" id="siteHeroTitle" name="heroTitle" type="text" required maxlength="50" value="${esc(hero.title || '')}">
            </div>
            <div class="form-field">
              <label for="siteHeroAccent">Акцентная строка <small>— выводится под заголовком</small></label>
              <input class="input" id="siteHeroAccent" name="heroAccent" type="text" maxlength="60" value="${esc(hero.accent || '')}">
            </div>
            <div class="form-field">
              <label for="siteHeroSubtitle">Подзаголовок</label>
              <input class="input" id="siteHeroSubtitle" name="heroSubtitle" type="text" maxlength="160" value="${esc(hero.subtitle || '')}">
            </div>
            <div class="form-field form-field-full">
              <label for="siteHeroDescription">Описание на первом экране</label>
              <textarea class="textarea" id="siteHeroDescription" name="heroDescription" maxlength="900" rows="3">${esc(hero.description || '')}</textarea>
            </div>
            <div class="form-field">
              <label for="siteHeroPrimary">Кнопка «Карта» *</label>
              <input class="input" id="siteHeroPrimary" name="heroPrimaryLabel" type="text" required maxlength="40" value="${esc(hero.primaryLabel || '')}">
            </div>
            <div class="form-field">
              <label for="siteHeroSecondary">Кнопка «Автобус» *</label>
              <input class="input" id="siteHeroSecondary" name="heroSecondaryLabel" type="text" required maxlength="50" value="${esc(hero.secondaryLabel || '')}">
            </div>
            <div class="form-field form-field-full">
              <label>Фон первого экрана</label>
              <div class="preview-box">
                <div data-preview="heroImage"></div>
                <div class="preview-actions" id="heroImageActions"></div>
              </div>
            </div>
          </div>

          <div class="form-section-title">Блок «О проекте»</div>
          <div class="form-grid">
            <div class="form-field form-field-full">
              <label for="siteAboutTitle">Заголовок *</label>
              <input class="input" id="siteAboutTitle" name="aboutTitle" type="text" required maxlength="120" value="${esc(about.title || '')}">
            </div>
            <div class="form-field form-field-full">
              <label for="siteAboutText">Текст</label>
              <textarea class="textarea" id="siteAboutText" name="aboutText" maxlength="2000" rows="4">${esc(about.text || '')}</textarea>
              <div class="preview-actions" style="margin-top:8px">
                <button class="btn btn-ghost btn-sm" type="button" data-action="insert-photo" data-target="siteAboutText">＋ Вставить фото</button>
              </div>
            </div>
          </div>

          <div class="form-section-title">Контакты и соцсети</div>
          <div class="form-grid">
            <div class="form-field">
              <label for="siteEmail">E-mail для связи <small>— можно не указывать</small></label>
              <input class="input" id="siteEmail" name="email" type="email" maxlength="160" value="${esc(contacts.email || '')}">
            </div>
            <div class="form-field">
              <label for="siteContactNote">Примечание в контактах</label>
              <input class="input" id="siteContactNote" name="contactNote" type="text" maxlength="500" value="${esc(contacts.note || '')}">
            </div>
            <div class="form-field">
              <label for="siteVk">Ссылка ВКонтакте</label>
              <input class="input" id="siteVk" name="vk" type="url" maxlength="500" value="${esc(socials.vk || '')}" placeholder="https://vk.com/…">
            </div>
            <div class="form-field">
              <label for="siteTg">Ссылка Telegram</label>
              <input class="input" id="siteTg" name="telegram" type="url" maxlength="500" value="${esc(socials.telegram || '')}" placeholder="https://t.me/…">
            </div>
          </div>

          <div class="form-section-title">Дисклеймер в подвале</div>
          <div class="form-field">
            <textarea class="textarea" name="disclaimer" maxlength="700" rows="2" aria-label="Дисклеймер">${esc(site.disclaimer || '')}</textarea>
            <div class="hint">Например: «OMSI 2 является товарным знаком соответствующих правообладателей. Проект неофициальный и создаётся сообществом».</div>
          </div>

          <div class="form-actions">
            <button class="btn btn-primary" type="submit">Сохранить настройки сайта</button>
          </div>
        </form>
      </div>

      <div class="a-card">
        <div class="a-card-head">
          <div><h2>Частые вопросы (FAQ)</h2><p>Вопросы и ответы на странице «FAQ». Порядок вывода — по порядку добавления.</p></div>
          <div class="a-card-actions">
            <button class="btn btn-primary btn-sm" type="button" data-action="new-faq">＋ Новый вопрос</button>
          </div>
        </div>
        <div id="faqList"></div>
      </div>`;
    renderHeroImageControls();
    renderFaqList();
  }

  function renderHeroImageControls() {
    setPreview('heroImage', state.siteHero, 'Фон не выбран');
    const box = $('#heroImageActions');
    if (box) {
      box.innerHTML = `<button class="btn btn-ghost btn-sm" type="button" data-action="pick-hero-image">Выбрать из медиатеки</button>${state.siteHero ? '<button class="btn btn-danger btn-sm" type="button" data-action="clear-hero-image">Убрать</button>' : ''}`;
    }
  }

  async function saveSiteForm(form) {
    const data = new FormData(form);
    const payload = {
      brandTitle: String(data.get('brandTitle') || '').trim(),
      brandSub: String(data.get('brandSub') || '').trim(),
      hero: {
        eyebrow: String(data.get('heroEyebrow') || '').trim(),
        title: String(data.get('heroTitle') || '').trim(),
        accent: String(data.get('heroAccent') || '').trim(),
        subtitle: String(data.get('heroSubtitle') || '').trim(),
        description: String(data.get('heroDescription') || '').trim(),
        image: state.siteHero || '',
        primaryLabel: String(data.get('heroPrimaryLabel') || '').trim(),
        secondaryLabel: String(data.get('heroSecondaryLabel') || '').trim()
      },
      about: {
        title: String(data.get('aboutTitle') || '').trim(),
        text: String(data.get('aboutText') || '').trim()
      },
      contacts: {
        email: String(data.get('email') || '').trim(),
        note: String(data.get('contactNote') || '').trim()
      },
      socials: {
        vk: String(data.get('vk') || '').trim(),
        telegram: String(data.get('telegram') || '').trim()
      },
      disclaimer: String(data.get('disclaimer') || '').trim()
    };
    const result = await api('/api/admin/settings/site', { method: 'PUT', body: JSON.stringify(payload) });
    state.settings.site = result.site;
    state.siteHero = (result.site.hero && result.site.hero.image) || '';
    renderHeroImageControls();
    toast('Настройки сайта сохранены');
  }

  function renderFaqList() {
    const box = $('#faqList');
    if (!box) return;
    if (!state.faqs.length) {
      box.innerHTML = '<div class="empty"><strong>Вопросов пока нет</strong>Добавьте первый вопрос — он появится на странице «FAQ».</div>';
      return;
    }
    box.innerHTML = state.faqs.map((item) => `
      <div class="msg-card">
        <div class="msg-head">
          <span class="msg-name">${esc(item.question)}</span>
          <span class="msg-date">#${item.id}</span>
        </div>
        <div class="msg-body">${esc(item.answer)}</div>
        <div class="msg-actions">
          <button class="btn btn-ghost btn-sm" type="button" data-action="edit-faq" data-id="${item.id}">Изменить</button>
          <button class="btn btn-danger btn-sm" type="button" data-action="delete-faq" data-id="${item.id}">Удалить</button>
        </div>
      </div>`).join('');
  }

  async function reloadFaqs() {
    const data = await api('/api/admin/faqs');
    state.faqs = data.items || [];
    renderFaqList();
  }

  function openFaqEditor(id) {
    const item = id ? (state.faqs || []).find((row) => row.id === id) : null;
    if (id && !item) { toast('Вопрос не найден'); return; }
    state.faqEditor = { id: item ? item.id : null };
    const html = `
      <form id="faqForm">
        <div class="form-field">
          <label for="faqQuestion">Вопрос *</label>
          <input class="input" id="faqQuestion" name="question" type="text" required minlength="5" maxlength="200" value="${esc(item ? item.question : '')}" placeholder="Например: Когда выйдет карта?">
        </div>
        <div class="form-field">
          <label for="faqAnswer">Ответ *</label>
          <textarea class="textarea" id="faqAnswer" name="answer" required minlength="10" maxlength="3000" rows="6" placeholder="Подробный ответ для посетителей">${esc(item ? item.answer : '')}</textarea>
          <div class="preview-actions" style="margin-top:8px">
            <button class="btn btn-ghost btn-sm" type="button" data-action="insert-photo" data-target="faqAnswer">＋ Вставить фото</button>
          </div>
        </div>
        <div class="form-actions">
          <button class="btn btn-primary" type="submit">${item ? 'Сохранить изменения' : 'Добавить вопрос'}</button>
          <button class="btn btn-ghost" type="button" data-action="close-modal">Отмена</button>
          ${item ? `<button class="btn btn-danger" type="button" data-action="delete-faq" data-id="${item.id}" style="margin-left:auto">Удалить</button>` : ''}
        </div>
      </form>`;
    openModal(item ? 'Редактирование вопроса' : 'Новый вопрос', html);
  }

  async function saveFaqForm(form) {
    if (!state.faqEditor) return;
    const data = new FormData(form);
    const payload = {
      question: String(data.get('question') || '').trim(),
      answer: String(data.get('answer') || '').trim()
    };
    const id = state.faqEditor.id;
    if (id) {
      await api('/api/admin/faqs/' + id, { method: 'PUT', body: JSON.stringify(payload) });
    } else {
      await api('/api/admin/faqs', { method: 'POST', body: JSON.stringify(payload) });
    }
    closeModal();
    toast(id ? 'Вопрос обновлён' : 'Вопрос добавлен');
    await reloadFaqs();
  }

  async function deleteFaq(id) {
    const item = (state.faqs || []).find((row) => row.id === id);
    if (!window.confirm('Удалить вопрос «' + (item ? item.question : id) + '»?')) return;
    await api('/api/admin/faqs/' + id, { method: 'DELETE' });
    if (state.faqEditor && state.faqEditor.id === id) closeModal();
    toast('Вопрос удалён');
    await reloadFaqs();
  }

  /* --------------------------------------------------------------------------
     Сообщения
     -------------------------------------------------------------------------- */
  async function loadMessages() {
    const data = await api('/api/admin/messages');
    state.messages = data.items || [];
    updateUnread(data.unread);
    renderMessagesView();
  }

  function renderMessagesView() {
    const items = state.messages || [];
    const unread = items.filter((item) => !item.isRead).length;
    const content = $('#adminContent');
    content.innerHTML = `
      <div class="a-card">
        <div class="a-card-head">
          <div><h2>Входящие сообщения</h2><p>Всего: ${items.length}, непрочитанных: ${unread}. Сообщения приходят из формы на странице «Контакты».</p></div>
        </div>
        ${items.length ? items.map((item) => `
          <div class="msg-card${item.isRead ? '' : ' unread'}">
            <div class="msg-head">
              <span class="msg-name">${esc(item.name)}</span>
              <span class="msg-contact">${esc(item.contact)}</span>
              ${item.isRead ? '' : '<span class="badge">Новое</span>'}
              <span class="msg-date">${esc(fmtDateTime(item.createdAt))}</span>
            </div>
            <div class="msg-body">${esc(item.body)}</div>
            <div class="msg-actions">
              <button class="btn btn-ghost btn-sm" type="button" data-action="toggle-message" data-id="${item.id}">${item.isRead ? 'Отметить непрочитанным' : 'Отметить прочитанным'}</button>
              <button class="btn btn-danger btn-sm" type="button" data-action="delete-message" data-id="${item.id}">Удалить</button>
            </div>
          </div>`).join('') : '<div class="empty"><strong>Сообщений пока нет</strong>Когда посетитель напишет через форму обратной связи, сообщение появится здесь.</div>'}
      </div>`;
  }

  async function toggleMessage(id) {
    const item = (state.messages || []).find((row) => row.id === id);
    if (!item) return;
    await api('/api/admin/messages/' + id, { method: 'PATCH', body: JSON.stringify({ isRead: !item.isRead }) });
    item.isRead = !item.isRead;
    updateUnread(state.messages.filter((row) => !row.isRead).length);
    renderMessagesView();
    toast(item.isRead ? 'Отмечено прочитанным' : 'Отмечено непрочитанным');
  }

  async function deleteMessage(id) {
    if (!window.confirm('Удалить это сообщение? Действие нельзя отменить.')) return;
    await api('/api/admin/messages/' + id, { method: 'DELETE' });
    state.messages = state.messages.filter((row) => row.id !== id);
    updateUnread(state.messages.filter((row) => !row.isRead).length);
    renderMessagesView();
    toast('Сообщение удалено');
  }

  async function saveMediaEditForm(form) {
    const data = new FormData(form);
    const payload = {
      title: String(data.get('title') || '').trim(),
      project: String(data.get('project') || 'project')
    };
    const id = Number(form.getAttribute('data-id'));
    await api('/api/admin/media/' + id, { method: 'PATCH', body: JSON.stringify(payload) });
    closeModal();
    toast('Изображение обновлено');
    await loadMedia();
  }

  async function deleteMedia(id) {
    const item = (state.media || []).find((row) => row.id === id);
    if (!window.confirm('Удалить изображение «' + (item ? item.title : id) + '»? Файл будет удалён с сервера.')) return;
    await api('/api/admin/media/' + id, { method: 'DELETE' });
    toast('Изображение удалено');
    await loadMedia();
  }

  /* --------------------------------------------------------------------------
     Обработчики форм
     -------------------------------------------------------------------------- */
  const formHandlers = {
    loginForm: async (form) => {
      const error = $('#loginError');
      if (error) error.textContent = '';
      try {
        await handleLogin(form);
      } catch (err) {
        if (error) error.textContent = err.message || 'Не удалось войти. Проверьте логин и пароль.';
        const pass = $('#loginPass');
        if (pass) { pass.value = ''; pass.focus(); }
      }
    },
    newsForm: saveNewsForm,
    catAddForm: addCategory,
    mediaUploadForm: uploadMedia,
    mediaEditForm: saveMediaEditForm,
    mapForm: saveMapForm,
    locationForm: saveLocationForm,
    busForm: saveBusForm,
    siteForm: saveSiteForm,
    faqForm: saveFaqForm
  };

  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (!form || !form.id || !formHandlers[form.id]) return;
    event.preventDefault();
    if (form.dataset.busy === '1') return;
    if (typeof form.reportValidity === 'function' && !form.reportValidity()) return;
    form.dataset.busy = '1';
    try {
      await formHandlers[form.id](form);
    } catch (error) {
      toast(error && error.message ? error.message : 'Не удалось выполнить действие. Попробуйте ещё раз.');
    } finally {
      delete form.dataset.busy;
    }
  });

  /* --------------------------------------------------------------------------
     Делегированные события панели
     -------------------------------------------------------------------------- */
  document.addEventListener('click', async (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    const tabJump = target.closest('[data-tab-jump]');
    if (tabJump) {
      await setTab(tabJump.getAttribute('data-tab-jump'));
      return;
    }

    const tabButton = target.closest('.side-link[data-tab]');
    if (tabButton) {
      await setTab(tabButton.getAttribute('data-tab'));
      return;
    }

    if (target.closest('#mobileMenuBtn')) {
      document.body.classList.toggle('sidebar-open');
      return;
    }

    const actionEl = target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.getAttribute('data-action');
    const id = Number(actionEl.getAttribute('data-id'));

    try {
      switch (action) {
        case 'close-modal': closeModal(); break;
        case 'close-overlay': closeOverlay(); break;
        case 'close-sidebar': document.body.classList.remove('sidebar-open'); break;
        case 'logout': await doLogout(); break;
        case 'retry-tab': await setTab(state.tab); break;

        case 'new-news': await openNewsEditor(null); break;
        case 'edit-news': await openNewsEditor(id); break;
        case 'delete-news': await deleteNews(id); break;
        case 'open-categories': await openCategoriesOverlay(); break;
        case 'pick-cover': await openMediaPicker({
          multiple: false,
          filter: 'all',
          onSelect: (item) => {
            if (!state.editor) return;
            state.editor.cover = item.url;
            renderCoverControls();
          }
        }); break;
        case 'clear-cover':
          if (state.editor) { state.editor.cover = ''; renderCoverControls(); }
          break;
        case 'pick-gallery': await openMediaPicker({
          multiple: true,
          filter: 'all',
          onSelect: (items) => {
            if (!state.editor) return;
            const existing = state.editor.gallery || [];
            const added = items.map((item) => item.url).filter((url) => !existing.includes(url));
            if (existing.length + added.length > 16) toast('В галерее может быть не больше 16 изображений');
            state.editor.gallery = existing.concat(added).slice(0, 16);
            renderNewsGallery();
          }
        }); break;
        case 'remove-gallery':
          if (state.editor) {
            state.editor.gallery.splice(Number(actionEl.getAttribute('data-index')) || 0, 1);
            renderNewsGallery();
          }
          break;
        case 'cat-save': await saveCategory(id); break;
        case 'cat-delete': await deleteCategory(id); break;

        case 'pick-media-item': pickMediaItem(actionEl, id); break;
        case 'confirm-media-pick': confirmMediaPick(); break;
        case 'insert-photo': await insertPhotoIntoField(actionEl.getAttribute('data-target') || ''); break;
        case 'copy-media-url': await copyText(actionEl.getAttribute('data-url') || ''); break;
        case 'edit-media': openMediaEdit(id); break;
        case 'delete-media': await deleteMedia(id); break;

        case 'new-location': openLocationEditor(null); break;
        case 'edit-location': openLocationEditor(id); break;
        case 'delete-location': await deleteLocation(id); break;
        case 'pick-location-image': await openMediaPicker({
          multiple: false,
          filter: 'all',
          onSelect: (item) => {
            if (!state.locEditor) return;
            state.locEditor.image = item.url;
            renderLocationImageControls();
          }
        }); break;
        case 'clear-location-image':
          if (state.locEditor) { state.locEditor.image = ''; renderLocationImageControls(); }
          break;

        case 'add-spec-row': addBusRow('specs'); break;
        case 'remove-spec-row': removeBusRow(actionEl, 'specs'); break;
        case 'add-feature-row': addBusRow('features'); break;
        case 'remove-feature-row': removeBusRow(actionEl, 'features'); break;

        case 'pick-hero-image': await openMediaPicker({
          multiple: false,
          filter: 'all',
          onSelect: (item) => {
            state.siteHero = item.url;
            renderHeroImageControls();
          }
        }); break;
        case 'clear-hero-image':
          state.siteHero = '';
          renderHeroImageControls();
          break;
        case 'new-faq': openFaqEditor(null); break;
        case 'edit-faq': openFaqEditor(id); break;
        case 'delete-faq': await deleteFaq(id); break;

        case 'toggle-message': await toggleMessage(id); break;
        case 'delete-message': await deleteMessage(id); break;
        default: break;
      }
    } catch (error) {
      toast(error && error.message ? error.message : 'Не удалось выполнить действие.');
    }
  });

  document.addEventListener('change', async (event) => {
    const target = event.target;
    if (!target) return;
    if (target.id === 'pickerFilter' && state.picker) {
      state.picker.filter = target.value || 'all';
      renderPicker();
    }
    if (target.id === 'pickerUpload') {
      await uploadFromPicker(target.files);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    const overlay = $('#overlayRoot');
    if (overlay && !overlay.hidden) { closeOverlay(); return; }
    const modal = $('#modalRoot');
    if (modal && !modal.hidden) { closeModal(); return; }
    if (document.body.classList.contains('sidebar-open')) document.body.classList.remove('sidebar-open');
  });

  /* --------------------------------------------------------------------------
     Старт
     -------------------------------------------------------------------------- */
  (async function initAdmin() {
    try {
      const data = await api('/api/auth/me');
      state.me = { login: data.login || 'admin' };
      showApp();
    } catch (error) {
      showLogin(error && error.status && error.status !== 401 ? (error.message || 'Не удалось связаться с сервером. Обновите страницу.') : '');
    }
  })();
})();
