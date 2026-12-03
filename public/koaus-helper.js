// ════════════════════════════════════════════════════════════════════
//  KoAus · AI 도우미 — 사이트 이용 안내 챗봇의 화면   (2026-12-04a, 사용자 지시
//  "챗봇 이제 넣어줘 그 ai로 할 수 있는 거를 다 넣는거는 아니야 토큰을 어느정도는 아껴야하니까 버스나 그런거도 일단 킵해줘")
//  · 이 파일 하나로 끝난다 — 화면에는 <script type="module" src="koaus-helper.js?v=…"> 한 줄만 넣는다(다른 우리 파일을 고치지 않는다).
//    싣는 화면: 홈 · 자주 묻는 질문 · 이용 가이드 · 문의하기 · 마이페이지.
//  · 오른쪽 아래 [AI 도우미] 버튼 → 창. 모양은 사이트 틀(모서리가 둥근 사각형 · 검정/흰색)을 따른다.
//  · 토큰을 아끼는 장치:
//      ① 자주 묻는 것은 버튼 → 이 파일에 적어 둔 답을 바로 보여 준다(AI 를 부르지 않는다. 로그인하지 않아도 된다).
//      ② 직접 묻는 것은 로그인한 회원만 — 서버 함수 koausHelper(functions-ai). 회원을 막는 하루 한도는 없다(사용자 결정 12-03 밤 "한도가 있으면 안된다"):
//         하루 처음 6개는 Fable 5.2, 그 뒤는 Haiku 5.5 로 답한다. 서버가 막는 것은 매크로(연속 · 대량)뿐. 질문 500자 · 앞 대화 10개.
//      ③ 바로 답은 앞 대화로 보내지 않는다. [새로 시작]으로 앞 대화를 비울 수 있다.
//  · 답은 글자로만 그린다(innerHTML 을 쓰지 않는다). 링크는 허용 목록에 있는 주소만 — 우리 화면 10개 + 공식 사이트(LINK_HOSTS).
//    functions-ai/knowledge.js 의 SITE_PAGES · OFFICIAL_HOSTS 와 같아야 한다.
//  · 운영자가 처리할 일이면 서버가 handoff: true 를 준다 → [문의하기에 남기기] 버튼 → 적은 질문을 문의하기 화면의 칸에 옮겨 준다
//    (보내는 것은 회원이 직접 [제출하기]를 눌러야 한다. 옮길 글은 이 탭의 sessionStorage 에 잠깐 둔다).
//  · 대화는 이 탭에만 남는다(sessionStorage — 탭을 닫으면 사라진다). 다른 계정으로 바뀌면 지운다. 서버에는 내용을 저장하지 않는다.
//  · 바로 답의 내용은 실제 화면 · 규칙과 맞아야 한다 — 고칠 때 functions-ai/knowledge.js 와 같이 본다.
// ════════════════════════════════════════════════════════════════════
import { app } from './koaus-appcheck-init.js';
import { getAuth, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-auth.js';

(function () {
  'use strict';
  if (window.koausHelper) return;
  try { if (window.self !== window.top) return; } catch (_) { return; }

  const FN_SDK = 'https://www.gstatic.com/firebasejs/12.13.0/firebase-functions.js';
  const FN = 'koausHelper', REGION = 'australia-southeast1';
  const Q_MAX = 500, HIST_MAX = 10, KEEP = 40;
  const SS = 'koaus-helper-v1', SS_DRAFT = 'koaus-helper-draft';
  const PAGE_NAMES = { accom: '쉐어', rent: '렌트', jobs: '구인구직', calculator: '환율 계산 비교', contact: '문의하기', mypage: '마이페이지', faq: '자주 묻는 질문', guide: '이용 가이드', terms: '이용약관', privacy: '개인정보처리방침' };
  const PAGES = Object.keys(PAGE_NAMES);
  const LINK_HOSTS = ['www.ato.gov.au', 'www.abr.gov.au', 'immi.homeaffairs.gov.au', 'www.fairwork.gov.au', 'www.servicesaustralia.gov.au',
    'www.rta.qld.gov.au', 'www.fairtrading.nsw.gov.au', 'www.consumer.vic.gov.au', 'www.scamwatch.gov.au', 'www.ppsr.gov.au'];

  const T = {
    launch: 'AI 도우미',
    title: 'KoAus AI 도우미',
    sub: '사이트 이용 안내',
    reset: '새로 시작',
    close: '닫기',
    hello: '안녕하세요. KoAus 이용 방법을 안내해 드립니다. 아래에서 고르거나 직접 물어보십시오.',
    note: 'AI가 만든 답변이라 틀릴 수 있습니다. 비자 · 세금 · 법률은 공식 사이트에서 확인해 주십시오. 질문은 답변을 만들기 위해 AI 업체 Anthropic(미국)으로 전달됩니다. 전화번호 · TFN · 여권번호 같은 정보는 적지 마십시오.',
    ph: '궁금한 점을 적어 주십시오',
    send: '보내기',
    wait: '확인하고 있습니다',
    needLogin: '직접 질문은 로그인한 회원만 할 수 있습니다.',
    login: '로그인',
    goto: '바로가기',
    toContact: '문의하기에 남기기',
    goContact: '문의하기로 가기',
    busy: '지금은 답변을 드리기 어렵습니다. 잠시 후 다시 시도해 주십시오.',
    tooLong: '질문은 ' + Q_MAX + '자까지 적을 수 있습니다.',
    draftSubject: 'AI 도우미에서 넘어온 문의',
    draftMoved: 'AI 도우미에서 적은 내용을 옮겼습니다. 확인하고 제출해 주십시오.',
  };
  // 바로 답(AI 를 부르지 않는다) — 내용은 실제 화면 · 규칙에서 확인한 것만
  const QUICK = [
    { q: '글은 어떻게 올리나요?',
      a: '쉐어 · 렌트에서는 「집·방을 올리고 있어요」, 구인구직에서는 「일자리를 올리고 있어요」를 고르면 글쓰기 버튼이 보입니다. 로그인과 휴대폰 문자 인증이 필요하고, 게시판마다 하루 4건까지(시드니 시각 기준) 올릴 수 있습니다.' },
    { q: '문자 인증은 꼭 해야 하나요?',
      a: '글쓰기와 채팅은 휴대폰 문자(SMS) 인증을 마친 회원만 이용할 수 있습니다. 처음 한 번만 하시면 되고, Google 계정으로 로그인한 경우에도 필요합니다. 글 보기는 인증 없이 됩니다.' },
    { q: '내 글을 고치거나 지우려면?',
      a: '마이페이지(mypage.html)의 [내가 쓴 글]에서 수정 · 일시 숨김 · 삭제를 할 수 있습니다.' },
    { q: '신고 · 차단은 어떻게 하나요?',
      a: '신고와 차단은 로그인한 회원만 할 수 있습니다. 글은 [신고하기]에서 사유를 골라 신고합니다. 채팅방 안에서는 상대를 신고하거나 차단할 수 있고, 차단은 다시 풀 수 있습니다. 신고는 운영자가 확인한 뒤 조치합니다.' },
    { q: '계정을 삭제하고 싶어요',
      a: '마이페이지 → 환경설정(톱니바퀴) → [보안 설정] → [계정 삭제]에서 신청합니다. 신청하면 올린 글과 프로필이 바로 숨겨지고 30일 뒤에 계정이 삭제됩니다. 30일 안에 다시 로그인하면 신청이 취소됩니다.' },
    { q: '운영자에게 문의하고 싶어요',
      a: '문의하기에 남겨 주시면 운영자가 확인한 뒤 답변드립니다.', go: true },
  ];

  let user = null, authKnown = false, isOpen = false, busy = false, msgs = [], call = null;
  let launch = null, panel = null, bodyEl = null, footEl = null, inputEl = null, sendEl = null, cntEl = null;

  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; };
  // 사이트의 토스트(koaus-toast.js)가 실린 화면이면 그것을 쓰고, 없는 화면(홈 · 문의하기 등)에서는 같은 모양으로 잠깐 띄운다
  const toast = m => {
    const ms = Math.min(6000, 1800 + String(m).length * 70);
    try { if (window.koausToast && typeof window.koausToast.show === 'function') { window.koausToast.show(m, ms); return; } } catch (_) {}
    try {
      const old = document.querySelector('.kh-toast'); if (old) old.remove();
      const t = el('div', 'kh-toast', m); t.setAttribute('role', 'status');
      document.body.appendChild(t); setTimeout(() => { try { t.remove(); } catch (_) {} }, ms);
    } catch (_) {}
  };
  const onContact = () => /(^|\/)contact\.html$/i.test(location.pathname);

  // ── 모양(이 파일 안에 둔다 — style.css 를 고치지 않는다) ──
  function css() {
    if (document.getElementById('koausHelperStyle')) return;
    const s = document.createElement('style'); s.id = 'koausHelperStyle';
    s.textContent = [
      '.kh-launch{position:fixed;right:16px;bottom:16px;z-index:880;display:inline-flex;align-items:center;gap:7px;height:44px;padding:0 14px;margin:0;border:1px solid var(--text-primary,#000);border-radius:12px;background:var(--text-primary,#000);color:var(--bg-base,#fff);font-family:inherit;font-size:14px;font-weight:700;line-height:1;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.22);-webkit-tap-highlight-color:transparent}',
      '.kh-launch svg{width:18px;height:18px;flex:0 0 auto}',
      '.kh-launch[hidden],.kh-panel[hidden]{display:none}',
      '@media (max-width:768px){body.koaus-has-tabbar .kh-launch{bottom:calc(72px + env(safe-area-inset-bottom,0px))}}',   // 아래 탭 줄(768px 이하에서만 보인다) 위로
      '.kh-panel{position:fixed;right:20px;bottom:20px;z-index:1050;width:380px;max-width:calc(100vw - 24px);height:min(600px,calc(100vh - 96px));display:flex;flex-direction:column;background:var(--bg-base,#fff);color:var(--text-primary,#000);border:1px solid var(--border,#e0e0e0);border-radius:16px;box-shadow:0 16px 48px rgba(0,0,0,.28);overflow:hidden;text-align:left}',
      '@media (max-width:640px){.kh-panel{left:0;right:0;bottom:0;width:auto;max-width:none;height:min(78vh,640px);border-radius:16px 16px 0 0;border-left:0;border-right:0;border-bottom:0;padding-bottom:env(safe-area-inset-bottom,0px)}}',
      '@media (min-width:641px) and (max-width:768px){body.koaus-has-tabbar .kh-panel{bottom:calc(72px + env(safe-area-inset-bottom,0px));height:min(600px,calc(100vh - 148px))}}',
      '.kh-head{flex:0 0 auto;display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid var(--border,#e0e0e0)}',
      '.kh-title{flex:1 1 auto;min-width:0;font-size:15px;font-weight:800;line-height:1.3}',
      '.kh-sub{display:block;margin-top:2px;font-size:11.5px;font-weight:500;color:#6b7280}',
      '.kh-hbtn{flex:0 0 auto;height:32px;padding:0 10px;margin:0;border:1px solid var(--border,#e0e0e0);border-radius:8px;background:transparent;color:inherit;font-family:inherit;font-size:12.5px;font-weight:600;line-height:1;cursor:pointer}',
      '.kh-body{flex:1 1 auto;min-height:0;overflow-y:auto;padding:14px;display:flex;flex-direction:column;gap:10px;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}',
      '.kh-msg{max-width:88%;padding:10px 12px;border-radius:12px;font-size:14px;line-height:1.6;white-space:pre-wrap;word-break:keep-all;overflow-wrap:anywhere}',
      '.kh-msg--a{align-self:flex-start;background:var(--bg-card,#f4f4f4);border:1px solid var(--border-subtle,#ebebeb)}',
      '.kh-msg--u{align-self:flex-end;background:var(--text-primary,#000);color:var(--bg-base,#fff)}',
      '.kh-msg--e{align-self:flex-start;background:transparent;border:1px solid var(--border,#e0e0e0);color:#b91c1c}',
      '.kh-msg--w{align-self:flex-start;background:var(--bg-card,#f4f4f4);border:1px solid var(--border-subtle,#ebebeb);color:#6b7280}',
      '.kh-msg a{color:inherit;text-decoration:underline;text-underline-offset:2px;font-weight:700;white-space:nowrap}',
      '.kh-act{align-self:flex-start;margin-top:-4px}',
      '.kh-btn{height:36px;padding:0 12px;margin:0;border:1px solid var(--text-primary,#000);border-radius:10px;background:var(--bg-base,#fff);color:var(--text-primary,#000);font-family:inherit;font-size:13px;font-weight:700;line-height:1;cursor:pointer}',
      '.kh-quick{display:flex;flex-wrap:wrap;gap:6px}',
      '.kh-chip{padding:8px 10px;margin:0;border:1px solid var(--border,#e0e0e0);border-radius:10px;background:var(--bg-base,#fff);color:inherit;font-family:inherit;font-size:13px;font-weight:600;line-height:1.3;text-align:left;cursor:pointer}',
      '.kh-foot{flex:0 0 auto;border-top:1px solid var(--border,#e0e0e0);padding:10px 12px 12px}',
      '.kh-note{margin:0 0 8px;font-size:11.5px;line-height:1.55;color:#6b7280;word-break:keep-all}',
      '.kh-row{display:flex;gap:8px;align-items:flex-end}',
      '.kh-input{flex:1 1 auto;min-width:0;height:44px;min-height:44px;max-height:110px;resize:none;box-sizing:border-box;padding:10px 12px;margin:0;border:1px solid var(--border,#e0e0e0);border-radius:10px;background:var(--bg-input,#f8f8f8);color:inherit;font-family:inherit;font-size:16px;line-height:1.45;outline:none}',
      '.kh-input:focus{border-color:var(--text-primary,#000)}',
      '.kh-input::placeholder{color:#9ca3af;opacity:1}',
      '.kh-send{flex:0 0 auto;height:44px;padding:0 14px;margin:0;border:1px solid var(--text-primary,#000);border-radius:10px;background:var(--text-primary,#000);color:var(--bg-base,#fff);font-family:inherit;font-size:14px;font-weight:700;line-height:1;cursor:pointer}',
      '.kh-send:disabled{opacity:.4;cursor:default}',
      '.kh-meta{display:flex;justify-content:space-between;gap:8px;margin-top:6px;font-size:11.5px;color:#6b7280}',
      '.kh-login{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;line-height:1.5;word-break:keep-all}',
      '.kh-dots{display:inline-block;width:1.4em;text-align:left}',
      '.kh-toast{position:fixed;left:16px;right:16px;margin:0 auto;width:fit-content;max-width:calc(100vw - 32px);box-sizing:border-box;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:99999;padding:10px 16px;background:var(--bg-base,#fff);color:var(--text-primary,#111);border:1px solid var(--border,#dcdcdc);border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,.10);font-size:14px;font-weight:600;line-height:1.35;word-break:keep-all}',
      ':root[data-theme="dark"] .kh-sub,:root[data-theme="dark"] .kh-note,:root[data-theme="dark"] .kh-meta,:root[data-theme="dark"] .kh-msg--w{color:#9ca3af}',
      ':root[data-theme="dark"] .kh-msg--e{color:#f87171}',
    ].join('\n');
    document.head.appendChild(s);
  }

  // ── 이 탭에 남기는 것 ──
  function save() {
    try { sessionStorage.setItem(SS, JSON.stringify({ uid: user ? user.uid : '', msgs: msgs.slice(-KEEP) })); } catch (_) {}
  }
  function restore() {
    try {
      const d = JSON.parse(sessionStorage.getItem(SS) || 'null');
      if (!d || d.uid !== (user ? user.uid : '') || !Array.isArray(d.msgs)) return false;
      msgs = d.msgs.filter(m => m && typeof m.t === 'string' && /^[uae]$/.test(m.r)).slice(-KEEP);
      return true;
    } catch (_) { return false; }
  }

  // ── 글 그리기: 글자로만. 링크는 허용 목록에 있는 것만 ──
  const TOK = new RegExp('https://[A-Za-z0-9\\-._~:/?#\\[\\]@!$&\'()*+,;=%]+|\\b(?:' + PAGES.join('|') + ')\\.html\\b', 'g');
  // 바깥 주소는 "ato.gov.au/…" 처럼 짧게(어디로 가는지는 보이게), 우리 화면은 파일 이름 대신 "바로가기"(괄호 안) 또는 화면 이름으로 보여 준다
  function linkFor(tok, inParen) {
    const a = document.createElement('a');
    if (tok.indexOf('https://') === 0) {
      let u; try { u = new URL(tok); } catch (_) { return null; }
      if (u.protocol !== 'https:' || LINK_HOSTS.indexOf(u.hostname) === -1 || u.username || u.password || u.port) return null;
      a.href = u.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.title = u.href;
      a.textContent = u.hostname.replace(/^www\./, '') + (u.pathname.length > 1 || u.search ? '/…' : '');
    } else {
      a.href = tok; a.className = 'kh-plink';
      a.textContent = inParen ? T.goto : (PAGE_NAMES[tok.replace(/\.html$/, '')] || tok);
    }
    return a;
  }
  function fillText(node, text) {
    let i = 0, m; TOK.lastIndex = 0;
    while ((m = TOK.exec(text))) {
      let tok = m[0];
      if (tok.indexOf('https://') === 0) { tok = tok.replace(/[.,;:!?)\]'"]+$/, ''); TOK.lastIndex = m.index + tok.length; }
      if (m.index > i) node.appendChild(document.createTextNode(text.slice(i, m.index)));
      const end = m.index + tok.length;
      node.appendChild(linkFor(tok, text.charAt(m.index - 1) === '(' && text.charAt(end) === ')') || document.createTextNode(tok));
      i = end;
    }
    if (i < text.length) node.appendChild(document.createTextNode(text.slice(i)));
  }

  function scrollDown() { if (bodyEl) bodyEl.scrollTop = bodyEl.scrollHeight; }
  function drawMsg(m) {
    const b = el('div', 'kh-msg kh-msg--' + m.r);
    fillText(b, m.t);
    bodyEl.appendChild(b);
    if (m.h) {
      const row = el('div', 'kh-act'), btn = el('button', 'kh-btn', m.go ? T.goContact : T.toContact);
      btn.type = 'button';
      btn.addEventListener('click', () => handoff(!m.go));
      row.appendChild(btn); bodyEl.appendChild(row);
    }
  }
  function drawAll() {
    if (!bodyEl) return;
    bodyEl.textContent = '';
    drawMsg({ r: 'a', t: T.hello });
    const qw = el('div', 'kh-quick');
    QUICK.forEach(item => {
      const c = el('button', 'kh-chip', item.q); c.type = 'button';
      c.addEventListener('click', () => { if (busy) return; push({ r: 'u', t: item.q, k: 'quick' }); push({ r: 'a', t: item.a, k: 'quick', h: !!item.go, go: !!item.go }); save(); });
      qw.appendChild(c);
    });
    bodyEl.appendChild(qw);
    msgs.forEach(drawMsg);
    scrollDown();
  }
  function push(m) { msgs.push(m); if (msgs.length > KEEP) msgs = msgs.slice(-KEEP); if (bodyEl) { drawMsg(m); scrollDown(); } }

  function drawFoot() {
    if (!footEl) return;
    footEl.textContent = '';
    footEl.appendChild(el('p', 'kh-note', T.note));
    inputEl = sendEl = cntEl = null;
    if (!authKnown) return;
    if (!user) {
      const row = el('div', 'kh-login'); row.appendChild(el('span', '', T.needLogin));
      const b = el('button', 'kh-btn', T.login); b.type = 'button';
      b.addEventListener('click', () => { try { if (window.koausAuth && typeof window.koausAuth.openAuthModal === 'function') { window.koausAuth.openAuthModal(); return; } } catch (_) {} location.href = 'mypage.html'; });
      row.appendChild(b); footEl.appendChild(row);
      return;
    }
    const row = el('div', 'kh-row');
    inputEl = el('textarea', 'kh-input'); inputEl.rows = 1; inputEl.maxLength = Q_MAX; inputEl.placeholder = T.ph; inputEl.setAttribute('aria-label', T.ph);
    sendEl = el('button', 'kh-send', T.send); sendEl.type = 'button';
    row.appendChild(inputEl); row.appendChild(sendEl); footEl.appendChild(row);
    const meta = el('div', 'kh-meta'); cntEl = el('span', '', '0 / ' + Q_MAX);
    meta.appendChild(el('span', '', '')); meta.appendChild(cntEl); footEl.appendChild(meta);
    const grow = () => { inputEl.style.height = '44px'; inputEl.style.height = Math.min(110, Math.max(44, inputEl.scrollHeight + 2)) + 'px'; cntEl.textContent = inputEl.value.length + ' / ' + Q_MAX; sendEl.disabled = busy || !inputEl.value.trim(); };
    inputEl.addEventListener('input', grow);
    inputEl.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); submit(); } });
    sendEl.addEventListener('click', submit);
    grow();
  }
  function submit() { if (!inputEl || busy) return; const v = inputEl.value; if (!v.trim()) return; inputEl.value = ''; inputEl.dispatchEvent(new Event('input')); ask(v); }
  function setBusy(b) { busy = b; if (sendEl) sendEl.disabled = b || !(inputEl && inputEl.value.trim()); }

  function errText(e) {
    const code = String((e && e.code) || '').replace(/^functions\//, ''), m = e && e.message;
    if (['unauthenticated', 'invalid-argument', 'resource-exhausted', 'unavailable', 'permission-denied'].indexOf(code) !== -1 && typeof m === 'string' && /[가-힣]/.test(m) && m.length <= 120) return m;
    return T.busy;
  }

  // ── 직접 묻기: 서버 함수 ──
  async function ask(raw) {
    const text = String(raw).replace(/\r\n?/g, '\n').trim();
    if (!text || busy || !user) return;
    if (text.length > Q_MAX) { push({ r: 'e', t: T.tooLong, k: 'sys' }); return; }
    const hist = msgs.filter(m => m.k === 'ai' && (m.r === 'u' || m.r === 'a')).slice(-HIST_MAX).map(m => ({ r: m.r, t: m.t }));
    const mine = { r: 'u', t: text, k: 'ai' };
    push(mine); setBusy(true);
    const w = el('div', 'kh-msg kh-msg--w', T.wait), dots = el('span', 'kh-dots', '');
    w.appendChild(dots); bodyEl.appendChild(w); scrollDown();
    let n = 0; const tick = setInterval(() => { n = (n + 1) % 4; dots.textContent = '...'.slice(0, n); }, 400);
    try {
      if (!call) { const mod = await import(FN_SDK); call = mod.httpsCallable(mod.getFunctions(app, REGION), FN, { timeout: 110000 }); }
      const res = await call({ q: text, h: hist });
      const d = (res && res.data) || {};
      if (typeof d.text !== 'string' || !d.text.trim()) throw new Error('empty');
      clearInterval(tick); w.remove();
      const flagged = d.flagged === 'self' || d.flagged === 'threat';   // 서버가 AI 를 부르지 않고 정해 둔 글로 답한 것 — 다음 질문의 앞 대화로 보내지 않는다
      if (flagged) mine.k = 'flag';
      push({ r: 'a', t: d.text.slice(0, 2000), k: flagged ? 'flag' : 'ai', h: !flagged && d.handoff === true });
    } catch (e) {
      clearInterval(tick); w.remove();
      mine.k = 'fail';                                  // 답을 받지 못한 질문은 다음 질문의 앞 대화로 보내지 않는다
      const et = errText(e);
      push({ r: 'e', t: et, k: 'sys', h: et === T.busy || et.indexOf('문의하기') !== -1 });   // 답을 드리지 못했으면 문의하기로 남길 수 있게(적은 질문을 옮겨 준다)
    } finally {
      setBusy(false); save();
    }
  }

  // ── 운영자에게: 문의하기 화면으로(보내는 것은 회원이 직접) ──
  function applyDraft() {
    let d = null;
    try { d = JSON.parse(sessionStorage.getItem(SS_DRAFT) || 'null'); sessionStorage.removeItem(SS_DRAFT); } catch (_) {}
    const body = document.getElementById('cBody'), subj = document.getElementById('cSubject');
    if (!d || !body) return;
    if (subj && !subj.value.trim() && typeof d.subject === 'string') { subj.value = d.subject.slice(0, 100); subj.dispatchEvent(new Event('input', { bubbles: true })); }
    if (!body.value.trim() && typeof d.body === 'string' && d.body) { body.value = d.body.slice(0, 2000); body.dispatchEvent(new Event('input', { bubbles: true })); }
    try { body.scrollIntoView({ block: 'center' }); } catch (_) {}
    toast(T.draftMoved);
  }
  function handoff(withDraft) {
    if (withDraft) {
      const qs = msgs.filter(m => m.r === 'u' && (m.k === 'ai' || m.k === 'fail')).slice(-3).map(m => m.t);
      if (qs.length) { try { sessionStorage.setItem(SS_DRAFT, JSON.stringify({ subject: T.draftSubject, body: qs.join('\n\n') })); } catch (_) {} }
    }
    if (onContact()) { close(); applyDraft(); } else { location.href = 'contact.html'; }
  }

  // ── 열기 · 닫기 ──
  function fit() {
    if (!panel) return;
    const vv = window.visualViewport;
    if (!isOpen || !vv || window.innerWidth > 640) { panel.style.height = ''; panel.style.bottom = ''; return; }
    const kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));   // 화면 자판이 가린 높이
    if (kb > 80) { panel.style.bottom = kb + 'px'; panel.style.height = Math.max(240, Math.round(vv.height - 12)) + 'px'; } else { panel.style.height = ''; panel.style.bottom = ''; }
    scrollDown();
  }
  function build() {
    if (panel) return;
    panel = el('section', 'kh-panel'); panel.hidden = true; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', T.title);
    const head = el('div', 'kh-head'), title = el('div', 'kh-title', T.title);
    title.appendChild(el('span', 'kh-sub', T.sub));
    const rb = el('button', 'kh-hbtn', T.reset); rb.type = 'button'; rb.setAttribute('data-kh', 'reset');
    rb.addEventListener('click', () => { if (busy) return; msgs = []; save(); drawAll(); });
    const cb = el('button', 'kh-hbtn', T.close); cb.type = 'button'; cb.setAttribute('data-kh', 'close');
    cb.addEventListener('click', close);
    head.appendChild(title); head.appendChild(rb); head.appendChild(cb);
    bodyEl = el('div', 'kh-body'); bodyEl.setAttribute('aria-live', 'polite');
    footEl = el('div', 'kh-foot');
    panel.appendChild(head); panel.appendChild(bodyEl); panel.appendChild(footEl);
    document.body.appendChild(panel);
    panel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(); try { launch.focus(); } catch (_) {} } });   // 창 안에 초점이 있을 때만(다른 창의 Esc 를 가로채지 않는다)
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', fit); window.visualViewport.addEventListener('scroll', fit); }
    drawAll(); drawFoot();
  }
  function open() {
    build();
    isOpen = true; panel.hidden = false; launch.hidden = true; launch.setAttribute('aria-expanded', 'true');
    fit(); scrollDown();
    if (inputEl && window.innerWidth > 640) { try { inputEl.focus(); } catch (_) {} }
  }
  function close() {
    if (!panel) return;
    isOpen = false; panel.hidden = true; launch.hidden = false; launch.setAttribute('aria-expanded', 'false');
    fit();
  }

  function start() {
    css();
    launch = el('button', 'kh-launch'); launch.type = 'button'; launch.setAttribute('aria-label', T.launch + ' 열기'); launch.setAttribute('aria-expanded', 'false');
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), path = document.createElementNS(NS, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2'); svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round'); svg.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', 'M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4.5 3.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z');
    svg.appendChild(path); launch.appendChild(svg); launch.appendChild(el('span', '', T.launch));
    launch.addEventListener('click', open);
    document.body.appendChild(launch);

    let lastUid;
    try {
      onAuthStateChanged(getAuth(app), u => {
        const uid = u ? u.uid : '';
        user = u || null; authKnown = true;
        if (lastUid === undefined) { restore(); } else if (uid !== lastUid) { msgs = []; call = null; save(); }   // 계정이 바뀌면 대화를 지운다
        lastUid = uid;
        if (panel) { drawAll(); drawFoot(); }
      });
    } catch (_) { authKnown = true; }
    if (onContact()) applyDraft();
  }

  window.koausHelper = { open: () => open(), close: () => close() };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
