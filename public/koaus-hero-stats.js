/* ══════════════════════════════════════════════════════════════════
   KoAus · 히어로 배너를 본 수 · 누른 수 세기 (12-18a, 12-15 에 만든 것 — 사용자 "배너를 몇 명이 보고 눌렀는지 세는 기능 만들어줘")
   ─ 배너를 그리는 hero-banner.js 는 건드리지 않는다. 그 파일이 만든 슬라이드(.koaus-hero [data-koaus-banner-id])를 밖에서 본다.
   ─ 본 것: 배너가 화면에 절반 넘게 1초 이상 보였을 때, 그때 앞에 나와 있는 슬라이드의 배너. 기기마다 배너 하나에 하루 한 번만 보낸다
            (localStorage 'koaus-hero-seen' — 브리즈번 날짜). 그래서 '하루에 본 기기 수'에 가깝다.
   ─ 누른 것: 링크가 있는 배너를 눌렀을 때마다(같은 배너를 3초 안에 다시 누른 것은 한 번으로).
   ─ 보내는 곳: 서버 함수 heroHit(functions-ext). 로그인이 없어도 된다. 실패해도 화면에는 아무 일도 없다(조용히 버린다).
   ─ 누가 봤는지는 보내지 않는다(배너 id 와 종류 v/c 만). 숫자는 광고 관리 화면(admin-ads.html)에서 관리자만 본다.
   ══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (window.__koausHeroStats) return; window.__koausHeroStats = true;
  var URL_HIT = 'https://australia-southeast1-koaus-f564c.cloudfunctions.net/heroHit';
  var KEY = 'koaus-hero-seen';
  var queue = [], timer = null, lastClick = {}, sentPage = {};
  function day() { var d = new Date(Date.now() + 36000000); return d.getUTCFullYear() + '' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + ('0' + d.getUTCDate()).slice(-2); }
  function seen() { try { var o = JSON.parse(localStorage.getItem(KEY) || '{}'); return (o && o.d === day() && o.ids) ? o : { d: day(), ids: {} }; } catch (_) { return { d: day(), ids: {} }; } }
  function markSeen(id) { try { var o = seen(); o.ids[id] = 1; localStorage.setItem(KEY, JSON.stringify(o)); } catch (_) {} }
  function okId(id) { return /^[A-Za-z0-9_-]{6,40}$/.test(String(id || '')); }
  function flush() {
    timer = null; if (!queue.length) return;
    var hits = queue.splice(0, 20);
    try { fetch(URL_HIT, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { hits: hits } }) }).catch(function () {}); } catch (_) {}
  }
  function push(id, t, now) { queue.push({ id: id, t: t }); if (now) { if (timer) clearTimeout(timer); flush(); } else if (!timer) timer = setTimeout(flush, 1500); }
  function view(id) { if (!okId(id) || sentPage[id]) return; sentPage[id] = 1; if (seen().ids[id]) return; markSeen(id); push(id, 'v', false); }
  function click(id) { if (!okId(id)) return; var n = Date.now(); if (lastClick[id] && n - lastClick[id] < 3000) return; lastClick[id] = n; push(id, 'c', true); }

  function heroes() { return document.querySelectorAll('.koaus-hero'); }
  function activeId(hero) {
    var s = hero.querySelector('.swiper-slide-active[data-koaus-banner-id]');
    if (!s) { var all = hero.querySelectorAll('[data-koaus-banner-id]'); if (all.length === 1) s = all[0]; }
    return s ? s.getAttribute('data-koaus-banner-id') : '';
  }
  function onScreen(el) {
    if (!el || el.hidden || document.hidden) return false;
    var r = el.getBoundingClientRect(); if (r.width < 40 || r.height < 20) return false;
    var vh = window.innerHeight || document.documentElement.clientHeight, vw = window.innerWidth || document.documentElement.clientWidth;
    var h = Math.min(r.bottom, vh) - Math.max(r.top, 0), w = Math.min(r.right, vw) - Math.max(r.left, 0);
    return h > 0 && w > 0 && (h * w) >= (r.width * r.height) / 2;
  }
  var pending = '';   // 지난번에 보고 있던 배너 — 두 번 이어서(1초) 보이면 본 것으로 친다
  function tick() {
    try {
      var hs = heroes(), cur = '';
      for (var i = 0; i < hs.length; i++) { if (onScreen(hs[i])) { cur = activeId(hs[i]); if (cur) break; } }
      if (cur && cur === pending) view(cur);
      pending = cur;
    } catch (_) {}
  }
  setInterval(tick, 1000);
  document.addEventListener('click', function (e) {
    try {
      var t = e.target; if (!t || !t.closest) return;
      var slide = t.closest('.koaus-hero [data-koaus-banner-id]'); if (!slide) return;
      if (!t.closest('a[href]')) return;   // 링크가 없는 배너는 눌러도 갈 곳이 없다 — 세지 않는다
      click(slide.getAttribute('data-koaus-banner-id'));
    } catch (_) {}
  }, true);
  window.addEventListener('pagehide', function () { try { if (timer) { clearTimeout(timer); flush(); } } catch (_) {} });
  window.koausHeroStats = { tick: tick, flush: flush, _queue: queue };
})();
