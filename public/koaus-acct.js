// ════════════════════════════════════════════════════════════════════
//  KoAus · 계정 삭제 유예(30일)   (2026-12-03a)
//  사용자 결정(12-01): "계정 삭제는 30일이나 7일 이내로 다시 로그인하면 안되는 거로 하자"
//                      → "탈퇴 누른 뒤 다시 로그인하면 탈퇴 자동 취소되는 거지"   · 기간은 30일(DAYS)
//
//  전에는 [계정 삭제]를 누르면 그 자리에서 로그인 계정까지 지웠다. 이제는 세 단계다.
//   ① 신청(request)   — 보안 화면의 [계정 삭제]. 로그인 계정은 지우지 않는다.
//        · users/{uid} 에 표시: deletionStatus 'scheduled' · deletionRequestedAt(서버 시각) · deletionDays · deletionHidden(숨긴 것의 목록)
//        · 올린 글은 숨긴다(status 'hidden' · isHidden · hiddenAt — 마이페이지의 '일시 숨김'과 같은 요청), 공개 프로필은 끈다(visible false).
//          지우지 않는다 — 취소하면 그대로 되돌려야 한다. 정확한 주소 문서 · 비공개 프로필 · 닉네임/이메일 색인도 그대로 둔다.
//        · 그 뒤 보안 화면이 로그아웃시킨다.
//   ② 취소(cancel)    — 신청한 뒤에 '다시 로그인'하면 자동으로. 숨긴 글 · 프로필을 되돌리고 표시를 지운다.
//        · '다시 로그인'은 토큰의 로그인 시각(auth_time)이 신청 시각보다 뒤인 것으로 안다(둘 다 서버가 적은 시각이라 기기 시계와 무관하다).
//        · 신청하기 전부터 로그인돼 있던 다른 기기는 취소가 아니다 — 로그아웃시키고 안내한다(거기서 다시 로그인하면 취소).
//   ③ 마무리(finalize) — 신청한 지 30일이 지난 뒤에 로그인하면 그 자리에서. 11-29a 의 탈퇴 정리 그대로다:
//        프로필 다섯 문서 삭제 → 올린 글 내리기(정확한 주소 문서 삭제 + status 'deleted') → 색인 삭제 + users 표시('closed') → 로그인 계정 삭제.
//        ⚠️ 30일이 지나도 다시 로그인하지 않는 계정은 여기서 지워지지 않는다 — 서버 함수(Admin SDK)가 있어야 한다(다음 묶음).
//
//  users.deletionStatus 의 값
//    'scheduled' 신청함(유예 중)  →  취소하면 칸을 지운다 / 30일 뒤 로그인하면 'closed'
//    'closed'    마무리함(로그인 계정을 지우기 직전에 적는다). 이 표시인데 로그인돼 있으면 계정 삭제만 실패한 것 — 다시 시도한다.
//    'pending'   12-03a 이전의 탈퇴(그 자리에서 지우던 때) — 여기서는 건드리지 않는다.
//
//  규칙(firestore.rules)은 바꾸지 않았다 — 본인이 자기 글을 숨기고 되돌리는 것, 프로필 visible, users 문서의 새 칸은 지금 규칙으로 된다
//  (rules-test.js ⑮ 가 감시한다). 그래서 '유예 중인 계정은 글을 못 쓴다' 같은 서버 쪽 강제는 없다 — 화면이 로그아웃시킬 뿐이다.
//
//  싣는 곳: 로그인 창이 있는 모든 화면(koaus-phone-auth.js 바로 다음) + 보안 화면.
//  비용: 로그인한 사용자만, 로그인 한 번에 users 문서 1회 읽기(같은 로그인은 하루에 한 번 다시 본다). 방문자는 아무것도 읽지 않는다.
// ════════════════════════════════════════════════════════════════════
import { app } from './koaus-appcheck-init.js';
import { getAuth, onAuthStateChanged, signOut, deleteUser } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-auth.js';
import {
  getFirestore, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, limit, startAfter,
  runTransaction, serverTimestamp, deleteField,
} from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js';

