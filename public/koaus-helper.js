// ════════════════════════════════════════════════════════════════════
//  KoAus · AI 도우미 — 사이트 이용 안내 챗봇의 화면   (2026-12-05a · 12-07a: 봇 확인 토큰을 받는 순서)
//  사용자 지시: "챗봇 이제 넣어줘 … 토큰을 어느정도는 아껴야하니까"(12-03 저녁) · "한도가 있으면 안된다 … 매크로 방지나 그런 거는 있어야"(12-03 밤)
//    · "버튼 식 답들은 하이쿠로 정해지게 그 외의 답을 페이블로하자 … 해치겠다하면 저거 버튼만 나오게하고 그 외의 답들은 문의하기로
//       … 문의하기 나오면 채팅창 나오게하게 채팅치면 ai로 가는게 아니라 내 문의하기 이메일로 바로 갈 수 있게"(12-03 늦은 밤)
//  · 이 파일 하나로 끝난다 — 화면에는 <script type="module" src="koaus-helper.js?v=…"> 한 줄만 넣는다(다른 우리 파일을 고치지 않는다).
//    싣는 화면: 홈 · 자주 묻는 질문 · 이용 가이드 · 문의하기 · 마이페이지.
//  · 오른쪽 아래 [AI 도우미] 버튼 → 창. 모양은 사이트 틀(모서리가 둥근 사각형 · 검정/흰색)을 따른다.
//  · 세 가지 길:
//      ① 버튼 답 — 자주 묻는 것 여섯 개. 이 파일에 적어 둔 답을 바로 보여 준다(AI 를 부르지 않는다. 로그인하지 않아도 된다).
//      ② 직접 질문 — 로그인한 회원만. 서버 함수 koausHelper(functions-ai): 가려내기 → Haiku 5.5 가 버튼 답 가운데 맞는 것을 고르고 → 그 밖은 Fable 5.2 가 답한다.
//         회원을 막는 하루 한도는 없다. 서버가 막는 것은 매크로(연속 · 대량)와, 해치겠다는 글을 쓴 회원의 그날 직접 질문뿐. 질문 500자 · 앞 대화 10개.
//      ③ 운영자에게 글 남기기 — [운영자에게 글 남기기]를 누르면 입력 칸이 '운영자에게 보내는 글'로 바뀐다. 여기 적은 글은 AI 로 가지 않고
//         문의하기 화면과 같은 접수처(Formspree)를 거쳐 운영자의 이메일로 간다(reCAPTCHA 확인 포함 — contact.html 과 같은 방식).
//         보내지 못하면 적은 글을 문의하기 화면의 칸에 옮겨 준다(전에 있던 길). 방문자는 문의하기 화면으로 간다(회신받을 이메일을 적어야 해서).
//  · 서버가 해치겠다는 글로 본 경우(lock): 그날은 입력 칸 대신 버튼 답과 [운영자에게 글 남기기]만 보인다. 운영자 스위치 off 일 때도 같다.
//  · 답은 글자로만 그린다(innerHTML 을 쓰지 않는다). 링크는 허용 목록에 있는 주소만 — 우리 화면 10개 + 공식 사이트(LINK_HOSTS).
//    functions-ai/knowledge.js 의 SITE_PAGES · OFFICIAL_HOSTS 와 같아야 한다. 버튼 답(QUICK)도 knowledge.js 의 QUICK 과 글자까지 같아야 한다.
//  · 대화는 이 탭에만 남는다(sessionStorage — 탭을 닫으면 사라진다). 다른 계정으로 바뀌면 지운다. 서버에는 내용을 저장하지 않는다.
//    버튼 답 · 가려낸 글 · 답을 받지 못한 질문 · 운영자에게 보낸 글은 다음 질문의 앞 대화로 보내지 않는다.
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
  const Q_MAX = 500, HIST_MAX = 10, KEEP = 40, M_MAX = 1500;
  const SS = 'koaus-helper-v1', SS_DRAFT = 'koaus-helper-draft', LS_MSG = 'koaus-helper-msg';
  // 운영자에게 글 남기기 — 문의하기 화면(contact.html)과 같은 접수처 · 같은 reCAPTCHA 사이트 키(공개 값. App Check 도 이 키를 쓴다)
  const FORM_URL = 'https://formspree.io/f/xojbbypv', RC_KEY = '6Ld1mAwtAAAAADURkCq0J6GOr3wFg9DQVOsxVG5v', RC_ACTION = 'contact_submit';
  const MSG_GAP_MS = 60000, MSG_DAY_MAX = 5;   // 이 창에서 운영자에게 보내는 글: 1분에 한 번 · 하루 5번까지(넘으면 문의하기 화면으로 — 거기는 그대로 쓸 수 있다)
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
    toOp: '운영자에게 글 남기기',
    goContact: '문의하기로 가기',
    lockNote: '오늘은 버튼과 운영자 문의만 이용하실 수 있습니다.',
    offNote: '지금은 AI 직접 질문을 쉬고 있습니다.',
    msgNote: '운영자에게 보내는 글입니다. AI가 읽지 않고 운영자의 이메일로 전달됩니다. 답변은 가입하신 이메일({email})로 드립니다.',
    msgPh: '운영자에게 남길 내용을 적어 주십시오',
    msgSend: '운영자에게 보내기',
    cancel: '취소',
    msgSending: '보내고 있습니다',
    msgDone: '운영자에게 전달했습니다. 확인한 뒤 이메일로 답변드리겠습니다.',
    msgFail: '여기서 보내지 못했습니다. 문의하기 화면에서 보내 주십시오.',
    msgWait: '조금 뒤에 다시 보내 주십시오.',
    msgMax: '오늘은 이 창에서 더 보낼 수 없습니다. 문의하기 화면을 이용해 주십시오.',
    msgTooLong: '글은 ' + '1,500' + '자까지 적을 수 있습니다.',
    msgSubject: 'AI 도우미 창에서 보낸 문의',
    busy: '지금은 답변을 드리기 어렵습니다. 잠시 후 다시 시도해 주십시오.',
    tooLong: '질문은 ' + Q_MAX + '자까지 적을 수 있습니다.',
    draftSubject: 'AI 도우미에서 넘어온 문의',
    draftMoved: 'AI 도우미에서 적은 내용을 옮겼습니다. 확인하고 제출해 주십시오.',
  };
  // 버튼 답(AI 를 부르지 않는다) — 내용은 실제 화면 · 규칙에서 확인한 것만. functions-ai/knowledge.js 의 QUICK 과 글자까지 같아야 한다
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
      a: '운영자에게 글을 남겨 주시면 확인한 뒤 이메일로 답변드립니다.', go: true },
  ];

  let user = null, authKnown = false, isOpen = false, busy = false, msgs = [], call = null;
  let mode = 'ai', lockDay = '', aiOff = false, rcWidget = null;   // mode: 'ai'(직접 질문) | 'msg'(운영자에게 보내는 글) · lockDay: 직접 질문이 닫힌 날(시드니 날짜)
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
      '.kh-input[data-kh="msg"]{max-height:150px}',
      '.kh-input::placeholder{color:#9ca3af;opacity:1}',
      '.kh-send{flex:0 0 auto;height:44px;padding:0 14px;margin:0;border:1px solid var(--text-primary,#000);border-radius:10px;background:var(--text-primary,#000);color:var(--bg-base,#fff);font-family:inherit;font-size:14px;font-weight:700;line-height:1;cursor:pointer}',
      '.kh-send:disabled{opacity:.4;cursor:default}',
      '.kh-meta{display:flex;justify-content:space-between;gap:8px;margin-top:6px;font-size:11.5px;color:#6b7280}',
      '.kh-login{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;line-height:1.5;word-break:keep-all}',
      '.kh-login .kh-btn{flex:0 0 auto;white-space:nowrap}',
      '.kh-dots{display:inline-block;width:1.4em;text-align:left}',
      '.kh-note--msg{color:var(--text-primary,#000);font-weight:600}',
      '.kh-cancel{padding:0;margin:0;border:0;background:transparent;color:inherit;font-family:inherit;font-size:12.5px;font-weight:700;text-decoration:underline;text-underline-offset:2px;cursor:pointer}',
      ':root[data-theme="dark"] .kh-note--msg{color:var(--text-primary,#fff)}',
      '.kh-toast{position:fixed;left:16px;right:16px;margin:0 auto;width:fit-content;max-width:calc(100vw - 32px);box-sizing:border-box;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:99999;padding:10px 16px;background:var(--bg-base,#fff);color:var(--text-primary,#111);border:1px solid var(--border,#dcdcdc);border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,.10);font-size:14px;font-weight:600;line-height:1.35;word-break:keep-all}',
      ':root[data-theme="dark"] .kh-sub,:root[data-theme="dark"] .kh-note,:root[data-theme="dark"] .kh-meta,:root[data-theme="dark"] .kh-msg--w{color:#9ca3af}',
      ':root[data-theme="dark"] .kh-msg--e{color:#f87171}',
    ].join('\n');
    document.head.appendChild(s);
  }

  // ── 이 탭에 남기는 것 ──
  function save() {
    try { sessionStorage.setItem(SS, JSON.stringify({ uid: user ? user.uid : '', lock: lockDay, msgs: msgs.slice(-KEEP) })); } catch (_) {}
  }
  function restore() {
    try {
      const d = JSON.parse(sessionStorage.getItem(SS) || 'null');
      if (!d || d.uid !== (user ? user.uid : '') || !Array.isArray(d.msgs)) return false;
      msgs = d.msgs.filter(m => m && typeof m.t === 'string' && /^[uae]$/.test(m.r)).slice(-KEEP);
      lockDay = typeof d.lock === 'string' ? d.lock : '';
      return true;
    } catch (_) { return false; }
  }

  // 시드니 날짜(서버와 같은 기준) — 직접 질문이 닫힌 날이 오늘인지 본다
  const sydDay = () => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); } catch (_) { return new Date().toISOString().slice(0, 10); } };
  const locked = () => !!lockDay && lockDay === sydDay();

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
    if (m.h) {   // 운영자에게 넘기는 버튼 — 회원은 이 창에서 바로 적고(운영자 이메일로 간다), 방문자와 '여기서 보내지 못한 글'(m.c)은 문의하기 화면으로
      const viaContact = m.c === true || !user;
      const row = el('div', 'kh-act'), btn = el('button', 'kh-btn', viaContact ? T.goContact : T.toOp);
      btn.type = 'button';
      btn.addEventListener('click', () => { if (busy) return; if (viaContact) goContact(m.d); else toOp(m.p === true); });
      row.appendChild(btn); bodyEl.appendChild(row);
    }
    if (m.q) bodyEl.appendChild(chips());   // 서버가 AI 에 보내지 않은 글 뒤에는 버튼 답을 다시 보여 준다
  }
  function chips() {
    const qw = el('div', 'kh-quick');
    QUICK.forEach(item => {
      const c = el('button', 'kh-chip', item.q); c.type = 'button';
      c.addEventListener('click', () => { if (busy) return; push({ r: 'u', t: item.q, k: 'quick' }); push({ r: 'a', t: item.a, k: 'quick', h: !!item.go }); save(); });
      qw.appendChild(c);
    });
    return qw;
  }
  function drawAll() {
    if (!bodyEl) return;
    bodyEl.textContent = '';
    drawMsg({ r: 'a', t: T.hello });
    bodyEl.appendChild(chips());
    msgs.forEach(drawMsg);
    scrollDown();
  }
  function push(m) { msgs.push(m); if (msgs.length > KEEP) msgs = msgs.slice(-KEEP); if (bodyEl) { drawMsg(m); scrollDown(); } }

  function drawFoot() {
    if (!footEl) return;
    footEl.textContent = '';
    inputEl = sendEl = cntEl = null;
    if (!authKnown) { footEl.appendChild(el('p', 'kh-note', T.note)); return; }
    if (!user) {
      footEl.appendChild(el('p', 'kh-note', T.note));
      const row = el('div', 'kh-login'); row.appendChild(el('span', '', T.needLogin));
      const b = el('button', 'kh-btn', T.login); b.type = 'button';
      b.addEventListener('click', () => { try { if (window.koausAuth && typeof window.koausAuth.openAuthModal === 'function') { window.koausAuth.openAuthModal(); return; } } catch (_) {} location.href = 'mypage.html'; });
      row.appendChild(b); footEl.appendChild(row);
      return;
    }
    const isMsg = mode === 'msg';
    if (!isMsg && (locked() || aiOff)) {   // 직접 질문이 닫힌 날 · 쉬는 중 — 버튼 답과 운영자 문의만
      const row = el('div', 'kh-login'); row.appendChild(el('span', '', locked() ? T.lockNote : T.offNote));
      const b = el('button', 'kh-btn', T.toOp); b.type = 'button';
      b.addEventListener('click', () => { if (!busy) toOp(false); });
      row.appendChild(b); footEl.appendChild(row);
      return;
    }
    const MAX = isMsg ? M_MAX : Q_MAX, ph = isMsg ? T.msgPh : T.ph;
    footEl.appendChild(el('p', 'kh-note' + (isMsg ? ' kh-note--msg' : ''), isMsg ? T.msgNote.replace('{email}', user.email || '') : T.note));
    const row = el('div', 'kh-row');
    inputEl = el('textarea', 'kh-input'); inputEl.rows = 1; inputEl.maxLength = MAX; inputEl.placeholder = ph; inputEl.setAttribute('aria-label', ph);
    if (isMsg) inputEl.setAttribute('data-kh', 'msg');
    sendEl = el('button', 'kh-send', isMsg ? T.msgSend : T.send); sendEl.type = 'button';
    row.appendChild(inputEl); row.appendChild(sendEl); footEl.appendChild(row);
    const meta = el('div', 'kh-meta'); cntEl = el('span', '', '0 / ' + MAX);
    if (isMsg) {
      const c = el('button', 'kh-cancel', T.cancel); c.type = 'button';
      c.addEventListener('click', () => { if (busy) return; mode = 'ai'; drawFoot(); });
      meta.appendChild(c);
    } else meta.appendChild(el('span', '', ''));
    meta.appendChild(cntEl); footEl.appendChild(meta);
    const grow = () => { inputEl.style.height = '44px'; inputEl.style.height = Math.min(isMsg ? 150 : 110, Math.max(44, inputEl.scrollHeight + 2)) + 'px'; cntEl.textContent = inputEl.value.length + ' / ' + MAX; sendEl.disabled = busy || !inputEl.value.trim(); };
    inputEl.addEventListener('input', grow);
    // 직접 질문은 Enter 로 보낸다. 운영자에게 보내는 글은 Enter 가 줄바꿈이고 버튼으로만 보낸다(실수로 보내지 않게)
    if (!isMsg) inputEl.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); submit(); } });
    sendEl.addEventListener('click', submit);
    grow();
  }
  function submit() {
    if (!inputEl || busy) return;
    const v = inputEl.value; if (!v.trim()) return;
    if (mode === 'msg') { sendMsg(v); return; }
    inputEl.value = ''; inputEl.dispatchEvent(new Event('input')); ask(v);
  }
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
      const txt = d.text.slice(0, 2000), flagged = d.flagged === 'self' || d.flagged === 'threat' || d.flagged === 'word';
      if (d.lock === true) { lockDay = sydDay(); }
      if (flagged) {            // 서버가 AI 에 보내지 않고 정해 둔 글로 답한 것 — 다음 질문의 앞 대화로 보내지 않는다. 버튼 답을 다시 보여 준다(자해 안내는 빼고)
        mine.k = 'flag';
        push({ r: 'a', t: txt, k: 'flag', h: d.handoff === true, q: d.flagged !== 'self' });
      } else if (typeof d.quick === 'number') {   // 고르기(Haiku 5.5)가 버튼 답으로 끝낸 것 — 버튼을 누른 것과 같게 다룬다(앞 대화로 보내지 않는다)
        mine.k = 'quick';
        push({ r: 'a', t: txt, k: 'quick', h: d.handoff === true });
      } else {
        push({ r: 'a', t: txt, k: 'ai', h: d.handoff === true, p: true });
      }
      if (d.lock === true) drawFoot();
    } catch (e) {
      clearInterval(tick); w.remove();
      mine.k = 'fail';                                  // 답을 받지 못한 질문은 다음 질문의 앞 대화로 보내지 않는다
      const det = (e && e.details && typeof e.details === 'object') ? e.details : {};   // 서버가 알려 준 것 — h: 운영자 문의 버튼 · lock: 그날은 버튼만 · off: 쉬는 중
      if (det.lock === true) lockDay = sydDay();
      if (det.off === true) aiOff = true;
      const et = errText(e);
      push({ r: 'e', t: et, k: 'sys', h: det.h === true || et === T.busy, p: true });   // 답을 드리지 못했으면 운영자에게 남길 수 있게(적은 질문을 옮겨 준다)
      if (det.lock === true || det.off === true) drawFoot();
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
  // 그 대화에서 내가 AI 에 물었던 것(최근 3개) — 운영자에게 보내는 글의 칸에 미리 넣어 준다(고쳐 쓸 수 있다)
  function lastQs() { return msgs.filter(m => m.r === 'u' && (m.k === 'ai' || m.k === 'fail')).slice(-3).map(m => m.t).join('\n\n').slice(0, M_MAX); }
  // 문의하기 화면으로(방문자 · 여기서 보내지 못한 글). body 가 있으면 그 글을 문의하기 화면의 칸에 옮겨 준다
  function goContact(body) {
    if (typeof body === 'string' && body.trim()) { try { sessionStorage.setItem(SS_DRAFT, JSON.stringify({ subject: T.draftSubject, body: body.slice(0, 2000) })); } catch (_) {} }
    if (onContact()) { close(); applyDraft(); } else { location.href = 'contact.html'; }
  }
  // 이 창에서 운영자에게 글 남기기 — 입력 칸을 '운영자에게 보내는 글'로 바꾼다(AI 로 가지 않는다)
  function toOp(withDraft) {
    if (!user || !user.email) { goContact(withDraft ? lastQs() : ''); return; }   // 회신받을 이메일이 있어야 한다
    mode = 'msg'; drawFoot();
    if (!inputEl) return;
    if (withDraft) { const d = lastQs(); if (d) { inputEl.value = d; inputEl.dispatchEvent(new Event('input')); } }
    if (window.innerWidth > 640) { try { inputEl.focus(); } catch (_) {} }
    scrollDown();
  }
  // 이 브라우저에서 보낸 횟수(1분에 한 번 · 하루 5번) — 받은편지함에 같은 글이 쏟아지지 않게. 넘으면 문의하기 화면을 안내한다
  function guard() {
    let d = null; try { d = JSON.parse(localStorage.getItem(LS_MSG) || 'null'); } catch (_) {}
    const day = sydDay(), now = Date.now();
    const n = d && d.day === day && typeof d.n === 'number' ? d.n : 0, last = d && typeof d.last === 'number' ? d.last : 0;
    if (n >= MSG_DAY_MAX) return 'max';
    if (last && now >= last && now - last < MSG_GAP_MS) return 'wait';
    return '';
  }
  function mark() {
    let d = null; try { d = JSON.parse(localStorage.getItem(LS_MSG) || 'null'); } catch (_) {}
    const day = sydDay();
    try { localStorage.setItem(LS_MSG, JSON.stringify({ day, n: (d && d.day === day && typeof d.n === 'number' ? d.n : 0) + 1, last: Date.now() })); } catch (_) {}
  }
  // reCAPTCHA v3 토큰 — 문의하기 화면과 같은 확인(Formspree 가 운영자의 비밀 키로 검증한다). 받지 못하면 '' → 문의하기 화면으로 안내한다
  //   토큰을 받는 길이 둘 있다: ① execute(키) — api.js?render=<키> 를 실은 화면(문의하기 화면)에서 된다
  //                           ② 보이지 않는 위젯을 하나 그려 execute(위젯) — App Check 가 api.js 를 실어 둔 다른 화면에서 쓴다(App Check 가 쓰는 방식과 같다)
  //   화면에 맞는 길을 먼저 해 보고, 5초 안에 토큰이 없으면 다른 길을 해 본다(한쪽이 답 없이 멈춰 있어도 기다리기만 하지 않게 — 12-07a).
  function rcToken() {
    const str = t => (typeof t === 'string' ? t : '');
    const within = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(''), ms))]);
    const byKey = g => new Promise(r => {
      try { const p = g.execute(RC_KEY, { action: RC_ACTION }); if (p && typeof p.then === 'function') p.then(t => r(str(t)), () => r('')); else r(''); } catch (_) { r(''); }
    });
    const byWidget = g => new Promise(r => {
      try {
        if (rcWidget === null) { const box = document.createElement('div'); box.style.display = 'none'; document.body.appendChild(box); rcWidget = g.render(box, { sitekey: RC_KEY, size: 'invisible' }); }
        Promise.resolve(g.execute(rcWidget, { action: RC_ACTION })).then(t => r(str(t)), () => r(''));
      } catch (_) { r(''); }
    });
    return new Promise(resolve => {
      let done = false;
      const fin = t => { if (done) return; done = true; clearTimeout(timer); resolve(str(t)); };
      const timer = setTimeout(() => fin(''), 15000);
      const run = () => {
        const g = window.grecaptcha;
        if (!g || typeof g.ready !== 'function') { fin(''); return; }
        try {
          g.ready(async () => {
            let keyed = false; try { keyed = !!document.querySelector('script[src*="recaptcha/api.js?render=' + RC_KEY + '"]'); } catch (_) {}
            const order = keyed ? [byKey, byWidget] : [byWidget, byKey];
            let t = await within(order[0](g), 5000);
            if (!t) t = await within(order[1](g), 5000);
            fin(t);
          });
        } catch (_) { fin(''); }
      };
      if (window.grecaptcha && typeof window.grecaptcha.ready === 'function') { run(); return; }
      try {   // 광고 차단 등으로 아직 실리지 않은 화면 — 직접 싣는다
        const sc = document.createElement('script'); sc.src = 'https://www.google.com/recaptcha/api.js?render=explicit'; sc.async = true;
        sc.onload = run; sc.onerror = () => fin('');
        document.head.appendChild(sc);
      } catch (_) { fin(''); }
    });
  }
  // 운영자에게 보내기 — 문의하기 화면이 보내는 것과 같은 칸 이름으로 같은 접수처에 보낸다(AI 로는 가지 않는다)
  async function sendMsg(raw) {
    const text = String(raw).replace(/\r\n?/g, '\n').trim();
    if (!text || busy || !user) return;
    if (!user.email) { goContact(text); return; }
    if (text.length > M_MAX) { push({ r: 'e', t: T.msgTooLong, k: 'sys' }); return; }
    const g = guard();
    if (g === 'wait') { push({ r: 'e', t: T.msgWait, k: 'sys' }); return; }
    if (g === 'max') { push({ r: 'e', t: T.msgMax, k: 'sys', h: true, c: true, d: text }); save(); return; }
    setBusy(true);
    const w = el('div', 'kh-msg kh-msg--w', T.msgSending); bodyEl.appendChild(w); scrollDown();
    let sent = false;
    try {
      const token = await rcToken();
      if (token) {
        const fd = new FormData();
        fd.append('_subject', '[KoAus 문의 · AI 도우미] 홈페이지에서 새로운 문의가 접수되었습니다.');
        fd.append('inquiry_code', 'helper'); fd.append('inquiry_type', 'helper');
        fd.append('title', T.msgSubject); fd.append('email', user.email); fd.append('message', text);
        fd.append('g-recaptcha-response', token);
        const res = await fetch(FORM_URL, { method: 'POST', body: fd, headers: { Accept: 'application/json' } });
        sent = !!(res && res.ok);
      }
    } catch (_) { sent = false; }
    w.remove();
    if (sent) {
      mark();
      push({ r: 'u', t: text, k: 'msg' }); push({ r: 'a', t: T.msgDone, k: 'sys' });
      mode = 'ai'; busy = false; drawFoot();
    } else {   // 적은 글은 칸에 그대로 둔다. 문의하기 화면으로 옮겨 갈 수 있게 버튼을 붙인다
      push({ r: 'e', t: T.msgFail, k: 'sys', h: true, c: true, d: text });
      setBusy(false);
    }
    save();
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
    rb.addEventListener('click', () => { if (busy) return; msgs = []; mode = 'ai'; save(); drawAll(); drawFoot(); });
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
        if (lastUid === undefined) { restore(); } else if (uid !== lastUid) { msgs = []; call = null; lockDay = ''; aiOff = false; save(); }   // 계정이 바뀌면 대화를 지운다
        if (!user || uid !== lastUid) mode = 'ai';
        lastUid = uid;
        if (panel) { drawAll(); drawFoot(); }
      });
    } catch (_) { authKnown = true; }
    if (onContact()) applyDraft();
  }

  window.koausHelper = { open: () => open(), close: () => close() };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
})();
