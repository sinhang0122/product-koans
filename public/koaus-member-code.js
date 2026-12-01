// ════════════════════════════════════════════════════════════════════
//  KoAus · 회원 코드 — 닉네임 뒤에 붙는 고정 코드(#K7M2QX)   (2026-12-01a, 사용자 지시
//  "추천 코드로 사용할 수 있는 닉네임 뒤에 고정된 #은 만들어줘 일단 두고 나중에 이용하면 되니까")
//  · 계정 하나에 코드 하나. 한 번 정해지면 바뀌지 않는다(닉네임은 바꿀 수 있어도 코드는 그대로).
//  · 지금은 본인에게만 보인다(마이페이지의 닉네임 옆). 친구 추천에 쓰는 것은 나중 묶음이다.
//  · 저장: member_codes/{uid} = { code, createdAt }  +  member_code_index/{code} = { uid, createdAt }
//      색인(index)에 내 uid 로 올라가는 순간 그 코드가 '확정'된다 — 규칙이 그 뒤의 변경을 막는다(firestore.rules).
//      색인 문서의 id 가 코드라서 두 계정이 같은 코드를 가질 수 없다.
//  · 순서: 내 문서에 후보 코드를 적는다 → 색인을 만든다. 색인이 거부되면(= 이미 있는 코드)
//          그 색인이 내 것인지 읽어 보고(내 것이면 이미 확정된 코드), 아니면 다른 코드로 다시 한다.
//  · 글자: 숫자 2~9 + 자음 21자(0 · 1 과 모음 A E I O U 는 쓰지 않는다 — 헷갈리는 글자와 우연히 낱말이 되는 것을 피한다).
//  · 마이페이지에만 싣는다. 로그인하지 않았으면 아무것도 읽거나 쓰지 않는다.
// ════════════════════════════════════════════════════════════════════
import { app } from './koaus-appcheck-init.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js';

(function () {
  'use strict';
  if (window.koausMemberCode) return;

  const ALPHABET = '23456789BCDFGHJKLMNPQRSTVWXYZ';
  const RE = /^[2-9B-DF-HJ-NP-TV-Z]{6}$/;          // 규칙의 validMemberCode 와 같은 식
  const LS = uid => 'koaus-member-code:' + uid;
  const TRIES = 6;

  function randomCode() {
    const a = new Uint32Array(6);
    crypto.getRandomValues(a);
    return Array.from(a, n => ALPHABET[n % ALPHABET.length]).join('');
  }
  function cached(uid) {
    try { const c = localStorage.getItem(LS(uid)); return (c && RE.test(c)) ? c : null; } catch (_) { return null; }
  }
  function remember(uid, code) {
    try { localStorage.setItem(LS(uid), code); } catch (_) {}
    return code;
  }

  let db = null;
  const pending = new Map();   // uid → 진행 중인 약속(같은 화면에서 두 번 돌지 않게)

  // 내 코드를 돌려준다. 없으면 만든다. 실패하면 던진다(다음에 다시 시도 — 화면에는 코드를 보이지 않을 뿐이다).
  function ensure(user) {
    if (!user || !user.uid) return Promise.reject(new Error('member-code: 로그인 필요'));
    const uid = user.uid;
    const hit = cached(uid);
    if (hit) return Promise.resolve(hit);
    if (pending.has(uid)) return pending.get(uid);
    const p = (async () => {
      if (!db) db = getFirestore(app);
      const mine = doc(db, 'member_codes', uid);
      let cur = null;
      const snap = await getDoc(mine);
      if (snap.exists()) { const c = String((snap.data() || {}).code || ''); if (RE.test(c)) cur = c; }
      for (let i = 0; i < TRIES; i++) {
        const code = cur || randomCode();
        if (code !== cur) {           // 내 문서에 후보를 적는다(처음이면 만들기, 아직 확정 전이면 바꾸기)
          await setDoc(mine, { code, createdAt: serverTimestamp() });
          cur = code;
        }
        const idx = doc(db, 'member_code_index', code);
        try {
          await setDoc(idx, { uid, createdAt: serverTimestamp() });
          return remember(uid, code);                       // 확정
        } catch (e) {
          if (!e || e.code !== 'permission-denied') throw e;   // 네트워크 등 — 다음에 다시
          // 이미 있는 코드다. 전에 내가 확정해 둔 것인지 본다(남의 것이면 읽기가 거부된다)
          let own = false;
          try { const s = await getDoc(idx); own = s.exists() && (s.data() || {}).uid === uid; } catch (_) {}
          if (own) return remember(uid, code);
          cur = null;                                        // 남의 코드 → 다른 것으로
        }
      }
      throw new Error('member-code: 코드를 정하지 못했습니다');
    })();
    pending.set(uid, p);
    p.then(() => pending.delete(uid), () => pending.delete(uid));
    return p;
  }

  // ── 마이페이지: 닉네임 옆에 "#코드" ──
  const TIP = '내 고유 코드입니다. 다른 회원에게는 보이지 않습니다.';
  function paint(code) {
    const el = document.getElementById('mpCode');
    if (!el) return;
    if (!code) { el.hidden = true; el.textContent = ''; return; }
    el.textContent = '#' + code;
    el.title = TIP;
    el.setAttribute('aria-label', '내 고유 코드 ' + code.split('').join(' '));
    el.hidden = false;
    if (!el.dataset.bound) {
      el.dataset.bound = '1';
      el.addEventListener('click', () => { try { window.koausToast && window.koausToast.show(TIP, 3000, 'info'); } catch (_) {} });
    }
  }

  window.koausMemberCode = { ensure, RE, cached };

  let auth = null;
  try { auth = getAuth(app); } catch (e) { console.warn('[member-code] auth 초기화 실패', e && e.message); }
  if (auth) onAuthStateChanged(auth, user => {
    if (!user) { paint(null); return; }
    if (!document.getElementById('mpCode')) return;        // 코드를 보여 줄 자리가 없는 화면에서는 만들지 않는다
    ensure(user).then(code => { if (auth.currentUser && auth.currentUser.uid === user.uid) paint(code); },
                      e => { paint(null); console.warn('[member-code] 코드를 만들지 못함', e && (e.code || e.message)); });
  });
})();
