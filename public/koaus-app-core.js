// ════════════════════════════════════════════════════════════════════
//  KoAus · 앱(안드로이드) 전용 — 12-16a
//  koaus-app.js 가 앱(사용자 에이전트 'KoAusApp/')일 때만 불러온다. 웹 방문자에게는 내려가지 않는다.
//  앱의 플러그인은 window.Capacitor.Plugins 로 들어온다(Capacitor 가 koaus.com.au 화면에만 넣는다).
//   ① 뒤로 가기 — 열린 창(메뉴 · 상세 · 필터 · 로그인 창 …)이 있으면 Escape 로 닫고, 없으면 이전 화면, 첫 화면이면 앱을 뒤로 보낸다.
//   ② 위 · 아래 막대 색 — 사이트의 밝은/어두운 모드(<html data-theme>)를 따라간다.
//   ③ 구글 로그인 — 구글은 앱 속 웹 화면에서의 로그인을 막는다. 앱 전용 로그인(FirebaseAuthentication 플러그인)이 준비됐으면
//      그것으로 받은 증명으로 사이트의 로그인(signInWithCredential)을 하고, 준비 전이면 단추를 숨긴다(koaus-app.js 가 먼저 숨겨 둔다).
//      준비 = 앱에 google-services.json 이 들어 있다(KoAusNative.info().firebase) + 그 플러그인이 실렸다.
//   ④ 푸시 — Firebase 가 켜진 앱에서만 기기 토큰을 받아 서버(ext 함수 pushToken)에 '이 기기 = 이 회원'으로 적는다.
//      로그아웃하면 지운다. 알림을 누르면 그 화면으로 간다. 앱을 보고 있을 때 온 알림은 위쪽에 작은 띠로(같은 대화를 보고 있으면 띄우지 않는다).
//      ⚠️ 알림 허용 창은 띄우지 않는다(사용자 12-15 "허용 문구 띄우는 작업 제외"). 안드로이드 13 이상은 휴대폰 설정에서 KoAus 알림을 켜야 보인다.
//         허용 창은 koausApp.askPush() — 부르는 단추는 다음 묶음.
//   ⑤ 원문 이동 화면(out.html)에서 다른 앱(브라우저)으로 넘어갔다가 돌아오면 목록으로 되돌린다.
//  위치 · 카메라 허용을 묻는 기능도 없다(앱에 그 권한을 적지 않았다 — 사진은 휴대폰의 사진 고르기 창으로 올린다).
// ════════════════════════════════════════════════════════════════════
import { app } from './koaus-appcheck-init.js';
import { getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithCredential } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-auth.js';

const C = window.Capacitor;
const P = (C && C.Plugins) || {};
const NATIVE = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform());
const PUSH_FN = 'https://australia-southeast1-koaus-f564c.cloudfunctions.net/pushToken';
const LS_SYNC = 'koaus-push-sync';             // { uid, tok, at } — 서버에 적은 기기 토큰(같으면 사흘에 한 번만 다시 적는다)
const RESYNC_MS = 3 * 86400000;
const api = window.koausApp = Object.assign(window.koausApp || {}, { native: NATIVE, info: null });

let info = { firebase: false, notifications: false, version: '', sdk: 0 };
let auth = null;
try { auth = getAuth(app); } catch (e) { auth = null; }

// 우리 사이트 안의 주소만(알림 · 띠에서 받은 주소). '/jobs.html?id=…' 꼴. 다른 사이트 · 스킴 · '//' 는 버린다.
export function safePath(u) {
  if (typeof u !== 'string' || u.length > 300) return '';
  return /^\/(?!\/)[A-Za-z0-9._~\-\/]*(\?[A-Za-z0-9._~\-=&%+]*)?$/.test(u) ? u : '';
}

// ── ② 위 · 아래 막대 색 ──
let lastDark = null;
function syncBars() {
  if (!P.KoAusNative || typeof P.KoAusNative.setBars !== 'function') return;
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  if (dark === lastDark) return;
  lastDark = dark;
  Promise.resolve(P.KoAusNative.setBars({ dark })).catch(() => {});
}

