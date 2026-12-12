// ═══════════════════════════════════════════════════════════════════
//  KoAus · 다른 사이트에 올린 내 글 (12-12c) — 마이페이지 '내가 쓴 글' 탭 위의 칸
//  - 사용자 결정(12-12): "전화번호 인증했고 그 전화번호가 다른 사이트 글에 있으면 글 가져오기도 가능하게" · "어느 사이트든 같은 번호면" · "무조건 편리성"
//  - 서버 함수 extMine(functions-ext)이 문자 인증을 한 번호와 가져온 글의 번호를 서버 안에서 견준다. 화면에는 '내 번호가 적힌 글'의 제목 · 날짜 · 사이트 이름만 온다.
//    남의 번호 · 남의 글은 물어볼 방법이 없다(서버가 로그인한 계정의 인증 번호만 쓴다).
//  - [KoAus 글로 옮기기]: 글 내용을 받아 localStorage 'koaus-duplicate-<board>' 에 넣고 그 게시판의 글쓰기 창(?duplicate=1 — 재업로드와 같은 길)으로 간다.
//    등록하면 koaus-ext.js 의 importDone 이 서버에 알려 가져온 글을 내린다(같은 글이 두 번 보이지 않게). 등록하지 않으면 아무것도 바뀌지 않는다.
//  - [KoAus 에서 내리기]: 그 글만 내린다(다시 수집돼도 올라오지 않는다). 원래 사이트의 글은 건드리지 않는다.
//  - 찾은 글이 없으면 칸 자체가 나오지 않는다.
//  - 붙이는 곳: mypage.html 의 <script type="module" src="koaus-ext-mine.js?v=1212c"> 한 줄. 칸은 이 파일이 #mypageList 앞에 만든다.
// ═══════════════════════════════════════════════════════════════════
import './koaus-appcheck-init.js';
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-functions.js';

