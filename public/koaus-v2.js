/* ══════════════════════════════════════════════════════════════════
   KoAus · 새 모양(v2)의 작은 손질 — 쉐어 · 렌트 · 구인 목록, 모바일만 (12-15a). 모양은 koaus-v2.css.
   ─ 하는 일은 둘뿐이다:
     ① 글 수("총 N건", #boardCount)를 모바일에서는 게시판 제목 옆으로 옮긴다(컴퓨터 화면으로 넓어지면 제자리로).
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
      if (mq && mq.matches) { if (c.previousElementSibling !== t) t.parentNode.insertBefore(c, t.nextSibling); }
      else if (c.parentNode !== home) { var vt = document.getElementById('viewToggle'); home.insertBefore(c, (vt && vt.parentNode === home) ? vt.nextSibling : home.firstChild); }
    } catch (_) {}
  }
  function hint() { try { var i = document.querySelector('.koaus-search-bar .koaus-search-input'); if (i && !i.getAttribute('enterkeyhint')) i.setAttribute('enterkeyhint', 'search'); } catch (_) {} }
  function run() { place(); hint(); setTimeout(hint, 600); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
  try { if (mq) { if (mq.addEventListener) mq.addEventListener('change', place); else if (mq.addListener) mq.addListener(place); } } catch (_) {}
  window.koausV2 = { place: place };
})();
