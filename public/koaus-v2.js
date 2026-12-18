/* ══════════════════════════════════════════════════════════════════
   KoAus · 새 모양(v2)의 작은 손질 — 쉐어 · 렌트 · 구인 목록 (12-15a 모바일 · 12-18a 컴퓨터 화면). 모양은 koaus-v2.css.
   ─ 하는 일(①② 12-15a · ③④ 12-15b · ⑤ 12-18a — ③④⑤는 아래 함수 앞의 설명):
     ① 글 수("총 N건", #boardCount)를 게시판 제목 옆으로 옮긴다(12-18a 부터 컴퓨터 화면에서도).
        같은 요소를 옮길 뿐이라 화면 스크립트가 id 로 글자를 고치는 것은 그대로 된다.
     ② 검색 칸에 자판의 '검색' 단추가 나오게 한다(enterkeyhint) — 모바일에서는 [검색] 단추를 감췄다(Enter 로 찾는 것은 전부터 됐다).
   ─ 이 파일이 실리지 않아도 화면은 그대로 쓸 수 있다(글 수가 보기 전환 아래 줄에 남는다).
   ══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__koausV2) return; window.__koausV2 = true;
  var mq = null;
  try { mq = window.matchMedia('(max-width:768px)'); } catch (_) { mq = null; }
  function place() {
    try {
      var c = document.getElementById('boardCount'), t = document.getElementById('boardTitle') || document.querySelector('.page-header .page-title'), home = document.querySelector('.accom-controls');
      if (!c || !t || !t.parentNode || !home) return;
      if (c.previousElementSibling !== t) t.parentNode.insertBefore(c, t.nextSibling);   // 12-18a: 컴퓨터 화면에서도 제목 옆(전에는 모바일만 — 넓어지면 보기 전환 옆으로 되돌렸다)
    } catch (_) {}
  }
  function hint() { try { var i = document.querySelector('.koaus-search-bar .koaus-search-input'); if (i && !i.getAttribute('enterkeyhint')) i.setAttribute('enterkeyhint', 'search'); } catch (_) {} }
  // ③ (12-15b) 상세 필터의 고르는 칸(select) → 누르는 단추. select 는 그대로 두고(화면 스크립트가 그 값을 읽는다) 값만 서로 맞춘다.
  //    단추는 항상 만들어 두고, 보이는 것은 koaus-v2.css 가 모바일에서만 켠다(컴퓨터 화면은 고르는 칸 그대로).
  var sels = [];
  function syncChips() {
    for (var i = 0; i < sels.length; i++) { var sel = sels[i], bs = sel.__kv2.children;
      for (var k = 0; k < bs.length; k++) { var on = bs[k].getAttribute('data-v') === sel.value; bs[k].classList.toggle('on', on); bs[k].setAttribute('aria-pressed', on ? 'true' : 'false'); } }
  }
  function fire(el, type) { try { el.dispatchEvent(new Event(type, { bubbles: true })); } catch (_) {} }
  function chips() {
    try {
      var ov = document.getElementById('filterOverlay'); if (!ov || ov.__kv2) return; ov.__kv2 = true;
      var list = ov.querySelectorAll('select.write-input');
      for (var i = 0; i < list.length; i++) { (function (sel) {
        if (sel.multiple || sel.options.length < 2 || sel.options.length > 6) return;
        var box = document.createElement('div'); box.className = 'kv2-chips'; box.setAttribute('role', 'group');
        var lab = sel.id ? ov.querySelector('label[for="' + sel.id + '"]') : null; if (lab) box.setAttribute('aria-label', (lab.textContent || '').trim());
        for (var k = 0; k < sel.options.length; k++) { var b = document.createElement('button'); b.type = 'button'; b.className = 'kv2-chip'; b.setAttribute('data-v', sel.options[k].value); b.textContent = sel.options[k].textContent; box.appendChild(b); }
        box.addEventListener('click', function (e) { var t = e.target && e.target.closest ? e.target.closest('.kv2-chip') : null; if (!t) return;
          var v = t.getAttribute('data-v'); if (sel.value !== v) { sel.value = v; fire(sel, 'input'); fire(sel, 'change'); } syncChips(); });
        sel.parentNode.insertBefore(box, sel); sel.classList.add('kv2-chipped'); sel.__kv2 = box; sels.push(sel);
        sel.addEventListener('change', syncChips);
      })(list[i]); }
      syncChips();
      ov.addEventListener('click', function () { setTimeout(syncChips, 0); });   // 초기화 · 최근 검색처럼 스크립트가 값을 바꾼 뒤
      try { new MutationObserver(syncChips).observe(ov, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}   // 창이 열릴 때
    } catch (_) {}
  }
  // ④ (12-15b) 글 상세: 제목을 사진 아래에 온전히 보여 준다(머리줄의 제목은 한 줄에서 잘린다). 머리줄의 제목(#detailNavTitle)을 그대로 따라 적는다.
  function detailTitle() {
    try {
      var nt = document.getElementById('detailNavTitle'), c = document.querySelector('#detailOverlay .rea-content'); if (!nt || !c || c.querySelector('.kv2-detail-title')) return;
      var h = document.createElement('h2'); h.className = 'kv2-detail-title'; c.insertBefore(h, c.firstChild);
      var set = function () { var t = nt.textContent || ''; if (h.textContent !== t) h.textContent = t; }; set();
      new MutationObserver(set).observe(nt, { childList: true, characterData: true, subtree: true });
      // 내려 읽으면(사진이 거의 지나가면) 머리줄을 흰 띠 + 제목 한 줄로 — 모양은 koaus-v2.css(.kv2-scrolled)
      var ov = document.getElementById('detailOverlay'), sc = ov.querySelector('.rea-scroll'), card = ov.querySelector('.rea-detail'), hero = document.getElementById('detailHero');
      if (sc && card) {
        var on = function () { var lim = Math.max(40, (hero ? hero.offsetHeight : 200) - 64); card.classList.toggle('kv2-scrolled', sc.scrollTop > lim); };
        sc.addEventListener('scroll', on, { passive: true }); on();
        try { new MutationObserver(function () { setTimeout(on, 0); }).observe(ov, { attributes: true, attributeFilter: ['class'] }); } catch (_) {}
      }
    } catch (_) {}
  }
  // ⑤ (12-18a) 컴퓨터 화면의 배너 배치(사용자 12-15 "1.9배"): 배너가 떠 있는지(html.kv2-hero) · 글 올리는 단추가 보이는지(html.kv2-acts)를 표시해 둔다.
  //    koaus-v2.css 가 1100px 이상에서 이 표시를 보고 배너를 제목 묶음 오른쪽에 둔다 — 방문자: 왼쪽에 공지 · 제목 · 검색 · 단추 /
  //    글 올리는 사람: 공지를 배너 아래로, 왼쪽에 제목 · 검색 · 단추 · 안내 줄. 표시가 없으면(배너 없음) 한 줄씩 가로로 쌓인다.
  var flagT = 0;
  function flags() {
    try {
      var de = document.documentElement, h = document.querySelector('.page-container > .koaus-hero'), bar = document.querySelector('.accom-controls .accom-ctrl-actions'), acts = false;
      if (bar) { for (var i = 0; i < bar.children.length; i++) { var b = bar.children[i]; if (b.id === 'filterModalBtn' || b.hidden) continue; if (b.style.display === 'none') continue; var cs = window.getComputedStyle(b); if (cs && cs.display !== 'none') { acts = true; break; } } }
      var hero = !!(h && !h.hasAttribute('hidden'));
      if (de.classList.contains('kv2-hero') !== hero) de.classList.toggle('kv2-hero', hero);
      if (de.classList.contains('kv2-acts') !== acts) de.classList.toggle('kv2-acts', acts);
    } catch (_) {}
  }
  function flagsSoon() { if (flagT) return; flagT = setTimeout(function () { flagT = 0; flags(); }, 0); }
  function watchFlags() {
    try {
      var h = document.querySelector('.page-container > .koaus-hero'), bar = document.querySelector('.accom-controls .accom-ctrl-actions');
      if (h) new MutationObserver(flagsSoon).observe(h, { attributes: true, attributeFilter: ['hidden'] });
      if (bar) new MutationObserver(flagsSoon).observe(bar, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'hidden', 'class'] });
      document.addEventListener('koaus:roles-changed', flagsSoon);
    } catch (_) {}
    flags();
  }
  function run() { place(); hint(); chips(); detailTitle(); watchFlags(); setTimeout(hint, 600); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  try { if (mq) { if (mq.addEventListener) mq.addEventListener('change', place); else if (mq.addListener) mq.addListener(place); } } catch (_) {}
  window.koausV2 = { place: place, syncChips: syncChips, flags: flags };
})();