// ── ① 뒤로 가기 ──
// 화면을 덮은 층: 다섯 점에서 맨 위 요소의 '가장 바깥 fixed 조상'. 없으면 '-'. 그 층의 class · style · 보임 상태까지 적는다 —
// 닫는 손이 class 만 바꾸고 사라지는 동안(애니메이션)에도 바뀐 것을 안다.
function layerSig() {
  const w = window.innerWidth, h = window.innerHeight;
  const pts = [[w / 2, h / 2], [w / 2, h * 0.3], [w / 2, h * 0.72], [w * 0.12, h / 2], [w * 0.88, h / 2]];
  const out = [location.href];
  for (const [x, y] of pts) {
    let top = null;
    for (let e = document.elementFromPoint(x, y); e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      if (getComputedStyle(e).position === 'fixed') top = e;
    }
    if (!top) { out.push('-'); continue; }
    const cs = getComputedStyle(top);
    out.push([top.id || top.tagName, typeof top.className === 'string' ? top.className : '', top.getAttribute('style') || '', cs.visibility, cs.opacity, cs.display].join(':'));
  }
  return out.join('|');
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
let backBusy = false;
async function onBack(ev) {
  if (backBusy) return;
  backBusy = true;
  try {
    const before = layerSig();
    const covered = before.split('|').slice(1).some(x => x !== '-');
    if (covered) {
      const t0 = performance.now();
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
      if (performance.now() - t0 > 80) return;            // 확인 창이 떴다 갔다(사람이 답했다) — 더 하지 않는다
      await sleep(60);
      if (layerSig() !== before) return;
      await sleep(140);                                     // 닫는 손이 history.back() 을 부른 경우 — popstate 를 기다린다
      if (layerSig() !== before) return;
    }
    if (ev && ev.canGoBack) { history.back(); return; }
    if (P.App && typeof P.App.minimizeApp === 'function') P.App.minimizeApp();
  } finally {
    setTimeout(() => { backBusy = false; }, 250);
  }
}

// ── ③ 구글 로그인 ──
let gBusy = false;
async function onGoogleClick(e) {
  const btn = e.target && e.target.closest ? e.target.closest('#authGoogle') : null;
  if (!btn) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  if (gBusy || !auth) return;
  gBusy = true;
  const err = document.getElementById('authLoginError');
  if (err) err.textContent = '';
  try {
    const r = await P.FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
    const cred = (r && r.credential) || {};
    if (!cred.idToken) throw Object.assign(new Error('no idToken'), { code: 'no-token' });
    await signInWithCredential(auth, GoogleAuthProvider.credential(cred.idToken, cred.accessToken || null));
    const close = document.getElementById('authClose');
    if (close) close.click();
  } catch (x) {
    const why = String((x && (x.code || x.message)) || '');
    if (/cancel/i.test(why)) return;                        // 사용자가 구글 창을 닫았다
    if (err) err.textContent = '구글 로그인에 실패했습니다. 잠시 뒤 다시 해 주세요.';
  } finally {
    gBusy = false;
  }
}
function setupGoogle() {
  const ready = !!(info.firebase && P.FirebaseAuthentication && typeof P.FirebaseAuthentication.signInWithGoogle === 'function');
  document.documentElement.classList.toggle('koaus-app-nogoogle', !ready);
  const b = document.getElementById('authGoogle');
  const div = b && b.previousElementSibling && b.previousElementSibling.classList.contains('auth-divider') ? b.previousElementSibling : null;
  if (div) div.style.display = ready ? '' : 'none';         // '또는' 줄도 같이
  if (ready) document.addEventListener('click', onGoogleClick, true);
}

// ── ④ 푸시 ──
let pushTok = '';
let user;                                                    // undefined = 아직 모름, null = 로그인 안 함
function readSync() { try { return JSON.parse(localStorage.getItem(LS_SYNC) || 'null'); } catch (e) { return null; } }
async function callPush(data, idToken) {
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = 'Bearer ' + idToken;
    const r = await fetch(PUSH_FN, { method: 'POST', headers, body: JSON.stringify({ data }) });
    const j = await r.json().catch(() => null);
    return !!(r.ok && j && j.result && j.result.ok === true);
  } catch (e) { return false; }
}
let syncing = false;
async function syncToken() {
  if (user === undefined || syncing) return;
  syncing = true;
  try {
    const s = readSync();
    if (user && pushTok) {
      if (s && s.uid === user.uid && s.tok === pushTok && Date.now() - (Number(s.at) || 0) < RESYNC_MS) return;
      const id = await user.getIdToken();
      const ok = await callPush({ op: 'set', token: pushTok, ver: String(info.version || ''), sdk: Number(info.sdk) || 0 }, id);
      if (ok) localStorage.setItem(LS_SYNC, JSON.stringify({ uid: user.uid, tok: pushTok, at: Date.now() }));
    } else if (!user && s && s.tok) {
      if (await callPush({ op: 'clear', token: s.tok })) localStorage.removeItem(LS_SYNC);
    }
  } catch (e) { /* 다음 화면에서 다시 */ } finally {
    syncing = false;
  }
}
function onChatPage(chatId) {
  return /\/chat\.html$/.test(location.pathname) && new URLSearchParams(location.search).get('id') === chatId;
}
function showBanner(title, body, path) {
  const old = document.getElementById('koausPushBar');
  if (old) old.remove();
  const bar = document.createElement('div');
  bar.id = 'koausPushBar';
  bar.setAttribute('role', 'status');
  bar.style.cssText = 'position:fixed;left:12px;right:12px;top:10px;z-index:2147483000;background:var(--bg-base,#fff);color:var(--text-primary,#111);' +
    'border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,.18);padding:12px 14px;font-family:inherit;cursor:pointer;transition:opacity .2s;';
  const t = document.createElement('div');
  t.style.cssText = 'font-size:14px;font-weight:800;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
  t.textContent = title;
  const b = document.createElement('div');
  b.style.cssText = 'font-size:13px;line-height:1.4;margin-top:2px;color:var(--text-muted,#666);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;';
  b.textContent = body;
  bar.appendChild(t);
  if (body) bar.appendChild(b);
  bar.addEventListener('click', () => { bar.remove(); if (path) location.href = path; });
  document.body.appendChild(bar);
  setTimeout(() => { bar.style.opacity = '0'; setTimeout(() => bar.remove(), 250); }, 5000);
}
function onForeground(n) {
  const d = (n && n.data) || {};
  if (d.kind === 'chat' && d.chatId && onChatPage(String(d.chatId))) return;
  const title = String((n && n.title) || '').slice(0, 120);
  if (!title) return;
  showBanner(title, String((n && n.body) || '').slice(0, 200), safePath(d.url));
}
function onTap(ev) {
  const d = (ev && ev.notification && ev.notification.data) || {};
  const path = safePath(d.url);
  if (path && path !== location.pathname + location.search) location.href = path;
}
async function setupPush() {
  const PN = P.PushNotifications;
  if (!PN || typeof PN.addListener !== 'function') return;
  PN.addListener('pushNotificationActionPerformed', onTap);   // 알림을 눌러 앱이 열렸을 때(지난 알림도 한 번 전달된다)
  if (!info.firebase) return;                                   // google-services.json 이 없는 앱 — 등록을 부르면 앱이 멈춘다
  PN.addListener('pushNotificationReceived', onForeground);
  PN.addListener('registration', t => { pushTok = String((t && t.value) || ''); syncToken(); });
  PN.addListener('registrationError', () => {});
  try { await PN.register(); } catch (e) { /* 다음 화면에서 다시 */ }
}
api.askPush = async () => {                                     // 다음 묶음의 '알림 켜기' 단추가 부른다(지금은 아무도 부르지 않는다)
  if (!P.PushNotifications || !info.firebase) return 'unavailable';
  try { const r = await P.PushNotifications.requestPermissions(); return (r && r.receive) || 'unknown'; } catch (e) { return 'error'; }
};

// ── ⑤ 원문 이동 뒤 돌아오기 ──
function onResume() {
  if (/\/out\.html$/.test(location.pathname) && history.length > 1) setTimeout(() => history.back(), 60);
}

(async function main() {
  if (!NATIVE) return;                                          // 앱 글자는 있지만 플러그인이 없는 화면(www 등) — 단추는 숨긴 채로 둔다
  try { if (P.KoAusNative && typeof P.KoAusNative.info === 'function') info = Object.assign(info, await P.KoAusNative.info()); } catch (e) { /* 기본값 */ }
  api.info = info;
  syncBars();
  new MutationObserver(syncBars).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (P.App && typeof P.App.addListener === 'function') {
    P.App.addListener('backButton', onBack);
    P.App.addListener('resume', onResume);
  }
  setupGoogle();
  await setupPush();
  if (auth) onAuthStateChanged(auth, u => { user = u || null; syncToken(); });
})();
