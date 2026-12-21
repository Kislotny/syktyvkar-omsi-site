/* ==========================================================================
   static-api.js — подмена публичного API для статической версии (GitHub Pages).
   Встраивается только в dist/index.html: fetch('/api/...') читает JSON из api/.
   ========================================================================== */

(function () {
  'use strict';

  var nativeFetch = window.fetch.bind(window);
  var newsPromise = null;

  function jsonResponse(body, status) {
    return Promise.resolve(new Response(JSON.stringify(body), {
      status: status || 200,
      headers: { 'Content-Type': 'application/json' }
    }));
  }

  function loadNews() {
    if (!newsPromise) newsPromise = nativeFetch('api/news.json').then(function (response) { return response.json(); });
    return newsPromise;
  }

  window.fetch = function (input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    if (url.indexOf('/api/') !== 0) return nativeFetch(input, init);

    var parts = url.split('?');
    var route = parts[0];
    var query = new URLSearchParams(parts[1] || '');
    var method = String((init && init.method) || 'GET').toUpperCase();

    if (route === '/api/site') return nativeFetch('api/site.json');
    if (route === '/api/locations') return nativeFetch('api/locations.json');

    if (route === '/api/media') {
      var project = query.get('project');
      if (project !== 'map' && project !== 'bus') return jsonResponse({ items: [] });
      return nativeFetch('api/media-' + project + '.json');
    }

    if (route === '/api/news') {
      return loadNews().then(function (all) {
        var project = query.get('project') || '';
        var category = query.get('category') || '';
        var text = String(query.get('q') || '').toLowerCase().trim();
        var page = Math.max(1, parseInt(query.get('page'), 10) || 1);
        var limit = Math.min(24, Math.max(1, parseInt(query.get('limit'), 10) || 9));
        var found = all.items.filter(function (item) {
          if (project && item.project !== project) return false;
          if (category && (!item.category || item.category.slug !== category)) return false;
          return !text || String(item.search || '').indexOf(text) !== -1;
        });
        var start = (page - 1) * limit;
        var items = found.slice(start, start + limit).map(function (item) {
          var card = Object.assign({}, item);
          delete card.search;
          return card;
        });
        return jsonResponse({
          items: items,
          total: found.length,
          page: page,
          pages: Math.ceil(found.length / limit),
          limit: limit
        });
      });
    }

    if (route.indexOf('/api/news/') === 0) {
      return nativeFetch('api/news' + route.slice('/api/news'.length) + '.json');
    }

    if (route === '/api/contact' && method === 'POST') {
      return jsonResponse({
        error: 'Это статичная версия сайта — форма не отправляет сообщения. Напишите нам во ВКонтакте или в Telegram.'
      }, 503);
    }

    return nativeFetch(input, init);
  };

  /* Админки на GitHub Pages нет — прячем ссылку на неё. */
  var style = document.createElement('style');
  style.textContent = 'a[href="/admin"]{display:none!important}';
  document.head.appendChild(style);

  /* Форма на статике не работает — предупреждаем до заполнения. */
  var observer = new MutationObserver(function () {
    var form = document.getElementById('contactForm');
    if (!form || form.querySelector('[data-static-note]')) return;
    var note = document.createElement('p');
    note.className = 'form-status err';
    note.setAttribute('data-static-note', '');
    note.textContent = 'Статичная версия сайта: форма не отправляет сообщения. Свяжитесь с нами через соцсети.';
    form.insertBefore(note, form.children[1] || null);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
})();
