/* ══════════════════════════════════════════════════════════════════
   KoAus · 지도에서 손가락으로 구역 그려 찾기 (12-16e — Boss 12-16 시안 koaus-map-draw-search-mockup.png)
   ─ 쉐어 · 렌트 · 구인구직의 지도 보기. 지금의 [이 지역 매물 검색하기](화면에 보이는 네모로 좁히기)는 그대로 두고 고르는 방법을 하나 더한다.
     ① 지도 오른쪽 위 [그리기] — .area-search-btn 과 같은 class 를 함께 써서 높이 · 글자 크기 · 굵기 · 여백 · 테두리 · 둥글기가 같다(자리만 오른쪽 위).
        12-17(Boss): 그리기 전은 연필 + "그리기", 그린 뒤는 연필 없이 "다시 그리기"(모든 폭). 자리는 늘 오른쪽 위(아랫줄로 내리지 않는다).
        좁은 폰에서 가운데 [이 지역 매물 검색하기]와 겹치면 가운데 버튼을 겹치지 않을 만큼만 왼쪽으로 옮긴다(글자 · 크기는 그대로 — fit()).
     ② 누르면 그리기 상태: 지도 위쪽에 안내 줄 "손가락으로 원하는 곳을 둘러 주세요" [취소]. 지도는 움직이지 않고 페이지도 스크롤되지 않는다
        (지도 위에 투명한 층 — touch-action:none · Pointer Events). 손가락이 지나간 자리에 검정 선. 두 버튼은 숨기고, 열려 있던 글 카드는 닫는다.
        고를 곳이 보이게, 그리는 동안은 범위와 상관없이 핀을 모두 보여 준다(목록 · "총 N건"은 새 모양이 정해질 때까지 그대로).
     ③ 손을 떼면 처음과 끝을 이어 닫은 모양 안의 글만 지도 · 목록 · "총 N건"에 남는다. 모양은 지도에 남긴다(검정 선 + 옅은 채움, 밖은 옅은 흰색).
        그린 바로 뒤에는 위쪽 가운데 [이 지역 매물 검색하기](구인: "이 지역 잡 구하기")와 오른쪽 위 [다시 그리기]가 함께 뜬다.
        [이 지역 매물 검색하기]는 그린 구역이 있는 동안 늘 보인다 — 누르면 지금처럼 화면에 보이는 네모로 좁히고, 모양은 지우고, [그리기]로 돌아간다.
     ④ [다시 그리기] = 곧바로 ②. [취소] · Esc 는 그리기 상태만 끝낸다(전에 좁혀 둔 범위는 — 그린 모양이든 네모든 — 그대로).
     ⑤ 톡 누르기만 했거나 가로나 세로가 24px 보다 작으면 구역을 만들지 않고 "조금 더 크게 둘러 주세요"를 잠깐 보여 준다(그리기 상태에 남는다).
     지도 위에는 [전체 보기]도 건수 줄도 두지 않는다(Boss 12-16) — 푸는 길은 상세 필터 창 안의 [전체 보기] 하나(11-27b).
   ─ 게시판 화면과의 약속(화면의 인라인 스크립트가 먼저 돈다 — 이 파일은 defer):
       window.__koausDrawHost = {
         board: 'accom' | 'rent' | 'jobs',
         mapView: () => #mapView,  mapEl: () => 지도 칸(#accomMap · #jobsMap),  areaBtn: () => #areaSearchBtn,
         map: () => 구글 지도(아직 없으면 null),
         current: () => 지금 좁혀 보는 범위(areaBounds — 그린 모양이면 .poly 가 있다),
         pinsAll: (on, quiet) => 그리는 동안(on)은 범위와 상관없이 핀을 모두. quiet 면 표시만 바꾸고 다시 그리지 않는다,
         done: bounds => 그린 모양으로 좁힌다([이 지역 매물 검색하기]와 같은 일 — 범위만 그린 모양),
         beforeDraw: () => (선택) 열려 있는 정보 창을 닫는다,
       };
     화면은 범위가 바뀐 뒤의 표시 함수(_areaUi · 구인은 updateAreaResetVisibility)와 지도가 준비된 곳(initMap)에서 koausAreaDraw.sync() 를 부른다 —
     지금 범위가 그린 모양이면 모양 · [다시 그리기] · [이 지역 매물 검색하기], 아니면 모양을 지우고 [그리기].
     그린 모양의 범위 객체는 koausArea.shim(네모, poly)(koaus-area.js) — contains = 모양 안인가, toJSON = 모양을 감싸는 네모, poly = [[lat, lng], …](소수 5자리, 60개 이하).
     그래서 화면의 applyFilters · _areaMoveMap · koausArea.plain 은 고치지 않아도 된다. 이어 보기도 같은 모양으로 좁혀진다(koaus-area.js 가 poly 를 적어 둔다).
   ─ 구글의 Drawing Library(google.maps.drawing)는 쓰지 않는다(2026-05 부터 쓸 수 없다). 새 라이브러리도 없다 — 지도 주소(libraries=places)는 그대로.
     화면 좌표 → 위경도는 google.maps.OverlayView 의 projection(fromContainerPixelToLatLng). 모양 안인가는 위경도로 직접 센다(선을 건너는 횟수).
   ─ 구역 밖 덮기: 세계를 덮는 큰 네모에 그린 모양을 구멍으로 둔 Polygon(구멍은 바깥과 반대 방향으로 감는다). 구글 지도에서 이상하게 보이면 MASK 를 false 로.
   ─ 싣는 주소: accom · rent · jobs 가 koaus-area-draw.js?v=1217a 로 싣는다(화면과 짝 — 이 파일이나 약속을 바꾸면 세 화면의 v 를 함께 바꾼다).
   ══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.koausAreaDraw) return;

  var MIN_PX = 24;     // 가로나 세로가 이보다 작으면 구역을 만들지 않는다
  var MAX_PTS = 60;    // 남기는 점의 수(이보다 많으면 솎는다)
  var STEP_PX = 3;     // 손가락이 이만큼은 움직여야 점을 하나 더한다
  var GAP_PX = 6;      // [이 지역 매물 검색하기]와 [다시 그리기] 사이 최소 간격
  var MASK = true;     // 구역 밖을 옅은 흰색으로 덮는다
  var T = { draw: '그리기', redraw: '다시 그리기', guide: '손가락으로 원하는 곳을 둘러 주세요', small: '조금 더 크게 둘러 주세요', cancel: '취소' };
  var PEN = '<svg class="kad-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    '<path d="M4 20l1.1-4.4L16.2 4.5a2.1 2.1 0 0 1 3 0l.3.3a2.1 2.1 0 0 1 0 3L8.4 18.9z"/><path d="M14.3 6.4l3.3 3.3"/></svg>';
  var FONT = 'var(--font,"Noto Sans KR",system-ui,sans-serif)';
  var css =
    /* [그리기] — .area-search-btn 의 값(높이 · 글자 · 굵기 · 여백 · 테두리 · 둥글기 · 그림자)을 그대로 쓰고 자리만 오른쪽 위. 너비는 글자 길이를 따른다 */
    '#mapView .area-search-btn.kad-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;opacity:1;left:auto;right:16px;transform:none;}' +
    '#mapView .area-search-btn.kad-btn[hidden]{display:none;}' +
    /* 연필 — 글자 높이보다 작게(버튼 높이가 달라지지 않게) */
    '#mapView .area-search-btn.kad-btn .kad-ico{display:block;flex:0 0 auto;width:14px;height:14px;}' +
    /* 12-17(Boss): 그린 뒤의 [다시 그리기]는 모든 폭에서 연필 없이 글자만. 그리기 전의 [그리기]는 어느 폭에서도 연필 + 글자 */
    '#mapView .area-search-btn.kad-btn[data-mode="redraw"] .kad-ico{display:none;}' +
    '@media (max-width:768px){#mapView .area-search-btn.kad-btn{right:10px;}#mapView .area-search-btn.kad-btn .kad-ico{width:13px;height:13px;}}' +
    /* 지도 칸이 자기 안의 겹침(핀 · 정보 창의 z-index)을 가두게 한다 — 그리는 층(z-index 8)이 지도 안의 무엇보다 위에 오도록(핀 위에서 그리기 시작해도 층이 받는다) */
    '.kad-map{isolation:isolate;}' +
    /* 그리는 동안은 두 버튼을 숨긴다 */
    '#mapView.kad-drawing .area-search-btn{display:none !important;}' +
    /* 그리는 층 — 지도 칸 위를 덮는다. 손가락 · 마우스를 여기서 받는다(지도 · 페이지로 가지 않는다) */
    '.kad-layer{position:absolute;left:0;top:0;z-index:8;touch-action:none;-ms-touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:crosshair;}' +
    '.kad-layer[hidden]{display:none;}' +
    '.kad-layer .kad-svg{position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible;pointer-events:none;}' +
    /* 안내 줄 — 검정 바탕(다크 모드에서는 변수대로 흰 바탕 · 검정 글자) */
    '.kad-bar{position:absolute;top:10px;left:10px;right:10px;max-width:460px;margin:0 auto;box-sizing:border-box;display:flex;align-items:center;gap:10px;' +
      'padding:8px 8px 8px 14px;border-radius:12px;background:var(--text-primary,#000);color:var(--bg-base,#fff);box-shadow:0 2px 12px rgba(0,0,0,.22);' +
      'font:700 13.5px/1.35 ' + FONT + ';letter-spacing:-.2px;cursor:default;}' +
    '.kad-msg{flex:1 1 auto;min-width:0;word-break:keep-all;}' +
    '.kad-cancel{flex:0 0 auto;margin:0;padding:6px 12px;border:1px solid currentColor;border-radius:var(--r-btn-sm,8px);background:transparent;color:inherit;' +
      'font:700 13px/1 ' + FONT + ';cursor:pointer;-webkit-tap-highlight-color:transparent;}' +
    '@media (min-width:769px){.kad-bar{top:16px;}}';

  // 세계를 덮는 큰 네모(시계 방향 — 위도 ±85, 경도 ±179.999). 구멍(그린 모양)은 반시계 방향으로 감는다
  var WORLD = [[85, -179.999], [85, -90], [85, 0], [85, 90], [85, 179.999], [-85, 179.999], [-85, 90], [-85, 0], [-85, -90], [-85, -179.999]]
    .map(function (p) { return { lat: p[0], lng: p[1] }; });

  var host = null, mv = null, btn = null, txt = null, layer = null, line = null, halo = null, msg = null;
  var drawing = false, pid = null, stroke = null, msgT = 0, saved = null, watched = false;
  var ov = null, ovMap = null, shape = null, mask = null, forced = false;

  function H(name) { try { return (host && typeof host[name] === 'function') ? host[name]() : null; } catch (_) { return null; } }
  function warn(m, e) { try { console.warn('[koaus-area-draw] ' + m, e || ''); } catch (_) {} }
  function r5(v) { return Math.round(v * 1e5) / 1e5; }
  function visible(el) { return !!el && el.getClientRects().length > 0; }

  function injectCss() {
    if (document.getElementById('koaus-area-draw-style')) return;
    var st = document.createElement('style'); st.id = 'koaus-area-draw-style'; st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  // 버튼 · 그리는 층을 한 번만 만든다(#mapView 안 — 버튼은 [이 지역 매물 검색하기] 바로 뒤)
  function ensureUi() {
    mv = H('mapView');
    if (!mv) return false;
    injectCss();
    var me = H('mapEl'); if (me && !me.classList.contains('kad-map')) me.classList.add('kad-map');
    if (!btn || !btn.isConnected) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.id = 'areaDrawBtn'; btn.className = 'area-search-btn kad-btn'; btn.hidden = true;
      btn.innerHTML = PEN + '<span class="kad-txt"></span>';
      txt = btn.querySelector('.kad-txt');
      var ab = H('areaBtn');
      if (ab && ab.parentNode) ab.parentNode.insertBefore(btn, ab.nextSibling); else mv.insertBefore(btn, mv.firstChild);
      btn.addEventListener('click', function (e) { e.preventDefault(); start(); });
      label('draw');
    }
    if (!layer || !layer.isConnected) {
      layer = document.createElement('div');
      layer.className = 'kad-layer'; layer.hidden = true;
      layer.setAttribute('aria-label', '지도에 구역 그리기');
      layer.innerHTML =
        '<svg class="kad-svg" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false">' +
          '<path class="kad-halo" fill="none" stroke="#ffffff" stroke-opacity="0.9" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>' +
          '<path class="kad-line" fill="none" stroke="#000000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        '<div class="kad-bar" role="status" aria-live="polite"><span class="kad-msg"></span>' +
          '<button type="button" class="kad-cancel">' + T.cancel + '</button></div>';
      mv.appendChild(layer);
      halo = layer.querySelector('.kad-halo'); line = layer.querySelector('.kad-line'); msg = layer.querySelector('.kad-msg');
      layer.querySelector('.kad-cancel').addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); cancel(); });
      layer.addEventListener('pointerdown', down);
      layer.addEventListener('pointermove', move);
      layer.addEventListener('pointerup', up);
      layer.addEventListener('pointercancel', lost);
      // 마우스 휠 · 길게 누르기 · (옛 iOS) 터치 끌기가 페이지나 지도로 가지 않게
      layer.addEventListener('wheel', function (e) { e.preventDefault(); }, { passive: false });
      layer.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      layer.addEventListener('touchmove', function (e) { if (drawing && e.cancelable) e.preventDefault(); }, { passive: false });
    }
    watch();
    return true;
  }

  function watch() {
    if (watched) return;
    watched = true;
    try {
      var ab = H('areaBtn');
      if (typeof MutationObserver === 'function') {
        // [이 지역 매물 검색하기]가 뜨고 질 때마다 두 버튼이 겹치지 않는지 다시 본다
        if (ab) new MutationObserver(function () { fit(); }).observe(ab, { attributes: true, attributeFilter: ['class'] });
        // 그리는 중에 목록 보기로 바뀌면 그리기를 끝낸다
        if (mv) new MutationObserver(function () { if (drawing && !visible(mv)) cancel(); }).observe(mv, { attributes: true, attributeFilter: ['style'] });
      }
    } catch (_) {}
    window.addEventListener('resize', function () { if (drawing) { place(); pid = null; stroke = null; clearStroke(); } fit(); });
    // 글꼴이 늦게 들어오면 버튼 폭이 바뀐다 — 두 버튼 사이를 다시 본다
    try { if (document.fonts) { document.fonts.ready.then(fit); document.fonts.addEventListener('loadingdone', fit); } } catch (_) {}
    window.addEventListener('pagehide', function () { if (drawing) cancel(); });
  }

  function label(mode) {
    if (!btn) return;
    btn.setAttribute('data-mode', mode);
    if (txt) txt.textContent = mode === 'redraw' ? T.redraw : T.draw;
  }
  function curPoly() { var b = H('current'); return (b && Array.isArray(b.poly) && b.poly.length >= 3) ? b.poly : null; }

  // 지금 범위에 맞춘다 — 그린 모양이면 모양 · [다시 그리기] · [이 지역 매물 검색하기], 아니면 모양을 지우고 [그리기]
  function sync() {
    if (!host) host = window.__koausDrawHost || null;
    if (!host || !ensureUi()) return;
    var map = H('map');
    if (map) proj(map);
    var poly = curPoly();
    label(poly ? 'redraw' : 'draw');
    btn.hidden = !map;
    var ab = H('areaBtn');
    if (poly) { if (ab) ab.classList.add('show'); forced = true; }
    else if (forced) { forced = false; if (ab) ab.classList.remove('show'); }   // 모양 때문에 띄워 둔 것만 내린다(지도를 움직이면 화면이 다시 띄운다)
    if (map && poly && !drawing) showShape(map, poly); else hideShape();
    fit();
  }

  // 12-17(Boss): 두 버튼이 겹치면(사이 6px 미만 — 좁은 폰) 가운데 [이 지역 매물 검색하기]를 겹치지 않을 만큼만 왼쪽으로 옮긴다(글자 · 크기는 그대로).
  //   오른쪽 버튼은 늘 오른쪽 위 그 자리(아랫줄로 내리지 않는다) · 글자나 연필을 빼지 않는다. 겹치지 않는 폭에서는 가운데 버튼이 지금처럼 가운데.
  //   가운데 버튼은 지도 왼쪽 끝에서 EDGE_PX 안쪽까지만 옮긴다(320px 에서 쉐어 18px · 구인 7px 를 옮기고도 왼쪽이 넉넉하다 — 폭 259px 아래에서는 덜 옮겨진다).
  var EDGE_PX = 10, shifted = null;
  function fit() {
    if (!btn) return;
    var ab = H('areaBtn');
    if (shifted && shifted !== ab) shifted.style.marginLeft = '';
    shifted = null;
    if (ab) ab.style.marginLeft = '';
    if (btn.hidden || drawing || !ab || !mv || !ab.classList.contains('show') || !visible(btn) || !visible(ab)) return;
    var g = gap(ab);
    if (g >= GAP_PX) return;
    var room = ab.getBoundingClientRect().left - mv.getBoundingClientRect().left - EDGE_PX;   // 왼쪽으로 옮길 수 있는 만큼
    var d = Math.ceil(Math.min(GAP_PX - g, Math.max(0, room)));
    if (d > 0) { ab.style.marginLeft = (-d) + 'px'; shifted = ab; }   // left:50% · translateX(-50%) 는 그대로 두고 왼쪽 여백만 — 보이고 숨기는 움직임(transform)과 겹치지 않는다
  }
  function gap(ab) { return btn.getBoundingClientRect().left - ab.getBoundingClientRect().right; }

  // 화면 좌표 → 위경도(OverlayView 의 projection). 그리기 전에 미리 붙여 둔다
  function proj(map) {
    if (ov && ovMap === map) return;
    try {
      if (ov) ov.setMap(null);
      ov = new google.maps.OverlayView();
      ov.onAdd = function () {}; ov.draw = function () {}; ov.onRemove = function () {};
      ov.setMap(map); ovMap = map;
    } catch (e) { ov = null; ovMap = null; warn('projection 준비 실패', e); }
  }
  function toLatLng(x, y) {
    try {
      var p = (ov && ov.getProjection) ? ov.getProjection() : null;
      if (p && p.fromContainerPixelToLatLng) {
        var q = p.fromContainerPixelToLatLng(new google.maps.Point(x, y));
        if (q) return [q.lat(), q.lng()];
      }
    } catch (_) {}
    try {   // 예비: 지도의 투영(메르카토르)으로 직접 — 지도 중심 · 축척 · 칸 크기로 센다
      var map = H('map'), pr = map && map.getProjection && map.getProjection(), c = map && map.getCenter(), z = map && map.getZoom();
      if (!pr || !c || typeof z !== 'number') return null;
      var k = Math.pow(2, z), cw = pr.fromLatLngToPoint(c);
      var ll = pr.fromPointToLatLng(new google.maps.Point(cw.x + (x - layer.clientWidth / 2) / k, cw.y + (y - layer.clientHeight / 2) / k));
      return ll ? [ll.lat(), ll.lng()] : null;
    } catch (_) { return null; }
  }

  // 지도에 남기는 모양 — 검정 선 + 옅은 채움, 밖은 옅은 흰색(누름은 지도로 그대로 — clickable:false)
  function showShape(map, poly) {
    try {
      var path = poly.map(function (p) { return { lat: p[0], lng: p[1] }; });
      if (!shape) shape = new google.maps.Polygon({ clickable: false, strokeColor: '#000000', strokeOpacity: 1, strokeWeight: 2.5, fillColor: '#000000', fillOpacity: 0.06, zIndex: 3 });
      shape.setPaths(path);
      if (shape.getMap() !== map) shape.setMap(map);
      if (MASK) {
        if (!mask) mask = new google.maps.Polygon({ clickable: false, strokeOpacity: 0, strokeWeight: 0, fillColor: '#ffffff', fillOpacity: 0.55, zIndex: 2 });
        mask.setPaths([WORLD, ccw(path)]);
        if (mask.getMap() !== map) mask.setMap(map);
      }
    } catch (e) { warn('모양 표시 실패', e); }
  }
  function hideShape() { try { if (shape) shape.setMap(null); if (mask) mask.setMap(null); } catch (_) {} }
  // 반시계 방향으로(경도 = x, 위도 = y 로 넓이의 부호를 본다)
  function ccw(path) {
    var a = 0;
    for (var i = 0, j = path.length - 1; i < path.length; j = i++) a += path[j].lng * path[i].lat - path[i].lng * path[j].lat;
    return a > 0 ? path : path.slice().reverse();
  }

  // 그리기 상태로
  function start() {
    if (drawing) return;
    if (!host) host = window.__koausDrawHost || null;
    var map = H('map');
    if (!host || !map || !ensureUi() || !visible(mv)) return;
    proj(map);
    drawing = true;
    try { if (typeof host.beforeDraw === 'function') host.beforeDraw(); } catch (_) {}
    closeDrawer();
    hideShape();
    mv.classList.add('kad-drawing');
    try { saved = { g: map.get('gestureHandling'), k: map.get('keyboardShortcuts') }; map.setOptions({ gestureHandling: 'none', keyboardShortcuts: false }); } catch (_) { saved = null; }
    place(); clearStroke(); setMsg(T.guide);
    layer.hidden = false;
    document.addEventListener('keydown', key, true);
    try { if (typeof host.pinsAll === 'function') host.pinsAll(true); } catch (e) { warn('핀 모두 보이기 실패', e); }
  }
  // 그리기 상태 끝(공통)
  function stop() {
    drawing = false; pid = null; stroke = null; clearTimeout(msgT);
    if (layer) layer.hidden = true;
    clearStroke();
    if (mv) mv.classList.remove('kad-drawing');
    document.removeEventListener('keydown', key, true);
    var map = H('map');
    try { if (map && saved) map.setOptions({ gestureHandling: saved.g || 'auto', keyboardShortcuts: saved.k !== false }); } catch (_) {}
    saved = null;
  }
  // [취소] · Esc — 그리기 상태만 끝낸다(전에 좁혀 둔 범위는 그대로)
  function cancel() {
    if (!drawing) return;
    stop();
    try { if (host && typeof host.pinsAll === 'function') host.pinsAll(false); } catch (e) { warn('핀 되돌리기 실패', e); }
    sync();
  }
  function key(e) {
    if (e.key !== 'Escape' && e.key !== 'Esc') return;
    e.preventDefault(); e.stopPropagation(); if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
    cancel();
  }
  function closeDrawer() {
    try {
      var d = mv && mv.querySelector('#mapCardDrawer');
      if (d && !d.hasAttribute('hidden')) { var c = d.querySelector('.drawer-close'); if (c) c.click(); else d.setAttribute('hidden', ''); }
    } catch (_) {}
  }
  // 층을 지도 칸(테두리 안쪽)에 꼭 맞춘다 — 층의 좌표 = 지도의 container pixel
  function place() {
    var me = H('mapEl');
    if (!me || !layer || !mv) return;
    var a = mv.getBoundingClientRect(), b = me.getBoundingClientRect();
    layer.style.left = (b.left - a.left - mv.clientLeft + me.clientLeft) + 'px';
    layer.style.top = (b.top - a.top - mv.clientTop + me.clientTop) + 'px';
    layer.style.width = me.clientWidth + 'px';
    layer.style.height = me.clientHeight + 'px';
  }
  function setMsg(s) { if (msg) msg.textContent = s; }

  // ── 손가락 · 마우스 ──
  function at(e) { var r = layer.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  function down(e) {
    if (!drawing || pid !== null) return;   // 두 번째 손가락은 받지 않는다
    if (e.target && e.target.closest && e.target.closest('.kad-bar')) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    pid = e.pointerId;
    try { layer.setPointerCapture(pid); } catch (_) {}
    clearTimeout(msgT); setMsg(T.guide);
    stroke = [at(e)];
    render();
  }
  function move(e) {
    if (e.pointerId !== pid || !stroke) return;
    e.preventDefault();
    var evs = (typeof e.getCoalescedEvents === 'function') ? e.getCoalescedEvents() : null;
    (evs && evs.length ? evs : [e]).forEach(function (ev) {
      var p = at(ev), q = stroke[stroke.length - 1];
      if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) >= STEP_PX) stroke.push(p);
    });
    render();
  }
  function up(e) {
    if (e.pointerId !== pid) return;
    e.preventDefault();
    var s = stroke; pid = null; stroke = null;
    try { layer.releasePointerCapture(e.pointerId); } catch (_) {}
    finish(s);
  }
  function lost(e) { if (e.pointerId !== pid) return; pid = null; stroke = null; clearStroke(); }
  function render() {
    var d = '';
    if (stroke && stroke.length) {
      d = 'M' + stroke.map(function (p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' L');
      if (stroke.length === 1) d += ' l0.01 0';
    }
    line.setAttribute('d', d); halo.setAttribute('d', d);
  }
  function clearStroke() { if (line) { line.setAttribute('d', ''); halo.setAttribute('d', ''); } }

  // 손을 뗐다 — 처음과 끝을 이어 닫고, 점을 60개 이하로 솎아 위경도로 바꾼 뒤 화면에 넘긴다
  function finish(s) {
    if (!s || s.length < 3) return small();
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    s.forEach(function (p) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; });
    if (x1 - x0 < MIN_PX || y1 - y0 < MIN_PX) return small();
    var ll = [];
    simplify(s, MAX_PTS).forEach(function (p) {
      var q = toLatLng(p[0], p[1]); if (!q) return;
      q = [r5(q[0]), r5(q[1])];
      var last = ll[ll.length - 1];
      if (!last || last[0] !== q[0] || last[1] !== q[1]) ll.push(q);
    });
    if (ll.length > 1 && ll[0][0] === ll[ll.length - 1][0] && ll[0][1] === ll[ll.length - 1][1]) ll.pop();
    var A = window.koausArea, b = (ll.length >= 3 && A && typeof A.shim === 'function') ? A.shim(null, ll) : null;
    if (!b || !b.poly) return small();
    stop();
    try { if (typeof host.pinsAll === 'function') host.pinsAll(false, true); } catch (_) {}
    try { host.done(b); } catch (e) { warn('적용 실패', e); }
    sync();
  }
  function small() {
    clearStroke(); setMsg(T.small);
    clearTimeout(msgT);
    msgT = setTimeout(function () { if (drawing) setMsg(T.guide); }, 1800);
  }

  // 점 솎기(Ramer–Douglas–Peucker) — 오차를 조금씩 키워 MAX_PTS 개 이하로
  function segDist(p, a, b) {
    var dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    var t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0;
    t = Math.max(0, Math.min(1, t));
    var x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1];
    return Math.sqrt(x * x + y * y);
  }
  function rdp(pts, eps) {
    var n = pts.length; if (n < 3) return pts.slice();
    var keep = new Array(n); keep[0] = keep[n - 1] = true;
    var st = [[0, n - 1]];
    while (st.length) {
      var seg = st.pop(), a = seg[0], b = seg[1], md = -1, mi = -1;
      for (var i = a + 1; i < b; i++) { var d = segDist(pts[i], pts[a], pts[b]); if (d > md) { md = d; mi = i; } }
      if (mi > 0 && md > eps) { keep[mi] = true; st.push([a, mi], [mi, b]); }
    }
    return pts.filter(function (_, i) { return keep[i]; });
  }
  function simplify(pts, max) {
    var eps = 1.5, out = rdp(pts, eps);
    while (out.length > max && eps < 500) { eps *= 1.5; out = rdp(pts, eps); }
    if (out.length > max) {
      var step = (out.length - 1) / (max - 1), res = [];
      for (var i = 0; i < max; i++) res.push(out[Math.round(i * step)]);
      out = res;
    }
    return out;
  }

  window.koausAreaDraw = { sync: sync, start: start, cancel: cancel, drawing: function () { return drawing; } };
  function boot() { try { sync(); } catch (e) { warn('시작 실패', e); } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