(function () {
  'use strict';
  if (window.koausExtMine) return;
  const firebaseConfig = {
    apiKey: 'AIzaSyCamqnt0bNUD9uz1N5BbCuQjSkWLSpPqlU',
    authDomain: 'koaus-f564c.firebaseapp.com',
    projectId: 'koaus-f564c',
    storageBucket: 'koaus-f564c.firebasestorage.app',
    messagingSenderId: '663988594088',
    appId: '1:663988594088:web:ef30c2fd557407b00b299d',
    measurementId: 'G-DERZ9MTKPL',
  };
  const BOARD_PAGE = { accom: 'accom.html', rent: 'rent.html', jobs: 'jobs.html' };
  const BOARD_KO = { accom: '쉐어', rent: '렌트', jobs: '구인' };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const user = () => (window.koausAuth && window.koausAuth.user) || null;
  const toast = m => { try { if (window.koausToast && window.koausToast.show) window.koausToast.show(m, 6000); else alert(m); } catch (_) {} };
  const onMine = () => { const a = document.querySelector('.mypage-tab.active'); return !!a && a.dataset.mtab === 'mine'; };
  // 날짜는 가져온 글 카드와 같은 기준(브리즈번 시각, 월/일)
  const dateOf = ms => { if (!ms) return ''; const d = new Date(ms + 36000000); const p2 = n => String(n).padStart(2, '0'); return p2(d.getUTCMonth() + 1) + '/' + p2(d.getUTCDate()); };

  let call = null, box = null, state = null, loading = false, loadedFor = '', busy = false;
  async function fn(data) {
    if (!call) call = httpsCallable(getFunctions(getApps().length ? getApp() : initializeApp(firebaseConfig), 'australia-southeast1'), 'extMine', { timeout: 60000 });
    return (await call(data)).data || {};
  }
  function injectCss() {
    if (document.getElementById('koausExtMineCss')) return;
    const st = document.createElement('style'); st.id = 'koausExtMineCss';
    st.textContent = `
      .kxm-box{border:1.5px solid var(--text-primary,#111);border-radius:16px;padding:14px 14px 10px;margin:0 0 14px;background:var(--bg-base,#fff);color:var(--text-primary,#111)}
      .kxm-box[hidden]{display:none}
      .kxm-head b{display:block;font-size:15px;font-weight:900;line-height:1.35}
      .kxm-head span{display:block;font-size:12px;color:var(--text-muted,#666);margin-top:2px;line-height:1.5}
      .kxm-row{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:10px 0;border-top:1px solid rgba(0,0,0,.08);margin-top:10px}
      .kxm-t{flex:1 1 220px;min-width:0}
      .kxm-src{display:block;font-size:11px;font-weight:700;color:var(--text-muted,#666)}
      .kxm-title{display:block;font-size:14px;font-weight:800;line-height:1.35;word-break:break-word}
      .kxm-btns{display:flex;gap:6px;flex-wrap:wrap}
      .kxm-btn{padding:9px 13px;border-radius:999px;border:1.5px solid var(--text-primary,#111);background:var(--text-primary,#111);color:var(--bg-base,#fff);font-size:13px;font-weight:800;cursor:pointer;white-space:nowrap}
      .kxm-btn.sec{background:transparent;color:var(--text-primary,#111)}
      .kxm-btn:disabled{opacity:.5;cursor:default}
      .kxm-foot{border-top:1px solid rgba(0,0,0,.08);margin-top:10px;padding-top:8px}
      .kxm-link{background:none;border:0;padding:4px 0;font-size:12px;color:var(--text-muted,#666);text-decoration:underline;cursor:pointer;text-align:left}
      .kxm-note{font-size:13px;line-height:1.6}`;
    document.head.appendChild(st);
  }
  function mount() {
    if (box) return box;
    const list = document.getElementById('mypageList');
    if (!list || !list.parentNode) return null;
    injectCss();
    box = document.createElement('div'); box.id = 'extMineBox'; box.className = 'kxm-box'; box.hidden = true;
    list.parentNode.insertBefore(box, list);
    box.addEventListener('click', onClick);
    return box;
  }
  const hasSomething = () => !!state && (state.items.length > 0 || (state.blocked && state.blockedBy === 'owner'));
  function show() { if (box) box.hidden = !(user() && onMine() && hasSomething()); }
  function render() {
    if (!box || !state) return;
    if (!state.items.length) {
      box.innerHTML = (state.blocked && state.blockedBy === 'owner')
        ? '<div class="kxm-note">회원님 번호로 올라오는 글은 KoAus 에 가져오지 않고 있습니다. <button type="button" class="kxm-link" data-kxm="unblock">다시 가져오게 하기</button></div>'
        : '';
      return;
    }
    box.innerHTML = `<div class="kxm-head"><b>다른 사이트에 올리신 글 ${state.items.length}개를 찾았습니다</b><span>회원님 번호가 적힌 글입니다. 이 목록은 회원님에게만 보입니다.</span></div>`
      + state.items.map(it => `
        <div class="kxm-row" data-id="${esc(it.id)}">
          <div class="kxm-t"><span class="kxm-src">${esc([it.sourceName || it.source, BOARD_KO[it.board] || '', dateOf(it.postedAt)].filter(Boolean).join(' · '))}</span><span class="kxm-title">${esc(it.title)}</span></div>
          <div class="kxm-btns">${BOARD_PAGE[it.board] ? '<button type="button" class="kxm-btn" data-kxm="move">KoAus 글로 옮기기</button>' : ''}<button type="button" class="kxm-btn sec" data-kxm="hide">KoAus 에서 내리기</button></div>
        </div>`).join('')
      + '<div class="kxm-foot"><button type="button" class="kxm-link" data-kxm="block">내 번호로 올라오는 글을 앞으로 KoAus 에 가져오지 않기</button></div>';
  }
  async function refresh(force) {
    const u = user();
    if (!u || !mount()) { if (box) box.hidden = true; return; }
    if (!onMine()) { show(); return; }
    if (loading) return;
    if (!force && state && loadedFor === u.uid) { show(); return; }
    loading = true;
    try {
      const r = await fn({ action: 'list' });
      state = { items: Array.isArray(r.items) ? r.items : [], blocked: !!r.blocked, blockedBy: String(r.blockedBy || '') };
      loadedFor = u.uid; render();
    } catch (e) { try { console.warn('[koaus-ext-mine] 목록 실패', e); } catch (_) {} state = null; }
    loading = false; show();
  }
  const errMsg = e => { const m = String((e && e.message) || ''); return (m && !/^internal$/i.test(m) && /[가-힣]/.test(m)) ? m : '잠시 뒤에 다시 해 주십시오.'; };
  async function onClick(e) {
    const b = e.target.closest('[data-kxm]'); if (!b || busy) return;
    const act = b.dataset.kxm; const row = b.closest('.kxm-row'); const id = row ? row.dataset.id : '';
    if (act === 'hide' && !confirm('이 글을 KoAus 에서 내립니다.\n원래 사이트의 글은 그대로 있습니다. 내린 글은 KoAus 에 다시 올라오지 않습니다.\n\n계속할까요?')) return;
    if (act === 'block' && !confirm('회원님 번호가 적힌 글을 KoAus 에서 모두 내리고, 앞으로도 가져오지 않습니다.\n원래 사이트의 글은 그대로 있습니다.\n\n계속할까요?')) return;
    busy = true; b.disabled = true;
    try {
      if (act === 'move') {
        const r = await fn({ action: 'get', id });
        const page = BOARD_PAGE[r.board];
        if (!page || !r.data) throw new Error('이 글은 옮길 게시판이 없습니다.');
        localStorage.setItem('koaus-duplicate-' + r.board, JSON.stringify(r.data));
        window.location.href = page + '?duplicate=1';
        return;   // 화면이 넘어간다
      }
      if (act === 'hide') { await fn({ action: 'hide', id }); toast('KoAus 에서 내렸습니다. 다시 올라오지 않습니다.'); }
      if (act === 'block') { await fn({ action: 'block' }); toast('모두 내렸습니다. 앞으로 회원님 번호의 글은 가져오지 않습니다.'); }
      if (act === 'unblock') { await fn({ action: 'unblock' }); toast('새로 올리시는 글부터 다시 가져옵니다.'); }
      busy = false; await refresh(true);
    } catch (err) { toast(errMsg(err)); }
    busy = false; try { b.disabled = false; } catch (_) {}
  }

  function start() {
    const tabs = document.getElementById('mypageTabs');
    if (tabs && !tabs._kxmBound) {
      tabs._kxmBound = true;
      // 탭이 바뀌면(누르든, 주소의 # 로 바뀌든) 다시 본다
      try { new MutationObserver(() => refresh(false)).observe(tabs, { attributes: true, subtree: true, attributeFilter: ['class', 'style'] }); } catch (_) {}
      tabs.addEventListener('click', () => setTimeout(() => refresh(false), 0));
    }
    refresh(false);
  }
  window.koausExtMine = { refresh: () => refresh(true) };
  window.addEventListener('koausAuthReady', start);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 600)); else setTimeout(start, 600);
})();
