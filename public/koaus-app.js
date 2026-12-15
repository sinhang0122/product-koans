/* ════════════════════════════════════════════════════════════════════
   KoAus · 앱(안드로이드) 표시 — 12-16a
   모든 화면이 viewport 줄 바로 다음에 defer 로 싣는다. 웹 방문자에게는 아무 일도 하지 않는다
   (사용자 에이전트에 'KoAusApp/' 이 없으면 바로 끝 — 앱은 capacitor.config.json 의 appendUserAgent 로 이 글자를 붙인다).
   앱일 때만:
     ① <html> 에 koaus-app · koaus-app-nogoogle 표시(구글 로그인 단추는 앱 전용 로그인이 준비됐을 때만 다시 보인다 — koaus-app-core.js)
     ② viewport 의 viewport-fit=cover 를 뺀다 → 앱이 화면을 상태 표시줄 · 아래 막대 사이에 둔다(사이트의 윗줄이 상태 표시줄 밑에 깔리지 않게).
        Capacitor 의 SystemBars 가 DOMContentLoaded 에 이 값을 보고 정한다 — defer 스크립트는 그보다 먼저 돈다.
     ③ koaus-app-core.js(모듈)를 불러온다 — 뒤로 가기 · 위아래 막대 색 · 구글 로그인 · 푸시.
   ════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (!/\bKoAusApp\//.test(navigator.userAgent || '')) return;
  if (window.__koausAppBoot) return;
  window.__koausAppBoot = true;
  var de = document.documentElement;
  de.classList.add('koaus-app', 'koaus-app-nogoogle');
  try {
    var ms = document.querySelectorAll('meta[name="viewport"]');
    for (var i = 0; i < ms.length; i++) {
      var c = ms[i].getAttribute('content') || '';
      if (/viewport-fit\s*=\s*cover/i.test(c)) ms[i].setAttribute('content', c.replace(/\s*,?\s*viewport-fit\s*=\s*cover/ig, ''));
    }
  } catch (e) { /* 그대로 둔다 */ }
  var head = document.head || de;
  var st = document.createElement('style');
  st.textContent = 'html.koaus-app-nogoogle #authGoogle{display:none!important}';
  head.appendChild(st);
  var s = document.createElement('script');
  s.type = 'module';
  s.src = '/koaus-app-core.js?v=1216a';
  head.appendChild(s);
})();
