/* ═══════════════════════════════════════════════════════════════════
   KoAus · 주(State) 고르기 공통 (11-08, 사용자 지시 2번)
   ─ [QLD ▾] 드롭다운 자리: 데스크탑은 상단바 햄버거 옆(12-14a: 지도 보기일 때만), 모바일은 지도 풀스크린 헤더 햄버거 옆(koaus-map-header.js).
     (12-14a 전에는 목록 화면의 보기 토글 옆에도 있었다 — 없앴다.)
   ─ 보드마다 따로 저장(사용자 결정 11-08b: 쉐어·렌트·구인구직이 서로 따라가지 않음) — LS koaus-state-pref-v1:accom / :rent / :jobs.
     '전체(호주 전역)' 항목은 없음. 아무것도 안 골랐으면 다른 게시판에서 마지막으로 고른 주(11-26c, :last) → 내 프로필 동네의 주 → 없으면 NSW.
   ─ 보드 페이지(accom/rent/jobs)는 주소에 ?state= 가 없으면 같은 순서로 currentState 를 정한다
     (각 페이지 인라인 스크립트가 LS 를 직접 읽음 — 이 파일보다 먼저 실행되기 때문).
   ─ 주소의 ?state= 가 있으면 그게 우선(공유 링크 의도 존중). 드롭다운도 그 값을 보여 준다.
   ─ 12-14a(사용자 지시 "리빙 리스트뷰 … 잡도 그렇고 저 주 선택할 수 있는 거 없애줘 모바일 웹 다" · 11-19 결정 "주 선택은 Map View에서만"):
     · 목록(List View)에는 주 고르기가 없다 — 보기 토글 옆(모바일)의 칸을 없앴고, 상단바(컴퓨터)의 칸은 지도 보기일 때만 보인다
       (html.koaus-view-map — 이 파일이 #mapView 가 보이는지를 보고 붙인다).
     · 게시판 화면은 이제 주로 글을 거르지 않는다(목록 · 지도 모두 전체 주). 주 고르기는 '지도를 그 주로 옮기는 것'만 한다
       (고른 주로 같은 화면을 다시 열면 지도가 그 주의 중심 도시에서 열린다 — 전과 같은 방식).
     · 주를 고르면 적어 둔 '지도에서 정한 지역'(koaus-area.js)을 이번 방문 동안 다시 묻지 않는다([아니요]와 같다 — 다른 주를 보겠다고 한 직후에 옛 지역으로 이어 보겠냐고 묻지 않게).
     · 싣는 주소: accom · rent · jobs 가 koaus-state-pick.js?v=1214a 로 싣는다(js 는 한 시간 캐시 — 예전 파일이 목록에 칸을 다시 넣지 않게).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.koausStatePick) return;
  var KEY = 'koaus-state-pref-v1';
  var STATES = [['qld', 'QLD'], ['nsw', 'NSW'], ['vic', 'VIC'], ['wa', 'WA'], ['sa', 'SA'], ['act', 'ACT'], ['tas', 'TAS'], ['nt', 'NT']];
  var DEFAULT_STATE = 'nsw';
  var PAGE_RE = /(^|_)(accom|rent|jobs)\.html$/;   // 상단바에 드롭다운을 두는 페이지(지도가 있는 보드)

  function valid(v) { return STATES.some(function (s) { return s[0] === v; }); }
  function currentFile() { var p = (location.pathname || '').split('/').pop().toLowerCase(); return p || 'index.html'; }
  function board() { var m = PAGE_RE.exec(currentFile()); return m ? m[2] : ''; }
  function keyFor() { return KEY + ':' + (board() || 'etc'); }
  function fromUrl() { try { var v = (new URLSearchParams(location.search).get('state') || '').toLowerCase(); return valid(v) ? v : ''; } catch (_) { return ''; } }
  function pref() { try { var v = (localStorage.getItem(keyFor()) || '').toLowerCase(); return valid(v) ? v : ''; } catch (_) { return ''; } }
  function profileState() { try { var c = JSON.parse(localStorage.getItem('koaus-profile-center-v1') || 'null'); var v = String((c && c.state) || '').toLowerCase(); return valid(v) ? v : ''; } catch (_) { return ''; } }
  // 11-26c: 처음 여는 게시판은 다른 게시판에서 고른 주로 시작한다(마지막으로 고른 주 → 쉐어 · 렌트 · 구인 순). 각 게시판에서 한 번 고르면 그 뒤로는 그 게시판 것만 따른다(11-08b 그대로)
  function others() { try { var ks = ['last', 'accom', 'rent', 'jobs']; for (var i = 0; i < ks.length; i++) { var v = (localStorage.getItem(KEY + ':' + ks[i]) || '').toLowerCase(); if (valid(v)) return v; } } catch (_) {} return ''; }
  function effective() { return fromUrl() || pref() || others() || profileState() || DEFAULT_STATE; }
  function set(v) { v = valid(v) ? v : ''; try { if (v) localStorage.setItem(keyFor(), v); else localStorage.removeItem(keyFor()); } catch (_) {} }
  // 고른 주로 같은 페이지 다시 열기 — 글 딥링크(id)·페이지 번호는 떼고, 나머지(mode·category 등)는 유지
  function go(v) {
    if (!valid(v)) return;
    set(v);
    try { localStorage.setItem(KEY + ':last', v); } catch (_) {}   // 11-26c: 드롭다운에서 직접 고른 주만 적는다(주소로 들어온 주는 적지 않는다)
    // 12-14a: 적어 둔 '지도에서 정한 지역'은 이번 방문 동안 다시 묻지 않는다(koaus-area.js 의 [아니요]와 같은 표시 — 적어 둔 범위는 남는다)
    try { var b = board(), rec = (b && window.koausArea && window.koausArea.saved) ? window.koausArea.saved(b) : null; if (rec) sessionStorage.setItem('koaus-area-skip:' + b, String(rec.t)); } catch (_) {}
    var q;
    try { q = new URLSearchParams(location.search); } catch (_) { q = new URLSearchParams(''); }
    q.delete('state'); q.delete('id'); q.delete('page');
    q.set('state', v);
    location.href = location.pathname + '?' + q.toString();
  }
  function label(v) { var s = STATES.filter(function (x) { return x[0] === v; })[0]; return s ? s[1] : ''; }

  var css =
    '.koaus-state-sel{appearance:none;-webkit-appearance:none;height:38px;box-sizing:border-box;padding:0 22px 0 10px;' +
      'border:1px solid var(--border,#e0e0e0);border-radius:var(--r-sm,6px);color:var(--text-primary,#111);' +
      'background:var(--bg-base,#fff) url("data:image/svg+xml;utf8,<svg xmlns=\'http://www.w3.org/2000/svg\' viewBox=\'0 0 24 24\' fill=\'none\' stroke=\'%23777\' stroke-width=\'2.6\' stroke-linecap=\'round\' stroke-linejoin=\'round\'><path d=\'M6 9.5 12 15.5 18 9.5\'/></svg>") no-repeat right 7px center/11px 11px;' +
      'font:800 13px/1 var(--font),"Noto Sans KR",system-ui,sans-serif;letter-spacing:-.2px;cursor:pointer;' +
      'transition:background-color .15s,border-color .15s,color .15s;}' +
    '.koaus-state-sel:hover{border-color:var(--accent,#111);color:var(--accent,#111);}' +
    '.koaus-state-sel:focus{outline:none;border-color:var(--accent,#111);}' +
    /* 12-14a: 목록에는 주 고르기가 없다 — 상단바의 칸은 지도 보기일 때만(컴퓨터). 모바일의 지도 보기는 지도 머리줄(koaus-map-header.js)에 칸이 있다 */
    '.topbar .koaus-state-sel{display:none;}' +
    'html.koaus-view-map .topbar .koaus-state-sel{display:inline-block;}' +
    '.accom-controls .koaus-state-sel{display:none !important;}' +   /* 예전 화면이 남겨 둔 칸이 있어도 보이지 않게 */
    '@media(max-width:768px){.topbar .koaus-state-sel,html.koaus-view-map .topbar .koaus-state-sel{display:none;}}';

  function injectCss() {
    if (document.getElementById('koaus-state-pick-style')) return;
    var st = document.createElement('style'); st.id = 'koaus-state-pick-style'; st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }
  // 드롭다운 한 개 만들기(상단바·목록 토글 옆·지도 헤더가 각자 호출). cls: 추가 클래스
  function makeSelect(cls) {
    injectCss();
    var sel = document.createElement('select');
    var cur = effective();
    sel.className = 'koaus-state-sel' + (cls ? ' ' + cls : '');
    sel.setAttribute('aria-label', '주(State) 고르기');
    sel.title = '주(State) 고르기 — 지도를 이 주로 옮깁니다';
    sel.innerHTML = STATES.map(function (s) { return '<option value="' + s[0] + '"' + (s[0] === cur ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('');
    sel.addEventListener('change', function () { go(sel.value); });
    return sel;
  }
  // 상단바: 햄버거 바로 앞(데스크탑)
  function mountTopbar() {
    if (!board()) return;
    if (document.querySelector('.topbar .koaus-state-sel')) return;
    var ham = document.getElementById('hamburgerBtn');
    if (!ham || !ham.parentNode) return;
    ham.parentNode.insertBefore(makeSelect('topbar-state-sel'), ham);
  }
  // 12-14a: 목록 화면 보기 토글 옆(모바일)의 칸은 없앴다 — 목록에서는 주를 고르지 않는다.
  // 지도 보기인가 — #mapView 가 보이면 html 에 koaus-view-map 을 붙인다(상단바의 칸이 이때만 보인다)
  function isMapView() { try { var mv = document.getElementById('mapView'); return !!mv && mv.style.display !== 'none' && getComputedStyle(mv).display !== 'none'; } catch (_) { return false; } }
  function syncView() { try { document.documentElement.classList.toggle('koaus-view-map', !!board() && isMapView()); } catch (_) {} }
  function watchView() {
    if (!board()) return;
    syncView();
    try { var mv = document.getElementById('mapView'); if (mv) new MutationObserver(syncView).observe(mv, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] }); } catch (_) {}
    try { window.addEventListener('pageshow', syncView); } catch (_) {}
  }
  function mountAll() { var u = fromUrl(); if (u && u !== pref()) set(u); mountTopbar(); watchView(); }   // 11-08e: 주소로 들어온 주도 이 게시판의 저장값으로(다음에 와도 그대로)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountAll); else mountAll();

  window.koausStatePick = { KEY: KEY, STATES: STATES, DEFAULT_STATE: DEFAULT_STATE, board: board, get: effective, pref: pref, fromUrl: fromUrl, set: set, go: go, label: label, makeSelect: makeSelect, isMapView: isMapView, syncView: syncView };
})();
