/*
 * 다운로드 페이지 자동 갱신 (송골랩 체험판 서버 공개 목록)
 *
 * - 체험판 관리 프로그램에서 버전을 등록하면, 이 스크립트가 서버 목록을 읽어
 *   다운로드 버튼 · 버전 · 날짜 · 크기 · SHA-256 · 파일 이름을 바꿉니다.
 * - 서버에 연결되지 않으면 HTML에 적힌 내용을 그대로 보여 줍니다.
 * - /download/            : data-live 가 붙은 카드만 갱신, 목록에 없는 새 프로그램은 카드를 추가,
 *                           관리 프로그램에 등록됐지만 공개를 끈 프로그램(data-live 카드)은 숨김
 * - /download/<app>/      : 상세 페이지의 버튼·버전 정보·버전 기록 표를 갱신
 * 서버가 내보내는 값: app, name, desc, platform, url, fileName, version, date, notes, sha256, size (개인정보 없음)
 */
(function () {
  'use strict';
  var CATALOG = 'https://script.google.com/macros/s/AKfycbyGoa2YuUVN2UFibTpRw4TskrEEsBJfj3g2VlAo4nyJorRalQtSX9l5ehDourgR_pGh/exec?catalog=1';

  function ymd(ms) {
    var d = new Date(ms + 9 * 3600 * 1000);   // 한국 시간
    return d.toISOString().slice(0, 10);
  }
  function mb(bytes) {
    var v = bytes / 1000000;   // 사이트 표기와 같은 십진 MB
    return (v >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100).toString().replace(/\.0+$/, '') + 'MB';
  }
  // 2.0.0-rc.5 처럼 시험판 표시가 있으면 정식(2.0.0)보다 낮게 봄: [2,0,0,0,5] < [2,0,0,1]
  function verNum(v) {
    var m = String(v || '').replace(/^v/, '').split('-');
    var main = m[0].split(/[^0-9]+/).filter(Boolean).map(Number);
    while (main.length < 3) main.push(0);
    if (m.length > 1) return main.concat([0], m.slice(1).join('-').split(/[^0-9]+/).filter(Boolean).map(Number));
    return main.concat([1]);
  }
  function newer(a, b) {
    var x = verNum(a), y = verNum(b);
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var d = (x[i] || 0) - (y[i] || 0);
      if (d) return d > 0;
    }
    return false;
  }
  // 구글 드라이브 주소만 (100MB 넘는 파일은 drive.usercontent.google.com 으로 받음)
  // 영문 페이지(/en/)에서는 영어 문구
  var EN = (document.documentElement.lang || '').slice(0, 2) === 'en';
  var L = EN ? { dl: 'Download free trial', trial: '30-day free trial', file: 'File: ', drive: ' · downloaded from Google Drive', get: 'Get the 30-day free trial', ver: 'Version', newv: 'New version' }
             : { dl: '무료 체험판 다운로드', trial: '30일 무료 체험', file: '파일: ', drive: ' · 구글 드라이브에서 받습니다', get: '30일 무료 체험 받기', ver: '버전', newv: '새 버전' };
  function safeUrl(u) { return /^https:\/\/drive(\.usercontent)?\.google\.com\//.test(u) ? u : ''; }
  function txt(el, s) { if (el && s) el.textContent = s; }
  // 등록 전 '준비 중' 자리(data-pending)를 실제 다운로드 버튼으로 바꿈
  function activate(span, url, label) {
    if (!span || !url) return null;
    var a = document.createElement('a');
    a.className = span.className.replace(/\bis-off\b/, '').trim();
    a.href = url; a.rel = 'noopener'; a.textContent = label;
    span.parentNode.replaceChild(a, span);
    return a;
  }

  /* 카드(목록 페이지) 갱신 */
  function fillCard(card, p) {
    var url = safeUrl(p.url);
    var btn = card.querySelector('.dl-act a.btn-primary');
    if (btn && url) btn.href = url;
    if (!btn) activate(card.querySelector('.dl-act [data-pending]'), url, L.dl);
    var soft = card.querySelectorAll('.chips .chip-soft');
    var hasDate = Array.prototype.some.call(soft, function (c) { return /^\d{4}-\d{2}-\d{2}$/.test(c.textContent.trim()); });
    if (!hasDate && p.date && soft[0]) {   // 등록 전 카드에는 날짜 칸이 없음
      var dc = el('span', 'chip chip-soft', ymd(p.date));
      soft[0].parentNode.insertBefore(dc, soft[0].nextSibling);
    }
    soft.forEach(function (c) {
      var t = c.textContent.trim();
      if (/^v\d/.test(t) && p.version) c.textContent = 'v' + p.version;
      else if (/^\d{4}-\d{2}-\d{2}$/.test(t) && p.date) c.textContent = ymd(p.date);
      else if (/MB$/.test(t) && p.size) c.textContent = mb(p.size);
    });
    var sub = card.querySelector('.dl-sub');
    if (sub && p.size) sub.textContent = (p.platform || 'Windows') + ' · ' + mb(p.size);
    fillHash(card, p);
  }
  function fillHash(root, p) {
    var hash = root.querySelector('.dl-hash');
    if (hash) {
      if (p.sha256) { txt(hash.querySelector('code'), p.sha256); hash.style.display = ''; }
      else hash.style.display = 'none';   // 새 파일의 값을 모르면 옛 값을 보이지 않음
    }
    root.querySelectorAll('.dl-note code, .dd-meta code').forEach(function (c) {
      if (/\.(exe|apk|msi|zip)$/i.test(c.textContent) && p.fileName) c.textContent = p.fileName;
    });
  }

  /* 새 프로그램 카드 만들기 */
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function makeCard(p) {
    var a = el('article', 'dl-row'); a.id = p.app; a.setAttribute('data-live', '');
    var icon = el('div', 'dl-icon');
    icon.innerHTML = '<svg class="glyph" viewBox="0 0 54 54" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="10" width="40" height="28" rx="3"/><path d="M19 46h16M27 38v8"/></svg>';
    var main = el('div', 'dl-main'), chips = el('div', 'chips');
    chips.appendChild(el('span', 'chip', p.platform || 'Windows'));
    if (p.version) chips.appendChild(el('span', 'chip chip-soft', 'v' + p.version));
    if (p.date) chips.appendChild(el('span', 'chip chip-soft', ymd(p.date)));
    if (p.size) chips.appendChild(el('span', 'chip chip-soft', mb(p.size)));
    chips.appendChild(el('span', 'chip chip-soft', L.trial));
    main.appendChild(chips);
    main.appendChild(el('h3', '', p.name));
    if (p.desc) main.appendChild(el('p', '', p.desc));
    if (p.sha256) { var h = el('p', 'dl-hash'); h.appendChild(el('span', '', 'SHA-256')); h.appendChild(el('code', '', p.sha256)); main.appendChild(h); }
    if (p.fileName) { var n = el('p', 'dl-note'); n.appendChild(document.createTextNode(L.file)); n.appendChild(el('code', '', p.fileName)); n.appendChild(document.createTextNode(L.drive)); main.appendChild(n); }
    var act = el('div', 'dl-act'), b = el('a', 'btn btn-primary', L.dl);
    b.href = safeUrl(p.url); b.rel = 'noopener';
    act.appendChild(b);
    if (p.size) act.appendChild(el('span', 'dl-sub', (p.platform || 'Windows') + ' · ' + mb(p.size)));
    a.appendChild(icon); a.appendChild(main); a.appendChild(act);
    return a;
  }
  function groupFor(platform) {
    var want = platform === 'Android' ? /안드로이드|Android/ : /Windows/;
    var groups = document.querySelectorAll('.dl-group');
    for (var i = 0; i < groups.length; i++) {
      var h = groups[i].querySelector('h2');
      if (h && want.test(h.textContent)) return groups[i];
    }
    return null;
  }

  function onList(list, managed) {
    var byApp = {}, isManaged = {};
    (managed || []).forEach(function (a) { isManaged[a] = true; });
    list.forEach(function (p) { if (p && p.app && safeUrl(p.url)) byApp[p.app] = p; });

    // 목록 페이지
    if (document.querySelector('.dl-group')) {
      document.querySelectorAll('article.dl-row[data-live]').forEach(function (card) {
        var p = byApp[card.id];
        if (p) { fillCard(card, p); delete byApp[card.id]; }
        else if (isManaged[card.id]) card.style.display = 'none';   // 관리 프로그램에서 공개를 끔
      });
      Object.keys(byApp).forEach(function (k) {
        if (document.getElementById(k)) return;
        var g = groupFor(byApp[k].platform);
        if (g) g.appendChild(makeCard(byApp[k]));
      });
      return;
    }

    // 상세 페이지에 프로그램이 여러 개(예: Windows·Android)면 data-app 으로 각각 채움
    var multi = document.querySelectorAll('.dd-cta [data-app], .dl-hash[data-app]');
    if (multi.length) {
      multi.forEach(function (node) {
        var q = byApp[node.getAttribute('data-app')];
        if (!q) return;
        var u = safeUrl(q.url);
        if (node.classList.contains('dl-hash')) {
          if (q.sha256) { txt(node.querySelector('code'), q.sha256); node.style.display = ''; }
        } else if (node.hasAttribute('data-pending')) {
          activate(node, u, (EN ? q.platform + ' — ' : q.platform + ' ') + L.get.replace(/^30일 /, '30일 ') + ' (' + (q.size ? mb(q.size) : q.platform) + ')');
        } else if (node.tagName === 'A' && u) {
          node.href = u;
        }
      });
      return;
    }

    // 상세 페이지 /download/<app>/
    var m = location.pathname.match(/\/download\/([a-z0-9-]+)\/?/);
    var p = m && byApp[m[1]];
    if (!p) return;
    var url = safeUrl(p.url);
    document.querySelectorAll('.dd-cta [data-pending]').forEach(function (sp) {
      activate(sp, url, L.get + ' (' + (p.platform || 'Windows') + (p.size ? ' · ' + mb(p.size) : '') + ')');
    });
    document.querySelectorAll('.dd-cta a.btn-primary').forEach(function (b) {
      if (url) b.href = url;
      if (p.size) b.textContent = b.textContent.replace(/\d+(\.\d+)?MB/, mb(p.size));
    });
    document.querySelectorAll('.dd-cta .dd-meta').forEach(function (meta) {
      meta.textContent = meta.textContent
        .replace(/^v\d[\w.\-]*/, p.version ? 'v' + p.version : '$&')
        .replace(/\d{4}-\d{2}-\d{2}/, p.date ? ymd(p.date) : '$&');
      if (p.date && !/\d{4}-\d{2}-\d{2}/.test(meta.textContent))
        meta.textContent = meta.textContent.replace(/^(v\d[\w.\-]*)/, '$1 · ' + ymd(p.date));
    });
    fillHash(document, p);
    // 버전 기록 표에 새 버전 한 줄 추가
    var body = null;   // '버전' 머리글이 있는 표(버전 기록)만
    document.querySelectorAll('.pv-table table').forEach(function (t) {
      var th = t.querySelector('thead th');
      if (!body && th && th.textContent.trim() === L.ver) body = t.querySelector('tbody');
    });
    var first = body && body.querySelector('tr th');
    if (body && p.version && first && newer(p.version, first.textContent.trim())) {
      var tr = document.createElement('tr');
      tr.appendChild(el('th', '', 'v' + p.version));
      tr.appendChild(el('td', '', p.date ? ymd(p.date) : ''));
      tr.appendChild(el('td', '', (EN && /[가-힣]/.test(p.notes || '')) ? L.newv : (p.notes || L.newv)));
      body.insertBefore(tr, body.firstChild);
    }
  }

  function load() {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
    fetch(CATALOG, ctl ? { signal: ctl.signal } : {})
      .then(function (r) { return r.json(); })
      .then(function (d) { clearTimeout(timer); if (d && d.ok && Array.isArray(d.programs)) onList(d.programs, d.managed); })
      .catch(function () { clearTimeout(timer); /* 연결 실패: HTML 내용 그대로 */ });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load);
  else load();
})();
