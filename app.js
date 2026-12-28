/* ==========================================================================
   app.js — публичная часть сайта «Сыктывкар» для OMSI 2.
   Хеш-роутер, загрузка данных из API, безопасный вывод, галереи и лайтбокс.
   ========================================================================== */

(() => {
  'use strict';

  const FALLBACK_IMG = 'assets/art/placeholder.svg';
  const PROJECT_LABEL = { map: 'Карта', bus: 'Автобус', project: 'Проект' };
  const LOC_STATUS = {
    ready: { label: 'Готово', badge: 'badge-green' },
    wip: { label: 'В разработке', badge: 'badge-amber' },
    planned: { label: 'В планах', badge: 'badge-muted' }
  };
  const FEATURE_STATE = { done: 'Готово', wip: 'В работе', planned: 'В планах' };
  const NAV = [
    { key: 'home', href: '#/', label: 'Главная' },
    { key: 'map', href: '#/map', label: 'Карта' },
    { key: 'bus', href: '#/bus', label: 'Автобус' },
    { key: 'news', href: '#/news', label: 'Новости' },
    { key: 'faq', href: '#/faq', label: 'FAQ' },
    { key: 'contacts', href: '#/contacts', label: 'Контакты' }
  ];

  const ICONS = {
    arrow: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    arrowLeft: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M19 12H5m6-6-6 6 6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="M3 10h18M8 3v4m8-4v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 7v5l3 2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="7" stroke="currentColor" stroke-width="2"/><path d="m20 20-3.8-3.8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity=".35" stroke-width="1.6"/><path d="m8 12.2 2.7 2.7L16.2 9" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    zoom: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="2"/><path d="m20 20-4-4M11 8.5v5M8.5 11h5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5m0-8.2v.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s7-6.1 7-11.3A7 7 0 0 0 5 9.7C5 14.9 12 21 12 21Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="12" cy="9.6" r="2.4" stroke="currentColor" stroke-width="1.8"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" stroke="currentColor" stroke-width="1.8"/><path d="m4 7.5 8 6 8-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    chat: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 11.5c0 4-3.6 7-8 7-1 0-2-.2-2.9-.5L4.5 20l1.2-3.7C4.6 15 4 13.3 4 11.5c0-4 3.6-7 8-7s8 3 8 7Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
    vk: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.8 17.2c-5.4 0-8.5-3.7-8.6-9.9h2.7c.1 4.5 2.1 6.5 3.6 6.9V7.3h2.6v3.9c1.5-.2 3.1-1.9 3.6-3.9h2.6c-.4 2.4-2.1 4.1-3.2 4.8 1.1.6 3 2 3.8 5.1h-2.9c-.6-1.8-1.9-3.2-4.2-3.5v3.5h-.5Z"/></svg>',
    telegram: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.7 4.3 3.5 11c-.9.4-.9 1.6 0 1.9l4.2 1.4 1.6 5c.3.9 1.4 1 1.9.3l2.3-3 4.3 3.2c.8.6 1.9.1 2-.9l2-13.5c.2-1-.7-1.8-1.1-1.6ZM9.4 14.6l8.2-6.8-6.6 7.5-.3 3.2-1.3-3.9Z"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M15 9V6.5A2.5 2.5 0 0 0 12.5 4h-6A2.5 2.5 0 0 0 4 6.5v6A2.5 2.5 0 0 0 6.5 15H9" stroke="currentColor" stroke-width="1.8"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" stroke="currentColor" stroke-width="1.6"/><circle cx="8.5" cy="9.5" r="1.6" stroke="currentColor" stroke-width="1.6"/><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  const state = {
    site: null,
    route: { name: '', slug: '', query: {} },
    news: { q: '', project: '', category: '', page: 1 },
    newsRequest: 0,
    searchTimer: 0,
    progressTimer: 0,
    lightbox: { items: [], index: 0, opener: null }
  };

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* --------------------------------------------------------------------------
     Вспомогательные функции: экранирование, запросы, даты
     -------------------------------------------------------------------------- */
  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let richGroupSeq = 0;

  function isMediaUrl(value) {
    return /^\/?(uploads|assets)\/[A-Za-z0-9_\-./]+$/.test(value) && !value.includes('..');
  }

  function safeUrl(url) {
    const value = String(url || '');
    if (isMediaUrl(value)) return value;
    return FALLBACK_IMG;
  }

  function clampPercent(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return Math.max(0, Math.min(100, Math.round(number)));
  }

  function truncate(value, limit) {
    const textValue = String(value || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').trim();
    if (textValue.length <= limit) return textValue;
    return textValue.slice(0, limit).replace(/\s+\S*$/, '') + '…';
  }

  function parseImageLine(line) {
    const match = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(line);
    return match ? { alt: match[1], url: match[2] } : null;
  }

  function imageFigure(alt, url, group, index) {
    if (!isMediaUrl(String(url || ''))) return '';
    const caption = alt ? `<figcaption>${esc(alt)}</figcaption>` : '';
    return `
      <figure class="rich-figure">
        <button class="rich-figure-btn" type="button" data-lightbox data-gallery="${esc(group)}" data-index="${index}"
          data-src="${esc(url)}" data-caption="${esc(alt || 'Фото')}" aria-label="Открыть фото: ${esc(alt || 'Фото')}">
          <img src="${esc(url)}" alt="${esc(alt || '')}" loading="lazy" decoding="async">
        </button>${caption}
      </figure>`;
  }

  function richHtml(source) {
    const lines = String(source || '').split(/\r?\n/);
    const group = 'rich-' + (++richGroupSeq);
    let html = '';
    let paragraph = [];
    let figureIndex = 0;
    const flush = () => {
      if (paragraph.length) {
        html += `<p>${paragraph.map(esc).join('<br>')}</p>`;
        paragraph = [];
      }
    };
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) { flush(); continue; }
      const image = parseImageLine(line);
      if (image) {
        flush();
        const figure = imageFigure(image.alt, image.url, group, figureIndex);
        if (figure) { html += figure; figureIndex += 1; }
        continue;
      }
      paragraph.push(line);
    }
    flush();
    return html;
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
      const error = new Error((data && data.error) || 'Не удалось выполнить запрос. Попробуйте ещё раз.');
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function fmtDate(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
      .format(date).replace(/\s*г\.$/, '');
  }

  function fmtDateTime(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      .format(date).replace(/\s*г\./, '');
  }

  function toast(message) {
    const node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('show');
    window.clearTimeout(toast.timer);
    toast.timer = window.setTimeout(() => node.classList.remove('show'), 3200);
  }

  function showProgress() {
    const bar = $('#routeProgress');
    if (!bar) return;
    window.clearTimeout(state.progressTimer);
    bar.classList.remove('done');
    bar.classList.add('active');
  }

  function hideProgress() {
    const bar = $('#routeProgress');
    if (!bar) return;
    window.clearTimeout(state.progressTimer);
    bar.classList.remove('active');
    bar.classList.add('done');
    state.progressTimer = window.setTimeout(() => bar.classList.remove('done'), 700);
  }

  /* --------------------------------------------------------------------------
     Меню и хедер
     -------------------------------------------------------------------------- */
  function setMenu(open) {
    const header = $('#siteHeader');
    const panel = $('#mobilePanel');
    const burger = $('#burgerBtn');
    if (!header || !panel || !burger) return;
    header.classList.toggle('menu-open', open);
    panel.classList.toggle('open', open);
    burger.setAttribute('aria-expanded', open ? 'true' : 'false');
    burger.setAttribute('aria-label', open ? 'Закрыть меню' : 'Открыть меню');
  }

  function closeMenu() { setMenu(false); }

  function updateHeaderOnScroll() {
    const header = $('#siteHeader');
    if (header) header.classList.toggle('scrolled', window.scrollY > 24);
  }

  /* --------------------------------------------------------------------------
     Лайтбокс
     -------------------------------------------------------------------------- */
  function openLightbox(group, index, opener) {
    const root = $('#lightbox');
    if (!root) return;
    const nodes = $$('[data-gallery="' + group + '"]');
    if (!nodes.length) return;
    state.lightbox.items = nodes.map((node) => ({ src: node.getAttribute('data-src'), caption: node.getAttribute('data-caption') || '' }));
    const safeIndex = Math.max(0, Math.min(nodes.length - 1, Number(index) || 0));
    state.lightbox.index = safeIndex;
    state.lightbox.opener = opener || nodes[safeIndex] || null;
    root.hidden = false;
    document.body.style.overflow = 'hidden';
    renderLightbox();
    const close = $('.lightbox-close', root);
    if (close) close.focus();
  }

  function renderLightbox() {
    const root = $('#lightbox');
    const lb = state.lightbox;
    if (!root || !lb.items.length) return;
    const item = lb.items[lb.index];
    const img = $('#lightboxImage');
    img.src = safeUrl(item.src);
    img.alt = item.caption || 'Изображение проекта';
    $('#lightboxCaption').textContent = item.caption || '';
    $('#lightboxCounter').textContent = (lb.index + 1) + ' / ' + lb.items.length;
    const multiple = lb.items.length > 1;
    $('#lightboxPrev').hidden = !multiple;
    $('#lightboxNext').hidden = !multiple;
  }

  function stepLightbox(delta) {
    const lb = state.lightbox;
    if (!lb.items.length) return;
    lb.index = (lb.index + delta + lb.items.length) % lb.items.length;
    renderLightbox();
  }

  function closeLightbox() {
    const root = $('#lightbox');
    if (!root || root.hidden) return;
    root.hidden = true;
    document.body.style.overflow = '';
    const opener = state.lightbox.opener;
    state.lightbox.opener = null;
    if (opener && document.contains(opener)) opener.focus();
  }

  document.addEventListener('click', (event) => {
    const target = event.target;

    const burger = target.closest('#burgerBtn');
    if (burger) {
      const header = $('#siteHeader');
      setMenu(!(header && header.classList.contains('menu-open')));
      return;
    }
    if (target.closest('[data-nav-link]')) {
      closeMenu();
    }

    if (!target.closest('#lightbox')) {
      const trigger = target.closest('[data-lightbox]');
      if (trigger) {
        event.preventDefault();
        openLightbox(trigger.getAttribute('data-gallery'), trigger.getAttribute('data-index'), trigger);
        return;
      }
    } else {
      if (target.closest('[data-lightbox-close]')) { closeLightbox(); return; }
      if (target.closest('#lightboxPrev')) { stepLightbox(-1); return; }
      if (target.closest('#lightboxNext')) { stepLightbox(1); return; }
    }

    const shareCopy = target.closest('[data-copy-link]');
    if (shareCopy) {
      copyText(shareCopy.getAttribute('data-copy-link') || '');
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      const root = $('#lightbox');
      if (root && !root.hidden) { closeLightbox(); return; }
      const header = $('#siteHeader');
      if (header && header.classList.contains('menu-open')) { closeMenu(); $('#burgerBtn')?.focus(); }
    }
    const root = $('#lightbox');
    if (root && !root.hidden) {
      if (event.key === 'ArrowLeft') { event.preventDefault(); stepLightbox(-1); }
      if (event.key === 'ArrowRight') { event.preventDefault(); stepLightbox(1); }
    }
  });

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

  // Подменяем битые изображения на заглушку (одна попытка на элемент).
  document.addEventListener('error', (event) => {
    const node = event.target;
    if (node && node.tagName === 'IMG' && !node.dataset.fallbackApplied) {
      node.dataset.fallbackApplied = '1';
      node.src = FALLBACK_IMG;
    }
  }, true);

  window.addEventListener('scroll', updateHeaderOnScroll, { passive: true });

  /* --------------------------------------------------------------------------
     Шапка, подвал и общие блоки
     -------------------------------------------------------------------------- */
  function activeKey(route) {
    if (route.name === 'article') return 'news';
    return route.name;
  }

  function renderChrome() {
    const site = state.site || {};
    const info = site.site || {};
    const active = activeKey(state.route);
    const brandTitle = info.brandTitle || 'Сыктывкар';
    const brandSub = info.brandSub || 'OMSI 2 · официальный проект';
    const socials = info.socials || {};
    const email = (info.contacts && info.contacts.email) || '';

    const headerMount = $('#headerMount');
    if (headerMount) {
      headerMount.innerHTML = `
        <header class="site-header${window.scrollY > 24 ? ' scrolled' : ''}" id="siteHeader">
          <div class="container header-inner">
            <a class="brand" href="#/" aria-label="${esc(brandTitle)} — на главную">
              <span class="brand-title">${esc(brandTitle)}<span class="brand-dot" aria-hidden="true">.</span></span>
            </a>
            <nav class="nav" aria-label="Основная навигация">
              <ul class="nav-list">
                ${NAV.map((item) => `<li><a class="nav-link${active === item.key ? ' active' : ''}" href="${item.href}"${active === item.key ? ' aria-current="page"' : ''}>${esc(item.label)}</a></li>`).join('')}
              </ul>
            </nav>
            <a class="btn btn-outline btn-sm nav-cta" href="#/contacts">Связаться <span class="btn-arrow" aria-hidden="true">↗</span></a>
            <button class="burger" id="burgerBtn" type="button" aria-label="Открыть меню" aria-controls="mobilePanel" aria-expanded="false"><span></span></button>
          </div>
          <div class="mobile-panel" id="mobilePanel">
            ${NAV.map((item) => `<a class="nav-link${active === item.key ? ' active' : ''}" href="${item.href}" data-nav-link${active === item.key ? ' aria-current="page"' : ''}>${esc(item.label)}</a>`).join('')}
            <a class="btn btn-outline" href="#/contacts" data-nav-link>Связаться с нами <span class="btn-arrow" aria-hidden="true">↗</span></a>
          </div>
        </header>`;
    }

    const footerMount = $('#footerMount');
    if (footerMount) {
      const socialLinks = [];
      if (socials.vk) socialLinks.push(`<a href="${esc(socials.vk)}" target="_blank" rel="noopener noreferrer">ВКонтакте</a>`);
      if (socials.telegram) socialLinks.push(`<a href="${esc(socials.telegram)}" target="_blank" rel="noopener noreferrer">Telegram</a>`);
      if (email) socialLinks.push(`<a href="mailto:${esc(email)}">${esc(email)}</a>`);
      if (!socialLinks.length) socialLinks.push('<span class="muted-link">Сообщества и e-mail скоро появятся</span>');

      footerMount.innerHTML = `
        <footer class="site-footer">
          <div class="container">
            <div class="footer-grid">
              <div class="footer-brand">
                <a class="brand" href="#/">
                  <span class="brand-title">${esc(brandTitle)}<span class="brand-dot" aria-hidden="true">.</span></span>
                </a>
                <span class="footer-sub">${esc(brandSub)}</span>
                <p>${esc(info.hero && info.hero.subtitle ? info.hero.subtitle : 'Карта города и автобус Lotus 105 C02 для OMSI 2.')} Новости, иллюстрации и дневник разработки — в одном месте.</p>
              </div>
              <div>
                <div class="footer-title">Проект</div>
                <div class="footer-links">
                  <a href="#/map">Карта Сыктывкар</a>
                  <a href="#/bus">Lotus 105 C02</a>
                  <a href="#/news">Новости</a>
                  <a href="#/news?category=updates">Обновления</a>
                </div>
              </div>
              <div>
                <div class="footer-title">Помощь</div>
                <div class="footer-links">
                  <a href="#/faq">Частые вопросы</a>
                  <a href="#/contacts">Контакты</a>
                  <a href="/admin">Панель управления</a>
                </div>
              </div>
              <div>
                <div class="footer-title">На связи</div>
                <div class="footer-links">${socialLinks.join('')}</div>
              </div>
            </div>
            ${info.disclaimer ? `<p class="footer-disclaimer">${esc(info.disclaimer)}</p>` : ''}
            <div class="footer-bottom">
              <span>© ${new Date().getFullYear()} ${esc(brandTitle)} · OMSI 2</span>
              <span>Независимая команда · сделано с интересом к деталям</span>
            </div>
          </div>
        </footer>`;
    }
  }

  function newsCard(item) {
    const href = '#/news/' + encodeURIComponent(item.slug);
    const category = (item.category && item.category.name) || 'Новость';
    const cover = item.cover
      ? `<img src="${esc(safeUrl(item.cover))}" alt="${esc(item.title)}" loading="lazy" decoding="async">`
      : `<div class="news-media-empty">${ICONS.image}</div>`;
    return `
      <article class="news-card reveal">
        <div class="news-media">
          ${cover}
          <div class="news-top">
            <span class="badge">${esc(category)}</span>
            <span class="news-project">${esc(PROJECT_LABEL[item.project] || 'Проект')}</span>
          </div>
        </div>
        <div class="news-body">
          <span class="news-date">${ICONS.calendar}${esc(fmtDate(item.publishedAt))}</span>
          <h3 class="news-title"><a href="${href}">${esc(item.title)}</a></h3>
          <p class="news-excerpt">${esc(item.excerpt || '')}</p>
          <span class="news-more">Читать публикацию ${ICONS.arrow}</span>
        </div>
      </article>`;
  }

  function newsCards(items) {
    return `<div class="news-grid">${items.map(newsCard).join('')}</div>`;
  }

  function mediaGallery(items, group) {
    if (!items || !items.length) return '';
    const cls = items.length === 1 ? ' gallery-single' : items.length === 2 ? ' gallery-2' : '';
    return `
      <div class="gallery-grid${cls}">
        ${items.map((item, index) => `
          <button class="gallery-item reveal" type="button"
            data-lightbox data-gallery="${esc(group)}" data-index="${index}"
            data-src="${esc(safeUrl(item.url))}" data-caption="${esc(item.title)}"
            aria-label="Открыть изображение: ${esc(item.title)}">
            <img src="${esc(safeUrl(item.url))}" alt="${esc(item.title)}" loading="lazy" decoding="async">
            <span class="gallery-caption">
              <span>${esc(item.title)}</span>
              <span class="gallery-zoom">${ICONS.zoom}</span>
            </span>
          </button>`).join('')}
      </div>`;
  }

  function galleryNote(text) {
    return `<div class="gallery-note">${ICONS.info}<span>${esc(text)}</span></div>`;
  }

  function crumbs(items) {
    return `<nav class="breadcrumbs" aria-label="Хлебные крошки">${items.map((item, index) => {
      const last = index === items.length - 1;
      const part = last ? `<span aria-current="page">${esc(item.label)}</span>` : `<a href="${item.href}">${esc(item.label)}</a>`;
      return part + (last ? '' : '<span aria-hidden="true">/</span>');
    }).join('')}</nav>`;
  }

  function pageHero(opts) {
    const bg = opts.bg ? safeUrl(opts.bg) : '';
    const visual = bg
      ? `<figure class="page-hero-visual reveal">
          <img src="${esc(bg)}" alt="${esc(opts.imageAlt || opts.title || 'Иллюстрация проекта')}" decoding="async">
          <figcaption><span>${esc(opts.eyebrow || 'Проект')}</span><span>Сыктывкар · OMSI 2</span></figcaption>
        </figure>`
      : `<div class="page-hero-index" aria-hidden="true">${esc(opts.index || '')}</div>`;
    return `
      <section class="page-hero">
        <div class="container page-hero-inner${bg ? ' has-visual' : ''}">
          <div class="page-hero-copy">
            ${opts.crumbs || ''}
            ${opts.eyebrow ? `<span class="eyebrow">${esc(opts.eyebrow)}</span>` : ''}
            <h1 class="page-title">${opts.titleHtml || esc(opts.title || '')}</h1>
            ${opts.lead ? `<p class="page-lead">${esc(opts.lead)}</p>` : ''}
            ${opts.meta ? `<div class="page-meta">${opts.meta}</div>` : ''}
          </div>
          ${visual}
        </div>
      </section>`;
  }

  function progressBlock(percent, label) {
    const value = clampPercent(percent);
    return `
      <div class="progress-row">
        <div class="progress-head"><span>${esc(label || 'Готовность')}</span><strong>${value}%</strong></div>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${value}" aria-label="${esc(label || 'Готовность')}">
          <span class="progress-fill" style="--p:${value}%"></span>
        </div>
      </div>`;
  }

  function downloadPanel(opts) {
    const url = opts.url;
    const button = url
      ? `<a class="btn btn-primary" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ICONS.download} ${esc(opts.label || 'Скачать')}</a>`
      : `<button class="btn btn-primary" type="button" disabled>${ICONS.download} ${esc(opts.label || 'Скачать')} — пока недоступно</button>`;
    return `
      <div class="panel download-card reveal">
        <span class="eyebrow">Загрузка</span>
        <h3 style="margin-top:14px">${esc(opts.title)}</h3>
        ${progressBlock(opts.progress, 'Готовность')}
        ${opts.note ? `<p class="download-note">${esc(opts.note)}</p>` : ''}
        <div class="download-actions">${button}</div>
      </div>`;
  }

  /* --------------------------------------------------------------------------
     Главная страница
     -------------------------------------------------------------------------- */
  function viewHome(site) {
    const info = site.site || {};
    const hero = info.hero || {};
    const about = info.about || {};
    const map = site.map || {};
    const bus = site.bus || {};
    const stats = site.stats || {};
    const latest = site.latestNews || [];
    const heroBg = safeUrl(hero.image);
    const heroTitle = hero.title || 'Сыктывкар';
    const heroAccent = hero.accent || 'в OMSI 2';
    const ticker = ['Сыктывкар', 'Lotus 105 C02', 'OMSI 2', 'Карта города', 'Дневник разработки', 'Северный город'];

    return `
      <section class="hero">
        <div class="container hero-grid">
          <div class="hero-copy">
            <span class="eyebrow hero-eyebrow reveal"><span class="eyebrow-dot" aria-hidden="true"></span>${esc(hero.eyebrow || 'Официальный сайт проекта')}</span>
            <h1 class="hero-title reveal" style="--reveal-delay:60ms">${esc(heroTitle)}${heroAccent ? `<span class="hero-accent">${esc(heroAccent)}</span>` : ''}</h1>
            ${hero.subtitle ? `<p class="hero-subtitle reveal" style="--reveal-delay:120ms">${esc(hero.subtitle)}</p>` : ''}
            ${hero.description ? `<p class="hero-desc reveal" style="--reveal-delay:180ms">${esc(hero.description)}</p>` : ''}
            <div class="hero-actions reveal" style="--reveal-delay:240ms">
              <a class="btn btn-primary" href="#/map">${esc(hero.primaryLabel || 'Смотреть карту')} <span class="btn-arrow" aria-hidden="true">↗</span></a>
              <a class="btn btn-text" href="#/bus">${esc(hero.secondaryLabel || 'Автобус Lotus 105 C02')} <span class="btn-arrow" aria-hidden="true">→</span></a>
            </div>
          </div>
          <figure class="hero-visual reveal" style="--reveal-delay:120ms">
            <img src="${esc(heroBg)}" alt="Иллюстрация проекта «Сыктывкар»" decoding="async">
            <span class="hero-stamp">MADE<br>FOR<br><em>OMSI 2</em></span>
            <figcaption class="hero-caption"><span>01 / 02</span><span>Сыктывкар · OMSI 2</span></figcaption>
          </figure>
        </div>
        <div class="container hero-facts reveal" style="--reveal-delay:300ms">
          <div class="fact"><strong>02</strong><span>активных проекта</span></div>
          <div class="fact"><strong><span data-count="${Number(stats.updates) || 0}">0</span></strong><span>обновлений проекта</span></div>
          <div class="fact"><strong>${Number(stats.locationsReady) || 0} <small>/ ${Number(stats.locationsTotal) || 0}</small></strong><span>локаций карты готово</span></div>
          <div class="fact"><strong><span data-count="${clampPercent(stats.busReady)}" data-suffix="%">0%</span></strong><span>готовность Lotus 105 C02</span></div>
        </div>
      </section>

      <div class="ticker" aria-hidden="true">
        <div class="ticker-track">
          ${ticker.concat(ticker).map((item) => `<span>${esc(item)}</span><i>✳</i>`).join('')}
        </div>
      </div>

      <section class="section">
        <div class="container">
          <div class="section-head reveal">
            <div>
              <span class="eyebrow">01 / Что мы создаём</span>
              <h2>Наши проекты.</h2>
            </div>
            <p class="section-note">Два направления, одна идея — сделать мир OMSI 2 интереснее и реалистичнее.</p>
          </div>
          <div class="project-cards">
            <article class="project-card reveal">
              <div class="project-media">
                <img src="${esc(safeUrl('assets/art/map-winter.svg'))}" alt="Иллюстрация зимнего Сыктывкара" loading="lazy" decoding="async">
                <span class="badge badge-green">${esc(map.status || 'В разработке')}</span>
                <span class="project-kind">MAP PROJECT / 01</span>
              </div>
              <div class="project-body">
                <div class="project-tagline">Карта · OMSI 2</div>
                <h3>Карта «${esc(map.title || 'Сыктывкар')}»</h3>
                <p>${esc(truncate(map.description || '', 180))}</p>
                ${progressBlock(map.progress, 'Готовность карты')}
                <div class="project-footer">
                  <span>Версия ${esc(map.version || '—')}</span>
                  <a class="link-arrow" href="#/map">Следить за разработкой <span aria-hidden="true">↗</span></a>
                </div>
              </div>
            </article>
            <article class="project-card reveal" style="--reveal-delay:120ms">
              <div class="project-media">
                <img src="${esc(safeUrl('assets/art/bus-hero.svg'))}" alt="Иллюстрация автобуса Lotus 105 C02" loading="lazy" decoding="async">
                <span class="badge badge-amber">${esc(bus.status || 'В разработке')}</span>
                <span class="project-kind">VEHICLE PROJECT / 02</span>
              </div>
              <div class="project-body">
                <div class="project-tagline">Автобус · OMSI 2</div>
                <h3>${esc(bus.name || 'Lotus 105 C02')}</h3>
                <p>${esc(truncate(bus.description || '', 180))}</p>
                ${progressBlock(bus.progress, 'Готовность автобуса')}
                <div class="project-footer">
                  <span>Версия ${esc(bus.version || '—')}</span>
                  <a class="link-arrow" href="#/bus">Следить за разработкой <span aria-hidden="true">↗</span></a>
                </div>
              </div>
            </article>
          </div>
        </div>
      </section>

      <section class="section section-alt">
        <div class="container">
          <div class="section-head reveal">
            <div>
              <span class="eyebrow">02 / Визуальный дневник</span>
              <h2>Кадры разработки.</h2>
            </div>
            <p class="section-note">Показываем, как постепенно собираются наши проекты. Это авторские иллюстрации, а не игровые скриншоты.</p>
          </div>
          <div class="home-gallery">
            <a class="home-shot reveal" href="#/map">
              <span class="home-shot-media"><img src="${esc(safeUrl('assets/art/map-center.svg'))}" alt="Иллюстрация городской среды Сыктывкара" loading="lazy" decoding="async"><span class="home-shot-label">Сыктывкар</span></span>
              <span class="home-shot-caption"><strong>Городская среда</strong><span>01 — Карта</span></span>
            </a>
            <a class="home-shot reveal" href="#/map" style="--reveal-delay:80ms">
              <span class="home-shot-media"><img src="${esc(safeUrl('assets/art/map-ezhva.svg'))}" alt="Иллюстрация лесных и рельефных участков карты" loading="lazy" decoding="async"><span class="home-shot-label">Ландшафт</span></span>
              <span class="home-shot-caption"><strong>Лес и рельефы</strong><span>02 — Окружение</span></span>
            </a>
            <a class="home-shot reveal" href="#/bus" style="--reveal-delay:160ms">
              <span class="home-shot-media"><img src="${esc(safeUrl('assets/art/bus-interior.svg'))}" alt="Иллюстрация салона автобуса Lotus 105 C02" loading="lazy" decoding="async"><span class="home-shot-label">Lotus 105 C02</span></span>
              <span class="home-shot-caption"><strong>Работа над автобусом</strong><span>03 — Транспорт</span></span>
            </a>
          </div>
        </div>
      </section>

      <section class="section">
        <div class="container">
          <div class="section-head reveal">
            <div>
              <span class="eyebrow">03 / Из мастерской</span>
              <h2>Новости команды.</h2>
            </div>
            <a class="btn btn-outline btn-sm" href="#/news">Все новости <span class="btn-arrow" aria-hidden="true">↗</span></a>
          </div>
          ${latest.length ? newsCards(latest) : `<div class="empty-state"><strong>Пока нет публикаций</strong>Первые новости появятся здесь сразу после выхода.</div>`}
        </div>
      </section>

      <section class="about-band" id="about">
        <div class="container about-grid">
          <div class="about-copy reveal">
            <span class="eyebrow">04 / Кто мы</span>
            <h2>${esc(about.title || 'Делаем с интересом. Развиваем вместе.')}</h2>
            <div class="rich-text">${richHtml(about.text || '')}</div>
            <div class="about-actions">
              <a class="btn btn-outline" href="#/contacts">Написать нам <span class="btn-arrow" aria-hidden="true">↗</span></a>
              <a class="btn btn-text" href="#/faq">Частые вопросы <span class="btn-arrow" aria-hidden="true">→</span></a>
            </div>
          </div>
          <div class="about-visual reveal" style="--reveal-delay:120ms">
            <div class="about-frame">
              <img src="${esc(safeUrl('assets/art/map-center.svg'))}" alt="Иллюстрация центра Сыктывкара" loading="lazy" decoding="async">
              <span class="about-frame-caption">Иллюстрация · центр города</span>
            </div>
            <p class="about-note">Изображения на сайте — авторские иллюстрации проекта. Игровые скриншоты появятся здесь по мере готовности сборок.</p>
          </div>
        </div>
      </section>`;
  }

  /* --------------------------------------------------------------------------
     Страница карты
     -------------------------------------------------------------------------- */
  function locationCard(location) {
    const meta = LOC_STATUS[location.status] || LOC_STATUS.planned;
    const image = location.image
      ? `<img src="${esc(safeUrl(location.image))}" alt="${esc(location.name)}" loading="lazy" decoding="async">`
      : `<div class="location-placeholder">${ICONS.pin}</div>`;
    return `
      <article class="location-card reveal">
        <div class="location-media">
          ${image}
          <span class="badge ${meta.badge}" style="position:absolute;left:14px;top:14px;z-index:1;backdrop-filter:blur(8px)">${esc(meta.label)}</span>
        </div>
        <div class="location-body">
          <div class="location-top">${location.tag ? `<span class="location-tag">${esc(location.tag)}</span>` : ''}</div>
          <h3>${esc(location.name)}</h3>
          ${location.description ? `<div class="rich-text">${richHtml(location.description)}</div>` : ''}
        </div>
      </article>`;
  }

  function viewMap(site, locations, media, news) {
    const map = site.map || {};
    const groups = ['ready', 'wip', 'planned']
      .map((status) => Object.assign({ status, items: locations.filter((item) => item.status === status) }, LOC_STATUS[status]))
      .filter((group) => group.items.length);
    const ready = locations.filter((item) => item.status === 'ready').length;
    const heroBg = (media[0] && media[0].url) || 'assets/art/map-center.svg';
    const plans = Array.isArray(map.plans) ? map.plans.filter(Boolean) : [];

    return `
      ${pageHero({
        bg: heroBg,
        crumbs: crumbs([{ label: 'Главная', href: '#/' }, { label: 'Карта' }]),
        eyebrow: 'Проект 01 · Карта',
        title: 'Карта «' + (map.title || 'Сыктывкар') + '»',
        lead: map.tagline || '',
        imageAlt: 'Иллюстрация карты Сыктывкара',
        meta: `<span class="badge badge-green">${esc(map.status || 'В разработке')}</span><span class="badge badge-muted">Версия ${esc(map.version || '—')}</span>`
      })}

      <section class="section">
        <div class="container">
          <div class="map-overview">
            <div class="panel reveal">
              <span class="eyebrow">01 / О карте</span>
              <h2 style="margin-top:14px">${esc(map.tagline || map.title || 'Сыктывкар')}</h2>
              <div class="rich-text">${richHtml(map.description || '')}</div>
              <div class="meta-list">
                <div class="meta-item"><span>Версия карты</span><strong>${esc(map.version || '—')}</strong></div>
                <div class="meta-item"><span>Статус</span><strong>${esc(map.status || '—')}</strong></div>
                <div class="meta-item"><span>Готовых локаций</span><strong>${ready} из ${locations.length}</strong></div>
                <div class="meta-item"><span>Всего публикаций по карте</span><strong>${news.length ? news.length + '+' : '—'}</strong></div>
              </div>
            </div>
            ${downloadPanel({
              title: 'Скачать карту «' + (map.title || 'Сыктывкар') + '»',
              progress: map.progress,
              note: map.downloadNote || 'Ссылка на скачивание появится здесь после публикации сборки.',
              url: map.downloadUrl,
              label: 'Скачать карту'
            })}
          </div>
        </div>
      </section>

      ${media.length ? `
      <section class="section section-alt">
        <div class="container">
          <div class="section-head reveal">
            <div>
              <span class="eyebrow">02 / Иллюстрации</span>
              <h2>Как выглядит город</h2>
              <p class="lead">Авторские иллюстрации ключевых мест карты: центра, Эжвинского моста, зимних улиц и района Орбиты.</p>
            </div>
          </div>
          ${galleryNote('Это авторские иллюстрации, а не игровые скриншоты. Реальные кадры из OMSI 2 появятся здесь по мере готовности сборок.')}
          ${mediaGallery(media, 'media-map')}
        </div>
      </section>` : ''}

      <section class="section">
        <div class="container">
          <div class="section-head reveal">
            <div>
              <span class="eyebrow">03 / Локации</span>
              <h2>Готовые участки и территории в работе</h2>
              <p class="lead">Карта собирается по частям: от центра и моста через Сысолу к Орбите, аэропорту и пригородам.</p>
            </div>
          </div>
          ${groups.length ? `<div class="location-groups">
            ${groups.map((group) => `
              <div class="location-group">
                <h3 class="location-group-title">${esc(group.label)} <span class="count">${group.items.length}</span></h3>
                <div class="locations-grid">${group.items.map(locationCard).join('')}</div>
              </div>`).join('')}
          </div>` : `<div class="empty-state"><strong>Локации ещё не добавлены</strong>Список участков появится в ближайшее время.</div>`}
        </div>
      </section>

      ${plans.length ? `
      <section class="section section-alt">
        <div class="container">
          <div class="map-overview">
            <div class="panel reveal">
              <span class="eyebrow">04 / Планы развития</span>
              <h2 style="margin-top:14px">Что появится в следующих обновлениях</h2>
              <p>Планы могут корректироваться по мере разработки — точные изменения мы анонсируем в новостях.</p>
              <ol class="plans-list">
                ${plans.map((plan, index) => `<li><span class="num">${String(index + 1).padStart(2, '0')}</span><span>${esc(plan)}</span></li>`).join('')}
              </ol>
            </div>
            <div class="panel reveal" style="--reveal-delay:120ms">
              <span class="eyebrow">Навигация</span>
              <h3 style="margin-top:14px">Следите за обновлениями</h3>
              <p>Каждый этап разработки карты мы описываем в новостях: что уже готово, что изменилось и что будет дальше.</p>
              <div class="download-actions">
                <a class="btn btn-primary" href="#/news?project=map">Новости карты ${ICONS.arrow}</a>
                <a class="btn btn-ghost" href="#/bus">Автобус Lotus 105 C02</a>
              </div>
            </div>
          </div>
        </div>
      </section>` : ''}

      <section class="section${plans.length ? '' : ' section-alt'}">
        <div class="container">
          <div class="section-head reveal">
            <div>
              <span class="eyebrow">05 / Дневник</span>
              <h2>История обновлений карты</h2>
            </div>
            <a class="btn btn-ghost btn-sm" href="#/news?project=map">Все публикации о карте ${ICONS.arrow}</a>
          </div>
          ${news.length ? newsCards(news) : `<div class="empty-state"><strong>Публикаций о карте пока нет</strong>Первая новость появится здесь сразу после выхода.</div>`}
        </div>
      </section>`;
  }

  /* --------------------------------------------------------------------------
     Страница автобуса
     -------------------------------------------------------------------------- */
  function viewBus(site, media, news) {
    const bus = site.bus || {};
    const specs = Array.isArray(bus.specs) ? bus.specs : [];
    const features = Array.isArray(bus.features) ? bus.features : [];
    const heroBg = (media[0] && media[0].url) || 'assets/art/bus-hero.svg';
    const done = features.filter((item) => item.status === 'done').length;
    const wip = features.filter((item) => item.status === 'wip').length;
    const planned = features.filter((item) => item.status === 'planned').length;
    const steps = String(bus.process || '').split(/(?<=[.!?])\s+/).map((item) => item.trim()).filter(Boolean);

    return `
      ${pageHero({
        bg: heroBg,
        crumbs: crumbs([{ label: 'Главная', href: '#/' }, { label: 'Автобус' }]),
        eyebrow: 'Проект 02 · Автобус',
        title: bus.name || 'Lotus 105 C02',
        lead: bus.tagline || '',
        imageAlt: 'Иллюстрация автобуса Lotus 105 C02',
        meta: `<span class="badge badge-amber">${esc(bus.status || 'В разработке')}</span><span class="badge badge-muted">Версия ${esc(bus.version || '—')}</span><span class="badge badge-muted">${clampPercent(bus.progress)}% готовности</span>`
      })}

      <section class="section">
        <div class="container">
          <div class="map-overview">
            <div class="panel reveal">
              <span class="eyebrow">01 / О автобусе</span>
              <h2 style="margin-top:14px">${esc(bus.name || 'Lotus 105 C02')}</h2>
              <div class="rich-text">${richHtml(bus.description || '')}</div>
              <div class="meta-list">
                <div class="meta-item"><span>Версия</span><strong>${esc(bus.version || '—')}</strong></div>
                <div class="meta-item"><span>Статус</span><strong>${esc(bus.status || '—')}</strong></div>
                <div class="meta-item"><span>Функций готово</span><strong>${done} из ${features.length}</strong></div>
              </div>
            </div>
            ${downloadPanel({
              title: 'Скачать ' + (bus.name || 'Lotus 105 C02'),
              progress: bus.progress,
              note: bus.downloadNote || 'Ссылка на скачивание появится после релиза.',
              url: bus.downloadUrl,
              label: 'Скачать автобус'
            })}
          </div>
        </div>
      </section>

      ${media.length ? `
      <section class="section section-alt">
        <div class="container">
          <div class="section-head reveal">
            <div>
              <span class="eyebrow">02 / Иллюстрации</span>
              <h2>Внешность и салон</h2>
              <p class="lead">Как выглядит Lotus 105 C02: профиль машины, кабина водителя и ночной выезд.</p>
            </div>
          </div>
          ${galleryNote('Это авторские иллюстрации модели, а не скриншоты из игры. Реальные кадры из OMSI 2 появятся после первых публичных сборок.')}
          ${mediaGallery(media, 'media-bus')}
        </div>
      </section>` : ''}

      ${specs.length ? `
      <section class="section">
        <div class="container">
          <div class="section-head reveal">
            <div>
              <span class="eyebrow">03 / Характеристики</span>
              <h2>Технический паспорт</h2>
            </div>
          </div>
          <div class="specs-grid">
            ${specs.map((spec, index) => `
              <div class="spec-item reveal" style="--reveal-delay:${Math.min(index * 60, 300)}ms">
                <div class="spec-label">${esc(spec.label)}</div>
                <div class="spec-value">${esc(spec.value)}</div>
              </div>`).join('')}
          </div>
        </div>
      </section>` : ''}

      <section class="section${specs.length ? ' section-alt' : ''}">
        <div class="container">
          <div class="section-head reveal">
            <div>
              <span class="eyebrow">04 / Разработка</span>
              <h2>Процесс и список функций</h2>
              <p class="lead">Мы последовательно собираем автобус от кузова до скриптов и звука — и показываем, что уже готово, а что в работе.</p>
            </div>
          </div>
          <div class="split-grid" style="margin-bottom:26px">
            <div class="panel reveal">
              <h3>Как мы собираем автобус</h3>
              ${bus.process ? `<p>${esc(bus.process)}</p>` : ''}
              ${steps.length > 1 ? `<div class="process-steps">${steps.map((step) => `<div class="process-step">${esc(step)}</div>`).join('')}</div>` : ''}
            </div>
            <div class="panel reveal" style="--reveal-delay:120ms">
              <h3>Состав работ</h3>
              <p>Статус каждой системы обновляется по мере готовности. Ниже — сколько пунктов уже закрыто и сколько ещё впереди.</p>
              <div class="meta-list">
                <div class="meta-item"><span>Готово</span><strong>${done}</strong></div>
                <div class="meta-item"><span>В работе</span><strong>${wip}</strong></div>
                <div class="meta-item"><span>В планах</span><strong>${planned}</strong></div>
                <div class="meta-item"><span>Всего функций</span><strong>${features.length}</strong></div>
              </div>
            </div>
          </div>
          ${features.length ? `<div class="features">
            ${features.map((feature, index) => `
              <div class="feature-row st-${esc(FEATURE_STATE[feature.status] ? feature.status : 'planned')} reveal" style="--reveal-delay:${Math.min(index * 40, 240)}ms">
                <span class="feature-dot" aria-hidden="true"></span>
                <div>
                  <div class="feature-title">${esc(feature.title)}</div>
                  ${feature.note ? `<div class="feature-note">${esc(feature.note)}</div>` : ''}
                </div>
                <span class="feature-state">${esc(FEATURE_STATE[feature.status] || 'В планах')}</span>
              </div>`).join('')}
          </div>` : `<div class="empty-state"><strong>Список функций пока пуст</strong>Он появится здесь по мере наполнения.</div>`}
        </div>
      </section>

      <section class="section">
        <div class="container">
          <div class="section-head reveal">
            <div>
              <span class="eyebrow">05 / Дневник</span>
              <h2>Новости автобуса</h2>
            </div>
            <a class="btn btn-ghost btn-sm" href="#/news?project=bus">Все публикации об автобусе ${ICONS.arrow}</a>
          </div>
          ${news.length ? newsCards(news) : `<div class="empty-state"><strong>Публикаций об автобусе пока нет</strong>Первая новость появится здесь сразу после выхода.</div>`}
        </div>
      </section>`;
  }

  /* --------------------------------------------------------------------------
     Страница новостей: фильтры, поиск, пагинация
     -------------------------------------------------------------------------- */
  function viewNews(site, query) {
    const categories = Array.isArray(site.categories) ? site.categories : [];
    const knownCategory = categories.some((category) => category.slug === query.category);
    state.news = {
      q: String(query.q || '').slice(0, 100),
      project: PROJECT_LABEL[query.project] ? String(query.project) : '',
      category: knownCategory ? String(query.category) : '',
      page: Math.max(1, Number.parseInt(query.page, 10) || 1)
    };

    const projectChip = (value, label) => {
      const active = state.news.project === value;
      return `<button class="chip${active ? ' active' : ''}" type="button" data-filter-project="${value}" aria-pressed="${active}">${label}</button>`;
    };
    const categoryChip = (value, label) => {
      const active = state.news.category === value;
      return `<button class="chip${active ? ' active' : ''}" type="button" data-filter-category="${esc(value)}" aria-pressed="${active}">${label}</button>`;
    };

    return `
      ${pageHero({
        crumbs: crumbs([{ label: 'Главная', href: '#/' }, { label: 'Новости' }]),
        eyebrow: 'Новости и обновления',
        title: 'Новости проекта',
        lead: 'Обновления карты, дневник разработки автобуса и анонсы. Ищите по словам, фильтруйте по проекту и категории.'
      })}
      <section class="section section-tight">
        <div class="container">
          <div class="filters reveal" id="newsFilters">
            <div class="search-box">
              ${ICONS.search}
              <input class="search-input" id="newsSearch" type="search" placeholder="Поиск по новостям: например, «мост» или «Lotus»" aria-label="Поиск по новостям" maxlength="100" autocomplete="off" value="${esc(state.news.q)}">
              <button class="search-clear${state.news.q ? ' visible' : ''}" id="newsClear" type="button" aria-label="Очистить поиск">${ICONS.close}</button>
            </div>
            <div class="filter-row" role="group" aria-label="Фильтр по проекту">
              <span class="filter-label">Проект</span>
              <div class="chips">
                ${projectChip('', 'Все')}
                ${projectChip('map', 'Карта')}
                ${projectChip('bus', 'Автобус')}
                ${projectChip('project', 'Проект')}
              </div>
            </div>
            <div class="filter-row" role="group" aria-label="Фильтр по категории">
              <span class="filter-label">Категория</span>
              <div class="chips">
                ${categoryChip('', 'Все')}
                ${categories.map((category) => categoryChip(category.slug, esc(category.name))).join('')}
              </div>
            </div>
          </div>
          <div class="news-toolbar">
            <span id="newsCount" aria-live="polite">Загружаем публикации…</span>
          </div>
          <div id="newsResults" aria-live="polite"></div>
          <div class="pagination" id="newsPagination"></div>
        </div>
      </section>`;
  }

  function newsHash() {
    const params = new URLSearchParams();
    if (state.news.q) params.set('q', state.news.q);
    if (state.news.project) params.set('project', state.news.project);
    if (state.news.category) params.set('category', state.news.category);
    if (state.news.page > 1) params.set('page', String(state.news.page));
    const qs = params.toString();
    return '#/news' + (qs ? '?' + qs : '');
  }

  function syncNewsUrl() {
    const hash = newsHash();
    if (location.hash !== hash) history.replaceState(null, '', hash);
    state.route = parseHash();
  }

  function syncNewsControls() {
    const input = $('#newsSearch');
    if (input && input.value !== state.news.q) input.value = state.news.q;
    const clear = $('#newsClear');
    if (clear) clear.classList.toggle('visible', Boolean(state.news.q));
    $$('[data-filter-project]').forEach((button) => {
      const active = button.getAttribute('data-filter-project') === state.news.project;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    $$('[data-filter-category]').forEach((button) => {
      const active = button.getAttribute('data-filter-category') === state.news.category;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }

  function applyNewsFilters(patch, options) {
    state.news = Object.assign({}, state.news, patch);
    syncNewsControls();
    syncNewsUrl();
    loadNewsList();
    if (options && options.scroll) {
      const anchor = $('#newsFilters');
      if (anchor) {
        const top = anchor.getBoundingClientRect().top + window.scrollY - 96;
        window.scrollTo({ top: Math.max(0, top), behavior: reduceMotion() ? 'auto' : 'smooth' });
      }
    }
  }

  function paginationItems(page, pages) {
    if (pages <= 7) return Array.from({ length: pages }, (_, index) => index + 1);
    const set = new Set([1, pages, page - 1, page, page + 1]);
    if (page <= 3) [2, 3, 4].forEach((value) => set.add(value));
    if (page >= pages - 2) [pages - 1, pages - 2, pages - 3].forEach((value) => set.add(value));
    const sorted = Array.from(set).filter((value) => value >= 1 && value <= pages).sort((a, b) => a - b);
    const out = [];
    sorted.forEach((value, index) => {
      if (index > 0 && value - sorted[index - 1] > 1) out.push('…');
      out.push(value);
    });
    return out;
  }

  function renderPagination(page, pages) {
    if (pages <= 1) return '';
    const buttons = paginationItems(page, pages).map((item) => {
      if (item === '…') return '<span class="page-dots">…</span>';
      const current = item === page;
      return `<button class="page-btn${current ? ' active' : ''}" type="button" data-page="${item}"${current ? ' aria-current="page"' : ''} aria-label="Страница ${item}">${item}</button>`;
    }).join('');
    return `
      <button class="page-btn" type="button" data-page="${page - 1}"${page <= 1 ? ' disabled' : ''} aria-label="Предыдущая страница">${ICONS.arrowLeft}<span>Назад</span></button>
      ${buttons}
      <button class="page-btn" type="button" data-page="${page + 1}"${page >= pages ? ' disabled' : ''} aria-label="Следующая страница"><span>Вперёд</span>${ICONS.arrow}</button>`;
  }

  function renderNewsResults(data) {
    const results = $('#newsResults');
    const count = $('#newsCount');
    const pagination = $('#newsPagination');
    if (!results) return;
    const total = Number(data.total) || 0;
    if (count) count.innerHTML = total ? `Найдено публикаций: <strong>${total}</strong>` : '';
    if (!data.items.length) {
      const hasFilters = Boolean(state.news.q || state.news.project || state.news.category);
      results.innerHTML = `
        <div class="empty-state">
          <strong>Публикации не найдены</strong>
          <p>Попробуйте изменить запрос или сбросить фильтры.</p>
          ${hasFilters ? '<button class="btn btn-ghost btn-sm" type="button" data-reset-filters style="margin-top:16px">Сбросить фильтры</button>' : ''}
        </div>`;
      if (pagination) pagination.innerHTML = '';
      return;
    }
    results.innerHTML = newsCards(data.items);
    if (pagination) pagination.innerHTML = renderPagination(Number(data.page) || 1, Number(data.pages) || 1);
    hydrate(results);
  }

  async function loadNewsList() {
    const results = $('#newsResults');
    if (!results) return;
    const requestId = ++state.newsRequest;
    results.classList.add('news-loading');
    const params = new URLSearchParams();
    if (state.news.q) params.set('q', state.news.q);
    if (state.news.project) params.set('project', state.news.project);
    if (state.news.category) params.set('category', state.news.category);
    params.set('page', String(state.news.page));
    params.set('limit', '9');
    try {
      const data = await api('/api/news?' + params.toString());
      if (requestId !== state.newsRequest) return;
      if (data.pages > 0 && state.news.page > data.pages) {
        state.news.page = data.pages;
        syncNewsUrl();
        loadNewsList();
        return;
      }
      renderNewsResults(data);
    } catch (error) {
      if (requestId !== state.newsRequest) return;
      const count = $('#newsCount');
      if (count) count.textContent = '';
      results.innerHTML = `
        <div class="empty-state">
          <strong>Не удалось загрузить новости</strong>
          <p>${esc(error.message)}</p>
          <button class="btn btn-ghost btn-sm" type="button" data-retry-news style="margin-top:16px">Повторить</button>
        </div>`;
      const pagination = $('#newsPagination');
      if (pagination) pagination.innerHTML = '';
    } finally {
      if (requestId === state.newsRequest) results.classList.remove('news-loading');
    }
  }

  /* --------------------------------------------------------------------------
     Текст публикации (безопасный мини-Markdown) и статья
     -------------------------------------------------------------------------- */
  function inlineText(value) {
    return esc(value).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  }

  function renderBody(source) {
    const lines = String(source || '').split(/\r?\n/);
    const group = 'rich-' + (++richGroupSeq);
    let html = '';
    let paragraph = [];
    let list = [];
    let figureIndex = 0;
    const flushParagraph = () => {
      if (paragraph.length) {
        html += `<p>${paragraph.map(inlineText).join('<br>')}</p>`;
        paragraph = [];
      }
    };
    const flushList = () => {
      if (list.length) {
        html += `<ul>${list.map((item) => `<li>${inlineText(item)}</li>`).join('')}</ul>`;
        list = [];
      }
    };
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) { flushParagraph(); flushList(); continue; }
      const image = parseImageLine(line);
      if (image) {
        flushParagraph(); flushList();
        const figure = imageFigure(image.alt, image.url, group, figureIndex);
        if (figure) { html += figure; figureIndex += 1; }
        continue;
      }
      if (/^##\s+/.test(line)) {
        flushParagraph(); flushList();
        html += `<h2>${inlineText(line.replace(/^##\s+/, ''))}</h2>`;
        continue;
      }
      if (/^[-•]\s+/.test(line)) {
        flushParagraph();
        list.push(line.replace(/^[-•]\s+/, ''));
        continue;
      }
      flushList();
      paragraph.push(line);
    }
    flushParagraph();
    flushList();
    return html || '<p>Текст публикации пока не заполнен.</p>';
  }

  function viewArticle(site, data) {
    const item = data.item || {};
    const related = Array.isArray(data.related) ? data.related : [];
    const gallery = Array.isArray(item.gallery) ? item.gallery.filter(Boolean) : [];
    const pageUrl = location.href;
    const vkUrl = 'https://vk.com/share.php?url=' + encodeURIComponent(pageUrl) + '&title=' + encodeURIComponent(item.title || '');
    const tgUrl = 'https://t.me/share/url?url=' + encodeURIComponent(pageUrl) + '&text=' + encodeURIComponent(item.title || '');
    const coverHtml = item.cover ? `
      <button class="article-cover" type="button" data-lightbox data-gallery="article" data-index="0"
        data-src="${esc(safeUrl(item.cover))}" data-caption="${esc(item.title)} — обложка публикации"
        aria-label="Открыть обложку публикации во весь экран">
        <img src="${esc(safeUrl(item.cover))}" alt="${esc(item.title)}" decoding="async">
      </button>` : '';
    const offset = item.cover ? 1 : 0;
    const galleryHtml = gallery.length ? `
      <section class="article-gallery" aria-label="Галерея публикации">
        <h3>Галерея</h3>
        <div class="gallery-grid${gallery.length === 1 ? ' gallery-single' : gallery.length === 2 ? ' gallery-2' : ''}">
          ${gallery.map((url, index) => `
            <button class="gallery-item" type="button" data-lightbox data-gallery="article" data-index="${offset + index}"
              data-src="${esc(safeUrl(url))}" data-caption="${esc(item.title)} — иллюстрация ${index + 1}"
              aria-label="Открыть иллюстрацию ${index + 1} во весь экран">
              <img src="${esc(safeUrl(url))}" alt="${esc(item.title)} — иллюстрация ${index + 1}" loading="lazy" decoding="async">
              <span class="gallery-caption"><span>Иллюстрация ${index + 1}</span><span class="gallery-zoom">${ICONS.zoom}</span></span>
            </button>`).join('')}
        </div>
      </section>` : '';

    return `
      <div class="article-page">
        <div class="container">
          <article class="article">
            ${crumbs([{ label: 'Главная', href: '#/' }, { label: 'Новости', href: '#/news' }, { label: truncate(item.title, 42) }])}
            <header class="article-head" style="margin-top:22px">
              <div>
                <span class="badge">${esc((item.category && item.category.name) || 'Новость')}</span>
                <span class="badge badge-plain badge-muted">${esc(PROJECT_LABEL[item.project] || 'Проект')}</span>
              </div>
              <h1 class="article-title">${esc(item.title)}</h1>
              <div class="article-meta">
                <span>${ICONS.calendar}${esc(fmtDateTime(item.publishedAt))}</span>
                <span>${ICONS.clock}${esc(PROJECT_LABEL[item.project] || 'Проект')}</span>
              </div>
            </header>
            ${coverHtml}
            ${item.excerpt ? `<p class="article-lead">${esc(item.excerpt)}</p>` : ''}
            <div class="article-body">${renderBody(item.body)}</div>
            ${galleryHtml}
            <div class="share-row">
              <span class="share-label">Поделиться</span>
              <a class="share-btn" href="${esc(vkUrl)}" target="_blank" rel="noopener noreferrer">${ICONS.vk} ВКонтакте</a>
              <a class="share-btn" href="${esc(tgUrl)}" target="_blank" rel="noopener noreferrer">${ICONS.telegram} Telegram</a>
              <button class="share-btn" type="button" data-copy-link="${esc(pageUrl)}">${ICONS.copy} Скопировать ссылку</button>
            </div>
          </article>

          ${related.length ? `
          <section class="related" aria-label="Читайте также">
            <div class="related-head">
              <h2>Читайте также</h2>
              <a class="link-arrow" href="#/news">Все новости ${ICONS.arrow}</a>
            </div>
            ${newsCards(related)}
          </section>` : ''}
        </div>
      </div>`;
  }

  function viewArticleMissing() {
    return `
      ${pageHero({
        crumbs: crumbs([{ label: 'Главная', href: '#/' }, { label: 'Новости', href: '#/news' }, { label: 'Публикация не найдена' }]),
        eyebrow: 'Ошибка 404',
        title: 'Публикация не найдена',
        lead: 'Возможно, она была удалена, снята с публикации или ещё не вышла. Загляните в общий список новостей.'
      })}
      <section class="section section-tight">
        <div class="container">
          <div class="cta-actions">
            <a class="btn btn-primary" href="#/news">${ICONS.arrowLeft} Все новости</a>
            <a class="btn btn-ghost" href="#/">На главную</a>
          </div>
        </div>
      </section>`;
  }

  /* --------------------------------------------------------------------------
     FAQ
     -------------------------------------------------------------------------- */
  function viewFaq(site) {
    const faqs = Array.isArray(site.faqs) ? site.faqs : [];
    const plus = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
    return `
      ${pageHero({
        crumbs: crumbs([{ label: 'Главная', href: '#/' }, { label: 'FAQ' }]),
        eyebrow: 'Частые вопросы',
        title: 'Вопросы и ответы',
        lead: 'Коротко о проекте, сроках, установке и том, как связаться с командой.'
      })}
      <section class="section section-tight">
        <div class="container">
          ${faqs.length ? `
          <div class="faq-list">
            ${faqs.map((item, index) => `
              <details class="faq-item reveal"${index === 0 ? ' open' : ''}>
                <summary><span>${esc(item.question)}</span><span class="faq-icon" aria-hidden="true">${plus}</span></summary>
                <div class="faq-answer"><div class="rich-text">${richHtml(item.answer)}</div></div>
              </details>`).join('')}
          </div>` : `<div class="empty-state"><strong>Вопросов пока нет</strong>Задайте свой через форму обратной связи.</div>`}
          <div class="cta-band reveal" style="margin-top:48px">
            <div>
              <h2>Не нашли ответ на свой вопрос?</h2>
              <p>Напишите нам через форму — мы читаем все сообщения и отвечаем, если нужен ответ.</p>
            </div>
            <div class="cta-actions">
              <a class="btn btn-primary" href="#/contacts">${ICONS.chat} Задать вопрос</a>
            </div>
          </div>
        </div>
      </section>`;
  }

  /* --------------------------------------------------------------------------
     Контакты
     -------------------------------------------------------------------------- */
  function viewContacts(site) {
    const info = site.site || {};
    const contacts = info.contacts || {};
    const socials = info.socials || {};
    const email = contacts.email || '';
    const note = contacts.note || '';

    const emailCard = email
      ? `<a class="contact-card reveal" href="mailto:${esc(email)}">
          <span class="contact-icon">${ICONS.mail}</span>
          <div><h3>Электронная почта</h3><p><span class="contact-link">${esc(email)}</span></p></div>
        </a>`
      : `<div class="contact-card reveal">
          <span class="contact-icon">${ICONS.mail}</span>
          <div><h3>Электронная почта</h3><p>E-mail пока не указан — напишите нам через форму, сообщение попадёт напрямую команде проекта.</p></div>
        </div>`;

    const vkCard = socials.vk
      ? `<a class="contact-card reveal" style="--reveal-delay:80ms" href="${esc(socials.vk)}" target="_blank" rel="noopener noreferrer">
          <span class="contact-icon">${ICONS.vk}</span>
          <div><h3>ВКонтакте</h3><p><span class="contact-link">Сообщество проекта во ВКонтакте</span></p></div>
        </a>`
      : `<div class="contact-card reveal" style="--reveal-delay:80ms">
          <span class="contact-icon">${ICONS.vk}</span>
          <div><h3>ВКонтакте</h3><p>Сообщество ещё не создано — ссылка появится здесь, как только мы его заведём. Следите за новостями.</p></div>
        </div>`;

    const tgCard = socials.telegram
      ? `<a class="contact-card reveal" style="--reveal-delay:160ms" href="${esc(socials.telegram)}" target="_blank" rel="noopener noreferrer">
          <span class="contact-icon">${ICONS.telegram}</span>
          <div><h3>Telegram</h3><p><span class="contact-link">Канал проекта в Telegram</span></p></div>
        </a>`
      : `<div class="contact-card reveal" style="--reveal-delay:160ms">
          <span class="contact-icon">${ICONS.telegram}</span>
          <div><h3>Telegram</h3><p>Канал ещё не запущен — ссылка появится здесь после создания. Пока пишите через форму.</p></div>
        </div>`;

    const noteCard = note ? `
      <div class="contact-card reveal" style="--reveal-delay:240ms">
        <span class="contact-icon">${ICONS.info}</span>
        <div><h3>Как мы отвечаем</h3><p>${esc(note)}</p></div>
      </div>` : '';

    return `
      ${pageHero({
        crumbs: crumbs([{ label: 'Главная', href: '#/' }, { label: 'Контакты' }]),
        eyebrow: 'Обратная связь',
        title: 'Связаться с командой',
        lead: 'Нашли ошибку, хотите предложить идею или просто следите за проектом? Напишите нам — каждое сообщение попадает в почту команды.'
      })}
      <section class="section section-tight">
        <div class="container">
          <div class="contact-grid">
            <div class="contact-info">
              ${emailCard}
              ${vkCard}
              ${tgCard}
              ${noteCard}
            </div>
            <form class="panel contact-form reveal" id="contactForm" style="--reveal-delay:100ms">
              <h2>Написать нам</h2>
              <p>Заполните форму — сообщение уйдёт команде проекта. Поля отмечены звёздочкой.</p>
              <div class="form-grid">
                <div class="field">
                  <label for="contactName">Ваше имя *</label>
                  <input class="input" id="contactName" name="name" type="text" required minlength="2" maxlength="80" placeholder="Как к вам обращаться" autocomplete="name">
                </div>
                <div class="field">
                  <label for="contactContact">Контакт для ответа *</label>
                  <input class="input" id="contactContact" name="contact" type="text" required minlength="3" maxlength="160" placeholder="E-mail, Telegram или VK" autocomplete="email">
                </div>
                <div class="field field-full">
                  <label for="contactMessage">Сообщение *</label>
                  <textarea class="textarea" id="contactMessage" name="message" required minlength="10" maxlength="4000" placeholder="Расскажите, что хотите сообщить или спросить…"></textarea>
                </div>
              </div>
              <div class="hp-field" aria-hidden="true">
                <label for="contactWebsite">Веб-сайт</label>
                <input id="contactWebsite" name="website" type="text" tabindex="-1" autocomplete="off">
              </div>
              <div class="form-foot">
                <button class="btn btn-primary" type="submit">${ICONS.chat} Отправить сообщение</button>
                <p class="form-note">Не отправляйте пароли и личные данные. Сообщения видны только команде проекта.</p>
              </div>
              <div class="form-status" id="contactStatus" role="status" aria-live="polite"></div>
            </form>
          </div>
        </div>
      </section>`;
  }

  /* --------------------------------------------------------------------------
     Заглушки
     -------------------------------------------------------------------------- */
  function viewNotFound() {
    return `
      ${pageHero({
        crumbs: crumbs([{ label: 'Главная', href: '#/' }, { label: '404' }]),
        eyebrow: 'Ошибка 404',
        title: 'Страница не найдена',
        lead: 'Возможно, ссылка устарела или в адресе опечатка. Загляните на главную или в новости проекта.'
      })}
      <section class="section section-tight">
        <div class="container">
          <div class="cta-actions">
            <a class="btn btn-primary" href="#/">${ICONS.arrowLeft} На главную</a>
            <a class="btn btn-ghost" href="#/news">Новости проекта</a>
          </div>
        </div>
      </section>`;
  }

  function viewError(error) {
    return `
      ${pageHero({
        eyebrow: 'Ошибка загрузки',
        title: 'Не удалось загрузить страницу',
        lead: (error && error.message) || 'Проверьте соединение с интернетом и попробуйте ещё раз.'
      })}
      <section class="section section-tight">
        <div class="container">
          <div class="cta-actions">
            <button class="btn btn-primary" type="button" data-retry-route>Попробовать снова</button>
            <a class="btn btn-ghost" href="#/">На главную</a>
          </div>
        </div>
      </section>`;
  }

  /* --------------------------------------------------------------------------
     Анимации появления, прогресс-бары и счётчики
     -------------------------------------------------------------------------- */
  function initReveal(root) {
    const nodes = $$('.reveal', root);
    if (!nodes.length) return;
    if (!('IntersectionObserver' in window) || reduceMotion()) {
      nodes.forEach((node) => node.classList.add('in'));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -30px 0px' });
    nodes.forEach((node) => { if (!node.classList.contains('in')) observer.observe(node); });
  }

  function initProgress(root) {
    const fills = $$('.progress-fill', root);
    if (!fills.length) return;
    if (!('IntersectionObserver' in window) || reduceMotion()) {
      fills.forEach((fill) => fill.classList.add('animated'));
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          const fill = entry.target;
          requestAnimationFrame(() => fill.classList.add('animated'));
          observer.unobserve(fill);
        }
      });
    }, { threshold: 0.2 });
    fills.forEach((fill) => observer.observe(fill));
  }

  function animateCounters(root) {
    const nodes = $$('[data-count]', root);
    if (!nodes.length) return;
    nodes.forEach((node) => {
      const target = Number(node.getAttribute('data-count'));
      const suffix = node.getAttribute('data-suffix') || '';
      if (!Number.isFinite(target)) return;
      if (reduceMotion() || typeof requestAnimationFrame !== 'function') {
        node.textContent = target + suffix;
        return;
      }
      const duration = 1100;
      const start = performance.now();
      const tick = (now) => {
        const progress = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        node.textContent = Math.round(target * eased) + suffix;
        if (progress < 1) requestAnimationFrame(tick);
      };
      node.textContent = '0' + suffix;
      requestAnimationFrame(tick);
    });
  }

  function hydrate(root) {
    const scope = root && root.querySelectorAll ? root : document;
    initReveal(scope);
    initProgress(scope);
    animateCounters(scope);
  }

  /* --------------------------------------------------------------------------
     Маршрутизация
     -------------------------------------------------------------------------- */
  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const parts = raw.split('?');
    const segments = parts[0].split('/').filter(Boolean).map((part) => {
      try { return decodeURIComponent(part); } catch (_) { return part; }
    });
    const query = {};
    new URLSearchParams(parts[1] || '').forEach((value, key) => { query[key] = value; });
    const head = segments[0] || '';
    if (!head) return { name: 'home', slug: '', query };
    if (head === 'map') return { name: 'map', slug: '', query };
    if (head === 'bus') return { name: 'bus', slug: '', query };
    if (head === 'faq') return { name: 'faq', slug: '', query };
    if (head === 'contacts') return { name: 'contacts', slug: '', query };
    if (head === 'news') {
      if (segments[1]) return { name: 'article', slug: segments[1], query };
      return { name: 'news', slug: '', query };
    }
    return { name: 'notfound', slug: '', query };
  }

  let routeToken = 0;

  async function handleRoute() {
    const route = parseHash();

    // Если мы уже в списке новостей и меняются только параметры — обновляем выдачу без перерисовки.
    if (route.name === 'news' && state.route.name === 'news') {
      const categories = (state.site && state.site.categories) || [];
      const knownCategory = categories.some((category) => category.slug === route.query.category);
      state.news = {
        q: String(route.query.q || '').slice(0, 100),
        project: PROJECT_LABEL[route.query.project] ? String(route.query.project) : '',
        category: knownCategory ? String(route.query.category) : '',
        page: Math.max(1, Number.parseInt(route.query.page, 10) || 1)
      };
      state.route = route;
      closeMenu();
      syncNewsControls();
      window.scrollTo(0, 0);
      loadNewsList();
      return;
    }

    const token = ++routeToken;
    showProgress();
    closeMenu();
    closeLightbox();

    try {
      const site = await api('/api/site');
      if (token !== routeToken) return;
      const brand = (site.site && site.site.brandTitle) || 'Сыктывкар';
      let html = '';
      let after = null;
      let pageTitle = brand + ' в OMSI 2 — официальный сайт проекта';

      if (route.name === 'home') {
        html = viewHome(site);
      } else if (route.name === 'map') {
        const [locations, media, news] = await Promise.all([
          api('/api/locations'),
          api('/api/media?project=map'),
          api('/api/news?project=map&limit=3')
        ]);
        if (token !== routeToken) return;
        html = viewMap(site, locations.items || [], media.items || [], news.items || []);
        pageTitle = 'Карта «' + ((site.map && site.map.title) || brand) + '» — ' + brand + ' для OMSI 2';
      } else if (route.name === 'bus') {
        const [media, news] = await Promise.all([
          api('/api/media?project=bus'),
          api('/api/news?project=bus&limit=3')
        ]);
        if (token !== routeToken) return;
        html = viewBus(site, media.items || [], news.items || []);
        pageTitle = ((site.bus && site.bus.name) || 'Lotus 105 C02') + ' — ' + brand + ' для OMSI 2';
      } else if (route.name === 'news') {
        html = viewNews(site, route.query);
        after = () => loadNewsList();
        pageTitle = 'Новости проекта — ' + brand + ' для OMSI 2';
      } else if (route.name === 'article') {
        let data = null;
        try {
          data = await api('/api/news/' + encodeURIComponent(route.slug));
        } catch (error) {
          if (error.status !== 404) throw error;
        }
        if (token !== routeToken) return;
        if (data) {
          html = viewArticle(site, data);
          pageTitle = data.item.title + ' — ' + brand;
        } else {
          html = viewArticleMissing();
          pageTitle = 'Публикация не найдена — ' + brand;
        }
      } else if (route.name === 'faq') {
        html = viewFaq(site);
        pageTitle = 'Частые вопросы — ' + brand;
      } else if (route.name === 'contacts') {
        html = viewContacts(site);
        pageTitle = 'Контакты — ' + brand;
      } else {
        html = viewNotFound();
        pageTitle = 'Страница не найдена — ' + brand;
      }

      if (token !== routeToken) return;
      state.site = site;
      state.route = route;
      document.title = pageTitle;
      renderChrome();
      const app = $('#app');
      app.innerHTML = `<div class="page">${html}</div>`;
      window.scrollTo(0, 0);
      hydrate(app);
      if (after) after();
    } catch (error) {
      if (token !== routeToken) return;
      closeLightbox();
      const app = $('#app');
      app.innerHTML = `<div class="page">${viewError(error)}</div>`;
      window.scrollTo(0, 0);
      hydrate(app);
    } finally {
      if (token === routeToken) hideProgress();
    }
  }

  /* --------------------------------------------------------------------------
     События страницы новостей и формы обратной связи
     -------------------------------------------------------------------------- */
  document.addEventListener('input', (event) => {
    const target = event.target;
    if (!target || target.id !== 'newsSearch') return;
    const clear = $('#newsClear');
    if (clear) clear.classList.toggle('visible', Boolean(target.value.trim()));
    window.clearTimeout(state.searchTimer);
    state.searchTimer = window.setTimeout(() => {
      if (state.route.name !== 'news' || state.route.slug) return;
      const input = $('#newsSearch');
      if (!input) return;
      applyNewsFilters({ q: input.value.trim(), page: 1 });
    }, 320);
  });

  document.addEventListener('keydown', (event) => {
    const target = event.target;
    if (target && target.id === 'newsSearch' && event.key === 'Enter') {
      event.preventDefault();
      window.clearTimeout(state.searchTimer);
      applyNewsFilters({ q: target.value.trim(), page: 1 });
    }
  });

  document.addEventListener('click', (event) => {
    const target = event.target;

    if (target.closest('#newsClear')) {
      const input = $('#newsSearch');
      if (input) { input.value = ''; input.focus(); }
      window.clearTimeout(state.searchTimer);
      applyNewsFilters({ q: '', page: 1 });
      return;
    }

    const projectButton = target.closest('[data-filter-project]');
    if (projectButton) {
      window.clearTimeout(state.searchTimer);
      applyNewsFilters({ project: projectButton.getAttribute('data-filter-project') || '', page: 1 });
      return;
    }

    const categoryButton = target.closest('[data-filter-category]');
    if (categoryButton) {
      window.clearTimeout(state.searchTimer);
      applyNewsFilters({ category: categoryButton.getAttribute('data-filter-category') || '', page: 1 });
      return;
    }

    const pageButton = target.closest('[data-page]');
    if (pageButton) {
      if (pageButton.disabled) return;
      applyNewsFilters({ page: Math.max(1, Number(pageButton.getAttribute('data-page')) || 1) }, { scroll: true });
      return;
    }

    if (target.closest('[data-reset-filters]')) {
      window.clearTimeout(state.searchTimer);
      applyNewsFilters({ q: '', project: '', category: '', page: 1 });
      return;
    }

    if (target.closest('[data-retry-news]')) {
      loadNewsList();
      return;
    }

    if (target.closest('[data-retry-route]')) {
      handleRoute();
    }
  });

  document.addEventListener('submit', async (event) => {
    const form = event.target;
    if (!form || form.id !== 'contactForm') return;
    event.preventDefault();
    if (!form.reportValidity()) return;

    const button = form.querySelector('button[type="submit"]');
    const status = form.querySelector('#contactStatus');
    const original = button ? button.innerHTML : '';
    const data = new FormData(form);
    const payload = {
      name: String(data.get('name') || '').trim(),
      contact: String(data.get('contact') || '').trim(),
      message: String(data.get('message') || '').trim(),
      website: String(data.get('website') || '')
    };

    if (status) { status.className = 'form-status'; status.textContent = ''; }
    if (button) { button.disabled = true; button.textContent = 'Отправляем…'; }

    try {
      await api('/api/contact', { method: 'POST', body: JSON.stringify(payload) });
      form.reset();
      if (status) {
        status.className = 'form-status ok';
        status.textContent = 'Сообщение отправлено. Спасибо! Мы свяжемся с вами, если нужен ответ.';
      }
      toast('Сообщение отправлено');
    } catch (error) {
      if (status) {
        status.className = 'form-status err';
        status.textContent = error.message || 'Не удалось отправить сообщение. Попробуйте ещё раз.';
      }
    } finally {
      if (button) { button.disabled = false; button.innerHTML = original; }
    }
  });

  /* --------------------------------------------------------------------------
     Интро-ролик перед сайтом
     -------------------------------------------------------------------------- */
  function initIntro() {
    const intro = $('#intro');
    if (!intro) return;
    const video = $('#introVideo');
    const skip = $('#introSkip');
    const start = $('#introStart');
    let finished = false;
    let started = false;
    let safety = 0;

    const finish = () => {
      if (finished) return;
      finished = true;
      window.clearTimeout(safety);
      document.body.classList.remove('intro-active');
      intro.classList.add('done');
      window.setTimeout(() => intro.remove(), 600);
    };

    if (reduceMotion() || !video) {
      finish();
      return;
    }

    // Страховка: если ролик завис или зритель так и не нажал «Смотреть», сайт всё равно откроется.
    const armSafety = (ms) => {
      window.clearTimeout(safety);
      safety = window.setTimeout(finish, ms);
    };

    const showStart = () => {
      if (finished || started) return;
      if (start) start.hidden = false;
      armSafety(15000);
    };

    const playWithSound = () => {
      video.muted = false;
      const playing = video.play();
      if (playing && typeof playing.catch === 'function') {
        playing.catch(() => {
          // Браузер запретил автозапуск со звуком без клика — ждём кнопку.
          video.pause();
          showStart();
        });
      }
    };

    video.addEventListener('playing', () => {
      started = true;
      if (start) start.hidden = true;
      armSafety(8000);
    }, { once: true });
    video.addEventListener('ended', finish, { once: true });
    video.addEventListener('error', finish, { once: true });
    if (video.ended) { finish(); return; }
    if (skip) skip.addEventListener('click', finish, { once: true });
    if (start) {
      start.addEventListener('click', () => {
        start.hidden = true;
        video.currentTime = 0;
        playWithSound();
      }, { once: true });
    }
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') finish();
    });

    armSafety(15000);
    playWithSound();
  }

  window.addEventListener('hashchange', handleRoute);

  initIntro();
  updateHeaderOnScroll();
  handleRoute();
})();
