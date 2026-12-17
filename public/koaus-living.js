/* ══════════════════════════════════════════════════════════════════
   KoAus · 리빙 통합(12-17e) — 쉐어(accom.html) + 렌트(rent.html)를 한 묶음으로. 모바일(768px 이하)만.
   사용자 12-16 "쉐어의 이름을 리빙으로 그리고 렌트 섹션 자체를 리빙안에 넣기", 12-17 "남색으로하고 … 사진 없는 글은 사진칸 없이 나오게하는게 기준".
   ─ 하는 일
     ① 종류 줄 [전체 · 쉐어 · 렌트]를 보기 전환 줄 아래에 둔다.
        · 쉐어 화면(accom.html): [전체] = 쉐어 글 + 렌트 글을 새 글 순서로 섞는다 · [쉐어] = 쉐어 글만 · [렌트] = rent.html 로 간다.
        · 렌트 화면(rent.html): [렌트]가 골라져 있다 · [전체] [쉐어] = accom.html 로 간다. 목록 · 지도 보기는 이어진다.
     ② 쉐어 화면의 [전체]에 섞는 렌트 글: 기기에 둔 것(지난번에 받은 것 · 렌트 화면의 저장본)을 먼저 쓰고, koaus-living-feed.js 가 새로 받아 바꾼다.
        렌트 글 카드를 누르면 렌트 화면의 그 글(rent.html?id=…)로 간다. 다른 사이트에서 가져온 렌트 글은 koaus-ext.js 가 연다.
     ③ 렌트 = 남색: 카드의 옅은 면 + '렌트' 꼬리표 + 지도 핀. 쉐어 글에는 '쉐어' 꼬리표.
     ④ 사진 없는 글은 사진 칸 없이(12-15 의 집 그림 칸을 뺀다).
     ⑤ 글쓰기 창 맨 위 [쉐어 방 하나 | 렌트 집 전체] — 고르기 전에는 아래 칸이 흐리고 등록이 안 된다. 다른 종류를 고르면 그 화면의 글쓰기로 간다
        (제목 · 주소 · 금액 · 날짜 · 설명 · 연락처는 가져간다. 사진은 못 가져간다). 이미 올린 글을 고칠 때는 고르는 칸이 없다.
   ─ 글이 저장되는 곳(accom_posts · rent_posts) · 규칙 · 알림 · 가져온 글은 그대로다. 컴퓨터 화면(769px 이상)은 전과 같다.
   ─ 이 파일이 실리지 않아도 두 화면은 전처럼(따로) 쓸 수 있다.
   ══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.koausLiving) return;
  var PAGE = (function () { var f = (location.pathname.split('/').pop() || '').replace(/\.html$/i, '').toLowerCase(); return f === 'rent' ? 'rent' : f === 'accom' ? 'accom' : ''; })();
  if (!PAGE) return;
  var OTHER = PAGE === 'accom' ? 'rent' : 'accom';
  var NAVY = '#1f3f8f';
  var mq = null; try { mq = window.matchMedia('(max-width:768px)'); } catch (_) { mq = null; }
  function on() { return !!(mq && mq.matches); }
  var KIND_KEY = 'koaus-living-kind', FEED_KEY = 'koaus-living-other-v1:', CARRY_KEY = 'koaus-living-carry', FEED_KEEP_MS = 7 * 86400000;
  var qs; try { qs = new URLSearchParams(location.search); } catch (_) { qs = { get: function () { return null; } }; }

  // ── 종류 ──
  var kind = 'rent';
  if (PAGE === 'accom') {
    var qk = qs.get('kind'), sk = ''; try { sk = sessionStorage.getItem(KIND_KEY) || ''; } catch (_) {}
    kind = (qk === 'share' || qk === 'all') ? qk : (sk === 'share' ? 'share' : 'all');
    try { sessionStorage.setItem(KIND_KEY, kind); } catch (_) {}
  }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function fireChange() { try { window.dispatchEvent(new CustomEvent('koaus-living-change', { detail: { kind: kind } })); } catch (_) {} }
  function curView() { try { var mv = document.getElementById('mapView'); return (mv && mv.style.display !== 'none') ? 'map' : 'list'; } catch (_) { return 'list'; } }
  function go(k) {
    if (k !== 'all' && k !== 'share' && k !== 'rent') return;
    if (PAGE === 'accom' && k !== 'rent') { if (kind === k) return; kind = k; try { sessionStorage.setItem(KIND_KEY, k); } catch (_) {} syncRow(); fireChange(); return; }
    if (PAGE === 'rent' && k === 'rent') return;
    // 다른 화면으로 — 보던 방식(목록 · 지도)을 그 화면에도 적어 둔다
    try { localStorage.setItem('koaus-view-' + (k === 'rent' ? 'rent' : 'accom'), curView()); } catch (_) {}
    if (k !== 'rent') { try { sessionStorage.setItem(KIND_KEY, k); } catch (_) {} }
    location.href = k === 'rent' ? 'rent.html' : ('accom.html?kind=' + k);
  }

  // ── ② 쉐어 화면에 섞는 렌트 글 ──
  var other = [];
  function slim(p) {   // 기기에 두는 값: 카드 · 핀에 쓰는 것만(본문 · 연락처 없음)
    var o = { id: String(p.id), title: String(p.title || '').slice(0, 200), price: typeof p.price === 'number' ? p.price : (Number(p.price) > 0 ? Number(p.price) : null),
      address: String(p.address || '').slice(0, 160), state: String(p.state || '').slice(0, 8), _ts: Number(p._ts) || 0, date: String(p.date || '').slice(0, 10), mode: p.mode === 'find' ? 'find' : 'offer' };
    if (typeof p.lat === 'number' && typeof p.lng === 'number') { o.lat = p.lat; o.lng = p.lng; }
    if (p.ext === true) { o.ext = true; o.docId = String(p.docId || ''); o.source = String(p.source || '').slice(0, 30); o.sourceName = String(p.sourceName || '').slice(0, 40); o.suburbEn = String(p.suburbEn || p.suburb || '').slice(0, 60); o.kind = String(p.kind || '').slice(0, 30); if (p.adOnly) o.adOnly = true; if (p.fx) o.fx = p.fx; }
    else { o.img = (Array.isArray(p.imageUrls) && typeof p.imageUrls[0] === 'string') ? p.imageUrls[0] : (typeof p.img === 'string' ? p.img : ''); o.uid = String(p.uid || p.authorUid || '').slice(0, 64);
      o.bedrooms = Number(p.bedrooms) || 0; o.bathrooms = Number(p.bathrooms) || 0; o.carSpaces = Number(p.carSpaces) || 0; o.propType = String(p.propType || '').slice(0, 20); if (p.adminPost) o.adminPost = true; }
    return o;
  }
  function okItem(p) {
    if (!p || typeof p !== 'object' || !p.id || !p.title) return false;
    if (p.isHidden || p.status === 'hidden' || p.isPinned || p.adminPin) return false;
    if (p.ext === true) return typeof p.docId === 'string' && !!p.docId && String(p.id) === 'ext_' + p.docId;
    return /^[A-Za-z0-9_-]{6,40}$/.test(String(p.id));   // 우리 글: 문서 id
  }
  function shape(o) {   // 화면 스크립트의 거르기 · 정렬 · 핀이 읽는 모양으로
    var x = { id: 'kliv_' + OTHER + '_' + o.id, _kliv: OTHER, _klivId: o.id, title: o.title, price: o.price, address: o.address, state: o.state, _ts: o._ts, date: o.date, mode: o.mode,
      types: [], roomTypes: [], imageUrls: o.img ? [o.img] : [], status: 'approved', isHidden: false, uid: o.uid || '', body: '' };
    if (typeof o.lat === 'number') { x.lat = o.lat; x.lng = o.lng; }
    if (o.ext) { x.ext = true; x.docId = o.docId; x.source = o.source; x.sourceName = o.sourceName; x.suburbEn = o.suburbEn; x.kind = o.kind; x.adOnly = !!o.adOnly; x.locationPrivate = true; if (o.fx) x.fx = o.fx; }
    else { x.bedrooms = o.bedrooms; x.bathrooms = o.bathrooms; x.carSpaces = o.carSpaces; x.propType = o.propType; x.adminPost = !!o.adminPost; }
    return x;
  }
  function setOther(list, keep) {
    var out = [], seen = {};
    (Array.isArray(list) ? list : []).forEach(function (p) { if (!okItem(p)) return; var o = slim(p); if (seen[o.id]) return; seen[o.id] = 1; out.push(o); });
    out.sort(function (a, b) { return (b._ts || 0) - (a._ts || 0); });
    out = out.slice(0, 240);
    other = out.map(shape);
    if (keep) { try { localStorage.setItem(FEED_KEY + OTHER, JSON.stringify({ at: Date.now(), items: out })); } catch (_) {} }
  }
  function seed() {
    if (PAGE !== 'accom') return;
    try {
      var raw = JSON.parse(localStorage.getItem(FEED_KEY + OTHER) || 'null');
      if (raw && Array.isArray(raw.items) && Date.now() - Number(raw.at || 0) < FEED_KEEP_MS) { setOther(raw.items, false); return; }
    } catch (_) {}
    try {   // 처음: 렌트 화면이 기기에 둔 목록(우리 글 + 가져온 글)
      var cur = JSON.parse(localStorage.getItem('koaus-' + OTHER + '-posts') || '[]');
      setOther((Array.isArray(cur) ? cur : []).filter(function (p) { return p && (p._fsDocId || p.ext === true) && !p.adminPost; }), false);
    } catch (_) {}
  }
  function mix(list, extra) {   // list: 이 화면의 글(거른 뒤) · extra: 다른 종류의 글(거른 뒤)
    list = Array.isArray(list) ? list : [];
    if (!on() || PAGE !== 'accom' || kind !== 'all' || !extra || !extra.length) return list;
    var head = [], rest = [];
    list.forEach(function (p) { ((p && (p.isPinned || p.adminPin || p.adminPost)) ? head : rest).push(p); });
    var ts = function (p) { var t = Number(p && p._ts); if (t > 0) return t; return (p && typeof p.id === 'number' && p.id > 0) ? p.id : 0; };
    var all = rest.map(function (p, i) { return { p: p, i: i, t: ts(p) }; }).concat(extra.map(function (p, i) { return { p: p, i: rest.length + i, t: ts(p) }; }));
    all.sort(function (a, b) { return (b.t - a.t) || (a.i - b.i); });
    return head.concat(all.map(function (x) { return x.p; }));
  }

  // ── ③ 카드 ──
  function kindOf(p) { return (p && p._kliv) ? p._kliv : (PAGE === 'rent' ? 'rent' : 'share'); }
  // 꼬리표의 글자는 CSS(::before)로 그린다 — 제목 칸(.accom-card-title2)의 글자는 글 제목 그대로 둔다
  function tagHtml(k) { return '<span class="kliv-tag ' + (k === 'rent' ? 'rent' : 'share') + '" data-t="' + (k === 'rent' ? '렌트' : '쉐어') + '" role="img" aria-label="' + (k === 'rent' ? '렌트' : '쉐어') + '"></span>'; }
  function decorate(html, p) {   // 화면이 만든 카드에 꼬리표(+ 렌트면 남색 면)를 더한다
    if (!on() || typeof html !== 'string') return html;
    var k = kindOf(p);
    html = html.replace('<div class="accom-card-title2">', '<div class="accom-card-title2">' + tagHtml(k));
    if (k === 'rent') html = html.replace('class="accom-card', 'class="accom-card kliv-rent');
    return html;
  }
  function suburbOf(a) { var m = String(a || '').match(/([A-Za-z][A-Za-z\s\-']*?)\s+(NSW|VIC|QLD|WA|SA|ACT|NT|TAS)\s+\d{4}/i); return m ? m[1].trim().replace(/\s+/g, ' ') : ''; }
  function cardDate(p) { var t = Number(p._ts) || 0; if (p.ext || !(t > 0)) return p.date || ''; var d = new Date(t); return ('0' + (d.getMonth() + 1)).slice(-2) + '/' + ('0' + d.getDate()).slice(-2); }
  function rentSub(where, p) {   // 렌트 글 카드의 둘째 줄 — 방 수 · 욕실 · 주차(적은 글만)
    var bits = [where || ''];
    if (p && !p.ext && (p.mode || 'offer') !== 'find') { if (Number(p.bedrooms) > 0) bits.push(Number(p.bedrooms) + '베드'); if (Number(p.bathrooms) > 0) bits.push(Number(p.bathrooms) + '욕실'); if (Number(p.carSpaces) > 0) bits.push('주차 ' + Number(p.carSpaces)); }
    return bits.filter(Boolean).join(' · ');
  }
  function isOther(p) { return !!(p && p._kliv && p._kliv !== (PAGE === 'rent' ? 'rent' : 'share') && String(p.id).indexOf('kliv_') === 0); }
  function otherCard(p) {   // 다른 종류의 글 카드(쉐어 화면에 섞이는 렌트 글) — 저장 · 수정 단추는 없다(그 글의 화면에서 한다)
    var k = p._kliv, img = (p.imageUrls && p.imageUrls[0]) || '';
    var sub = p.ext ? [p.suburbEn || '', p.kind || ''].filter(Boolean).join(' · ') : rentSub(suburbOf(p.address), p);
    var st = String(p.state || '').toUpperCase(), cd = cardDate(p);
    var price = p.mode === 'find' ? '<span class="accom-card-find">매물 구하기</span>' : (p.price ? '<span class="accom-price">$' + esc(p.price) + '<small>/wk</small></span>' : '<span class="accom-card-find">가격 협의</span>');
    return '<div class="accom-card kliv-other' + (k === 'rent' ? ' kliv-rent' : '') + (img ? '' : ' no-thumb') + (p.ext ? ' accom-card-ext' : '') + '" data-id="' + esc(p.id) + '" data-kliv="' + esc(k) + '" data-kliv-id="' + esc(p._klivId) + '"' + (p.ext ? ' data-kliv-ext="1"' : '') + '>' +
      (img ? '<div class="accom-card-thumb"><img src="' + esc(img) + '" alt="' + esc(p.title) + '" loading="lazy" /></div>' : '') +
      '<div class="accom-card-info"><div class="accom-card-row1"><div class="accom-card-title2">' + tagHtml(k) + esc(p.title) + '</div>' +
      '<div class="accom-card-actions">' + (p.ext ? '<span class="ext-tag" title="' + esc(p.sourceName) + ' 글">*' + esc(p.source) + '</span>' : '') + '</div></div>' +
      '<div class="accom-card-row2' + (cd ? ' has-date' : '') + '"><div class="accom-card-price-wrap">' + price + (st ? '<div class="accom-card-state">' + esc(st) + '</div>' : '') + '</div>' +
      (sub ? '<div class="accom-card-sub">' + esc(sub) + '</div>' : '') + (cd ? '<div class="accom-card-date">' + esc(cd) + '</div>' : '') + '</div></div></div>';
  }
  function openOther(card) {   // 카드(또는 글)를 받아 그 글의 화면으로
    var k = card.dataset ? card.dataset.kliv : card._kliv, id = card.dataset ? card.dataset.klivId : card._klivId, ext = card.dataset ? !!card.dataset.klivExt : !!card.ext;
    if (!k || !id) return false;
    if (ext) { if (window.koausExt && window.koausExt.open) { window.koausExt.open(id); return true; } location.href = 'out.html?id=' + encodeURIComponent(String(id).replace(/^ext_/, '')); return true; }
    location.href = (k === 'rent' ? 'rent.html' : 'accom.html') + '?id=' + encodeURIComponent(id);
    return true;
  }
  function pinTone(p) { return (on() && kindOf(p) === 'rent') ? 'navy' : ''; }
  // 남색 글자 핀 — koaus-listing-privacy.js 의 pricePinSvg 와 같은 모양에 색만 다르다(안 읽은 글 = 남색 바탕 · 읽은 글 = 흰 바탕에 남색 글자)
  function pinIcon(text, visited) {
    try {
      if (!window.google || !window.google.maps) return null;
      var t = String(text == null ? '' : text).slice(0, 20);
      var safe = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
      var bg = visited ? '#ffffff' : NAVY, fg = visited ? NAVY : '#ffffff', sw = visited ? 2 : 1.5;
      var w = Math.max(56, Math.min(160, t.length * 7 + 24)), h = 26, ptH = 7, fid = visited ? 'koaus-pp-sh-nv' : 'koaus-pp-sh-n';
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + (h + ptH) + '" viewBox="0 0 ' + w + ' ' + (h + ptH) + '">' +
        '<defs><filter id="' + fid + '" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="1" stdDeviation="1.2" flood-opacity="0.28"/></filter></defs>' +
        '<polygon points="' + (w / 2 - 5) + ',' + (h - 1) + ' ' + (w / 2 + 5) + ',' + (h - 1) + ' ' + (w / 2) + ',' + (h + ptH - 1) + '" fill="' + bg + '" stroke="' + NAVY + '" stroke-width="' + sw + '" stroke-linejoin="round"/>' +
        '<rect x="' + (sw / 2) + '" y="' + (sw / 2) + '" width="' + (w - sw) + '" height="' + (h - sw) + '" rx="' + (h / 2 - sw / 2) + '" fill="' + bg + '" stroke="' + NAVY + '" stroke-width="' + sw + '" filter="url(#' + fid + ')"/>' +
        '<text x="' + (w / 2) + '" y="' + (h / 2 + 4) + '" text-anchor="middle" fill="' + fg + '" font-family="Urbanist,Noto Sans KR,sans-serif" font-size="12" font-weight="800">' + safe + '</text></svg>';
      return { url: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg), scaledSize: new google.maps.Size(w, h + ptH), anchor: new google.maps.Point(w / 2, h + ptH - 1), labelOrigin: new google.maps.Point(w / 2, h / 2) };
    } catch (_) { return null; }
  }

  // ── ① 종류 줄 ──
  var row = null, rowMap = null;
  function rowEl(cls) {
    var r = document.createElement('div'); r.className = 'kliv-kinds' + (cls ? ' ' + cls : ''); r.setAttribute('role', 'group'); r.setAttribute('aria-label', '종류');
    r.innerHTML = '<button type="button" class="kliv-kind" data-k="all">전체</button><button type="button" class="kliv-kind" data-k="share">쉐어</button><button type="button" class="kliv-kind" data-k="rent">렌트</button>';
    r.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('.kliv-kind') : null; if (b) go(b.getAttribute('data-k')); });
    return r;
  }
  function syncRow() {
    var bs = document.querySelectorAll('.kliv-kind');
    for (var i = 0; i < bs.length; i++) { var is = bs[i].getAttribute('data-k') === kind; bs[i].classList.toggle('on', is); bs[i].setAttribute('aria-pressed', is ? 'true' : 'false'); }
  }
  function mount() {
    try {
      if (!document.body) return;
      if (!row) { var home = document.querySelector('.accom-controls'); if (home) { row = rowEl(''); row.id = 'klivKinds'; home.appendChild(row); } }
      // 지도 보기(모바일)에서는 화면 위가 지도 머리줄(koaus-map-header.js)로 바뀐다 — 그 머리줄의 셋째 줄에도 같은 종류 줄을 둔다. 지도는 그만큼(52px) 아래에서 시작한다
      if (!rowMap) { var head = document.querySelector('.koaus-maphead'), drop = head && head.querySelector('.kmh-drop'); if (head) { rowMap = rowEl('kliv-kinds-map'); if (drop) head.insertBefore(rowMap, drop); else head.appendChild(rowMap); document.documentElement.classList.add('kliv-maprow'); } }
      syncRow();
    } catch (_) {}
  }

  // ── ⑤ 글쓰기 창의 종류 고르기 ──
  var MY = PAGE === 'rent' ? 'rent' : 'share', picked = '';
  var CARRY_IDS = ['wTitle', 'wAddress', 'wPrice', 'wBody', 'wAvailDate', 'wContact', 'wPhone', 'wKakao', 'wContactEmail'];
  function pickBox() { return document.getElementById('klivPick'); }
  function syncPick() {
    var box = pickBox(), modal = document.querySelector('#writeOverlay .write-modal'); if (!box || !modal) return;
    var bs = box.querySelectorAll('.kliv-pick-btn');
    for (var i = 0; i < bs.length; i++) { var is = bs[i].getAttribute('data-k') === picked; bs[i].classList.toggle('on', is); bs[i].setAttribute('aria-pressed', is ? 'true' : 'false'); }
    var un = on() && !box.hidden && !picked;
    modal.classList.toggle('kliv-unpicked', un);
    var sb = document.getElementById('writeBtnSubmit'); if (sb) { if (un) { sb.disabled = true; sb.setAttribute('data-kliv-off', '1'); } else if (sb.getAttribute('data-kliv-off')) { sb.disabled = false; sb.removeAttribute('data-kliv-off'); } }
    var t = document.getElementById('wTitle'); if (t) { if (un) { if (!t.getAttribute('data-kliv-ph')) t.setAttribute('data-kliv-ph', t.getAttribute('placeholder') || ' '); t.setAttribute('placeholder', '종류를 먼저 고르십시오'); } else if (t.getAttribute('data-kliv-ph')) { t.setAttribute('placeholder', t.getAttribute('data-kliv-ph').trim()); t.removeAttribute('data-kliv-ph'); } }
    preview();
  }
  function carryOut(k) {
    var f = {}; CARRY_IDS.forEach(function (id) { var el = document.getElementById(id); if (el && typeof el.value === 'string' && el.value) f[id] = el.value.slice(0, 4000); });
    try { sessionStorage.setItem(CARRY_KEY, JSON.stringify({ at: Date.now(), to: k, f: f })); } catch (_) {}
    try { localStorage.setItem('koaus-view-' + (k === 'rent' ? 'rent' : 'accom'), curView()); } catch (_) {}
    location.href = k === 'rent' ? 'rent.html?write=1' : 'accom.html?kind=share&write=1';
  }
  function carryIn() {
    try {
      var raw = JSON.parse(sessionStorage.getItem(CARRY_KEY) || 'null'); sessionStorage.removeItem(CARRY_KEY);
      if (!raw || raw.to !== MY || Date.now() - Number(raw.at || 0) > 120000 || !raw.f) return;
      CARRY_IDS.forEach(function (id) { var el = document.getElementById(id), v = raw.f[id]; if (!el || typeof v !== 'string' || !v) return; el.value = v; try { el.dispatchEvent(new Event('input', { bubbles: true })); } catch (_) {} });
    } catch (_) {}
  }
  function preview() {
    var pv = document.getElementById('klivPreview'); if (!pv) return;
    if (!on() || !picked) { pv.hidden = true; return; }
    var t = (document.getElementById('wTitle') || {}).value || '', pr = Number(((document.getElementById('wPrice') || {}).value || '').replace(/[^\d.]/g, '')) || 0;
    pv.hidden = false; pv.className = 'kliv-preview' + (picked === 'rent' ? ' rent' : '');
    pv.innerHTML = '<div class="kliv-preview-cap">지도와 목록에는 이렇게 보입니다</div><div class="kliv-preview-row"><span class="kliv-pin' + (picked === 'rent' ? ' rent' : '') + '">' + (pr ? '$' + esc(pr) : '$—') + '</span>' + tagHtml(picked) + '<span class="kliv-preview-title">' + (t ? esc(t.slice(0, 60)) : '제목') + '</span></div>';
  }
  function mountPick() {
    try {
      if (pickBox()) return;
      var modal = document.querySelector('#writeOverlay .write-modal'), head = modal && modal.querySelector('.write-modal-header'); if (!modal || !head) return;
      var box = document.createElement('div'); box.className = 'kliv-pick'; box.id = 'klivPick';
      box.innerHTML = '<div class="kliv-pick-q">무엇을 올리십니까?</div><div class="kliv-pick-row" role="group" aria-label="올릴 종류">' +
        '<button type="button" class="kliv-pick-btn" data-k="share">쉐어 <small>방 하나</small></button><button type="button" class="kliv-pick-btn rent" data-k="rent">렌트 <small>집 전체</small></button></div>';
      box.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('.kliv-pick-btn') : null; if (!b) return; var k = b.getAttribute('data-k');
        if (k === MY) { picked = k; syncPick(); } else carryOut(k); });
      head.parentNode.insertBefore(box, head.nextSibling);
      var sb = document.getElementById('writeBtnSubmit'), pv = document.createElement('div'); pv.id = 'klivPreview'; pv.hidden = true;
      var foot = sb; while (foot && foot.parentNode && foot.parentNode !== modal) foot = foot.parentNode;   // 창의 직접 자식인 아래 단추 줄
      if (foot && foot.parentNode === modal) { foot.classList.add('kliv-foot'); modal.insertBefore(pv, foot); }
      ['wTitle', 'wPrice'].forEach(function (id) { var el = document.getElementById(id); if (el) el.addEventListener('input', preview); });
    } catch (_) {}
  }
  // 화면의 글쓰기 창이 열릴 때 부른다. isEdit: 이미 올린 글을 고치는 중
  function onWriteOpen(isEdit) {
    try {
      mountPick(); var box = pickBox(); if (!box) return;
      box.hidden = !on() || !!isEdit;
      // 미리 골라 두는 경우: 렌트 화면 · [쉐어]만 보는 중 · 다른 종류의 글쓰기에서 넘어옴 · 화면이 이미 제목을 채워 둠(재업로드 · 내 글 옮기기)
      var pre = !!((document.getElementById('wTitle') || {}).value || '').trim();
      picked = box.hidden ? MY : ((PAGE === 'rent' || kind === 'share' || wantWrite || pre) ? MY : '');
      if (!box.hidden && wantWrite) { wantWrite = false; carryIn(); }
      syncPick();
    } catch (_) {}
  }
  // ?write=1 — 다른 종류의 글쓰기에서 넘어왔다: 로그인 상태를 알게 되면 글쓰기 단추를 누른다(로그인 · 인증 확인은 그 단추가 한다)
  var wantWrite = qs.get('write') === '1';
  function autoWrite() {
    if (!wantWrite) return;
    try { var u = new URL(location.href); u.searchParams.delete('write'); history.replaceState(history.state, '', u.pathname + (u.searchParams.toString() ? '?' + u.searchParams.toString() : '') + u.hash); } catch (_) {}
    var n = 0, t = setInterval(function () {
      n++;
      var ok = window.koausAuth && window.koausAuth.user, btn = document.getElementById('writeBtnOpen');
      if (ok && btn) { clearInterval(t); try { btn.click(); } catch (_) {} return; }
      if (n > 40) { clearInterval(t); wantWrite = false; try { sessionStorage.removeItem(CARRY_KEY); } catch (_) {} }
    }, 200);
  }

  // ── 모양(모바일만) ──
  var css =
    '.kliv-kinds,.kliv-pick,.kliv-tag,#klivPreview{display:none}' +
    '@media (max-width:768px){' +
    'html body .accom-controls .kliv-kinds{display:flex;order:3;flex:1 0 100%;gap:8px;margin:0;padding:0}' +
    'html body .koaus-maphead .kliv-kinds{display:flex;gap:8px;margin:0;padding:6px 16px 8px;height:52px;box-sizing:border-box}' +
    'html.kliv-maprow body.koaus-map-active #mapView{top:calc(env(safe-area-inset-top,0px) + 148px)}' +
    'html body .accom-card.kliv-rent .accom-card-state{display:none}' +
    'html body .kliv-kind{flex:1 1 0;min-width:0;height:38px;border:0;border-radius:10px;background:var(--kv2-fill2,#f7f7f8);color:var(--kv2-sub,#767676);font:700 14px/1 var(--font,inherit);padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    'html body .kliv-kind.on{background:#e4e5e8;color:var(--kv2-ink,#111);font-weight:800}' +
    ':root[data-theme="dark"] body .kliv-kind.on{background:#3a3d43}' +
    'html body .kliv-tag{display:inline-block;font:800 11px/1.5 var(--font,inherit);letter-spacing:0;border-radius:6px;padding:0 6px;margin:0 6px 0 0;vertical-align:1.5px;background:var(--kv2-fill,#f3f4f6);color:var(--kv2-sub,#767676)}' +
    'html body .kliv-tag::before{content:attr(data-t)}' +
    'html body .kliv-tag.rent{background:#d3def6;color:' + NAVY + '}' +
    ':root[data-theme="dark"] body .kliv-tag.rent{background:#2a3a6b;color:#c3d1f7}' +
    /* ④ 사진 없는 글은 사진 칸 없이 */
    'html body #postGrid > .accom-card.no-thumb{padding-left:2px;background-image:none;min-height:0}' +
    /* ③ 렌트 = 옅은 남색 면 */
    'html body #postGrid > .accom-card.kliv-rent,html body #postGrid > .accom-card.kliv-rent.no-thumb{background-color:#eef2fb;border-bottom:0;border-radius:14px;padding:12px;margin:8px 0}' +
    ':root[data-theme="dark"] body #postGrid > .accom-card.kliv-rent{background-color:#1b2440}' +
    'html body #postGrid > .accom-card.kliv-rent .accom-card-thumb{background:#dfe7f7}' +
    'html body .drawer-card .accom-card.kliv-rent{background-color:#eef2fb;border-radius:14px}' +
    ':root[data-theme="dark"] body .drawer-card .accom-card.kliv-rent{background-color:#1b2440}' +
    /* ⑤ 글쓰기: 종류 고르기 */
    'html body .kliv-pick:not([hidden]){display:block;padding:10px 0 2px}' +
    'html body .kliv-pick-q{font:800 17px/1.3 var(--font,inherit);color:var(--kv2-ink,#111);margin:0 0 8px}' +
    'html body .kliv-pick-row{display:flex;gap:8px}' +
    'html body .kliv-pick-btn{flex:1 1 0;min-width:0;height:40px;border:2px solid transparent;border-radius:12px;background:var(--kv2-fill,#f3f4f6);color:var(--kv2-ink,#111);font:800 15.5px/1 var(--font,inherit);padding:0;cursor:pointer;-webkit-tap-highlight-color:transparent}' +
    'html body .kliv-pick-btn small{font-size:11.5px;font-weight:500;color:var(--kv2-sub,#767676);margin-left:4px}' +
    'html body .kliv-pick-btn.on{background:#e0e1e4;border-color:var(--kv2-ink,#111)}' +
    'html body .kliv-pick-btn.rent.on{background:#e4eaf9;border-color:' + NAVY + ';color:' + NAVY + '}' +
    ':root[data-theme="dark"] body .kliv-pick-btn.on{background:#3a3d43}' +
    ':root[data-theme="dark"] body .kliv-pick-btn.rent.on{background:#22305c;border-color:#8ea6ea;color:#c3d1f7}' +
    'html body .write-modal.kliv-unpicked > *:not(.write-modal-header):not(.kliv-pick):not(.kliv-foot){opacity:.4;pointer-events:none}' +
    'html body #klivPreview:not([hidden]){display:block;margin:10px 0 10px;padding:10px 14px;border-radius:12px;background:var(--kv2-fill2,#f7f7f8)}' +
    'html body #klivPreview.rent{background:#eef2fb}' +
    ':root[data-theme="dark"] body #klivPreview.rent{background:#1b2440}' +
    'html body .kliv-preview-cap{font:500 12px/1.4 var(--font,inherit);color:var(--kv2-sub,#767676);margin:0 0 6px}' +
    'html body .kliv-preview-row{display:flex;align-items:center;gap:8px;min-width:0}' +
    'html body .kliv-pin{flex:none;font:800 12.5px/1 var(--font,inherit);color:#fff;background:#111;border-radius:999px;padding:7px 11px}' +
    'html body .kliv-pin.rent{background:' + NAVY + '}' +
    'html body .kliv-preview-row .kliv-tag{flex:none;margin:0}' +
    'html body .kliv-preview-title{flex:1;min-width:0;font:700 14px/1.3 var(--font,inherit);color:var(--kv2-ink,#111);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '}';
  try { var st = document.createElement('style'); st.id = 'koaus-living-css'; st.textContent = css; (document.head || document.documentElement).appendChild(st); } catch (_) {}

  seed();
  var api = window.koausLiving = { page: PAGE, otherBoard: OTHER, navy: NAVY, on: on, kind: function () { return kind; }, go: go, mount: mount,
    title: function (old) { return on() ? '리빙' : old; },
    other: function () { return (on() && PAGE === 'accom' && kind === 'all') ? other : []; }, otherAll: function () { return other; }, setOther: function (l) { setOther(l, true); fireChange(); },
    mix: mix, decorate: decorate, isOther: isOther, otherCard: otherCard, openOther: openOther, pinTone: pinTone, pinIcon: pinIcon, kindOf: kindOf, rentSub: function (w, p) { return on() ? rentSub(w, p) : (w || ''); }, onWriteOpen: onWriteOpen };
  if (mq) { var onMq = function () { fireChange(); }; try { mq.addEventListener('change', onMq); } catch (_) { try { mq.addListener(onMq); } catch (__) {} } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { mount(); autoWrite(); }); else { mount(); autoWrite(); }
  window.addEventListener('load', mount); setTimeout(mount, 600); setTimeout(mount, 2000);   // 지도 머리줄은 늦게 만들어진다
})();
