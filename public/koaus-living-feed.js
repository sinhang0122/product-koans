// ══════════════════════════════════════════════════════════════════
//  KoAus · 리빙 통합(12-17e) — 쉐어 화면의 [전체]에 섞을 렌트 글을 새로 받는다. koaus-living.js 가 기기에 둔 것을 먼저 보여 준 뒤다.
//  - 읽는 것: rent_posts 의 승인된 최신 20건(렌트 화면이 읽는 것과 같은 조건 · 같은 색인) + 다른 사이트에서 가져온 렌트 글(koaus-ext.js 의 load('rent')).
//  - 모바일(768px 이하)에서 [전체]를 볼 때만 읽는다. 한 번 받으면 화면을 연 동안 다시 읽지 않는다(새로고침하면 다시).
//  - 못 읽으면 기기에 둔 것을 그대로 둔다. 본문 · 연락처는 기기에 두지 않는다(koaus-living.js 의 slim).
// ══════════════════════════════════════════════════════════════════
import { getApps, getApp } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js';
import { getFirestore, collection, query, where, orderBy, limit, getDocs } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js';
(function () {
  'use strict';
  const K = window.koausLiving;
  if (!K || K.page !== 'accom' || window.__koausLivingFeed) return;
  window.__koausLivingFeed = true;
  const OTHER = K.otherBoard;
  let done = false, busy = false;
  const dbOf = () => { try { return window.koausDb || (getApps().length ? getFirestore(getApp()) : null); } catch (_) { return null; } };
  function mapOwn(d) {
    const x = d.data() || {};
    const ms = (x.createdAt && x.createdAt.toMillis) ? x.createdAt.toMillis() : 0;
    let date = typeof x.date === 'string' ? x.date : '';
    if (!date && ms) { const dt = new Date(ms), p = n => String(n).padStart(2, '0'); date = p(dt.getMonth() + 1) + '/' + p(dt.getDate()); }
    return Object.assign({}, x, { id: d.id, _fsDocId: d.id, _ts: ms, date, mode: x.mode || 'offer' });
  }
  async function run() {
    if (done || busy || !K.on() || K.kind() !== 'all') return;
    busy = true;
    try {
      let db = dbOf();
      for (let i = 0; !db && i < 20; i++) { await new Promise(r => setTimeout(r, 250)); db = dbOf(); }
      if (!db) return;
      const kx = window.koausExt;
      const ownP = getDocs(query(collection(db, OTHER + '_posts'), where('status', '==', 'approved'), orderBy('createdAt', 'desc'), limit(20))).then(s => s.docs.map(mapOwn), e => { try { console.warn('[koaus-living] ' + OTHER + ' 글 읽기 실패', e); } catch (_) {} return null; });
      const extP = (kx && kx.load) ? Promise.resolve(kx.load(OTHER)).then(l => (Array.isArray(l) ? l : []), () => []) : Promise.resolve([]);
      const [own, ext] = await Promise.all([ownP, extP]);
      if (!own) return;   // 우리 글을 못 읽었으면(통신 끊김) 기기에 둔 것을 그대로 둔다
      K.setOther(own.concat(ext));
      done = true;
    } finally { busy = false; }
  }
  window.addEventListener('koaus-living-change', () => { run(); });
  run();
})();