(function () {
  'use strict';
  if (window.koausAcct) return;

  const DAYS = 30;                      // 유예 기간(일). 개인정보처리방침 9조 · 계정 삭제 안내 · 보안 화면의 숫자와 같아야 한다
  const DAY_MS = 86400000;
  const RECHECK_MS = 24 * 3600 * 1000;  // 같은 로그인이라도 하루에 한 번은 다시 본다(다른 기기에서 신청했을 수 있다)
  const FRESH_MS = 4 * 60 * 1000;       // 계정 삭제(deleteUser)는 방금 로그인한 계정만 된다 — 11-29a 와 같은 4분 기준
  const LS = uid => 'koaus-acct-chk:' + uid;
  const PROFILE_HIDE_COLS = ['seeker_profiles', 'job_profiles'];                                             // visible 칸이 있는 공개 프로필
  const PROFILE_DEL_COLS  = ['seeker_profiles', 'seeker_private', 'job_profiles', 'job_private', 'profiles'];
  const POST_COLS         = ['accom_posts', 'rent_posts', 'jobs_posts', 'auto_posts', 'daily_posts', 'services'];
  const AUTHOR_FIELDS     = ['uid', 'authorId', 'authorUid'];
  const LIVE              = ['approved', 'completed', 'closed'];   // 숨길 대상 — 다른 회원에게 보일 수 있는 상태. 되돌릴 때도 이 셋으로만 되돌린다
  // 구인 글은 status 칸 없이 만들어진다(목록이 isHidden 으로 거른다) — status 가 없는 글도 '보이는 글'이다. 되돌릴 때는 '일시 숨김'을 푸는 것과 같이 'approved' 가 된다.
  const isLive = d => (d.status == null || d.status === '' || LIVE.includes(d.status)) && d.isHidden !== true;

  let auth = null, db = null;
  try { auth = getAuth(app); } catch (e) { console.warn('[acct] auth 준비 실패', e && e.message); }
  const fsdb = () => db || (db = getFirestore(app));

  const toMs = v => (v == null) ? NaN
    : (typeof v === 'number') ? v
    : (typeof v.toMillis === 'function') ? v.toMillis()
    : (typeof v.seconds === 'number') ? v.seconds * 1000
    : Date.parse(v);
  const daysOf = d => (Number.isInteger(d && d.deletionDays) && d.deletionDays >= 1 && d.deletionDays <= 365) ? d.deletionDays : DAYS;
  const dateKo = ms => { const t = new Date(ms); return t.getFullYear() + '년 ' + (t.getMonth() + 1) + '월 ' + t.getDate() + '일'; };

  // ── 안내 문구(한 곳에 모아 둔다 — 고칠 때는 여기와 보안 화면 · 개인정보처리방침 · 계정 삭제 안내를 같이 본다) ──
  const TEXT = {
    requested: dueMs => '계정 삭제를 신청했습니다.\n' + DAYS + '일 뒤(' + dateKo(dueMs) + ')에 계정이 삭제됩니다.\n그 전에 다시 로그인하면 신청이 취소됩니다.\n\n'
      + 'Your account is scheduled for deletion in ' + DAYS + ' days. Sign in again before then to cancel.',
    cancelled: '계정 삭제 신청이 취소되었습니다.\n숨겨 두었던 글과 프로필이 다시 보입니다.\n\n'
      + 'Your account deletion request has been cancelled. Your posts and profiles are visible again.',
    cancelledPartly: '계정 삭제 신청이 취소되었습니다.\n다만 일부 글이나 프로필은 다시 보이게 하지 못했습니다. 마이페이지에서 확인해 주세요.\n\n'
      + 'Your account deletion request has been cancelled, but some posts or profiles could not be restored. Please check My Page.',
    signedOut: '계정 삭제를 신청한 계정이어서 로그아웃했습니다.\n삭제 예정일 전에 다시 로그인하면 신청이 취소됩니다.\n\n'
      + 'This account is scheduled for deletion, so you have been signed out. Sign in again before the deletion date to cancel.',
    deleted: '삭제를 신청한 지 ' + DAYS + '일이 지나 계정이 삭제되었습니다.\n\n'
      + 'Your account has been deleted because ' + DAYS + ' days have passed since your deletion request.',
    loginAgain: '삭제 예정일이 지난 계정입니다.\n다시 로그인하면 계정 삭제가 마무리됩니다.\n\n'
      + 'The deletion date for this account has passed. Sign in again to complete the deletion.',
    deleteFailed: '계정 삭제를 마치지 못했습니다. 잠시 후 다시 로그인해 주세요.\n\n'
      + 'We could not complete the account deletion. Please sign in again later.',
  };
  const say = m => { try { window.alert(m); } catch (_) {} };

  function remember(uid, authTime) {
    try { if (isFinite(authTime)) localStorage.setItem(LS(uid), authTime + ':' + Date.now()); } catch (_) {}
  }
  function forget(uid) { try { localStorage.removeItem(LS(uid)); } catch (_) {} }
  function checkedRecently(uid, authTime) {
    try {
      const m = /^(\d+):(\d+)$/.exec(localStorage.getItem(LS(uid)) || '');
      if (!m || !isFinite(authTime) || Number(m[1]) !== authTime) return false;
      const age = Date.now() - Number(m[2]);
      return age >= 0 && age < RECHECK_MS;
    } catch (_) { return false; }
  }
  // 로그아웃 때와 같은 정리(security.html 의 예전 Step 3 그대로)
  function wipeLocal() {
    ['koaus-admin', 'isAdmin', 'isAdminLoggedIn'].forEach(k => { try { sessionStorage.removeItem(k); } catch (_) {} });
    ['koaus-nickname', 'koaus-nickname-changed-at', 'koaus-photo-url'].forEach(k => { try { localStorage.removeItem(k); } catch (_) {} });
    try { Object.keys(localStorage).filter(k => k.startsWith('koaus-duplicate-')).forEach(k => localStorage.removeItem(k)); } catch (_) {}
  }
  const goHome = () => { try { location.replace('index.html'); } catch (_) { location.href = 'index.html'; } };

  // 실패한 것은 deletion_errors 에 남긴다(주소는 적지 않는다) — 운영자가 Firebase 콘솔에서 보고 정리한다
  async function logFail(uid, board, docId, failed, e, tag) {
    try {
      await addDoc(collection(fsdb(), 'deletion_errors'), {
        board: String(board).slice(0, 30), docId: String(docId).slice(0, 100), uid: String(uid), failed,
        errorMsg: ((tag || 'account-delete') + ': ' + ((e && (e.code || e.message)) || 'unknown')).slice(0, 500),
        createdAt: serverTimestamp(),
      });
    } catch (_) {}
  }

  // 내가 올린 글 전부 — 마이페이지 '내가 쓴 글'과 같은 조회(작성자 칸 세 가지, 한 번에 20건 = 규칙 limitedList) + 일상 게시판
  async function listMyPosts(uid) {
    const out = [], seen = new Set();
    await Promise.all(POST_COLS.map(async col => {
      for (const f of AUTHOR_FIELDS) {
        let last = null;
        for (let page = 0; page < 10; page++) {             // 20건 × 10쪽 = 칸마다 200건까지
          let snap;
          try {
            snap = await getDocs(last ? query(collection(fsdb(), col), where(f, '==', uid), startAfter(last), limit(20))
                                      : query(collection(fsdb(), col), where(f, '==', uid), limit(20)));
          } catch (e) { break; }                            // 이 게시판 · 이 칸은 읽을 수 없음 — 다음으로
          const docs = (snap && snap.docs) || [];
          if (!docs.length) break;
          for (const d of docs) {
            const key = col + '/' + d.id;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({ col, id: d.id, data: d.data() || {} });
          }
          if (docs.length < 20) break;
          last = docs[docs.length - 1];
        }
      }
    }));
    return out;
  }

  // ── ① 신청 ──
  //   순서: 숨길 것을 모은다 → users 에 표시(숨길 목록과 함께) → 숨긴다. 표시가 실패하면 아무것도 바꾸지 않고 던진다.
  //   표시를 먼저 하는 까닭: 숨기는 도중에 창이 닫혀도 '무엇을 되돌려야 하는지'가 남는다(되돌릴 때는 지금 숨겨져 있는 것만 되돌린다).
  async function request(user) {
    if (!user || !user.uid) throw new Error('로그인이 필요합니다');
    const uid = user.uid;
    window.__koausAcctBusy = true;
    try {
      const posts = (await listMyPosts(uid)).filter(p => isLive(p.data));
      const profs = [];
      await Promise.all(PROFILE_HIDE_COLS.map(async col => {
        try { const s = await getDoc(doc(fsdb(), col, uid)); if (s.exists() && (s.data() || {}).visible === true) profs.push(col); } catch (_) {}
      }));
      profs.sort();
      const marker = {
        deletionStatus: 'scheduled',
        deletionRequestedAt: serverTimestamp(),
        deletionDays: DAYS,
        deletionHidden: { posts: posts.map(p => ({ c: p.col, i: p.id, s: p.data.status || '' })), profiles: profs },
      };
      const ref = doc(fsdb(), 'users', uid);
      const snap = await getDoc(ref);
      // 구글 로그인처럼 users 문서가 없던 계정은 표시 문서를 만든다(update 는 '문서 없음'으로 실패한다)
      if (snap.exists()) await updateDoc(ref, marker);
      else await setDoc(ref, Object.assign({ email: String(user.email || '').toLowerCase(), createdAt: Date.now() }, marker));

      const res = { dueMs: Date.now() + DAYS * DAY_MS, posts: 0, profiles: 0, failed: 0 };
      await Promise.all(posts.map(async p => {
        try { await updateDoc(doc(fsdb(), p.col, p.id), { status: 'hidden', isHidden: true, hiddenAt: serverTimestamp() }); res.posts++; }
        catch (e) { res.failed++; console.warn('[acct] 글 숨기기 실패', p.col, p.id, e && e.code); await logFail(uid, p.col, p.id, ['hide'], e, 'account-delete-request'); }
      }).concat(profs.map(async col => {
        try { await updateDoc(doc(fsdb(), col, uid), { visible: false, lastActiveAt: serverTimestamp(), updatedAt: serverTimestamp() }); res.profiles++; }
        catch (e) { res.failed++; console.warn('[acct] 프로필 끄기 실패', col, e && e.code); await logFail(uid, col, uid, ['profile-hide'], e, 'account-delete-request'); }
      })));
      forget(uid);          // 이 브라우저의 '확인함' 기록을 지운다 — 로그아웃이 실패해도 다음 화면에서 다시 본다
      return res;           // 로그아웃 · 안내 · 이동은 부르는 쪽(보안 화면)이 한다. __koausAcctBusy 는 켜 둔다(곧 화면을 떠난다)
    } catch (e) {
      window.__koausAcctBusy = false;
      throw e;
    }
  }

  // ── ② 취소 ── 숨긴 것을 되돌린 뒤에 표시를 지운다(도중에 끊기면 다음 화면에서 처음부터 다시 한다 — 되돌리기는 여러 번 해도 같다)
  async function cancel(user, data) {
    const uid = user.uid, h = (data && data.deletionHidden) || {};
    const res = { posts: 0, profiles: 0, failed: 0 };
    await Promise.all((Array.isArray(h.posts) ? h.posts : []).map(async p => {
      if (!p || !POST_COLS.includes(p.c) || !p.i) return;
      const prev = LIVE.includes(p.s) ? p.s : 'approved';
      const ref = doc(fsdb(), p.c, String(p.i));
      try {
        let cur = null, readable = true;
        try { const s = await getDoc(ref); cur = s.exists() ? (s.data() || {}) : false; }
        catch (_) { readable = false; }                    // 업체 글(services)은 숨긴 글을 글 주인도 읽지 못한다 — 읽지 않고 되돌린다
        if (cur === false) return;                          // 그 사이에 없어진 글
        if (readable && !(cur.status === 'hidden' && cur.isHidden === true && cur.hiddenBy !== 'admin')) return;   // 그 사이에 바뀐 글 · 운영자가 가린 글은 건드리지 않는다
        await updateDoc(ref, { status: prev, isHidden: false, hiddenAt: null });
        res.posts++;
      } catch (e) {
        if (e && e.code === 'not-found') return;
        res.failed++; console.warn('[acct] 글 되돌리기 실패', p.c, p.i, e && e.code);
      }
    }).concat((Array.isArray(h.profiles) ? h.profiles : []).map(async col => {
      if (!PROFILE_HIDE_COLS.includes(col)) return;
      try { await updateDoc(doc(fsdb(), col, uid), { visible: true, lastActiveAt: serverTimestamp(), updatedAt: serverTimestamp() }); res.profiles++; }
      catch (e) {
        if (e && e.code === 'not-found') return;
        res.failed++; console.warn('[acct] 프로필 되돌리기 실패', col, e && e.code);
      }
    })));
    await updateDoc(doc(fsdb(), 'users', uid), {
      deletionStatus: deleteField(), deletionRequestedAt: deleteField(), deletionDays: deleteField(), deletionHidden: deleteField(),
      deletionCancelledAt: serverTimestamp(),
    });
    return res;
  }

  // ── ③ 마무리 ── 11-29a 의 탈퇴 정리(security.html 에 있던 것)를 그대로 옮겼다
  async function takeDownPost(uid, col, id, res) {
    const failed = []; let err = null;
    try {
      const loc = doc(fsdb(), col, id, 'private_data', 'location');
      let has = false;
      try { has = (await getDoc(loc)).exists(); } catch (_) {}   // 주소 문서가 없거나 그 게시판에 규칙이 없으면 읽기가 거부된다 = 지울 것이 없다
      if (has) await deleteDoc(loc);
    } catch (e) { failed.push('private_data'); err = e; }
    try { await updateDoc(doc(fsdb(), col, id), { status: 'deleted', deletedAt: serverTimestamp() }); res.posts++; }
    catch (e) { failed.push('parent'); err = err || e; }
    if (failed.length) {
      res.failed++;
      console.warn('[acct] 글 내리기 실패', col, id, failed, err && err.code);
      await logFail(uid, col, id, failed, err);
    }
  }
  async function cleanup(uid) {
    const res = { profiles: 0, posts: 0, failed: 0 };
    await Promise.all(PROFILE_DEL_COLS.map(async col => {
      try { await deleteDoc(doc(fsdb(), col, uid)); res.profiles++; }
      catch (e) {
        res.failed++;
        console.warn('[acct] 프로필 삭제 실패', col, e && e.code);
        await logFail(uid, col, uid, ['profile'], e);
      }
    }));
    const posts = await listMyPosts(uid);
    await Promise.all(posts.map(p => (p.data.status === 'deleted') ? null : takeDownPost(uid, p.col, p.id, res)));
    return res;
  }
  // 색인 삭제 + users 표시. 로그인 계정을 지우기 직전에 한다.
  async function markClosed(user) {
    const uid = user.uid;
    await runTransaction(fsdb(), async tx => {
      const userRef  = doc(fsdb(), 'users', uid);
      const userSnap = await tx.get(userRef);
      const userData = userSnap.exists() ? userSnap.data() : {};
      const lowNick  = String(userData.nickname || '').toLowerCase();
      const lowEmail = String(userData.email || user.email || '').toLowerCase();
      // 색인 문서 — 실제로 있고 내 것일 때만 지운다(없는 문서의 삭제는 규칙 평가가 실패해 트랜잭션 전체가 거부된다)
      let delNick = false, delEmail = false;
      if (lowNick)  { const s = await tx.get(doc(fsdb(), 'nicknames', lowNick)); delNick  = s.exists() && s.data().uid === uid; }
      if (lowEmail) { const s = await tx.get(doc(fsdb(), 'emails', lowEmail));   delEmail = s.exists() && s.data().uid === uid; }
      // users 문서는 지우지 않는다 — 6개월 보관(개인정보처리방침 9조 1번)
      const marker = { deletedAt: Date.now(), deletionStatus: 'closed' };
      if (userSnap.exists()) tx.update(userRef, Object.assign({ deletionHidden: deleteField(), deletionDays: deleteField() }, marker));
      else tx.set(userRef, Object.assign({ email: lowEmail, createdAt: Date.now() }, marker));
      if (delNick)  tx.delete(doc(fsdb(), 'nicknames', lowNick));
      if (delEmail) tx.delete(doc(fsdb(), 'emails', lowEmail));
    });
  }
  async function finalize(user) {
    try { await cleanup(user.uid); } catch (e) { console.warn('[acct] 삭제 전 정리 실패', e && e.code); }   // 하나가 실패해도 계속한다
    await markClosed(user);
    await deleteUser(user);
    forget(user.uid);
    wipeLocal();
  }

  // ── 로그인할 때마다 한 번 확인 ──
  const inflight = new Map();
  function check(user, opts) {
    if (!user || !user.uid) return Promise.resolve(null);
    if (inflight.has(user.uid)) return inflight.get(user.uid);
    const p = run(user, opts || {}).catch(e => { console.warn('[acct] 확인 실패', e && (e.code || e.message)); return null; })
      .then(v => { inflight.delete(user.uid); return v; });
    inflight.set(user.uid, p);
    return p;
  }
  async function kick(user, message) {
    forget(user.uid);
    try { await signOut(auth); } catch (_) {}
    wipeLocal();
    // 한 번 더: 로그인 직후에 다른 스크립트(app.js 의 닉네임 맞추기)가 읽고 있던 것이 로그아웃 뒤에 도착해 닉네임 캐시를 다시 적을 수 있다
    setTimeout(wipeLocal, 2000);
    say(message);
  }
  async function run(user, opts) {
    if (window.__koausAcctBusy) return null;            // 보안 화면에서 신청이 진행 중
    const uid = user.uid;
    let authTime = NaN, issued = NaN;
    try { const tr = await user.getIdTokenResult(); authTime = Date.parse(tr.authTime); issued = Date.parse(tr.issuedAtTime); } catch (_) {}
    if (!isFinite(authTime)) return null;               // 토큰을 읽지 못하면 판단하지 않는다(다음 화면에서 다시)
    if (!opts.force && checkedRecently(uid, authTime)) return null;

    const snap = await getDoc(doc(fsdb(), 'users', uid));
    const d = snap.exists() ? (snap.data() || {}) : {};
    const st = d.deletionStatus;
    if (st !== 'scheduled' && st !== 'closed') { remember(uid, authTime); return null; }

    // '지금'과 '방금 로그인했는지'는 새로 받은 토큰의 발급 시각으로 잰다(서버 시각 — 기기 시계와 무관). 못 받으면 가진 값으로.
    let now = isFinite(issued) ? issued : Date.now();
    try { const t = Date.parse((await user.getIdTokenResult(true)).issuedAtTime); if (isFinite(t)) now = t; } catch (_) {}
    const fresh = (now - authTime) <= FRESH_MS;

    if (st === 'closed') {                              // 마무리하다가 로그인 계정 삭제만 실패했던 계정
      if (!fresh) { await kick(user, TEXT.loginAgain); return 'signed-out'; }
      try { await deleteUser(user); forget(uid); wipeLocal(); say(TEXT.deleted); goHome(); return 'deleted'; }
      catch (e) { console.warn('[acct] 계정 삭제 실패', e && e.code); await kick(user, TEXT.deleteFailed); return 'failed'; }
    }

    const req = toMs(d.deletionRequestedAt);
    // 신청하기 전부터 로그인돼 있던 기기(다른 기기 · 다른 브라우저)는 '다시 로그인'이 아니다
    if (isFinite(req) && !(authTime > req)) { await kick(user, TEXT.signedOut); return 'signed-out'; }

    if (isFinite(req) && now >= req + daysOf(d) * DAY_MS) {       // 30일이 지났다 → 삭제를 마친다
      if (!fresh) { await kick(user, TEXT.loginAgain); return 'signed-out'; }
      window.__koausAcctBusy = true;
      try { await finalize(user); say(TEXT.deleted); goHome(); return 'deleted'; }
      catch (e) {
        window.__koausAcctBusy = false;
        console.warn('[acct] 삭제 마무리 실패', e && e.code);
        await kick(user, TEXT.deleteFailed);
        return 'failed';
      }
    }

    // 30일 안에 다시 로그인했다 → 신청 취소
    const res = await cancel(user, d);
    remember(uid, authTime);
    say(res.failed ? TEXT.cancelledPartly : TEXT.cancelled);
    return 'cancelled';
  }

  window.koausAcct = { DAYS, request, check, wipeLocal, text: TEXT };

  if (auth) {
    try { onAuthStateChanged(auth, user => { if (user) check(user); }); }
    catch (e) { console.warn('[acct] 로그인 상태 구독 실패', e && e.message); }
  }
})();
