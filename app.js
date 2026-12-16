'use strict';
/* Sound Library - Audio Hospital - PixelProTech Solutions
   No keys. Sources: Internet Archive (curated collections) and Openverse. */
(function () {

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var first = function (v) { return Array.isArray(v) ? v[0] : v; };
  var fmtN = function (n) { return Number(n).toLocaleString('en-ZA'); };
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  function hash(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  }
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  var toastT = 0;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.classList.remove('on'); }, 3200);
  }

  /* ---------- storage: small IndexedDB key-value cache ---------- */
  var DB = {
    open: function () {
      if (this._p) return this._p;
      this._p = new Promise(function (res, rej) {
        if (!window.indexedDB) { rej(new Error('no idb')); return; }
        var r = indexedDB.open('soundlib-audio-hospital', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('kv'); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      });
      return this._p;
    },
    get: function (k) {
      return this.open().then(function (d) {
        return new Promise(function (res) {
          var q = d.transaction('kv').objectStore('kv').get(k);
          q.onsuccess = function () { res(q.result); };
          q.onerror = function () { res(undefined); };
        });
      }).catch(function () { return undefined; });
    },
    set: function (k, v) {
      return this.open().then(function (d) {
        return new Promise(function (res) {
          var t = d.transaction('kv', 'readwrite');
          t.objectStore('kv').put(v, k);
          t.oncomplete = function () { res(true); };
          t.onerror = function () { res(false); };
        });
      }).catch(function () { return false; });
    }
  };

  /* ---------- network: polite queue for archive.org, timeouts, stale-if-error cache ---------- */
  var Q = { run: 0, q: [] };
  function pump() {
    while (Q.run < 2 && Q.q.length) {
      (function (j) {
        Q.run++;
        j.fn().then(j.res, j.rej).then(function () {
          setTimeout(function () { Q.run--; pump(); }, 120);
        });
      })(Q.q.shift());
    }
  }
  function limit(fn) {
    return new Promise(function (res, rej) { Q.q.push({ fn: fn, res: res, rej: rej }); pump(); });
  }
  function fetchT(url, ms) {
    var c = new AbortController();
    var t = setTimeout(function () { c.abort(); }, ms || 30000);
    return fetch(url, { signal: c.signal }).then(function (r) {
      clearTimeout(t);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r;
    }, function (e) { clearTimeout(t); throw e; });
  }
  function net(url) {
    return /archive\.org/.test(url) ? limit(function () { return fetchT(url); }) : fetchT(url);
  }
  function cj(key, ttl, url) {
    return DB.get(key).then(function (hit) {
      if (hit && Date.now() - hit.t < ttl) return hit.v;
      return net(url).then(function (r) { return r.json(); }).then(function (v) {
        DB.set(key, { t: Date.now(), v: v });
        return v;
      }).catch(function (e) {
        if (hit) return hit.v;
        throw e;
      });
    });
  }

  /* ---------- the cores (curated Internet Archive collections) ---------- */
  var COLS = [
    { id: 'etree', name: 'Live Tapes', note: 'Fan-recorded concerts', hue: 165 },
    { id: '78rpm', name: 'Shellac', note: '78 rpm records, 1900s to 1950s', hue: 35 },
    { id: 'librivoxaudio', name: 'Voices', note: 'Public-domain audiobooks', hue: 200 },
    { id: 'oldtimeradio', name: 'Radio Theatre', note: 'Old-time radio dramas', hue: 20 },
    { id: 'netlabels', name: 'Netlabels', note: 'Independent releases', hue: 300 },
    { id: 'GratefulDead', name: 'Dead Tapes', note: 'Grateful Dead concert archive', hue: 350 },
    { id: 'audio_music', name: 'Music & Arts', note: 'Community music uploads', hue: 265 },
    { id: 'audio_podcast', name: 'Podcasts', note: 'Shows and talks', hue: 140 },
    { id: 'audio_bookspoetry', name: 'Books & Poetry', note: 'Readings and spoken word', hue: 50 },
    { id: 'audio_religion', name: 'Spiritual', note: 'Sermons and sacred audio', hue: 85 },
    { id: 'audio_foreign', name: 'World Languages', note: 'Audio in languages from everywhere', hue: 220 },
    { id: 'audio_news', name: 'News & Talk', note: 'Broadcasts and public affairs', hue: 0 }
  ];
  var COL_IDS = COLS.map(function (c) { return c.id; });

  /* ---------- licences ---------- */
  function licInfo(u) {
    if (!u) return { label: 'Licence not stated', cls: 'unk' };
    u = String(first(u));
    if (/publicdomain|\/zero\//i.test(u)) return { label: 'Public domain', cls: 'open' };
    var m = u.match(/licenses\/([a-z-]+)\//i);
    if (m) {
      var k = m[1].toLowerCase();
      return { label: 'CC ' + k.toUpperCase(), cls: /nc|nd/.test(k) ? 'lim' : 'open' };
    }
    return { label: 'See source', cls: 'unk' };
  }
  function ovLic(l, v) {
    l = String(l || '').toLowerCase();
    if (l === 'cc0' || l === 'pdm') return { label: 'Public domain', cls: 'open' };
    if (!l) return { label: 'Licence not stated', cls: 'unk' };
    return { label: 'CC ' + l.toUpperCase() + (v ? ' ' + v : ''), cls: /nc|nd/.test(l) ? 'lim' : 'open' };
  }

  /* ---------- data: Internet Archive ---------- */
  function clean(q) {
    return String(q || '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  }
  function iaSearch(ids, q, page, sort, rows) {
    rows = rows || 30;
    var query = 'mediatype:audio AND collection:(' + ids.join(' OR ') + ')';
    var cq = clean(q);
    if (cq) query += ' AND (title:(' + cq + ') OR creator:(' + cq + ') OR subject:(' + cq + '))';
    var u = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent(query) +
      '&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&fl[]=licenseurl' +
      '&sort[]=' + encodeURIComponent(sort || 'downloads desc') + '&rows=' + rows + '&page=' + page + '&output=json';
    return cj('s:' + u, 6 * 36e5, u).then(function (j) {
      var r = j.response || { numFound: 0, docs: [] };
      return {
        total: r.numFound || 0,
        items: (r.docs || []).map(function (d) {
          return {
            src: 'ia', id: d.identifier, title: first(d.title) || d.identifier,
            creator: first(d.creator) || '', year: first(d.year) || '', lic: licInfo(d.licenseurl)
          };
        })
      };
    });
  }
  function iaCount(id) {
    var u = 'https://archive.org/advancedsearch.php?q=' + encodeURIComponent('collection:' + id) +
      '&fl[]=identifier&rows=0&output=json';
    return cj('c:' + id, 2 * 864e5, u).then(function (j) { return (j.response && j.response.numFound) || 0; });
  }
  function cleanName(n) {
    return String(n || '').replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_/g, ' ').trim();
  }
  function trimMeta(j, id) {
    var files = j.files || [];
    var isMp3 = function (f) { return /mp3/i.test(f.format || '') || /\.mp3$/i.test(f.name || ''); };
    var isOgg = function (f) { return /ogg/i.test(f.format || '') || /\.ogg$/i.test(f.name || ''); };
    var list = files.filter(function (f) { return /vbr mp3/i.test(f.format || ''); });
    if (!list.length) list = files.filter(isMp3);
    if (!list.length) list = files.filter(isOgg);
    list.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), undefined, { numeric: true }); });
    var tracks = list.slice(0, 150).map(function (f) {
      return {
        title: cleanName(f.title || f.name),
        url: 'https://archive.org/download/' + encodeURIComponent(id) + '/' +
          String(f.name).split('/').map(encodeURIComponent).join('/')
      };
    });
    var m = j.metadata || {};
    return { tracks: tracks, lic: licInfo(m.licenseurl), title: first(m.title), creator: first(m.creator) };
  }
  function iaTracks(id) {
    var key = 'm2:' + id;
    return DB.get(key).then(function (hit) {
      if (hit && Date.now() - hit.t < 7 * 864e5) return hit.v;
      return net('https://archive.org/metadata/' + encodeURIComponent(id))
        .then(function (r) { return r.json(); })
        .then(function (j) { var v = trimMeta(j, id); DB.set(key, { t: Date.now(), v: v }); return v; })
        .catch(function (e) { if (hit) return hit.v; throw e; });
    });
  }

  /* ---------- data: Openverse (Creative Commons) ---------- */
  function ovSearch(q, page) {
    var u = 'https://api.openverse.org/v1/audio/?q=' + encodeURIComponent(clean(q)) + '&page_size=20&page=' + page;
    return cj('o:' + u, 6 * 36e5, u).then(function (j) {
      return {
        total: j.result_count || 0,
        items: (j.results || []).filter(function (r) { return r.url; }).map(function (r) {
          return {
            src: 'ov', id: r.id, title: r.title || 'Untitled',
            creator: r.creator || '', year: '', lic: ovLic(r.license, r.license_version),
            url: r.url
          };
        })
      };
    });
  }

  /* ---------- shelf ---------- */
  var ITEMS = {};
  var SHELF = new Map();
  function keyOf(it) { return it.src + ':' + it.id; }
  function persistShelf() {
    var arr = [];
    SHELF.forEach(function (v) { arr.push(v); });
    DB.set('shelf', arr);
    $('#shelfN').textContent = arr.length ? '(' + arr.length + ')' : '';
  }

  /* ---------- rows ---------- */
  function fingerprint(id) {
    var r = rng(hash(id)), x = 0, d = 'M0 10';
    while (x < 66) {
      x += 3 + Math.floor(r() * 5);
      var spike = r();
      if (spike > 0.72) { d += ' L' + x + ' ' + (10 - 8 * r()).toFixed(1) + ' L' + (x + 2) + ' ' + (10 + 8 * r()).toFixed(1); x += 2; }
      else d += ' L' + x + ' ' + (10 + (r() - .5) * 3).toFixed(1);
    }
    return '<svg class="fp" viewBox="0 0 70 20" aria-hidden="true"><path d="' + d + '"/></svg>';
  }
  function rowHTML(it) {
    var k = keyOf(it);
    ITEMS[k] = it;
    var on = SHELF.has(k);
    return '<li class="row" data-k="' + esc(k) + '">' +
      '<button class="rp" data-act="open" aria-label="Play ' + esc(it.title) + '">&#9654;</button>' +
      '<div class="rt"><b>' + esc(it.title) + '</b><span>' + esc(it.creator || 'Unknown') + (it.year ? ' · ' + esc(it.year) : '') + '</span></div>' +
      fingerprint(String(it.id)) +
      '<span class="lic ' + it.lic.cls + '">' + esc(it.lic.label) + '</span>' +
      '<button class="rs' + (on ? ' on' : '') + '" data-act="save" aria-label="Save to shelf">&#9733;</button></li>';
  }
  function bindList(ul) {
    ul.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-act]');
      if (!b) return;
      var li = b.closest('.row');
      var it = ITEMS[li.dataset.k];
      if (!it) return;
      if (b.dataset.act === 'open') openItem(it);
      else toggleSave(it, b);
    });
  }
  function toggleSave(it, btn) {
    var k = keyOf(it);
    if (SHELF.has(k)) { SHELF.delete(k); toast('Removed from shelf'); }
    else { SHELF.set(k, it); toast('Saved to shelf'); }
    persistShelf();
    if (btn) btn.classList.toggle('on', SHELF.has(k));
    refreshSaveBtn();
    renderShelf();
  }
  function renderShelf() {
    var items = [];
    SHELF.forEach(function (v) { items.push(v); });
    $('#shelfList').innerHTML = items.map(rowHTML).join('');
    $('#shelfEmpty').style.display = items.length ? 'none' : '';
  }

  /* ---------- tabs ---------- */
  $$('.tabs button').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('.tabs button').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
      $$('.view').forEach(function (v) { v.classList.toggle('on', v.id === 'v-' + b.dataset.v); });
      if (b.dataset.v === 'drum') layoutDrum();
    });
  });

  /* ---------- the drum ---------- */
  var D = { rot: 0, vel: 0, auto: 5, drag: false, pause: false, moved: 0, t: 0, w: 80, R: 160, lastX: 0, lastT: 0 };

  function strata(c) {
    var r = rng(hash(c.id + 'strata')), y = 0, stops = [];
    while (y < 900) {
      var h = 5 + r() * 44;
      var end = Math.min(900, y + h);
      var hh = (c.hue + (r() * 56 - 28) + 360) % 360;
      stops.push('hsl(' + hh.toFixed(0) + ' ' + (40 + r() * 45).toFixed(0) + '% ' + (16 + r() * 40).toFixed(0) + '%) ' + y.toFixed(1) + 'px ' + end.toFixed(1) + 'px');
      y = end;
    }
    return 'linear-gradient(180deg,' + stops.join(',') + ')';
  }
  function buildDrum() {
    var ring = $('#ring');
    ring.innerHTML = '';
    COLS.forEach(function (c, i) {
      var r = rng(hash(c.id));
      var dur = 16 + Math.floor(r() * 26);
      var b = document.createElement('button');
      b.className = 'core';
      b.type = 'button';
      b.dataset.id = c.id;
      b.setAttribute('aria-label', 'Open ' + c.name + ': ' + c.note);
      b.innerHTML = '<span class="strata" style="background-image:' + strata(c) +
        ',repeating-linear-gradient(90deg,rgba(0,0,0,.30) 0 2px,transparent 2px 9px)' +
        ',repeating-linear-gradient(180deg,rgba(255,255,255,.09) 0 1px,transparent 1px 6px);animation:' +
        (i % 2 ? 'flowDown' : 'flowUp') + ' ' + dur + 's linear infinite"></span>' +
        '<span class="lab"><b>' + esc(c.name) + '</b><i data-n>...</i></span>';
      ring.appendChild(b);
      c.el = b;
      c.ang = i * 360 / COLS.length;
      b.addEventListener('click', function () {
        if (D.suppress) return;
        openWard(c);
      });
    });
    layoutDrum();
  }
  function layoutDrum() {
    var d = $('#drum');
    var vw = d.clientWidth || 360;
    var w = Math.max(54, Math.min(132, Math.round(vw / 6.2)));
    D.w = w;
    D.R = Math.round(w * 1.12 / (2 * Math.tan(Math.PI / COLS.length)));
    d.style.setProperty('--w', w + 'px');
    COLS.forEach(function (c) {
      c.el.style.width = w + 'px';
      c.el.style.left = (-w / 2) + 'px';
      c.el.style.transform = 'rotateY(' + c.ang + 'deg) translateZ(' + D.R + 'px)';
    });
  }
  function frame(ts) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.05, (ts - D.t) / 1000 || 0);
    D.t = ts;
    if (!$('#v-drum').classList.contains('on')) return;
    if (!D.drag) {
      D.vel *= Math.pow(0.04, dt);
      if (Math.abs(D.vel) < 0.3) D.vel = 0;
      D.rot += D.vel * dt;
      if (!reduce && !D.pause && D.vel === 0) D.rot += D.auto * dt;
    }
    $('#ring').style.transform = 'translateZ(-' + D.R + 'px) rotateY(' + D.rot.toFixed(2) + 'deg)';
    for (var i = 0; i < COLS.length; i++) {
      var c = COLS[i];
      var a = (((c.ang + D.rot) % 360) + 360) % 360;
      var f = Math.cos(a * Math.PI / 180);
      c.el.style.opacity = Math.max(0, 0.2 + 0.8 * f).toFixed(2);
    }
  }
  (function dragSetup() {
    var d = $('#drum');
    d.addEventListener('pointerdown', function (e) {
      D.drag = true; D.moved = 0; D.lastX = e.clientX; D.lastT = performance.now(); D.vel = 0; D.suppress = false;
    });
    window.addEventListener('pointermove', function (e) {
      if (!D.drag) return;
      var now = performance.now();
      var dx = e.clientX - D.lastX;
      var dt = Math.max(1, now - D.lastT) / 1000;
      D.moved += Math.abs(dx);
      D.rot += dx * 0.35;
      D.vel = D.vel * 0.6 + (dx * 0.35 / dt) * 0.4;
      D.lastX = e.clientX; D.lastT = now;
    });
    window.addEventListener('pointerup', function () {
      if (!D.drag) return;
      D.drag = false;
      if (D.moved > 8) { D.suppress = true; setTimeout(function () { D.suppress = false; }, 60); }
      D.vel = Math.max(-420, Math.min(420, D.vel));
    });
    window.addEventListener('resize', layoutDrum);
  })();

  function loadCounts() {
    var total = 0, done = 0;
    COLS.forEach(function (c) {
      iaCount(c.id).then(function (n) {
        c.count = n;
        $('[data-n]', c.el).textContent = n ? fmtN(n) : 'empty';
        if (!n) c.el.classList.add('dead');
        total += n;
      }).catch(function () {
        $('[data-n]', c.el).textContent = 'offline';
      }).then(function () {
        done++;
        if (total) $('#tally').textContent = fmtN(total) + ' recordings across ' + COLS.length + ' cores' + (done < COLS.length ? '...' : '');
      });
    });
  }

  /* ---------- the ward (collection drawer) ---------- */
  var W = { col: null, page: 1, sort: 'downloads desc', q: '', total: 0, got: 0, busy: false, seq: 0 };
  function openWard(c) {
    W.col = c; W.page = 1; W.q = ''; W.total = 0; W.got = 0;
    $('#wq').value = '';
    $('#wTitle').textContent = c.name;
    $('#wNote').textContent = c.note + (c.count ? ' · ' + fmtN(c.count) + ' items' : '');
    $('#wlist').innerHTML = '';
    $('#ward').classList.add('open');
    $('#ward').setAttribute('aria-hidden', 'false');
    $('#ward').scrollTop = 0;
    D.pause = true;
    if (!$('#dock').hidden) setExpanded(false);
    wLoad();
  }
  function closeWard() {
    $('#ward').classList.remove('open');
    $('#ward').setAttribute('aria-hidden', 'true');
    D.pause = false;
  }
  function wLoad() {
    if (W.busy) return;
    W.busy = true;
    var seq = ++W.seq, col = W.col;
    $('#wstat').textContent = W.page === 1 ? 'Listening to the archive... a slow connection can take a few seconds.' : 'Loading more...';
    $('#wmore').hidden = true;
    iaSearch([col.id], W.q, W.page, W.sort, 30).then(function (r) {
      if (seq !== W.seq) return;
      W.total = r.total; W.got += r.items.length;
      $('#wlist').insertAdjacentHTML('beforeend', r.items.map(rowHTML).join(''));
      $('#wstat').textContent = r.total ? 'Showing ' + fmtN(W.got) + ' of ' + fmtN(r.total) : 'Nothing found here.';
      $('#wmore').hidden = W.got >= W.total;
    }).catch(function (e) {
      if (seq !== W.seq) return;
      $('#wstat').innerHTML = 'Could not reach the archive (' + esc(e.message) + '). <button class="more" id="wretry" style="display:inline-block;margin:6px 0 0;padding:6px 12px">Retry</button>';
      var rb = $('#wretry');
      if (rb) rb.onclick = function () { wLoad(); };
    }).then(function () { W.busy = false; });
  }
  $('#wClose').addEventListener('click', closeWard);
  $('#wmore').addEventListener('click', function () { W.page++; wLoad(); });
  $('#wform').addEventListener('submit', function (e) {
    e.preventDefault();
    W.q = $('#wq').value; W.page = 1; W.got = 0; W.seq++; W.busy = false;
    $('#wlist').innerHTML = '';
    wLoad();
  });
  $$('.ward-tools .scope button').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('.ward-tools .scope button').forEach(function (x) { x.classList.toggle('on', x === b); });
      W.sort = b.dataset.sort; W.page = 1; W.got = 0; W.seq++; W.busy = false;
      $('#wlist').innerHTML = '';
      wLoad();
    });
  });
  bindList($('#wlist'));
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeWard(); });

  /* ---------- search ---------- */
  var S = { scope: 'ia', q: '', page: 1, total: 0, got: 0, busy: false, seq: 0 };
  ['jazz', 'blues', 'gospel', 'piano', 'rain', 'speech', 'orchestra', 'poetry', 'africa'].forEach(function (w) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = w;
    b.addEventListener('click', function () { $('#sq').value = w; sRun(true); });
    $('#chips').appendChild(b);
  });
  $$('#v-search .scope button').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('#v-search .scope button').forEach(function (x) { x.classList.toggle('on', x === b); });
      S.scope = b.dataset.scope;
      if ($('#sq').value.trim()) sRun(true);
    });
  });
  $('#sform').addEventListener('submit', function (e) { e.preventDefault(); sRun(true); });
  $('#smore').addEventListener('click', function () { sRun(false); });
  function sRun(reset) {
    var q = $('#sq').value.trim();
    if (!q) { $('#sstat').textContent = 'Type something to search for.'; return; }
    if (reset) { S.q = q; S.page = 1; S.got = 0; S.seq++; S.busy = false; $('#sres').innerHTML = ''; }
    else S.page++;
    if (S.busy) return;
    S.busy = true;
    var seq = S.seq;
    $('#sstat').textContent = 'Searching...';
    $('#smore').hidden = true;
    var p = S.scope === 'ia' ? iaSearch(COL_IDS, S.q, S.page, 'downloads desc', 30) : ovSearch(S.q, S.page);
    p.then(function (r) {
      if (seq !== S.seq) return;
      S.total = r.total; S.got += r.items.length;
      $('#sres').insertAdjacentHTML('beforeend', r.items.map(rowHTML).join(''));
      $('#sstat').textContent = r.total ? 'Showing ' + fmtN(S.got) + ' of ' + fmtN(r.total) + ' for "' + S.q + '"' : 'Nothing found for "' + S.q + '".';
      $('#smore').hidden = S.got >= S.total || !r.items.length;
    }).catch(function (e) {
      if (seq !== S.seq) return;
      $('#sstat').textContent = 'Search failed (' + e.message + '). Check your connection and try again.';
    }).then(function () { S.busy = false; });
  }
  bindList($('#sres'));
  bindList($('#shelfList'));

  /* ---------- player ---------- */
  var P = {
    ctx: null, an: null, srcNode: null, elC: null, elP: null, a: null, mode: 'cors',
    item: null, tracks: [], i: 0, fails: 0, noCors: false, unlocked: false,
    td: null, fd: null, raf: 0, hist: [], cent: null, fr: 0
  };
  var SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

  function initAudio() {
    var mk = function (cors) {
      var a = new Audio();
      a.preload = 'auto';
      if (cors) a.crossOrigin = 'anonymous';
      a.addEventListener('ended', function () { if (a === P.a) next(true); });
      a.addEventListener('timeupdate', function () { if (a === P.a) progress(); });
      a.addEventListener('loadedmetadata', function () { if (a === P.a) progress(); });
      a.addEventListener('play', function () { if (a === P.a) setPlayIcon(true); });
      a.addEventListener('pause', function () { if (a === P.a) setPlayIcon(false); });
      a.addEventListener('waiting', function () { if (a === P.a) $('#nS').textContent = 'Buffering...'; });
      a.addEventListener('playing', function () { if (a === P.a) { P.fails = 0; $('#nS').textContent = subtitle(); } });
      a.addEventListener('error', function () { if (a === P.a && a.getAttribute('src') && a.src.indexOf('data:') !== 0) onTrackError(); });
      return a;
    };
    P.elC = mk(true);
    P.elP = mk(false);
  }
  // Mobile browsers only allow audio after a tap. Do the unlock on the first touch of the page.
  function unlock() {
    if (P.unlocked) return;
    P.unlocked = true;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        P.ctx = new AC();
        P.an = P.ctx.createAnalyser();
        P.an.fftSize = 2048;
        P.an.smoothingTimeConstant = 0.78;
        P.td = new Float32Array(P.an.fftSize);
        P.fd = new Float32Array(P.an.frequencyBinCount);
        P.srcNode = P.ctx.createMediaElementSource(P.elC);
        P.srcNode.connect(P.an);
        P.an.connect(P.ctx.destination);
        P.ctx.resume();
      }
    } catch (e) { P.an = null; }
    [P.elC, P.elP].forEach(function (a) {
      try { a.src = SILENT; var p = a.play(); if (p && p.catch) p.catch(function () {}); a.pause(); } catch (e) { /* ignore */ }
    });
  }
  document.addEventListener('pointerdown', unlock, { once: true, capture: true });
  document.addEventListener('keydown', unlock, { once: true, capture: true });

  function subtitle() {
    var t = P.item ? (P.item.creator || '') : '';
    var n = P.tracks.length;
    return (t ? t + ' · ' : '') + (n > 1 ? 'track ' + (P.i + 1) + ' of ' + n : '');
  }
  function setPlayIcon(playing) { $('#bPlay').innerHTML = playing ? '&#10073;&#10073;' : '&#9654;'; }
  function fmtT(s) {
    if (!isFinite(s)) return '0:00';
    s = Math.floor(s);
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function progress() {
    var a = P.a; if (!a) return;
    var d = isFinite(a.duration) ? a.duration : 0;
    var sk = $('#seek');
    sk.max = d || 1;
    if (!P.seeking) sk.value = a.currentTime;
    $('#tCur').textContent = fmtT(a.currentTime);
    $('#tDur').textContent = fmtT(d);
  }
  $('#seek').addEventListener('input', function () { P.seeking = true; $('#tCur').textContent = fmtT(+this.value); });
  $('#seek').addEventListener('change', function () { if (P.a) P.a.currentTime = +this.value; P.seeking = false; });

  function showDock() {
    var d = $('#dock');
    if (d.hidden) { d.hidden = false; document.body.classList.add('has-dock'); }
  }
  function setExpanded(on) {
    var d = $('#dock');
    d.classList.toggle('collapsed', !on);
    $('#bExp').innerHTML = on ? 'Check-up &#9662;' : 'Check-up &#9652;';
    if (on) startMon();
  }
  // keep the page and the drawer clear of the player, whatever size it is
  if (window.ResizeObserver) {
    new ResizeObserver(function () {
      document.documentElement.style.setProperty('--dockh', ($('#dock').hidden ? 0 : $('#dock').offsetHeight) + 'px');
    }).observe($('#dock'));
  }
  function openItem(it) {
    unlock();
    var firstShow = $('#dock').hidden;
    showDock();
    // first play shows the check-up, unless a drawer is open (then keep the mini bar so the list stays usable)
    if (firstShow) setExpanded(!$('#ward').classList.contains('open'));
    P.item = it; P.tracks = []; P.i = 0; P.fails = 0; P.noCors = false;
    $('#nT').textContent = it.title;
    $('#nS').textContent = 'Loading tracks...';
    $('#tracks').innerHTML = '';
    refreshSaveBtn();
    var seq = ++P.openSeq || (P.openSeq = 1);
    var go = function (tracks) {
      if (seq !== P.openSeq) return;
      if (!tracks.length) { $('#nS').textContent = 'No playable audio in this item.'; toast('No playable audio in this item'); return; }
      P.tracks = tracks;
      $('#tracks').innerHTML = tracks.map(function (t, n) { return '<li data-i="' + n + '">' + esc(t.title) + '</li>'; }).join('');
      playTrack(0);
    };
    if (it.src === 'ov') go([{ title: it.title, url: it.url }]);
    else iaTracks(it.id).then(function (m) { go(m.tracks); }).catch(function (e) {
      if (seq !== P.openSeq) return;
      $('#nS').textContent = 'Could not load this item (' + e.message + ')';
      toast('Could not load that item. Check your connection.');
    });
  }
  $('#tracks').addEventListener('click', function (e) {
    var li = e.target.closest('li');
    if (li) { P.fails = 0; playTrack(+li.dataset.i); }
  });

  function stopAll() {
    [P.elC, P.elP].forEach(function (a) { try { a.pause(); } catch (e) { /* ignore */ } });
  }
  function playTrack(i, tryCors) {
    if (i < 0 || i >= P.tracks.length) return;
    P.i = i;
    var t = P.tracks[i];
    var cors = tryCors === undefined ? !P.noCors : tryCors;
    // The analysable element only exists when Web Audio is available.
    if (cors && !P.an) cors = false;
    P.mode = cors ? 'cors' : 'plain';
    var el = cors ? P.elC : P.elP, other = cors ? P.elP : P.elC;
    try { other.pause(); other.removeAttribute('src'); other.load(); } catch (e) { /* ignore */ }
    P.a = el;
    el.src = t.url;
    if (P.ctx && P.ctx.state === 'suspended') P.ctx.resume();
    var pr = el.play();
    if (pr && pr.catch) pr.catch(function (err) {
      if (err && err.name === 'NotAllowedError') { toast('Tap play to start'); setPlayIcon(false); }
    });
    $('#nT').textContent = t.title && P.tracks.length > 1 ? t.title : P.item.title;
    $('#nS').textContent = subtitle();
    $$('#tracks li').forEach(function (li) { li.classList.toggle('cur', +li.dataset.i === i); });
    var cur = $('#tracks li.cur'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
    P.hist = []; P.cent = null;
    setupMediaSession();
    startMon();
  }
  function onTrackError() {
    if (P.mode === 'cors') {
      // this source does not allow analysis; play it normally, without the check-up
      P.noCors = true;
      playTrack(P.i, false);
      return;
    }
    P.fails++;
    if (P.fails >= Math.min(P.tracks.length, 4)) {
      $('#nS').textContent = 'This item is unavailable right now.';
      toast('This item is unavailable right now');
      setPlayIcon(false);
      return;
    }
    toast('Track unavailable, skipping');
    next(true);
  }
  function next(auto) {
    if (P.i + 1 < P.tracks.length) playTrack(P.i + 1);
    else if (auto) { setPlayIcon(false); }
  }
  function prev() {
    if (P.a && P.a.currentTime > 4) { P.a.currentTime = 0; return; }
    if (P.i > 0) playTrack(P.i - 1);
  }
  $('#bPlay').addEventListener('click', function () {
    unlock();
    var a = P.a;
    if (!a || !a.getAttribute('src')) return;
    if (a.paused) { if (P.ctx && P.ctx.state === 'suspended') P.ctx.resume(); a.play().catch(function () {}); }
    else a.pause();
  });
  $('#bNext').addEventListener('click', function () { next(false); });
  $('#bPrev').addEventListener('click', prev);
  $('#bSave').addEventListener('click', function () { if (P.item) toggleSave(P.item); });
  $('#bExp').addEventListener('click', function () {
    setExpanded($('#dock').classList.contains('collapsed'));
  });
  function refreshSaveBtn() { $('#bSave').classList.toggle('on', !!(P.item && SHELF.has(keyOf(P.item)))); }
  function setupMediaSession() {
    if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: $('#nT').textContent, artist: P.item.creator || 'Unknown', album: 'Sound Library',
        artwork: [{ src: 'icon-512.png', sizes: '512x512', type: 'image/png' }]
      });
      navigator.mediaSession.setActionHandler('play', function () { if (P.a) P.a.play(); });
      navigator.mediaSession.setActionHandler('pause', function () { if (P.a) P.a.pause(); });
      navigator.mediaSession.setActionHandler('nexttrack', function () { next(false); });
      navigator.mediaSession.setActionHandler('previoustrack', prev);
    } catch (e) { /* ignore */ }
  }

  /* ---------- the check-up monitor ---------- */
  var mon = $('#mon'), mg = mon.getContext('2d');
  function sizeMon() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var w = mon.clientWidth, h = mon.clientHeight;
    if (!w || !h) return;
    mon.width = Math.round(w * dpr); mon.height = Math.round(h * dpr);
    mg.fillStyle = '#05080a'; mg.fillRect(0, 0, mon.width, mon.height);
  }
  window.addEventListener('resize', sizeMon);
  function startMon() {
    if (P.raf) return;
    sizeMon();
    P.raf = requestAnimationFrame(drawMon);
  }
  function db(x) { return 20 * Math.log10(Math.max(x, 1e-6)); }
  function drawMon() {
    var dock = $('#dock');
    if (dock.hidden || dock.classList.contains('collapsed')) { P.raf = 0; return; }
    P.raf = requestAnimationFrame(drawMon);
    var W2 = mon.width, H = mon.height;
    if (!W2) { sizeMon(); return; }
    var dpr = W2 / mon.clientWidth;
    mg.fillStyle = 'rgba(5,8,10,0.24)';
    mg.fillRect(0, 0, W2, H);
    var live = P.an && P.a === P.elC && P.mode === 'cors' && P.a && !P.a.paused;
    var h1 = H * 0.58;
    if (!live) {
      mg.strokeStyle = 'rgba(61,245,194,0.55)'; mg.lineWidth = 2 * dpr;
      mg.beginPath(); mg.moveTo(0, h1 / 2); mg.lineTo(W2, h1 / 2); mg.stroke();
      if (P.a && P.mode === 'plain' && !P.a.paused) {
        mg.fillStyle = 'rgba(125,146,141,0.9)'; mg.font = (12 * dpr) + 'px ui-monospace,monospace';
        mg.fillText('Check-up unavailable: this source blocks analysis. Playback is normal.', 10 * dpr, H * 0.8);
      }
      return;
    }
    P.an.getFloatTimeDomainData(P.td);
    P.an.getFloatFrequencyData(P.fd);
    var td = P.td, n = td.length, i;
    // waveform
    mg.strokeStyle = '#3df5c2'; mg.lineWidth = 2 * dpr; mg.shadowColor = '#3df5c2'; mg.shadowBlur = 8 * dpr;
    mg.beginPath();
    for (i = 0; i < n; i += 4) {
      var x = i / n * W2, y = h1 / 2 - Math.max(-1, Math.min(1, td[i] * 1.6)) * h1 * 0.46;
      if (i === 0) mg.moveTo(x, y); else mg.lineTo(x, y);
    }
    mg.stroke(); mg.shadowBlur = 0;
    // spectrum (log-spaced bars)
    var sr = P.ctx.sampleRate, bins = P.fd.length, bars = 56, bw = W2 / bars;
    for (var b = 0; b < bars; b++) {
      var f0 = 40 * Math.pow(400, b / bars), f1 = 40 * Math.pow(400, (b + 1) / bars);
      var i0 = Math.max(1, Math.floor(f0 * n / sr)), i1 = Math.max(i0 + 1, Math.min(bins, Math.ceil(f1 * n / sr)));
      var m = -140;
      for (i = i0; i < i1; i++) if (P.fd[i] > m) m = P.fd[i];
      var v = Math.max(0, Math.min(1, (m + 100) / 70));
      var bh = v * (H - h1 - 6 * dpr);
      mg.fillStyle = 'hsl(' + (165 - b * 2.2).toFixed(0) + ' 90% ' + (40 + v * 25).toFixed(0) + '%)';
      mg.fillRect(b * bw + 1, H - bh, bw - 2, bh);
    }
    // vitals roughly 10 times a second
    if ((++P.fr) % 6 === 0) updateVitals(sr);
  }
  function updateVitals(sr) {
    var td = P.td, n = td.length, sum = 0, pk = 0, i;
    for (i = 0; i < n; i++) { var s = td[i]; sum += s * s; var a = s < 0 ? -s : s; if (a > pk) pk = a; }
    var rms = Math.sqrt(sum / n);
    P.hist.push({ r: rms, p: pk });
    if (P.hist.length > 30) P.hist.shift();
    var rs = 0, pm = 0;
    P.hist.forEach(function (h) { rs += h.r; if (h.p > pm) pm = h.p; });
    var rmsAvg = rs / P.hist.length;
    var lv = db(rmsAvg), pkdb = db(pm), dy = pkdb - lv;
    // spectral centroid from the float spectrum
    var num = 0, den = 0, binHz = sr / n;
    for (i = 1; i < P.fd.length; i++) {
      if (P.fd[i] < -100) continue;
      var m = Math.pow(10, P.fd[i] / 20);
      num += i * binHz * m; den += m;
    }
    if (den > 0) { var c = num / den; P.cent = P.cent == null ? c : P.cent * 0.7 + c * 0.3; }
    var silent = rmsAvg < 0.0005;
    $('#vLv').textContent = silent ? '--' : lv.toFixed(1);
    $('#vPk').textContent = silent ? '--' : pkdb.toFixed(1);
    $('#vBr').textContent = (silent || P.cent == null) ? '--' : Math.round(P.cent);
    $('#vDy').textContent = silent ? '--' : dy.toFixed(1);
    if (silent) { $('#verdict').textContent = ''; return; }
    var loud = lv > -10 ? 'very hot' : lv > -16 ? 'loud' : lv > -26 ? 'healthy' : lv > -40 ? 'quiet' : 'very quiet';
    var tone = P.cent < 900 ? 'dark' : P.cent < 2200 ? 'warm' : P.cent < 4000 ? 'balanced' : 'bright';
    var dyn = dy < 8 ? 'compressed' : dy < 16 ? 'moderate dynamics' : 'wide dynamics';
    $('#verdict').innerHTML = 'Check-up: <em>' + loud + '</em> level, <em>' + tone + '</em> tone, <em>' + dyn + '</em>. A rough guide from the last few seconds, not a mastering verdict.';
  }

  /* ---------- boot ---------- */
  function boot() {
    initAudio();
    buildDrum();
    requestAnimationFrame(function (ts) { D.t = ts; frame(ts); });
    DB.get('shelf').then(function (a) {
      if (Array.isArray(a)) a.forEach(function (it) { SHELF.set(keyOf(it), it); });
      persistShelf(); renderShelf();
    });
    loadCounts();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* app still works without it */ });
    }
  }
  boot();

})();
