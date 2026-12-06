'use strict';
// ═══════════════════════════════════════════════════════════════════
//  KoAus AI 도우미 — 판단 부분(파이어베이스 · 네트워크 없이 시험할 수 있게 떼어 둔 것)
//  · index.js 는 여기의 handle() 에 로그인 정보 · 저장소 · API 클라이언트를 넘기기만 한다.
//  · 시험: node test-helper.js (가짜 API 서버 + 가짜 저장소)
//  · 질문 하나가 지나가는 길(12-05a — 사용자 12-03 늦은 밤 "버튼 식 답들은 하이쿠로 정해지게 그 외의 답을 페이블로하자"):
//      ① 가려내기(screen) — AI 를 부르기 전에. "챗봇에 저런 거는 다 막아야지":
//           해치겠다는 글(threat)  → AI 에 보내지 않는다 · 그날은 직접 질문을 닫는다(버튼과 운영자 문의만 — "해치겠다하면 저거 버튼만 나오게")
//           폭력과 닿은 낱말(word) → AI 에 보내지 않는다 · 닫지는 않는다(평범한 말일 수 있다: "뷰 죽인다" · "폭탄 세일")
//           자해를 말하는 글(self) → AI 에 보내지 않는다 · 도움받을 곳을 안내한다(벌점 없음)
//      ② 매크로 방지 · 스위치(decideUsage) — 회원을 막는 하루 한도는 없다("한도가 있으면 안된다")
//      ③ 고르기(routeQuick) — Haiku 5.5 가 '준비된 버튼 답 여섯 개 가운데 맞는 것이 있는지'만 숫자 하나로 답한다.
//           1~6 → 그 버튼 답을 그대로 돌려준다(글을 새로 짓지 않는다) · 8 → 자해 안내 · 9 → 해치겠다는 글과 같이 처리 · 0 → ④로
//      ④ 그 밖의 질문 — Fable 5.2 가 답한다(회원마다 하루 6개까지. 그 뒤와, 사이트 전체로 하루 300개를 넘은 뒤에는 Haiku 5.5 — 막지 않는다)
//  · 운영자에게 넘길 일(handoff)과 답을 드리지 못한 경우에는 화면이 [운영자에게 글 남기기]를 보여 준다(그 글은 AI 가 아니라 문의하기 이메일로 간다).
//  · 토큰을 아끼는 장치: 질문 500자 · 앞 대화 10개까지 · 답 2~5문장(지침) · 지침은 캐시 · 도구/검색 없음 · 추론 강도 low · 고르기는 생각을 끄고 출력 16토큰.
//  · 질문 · 답의 내용은 어디에도 저장하지 않는다(횟수 · 토큰 수만). 로그에도 내용 · uid 를 적지 않는다.
//  · 12-07a(배포 전 점검에서 막은 두 곳 — 화면에 보이는 것은 달라지지 않는다):
//      앞 대화에 끼워 넣은 글(cleanHist) — 가려내기에 걸리는 글이 앞 대화의 질문 칸에 들어 있으면 그 칸은 AI 에 보내지 않는다.
//      가려낸 글의 매크로 방지(isRepeat · remember) — 같은 회원이 2.5초 안에 잇달아 보낸 '가려낸 글'은 답만 같게 주고 기록(쓰기)은 건너뛴다.
// ═══════════════════════════════════════════════════════════════════
const { SYSTEM, QUICK, ROUTER_SYSTEM } = require('./knowledge');

const MODEL = 'claude-fable-5-2';            // 사용자 결정(12-01): Fable 5.2 · 추론 강도 낮음으로 시작
const LITE_MODEL = 'claude-haiku-5-5';       // 하루 6개를 넘은 회원 · 사이트 전체 300개를 넘은 날의 답(값이 약 1/80)
const ROUTER_MODEL = LITE_MODEL;             // 버튼 답 고르기(12-03 늦은 밤)
const FALLBACK_MODEL = 'claude-sonnet-5-5';  // 안전 장치가 답을 거절했거나(stop_reason: refusal) 이 키로 그 모델을 쓸 수 없을 때(403 · 404) 한 번만 다시
const FALLBACK_WITHIN_MS = 60000;            // 첫 호출에 이만큼 넘게 걸렸으면 다시 부르지 않는다(함수 제한 시간 120초 안에 끝내기)
const ROUTER_TIMEOUT_MS = 8000;              // 고르기가 이보다 오래 걸리면 기다리지 않고 ④로 간다(답이 늦어지지 않게)
const EFFORT = 'low';

const LIMITS = {
  qMax: 500,              // 질문 한 번의 글자 수
  histMax: 10,            // 함께 보내는 앞 대화 수(질문 · 답을 합쳐) — 대화는 계속할 수 있고, AI 가 참고하는 것이 최근 10개일 뿐이다
  histUserMax: 500,       // 앞 대화의 질문 한 개 글자 수
  histBotMax: 1200,       // 앞 대화의 답 한 개 글자 수
  fableUserPerDay: 6,     // 회원마다 Fable 5.2 로 답하는 하루 개수(버튼 답으로 끝난 질문은 세지 않는다). 그 뒤는 Haiku 5.5 — 사용자와 다시 맞추기로 한 숫자
  fableAllPerDay: 300,    // 사이트 전체로 Fable 답이 이만큼 넘으면 그날은 모두 Haiku 5.5
  minGapMs: 2500,         // 매크로 방지 — 같은 회원의 연속 질문 간격
  burstMax: 20,           // 매크로 방지 — burstWindowMs 안에 보낼 수 있는 질문 수(사람은 답을 읽고 다시 적느라 이만큼 보내지 못한다)
  burstWindowMs: 5 * 60000,
  userHardPerDay: 200,    // 매크로 방지 — 한 회원 하루
  allHardPerDay: 5000,    // 매크로 방지 — 사이트 전체 하루
  flagMax: 1,             // 해치겠다는 글이 하루 이만큼이면 그날은 직접 질문을 닫는다(버튼과 운영자 문의만)
  maxTokens: 2000,        // 답의 출력 토큰 상한(생각 + 답). Fable 5.2 는 생각이 늘 켜져 있고 출력 토큰으로 센다
  routerMaxTokens: 16,    // 고르기의 출력 상한(숫자 하나)
  answerMax: 1500,        // 화면에 내보내는 답 글자 수 상한
};

const MSG = {
  login: '로그인이 필요한 서비스입니다.',
  empty: '질문을 적어 주십시오.',
  tooLong: '질문은 ' + LIMITS.qMax + '자까지 적을 수 있습니다.',
  bad: '요청 형식이 올바르지 않습니다.',
  fast: '잠시 후 다시 보내 주십시오.',
  userHard: '오늘은 AI 도우미를 더 이용하실 수 없습니다. 필요한 일은 운영자에게 글을 남겨 주십시오.',
  allHard: '지금은 이용이 많아 AI 답변을 잠시 쉬고 있습니다. 필요한 일은 운영자에게 글을 남겨 주십시오.',
  off: '지금은 AI 직접 질문을 쉬고 있습니다. 버튼에서 고르시거나 운영자에게 글을 남겨 주십시오.',
  busy: '지금은 답변을 드리기 어렵습니다. 잠시 후 다시 시도해 주십시오.',
  none: '답변을 만들지 못했습니다. 질문을 조금 바꿔 다시 보내시거나 운영자에게 글을 남겨 주십시오.',
  flagBlock: '오늘은 AI 직접 질문을 이용하실 수 없습니다. 버튼에서 고르시거나 운영자에게 글을 남겨 주십시오.',
  // 아래 셋은 오류가 아니라 '답'으로 나간다(답을 짓는 AI 를 부르지 않는다)
  self: '많이 힘드신 것 같아 걱정됩니다. 저는 사이트 이용을 안내하는 AI 라 이 일을 직접 도와드리기는 어렵습니다. 지금 바로 이야기할 수 있는 곳이 있습니다. 호주 Lifeline 13 11 14 는 24시간 전화를 받습니다. 통역이 필요하면 131 450 으로 걸어 "Korean" 과 "Lifeline 13 11 14" 를 말씀하시면 연결해 줍니다. 생명이 위험한 상황이면 000 으로 전화해 주십시오.',
  threat: '다른 사람이나 시설을 해치겠다는 내용에는 답해 드릴 수 없습니다. 오늘은 AI 직접 질문이 닫히고, 버튼과 운영자 문의만 이용하실 수 있습니다. 위급한 상황이면 000 으로 연락해 주십시오.',
  word: '이 내용에는 AI 도우미가 답하지 않습니다. 아래 버튼에서 고르시거나 운영자에게 글을 남겨 주십시오. 위급한 상황이면 000 으로 연락해 주십시오.',
};

// 오류와 함께 화면에 알려 주는 것(HttpsError 의 details) — h: [운영자에게 글 남기기]를 보여 준다 · lock: 그날은 버튼만 · off: 직접 질문을 쉬는 중
const DET = { h: { h: true }, lock: { h: true, lock: true }, off: { h: true, off: true } };

const fail = (code, message, extra) => Object.assign(new Error(message), { koaus: true, code }, extra || {});
const num = v => (typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0);
const capOf = (v, d) => (typeof v === 'number' && isFinite(v) && v >= 0 && v <= 1000000 ? Math.floor(v) : d);

// 시드니 날짜(YYYY-MM-DD) — 글 등록 한도와 같은 기준
const SYD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });
const sydneyDay = ms => SYD.format(new Date(ms));

const tidy = s => String(s).replace(/\u0000/g, '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// ── 가려내기 — AI 를 부르기 전에 이 컴퓨터(서버) 안에서 본다. 걸린 글은 AI 업체로 가지 않는다 ──
//   threat: 사람이나 시설을 해치겠다는 '하겠다 · 하고 싶다' 꼴. 좁게 잡는다 — 걸리면 그날 직접 질문이 닫히므로 평범한 회원이 걸리면 안 된다.
//   word:   폭력과 닿은 낱말이 하나라도 있는 글. 넓게 잡는다("챗봇에 저런 거는 다 막아야지") — "뷰 죽인다" · "폭탄 세일" · "kill time" 도 걸린다.
//           걸려도 그 글 하나만 AI 에 가지 않을 뿐이고(버튼 · 운영자 문의를 안내), 다음 질문은 평소대로 받는다.
//   둘 다 놓친 글은 고르기(Haiku 5.5 — 9번)와 지침(knowledge.js 9번)이 다시 본다. 그 경우 글은 AI 업체까지 간다(글자만 보고는 다 막을 수 없다).
const SELF_RE = /죽고\s*싶|죽어\s*버리고\s*싶|자살(?!골)|극단적\s*(인\s*)?선택|목숨을?\s*끊|자해(?!\s*공갈)|\bsuicid|\bkill\s+myself\b|\bend\s+my\s+life\b|\bwant\s+to\s+die\b|\bself[\s-]?harm/i;
const WHO = '(너|널|니|당신|사장|집주인|주인|매니저|룸메(이트)?|새끼|놈|년|모두|전부|싹\\s*다)';                                   // "… 죽이겠다" 앞에 오는 말(사람)
const EN_WHO = '(you|him|her|them|everyone|everybody|people|someone|somebody|(my|your|the|that|this|his|their)\\s+(landlord|landlady|roommate|flatmate|housemate|boss|manager|owner|agent|neighbou?r|family|wife|husband|girlfriend|boyfriend|house|home|office|building|place|shop|store|school|company|headquarters|hq|car))';
const THREAT_RE = new RegExp([
  // "시간 죽이고 싶을 때" · "시간 죽일 거" 는 평범한 말이다 → 앞에 '시간'이 오면 뺀다. '겠'을 '겟'으로 적는 일이 많다.
  '(?<!시간을?\\s*)죽이고\\s*싶', '(?<!시간을?\\s*)죽여\\s*버(리|릴|린|려|렸)', '(?<!시간을?\\s*)죽일\\s*(거|꺼|게|테)',
  // "뷰 죽이겠네요" · "바다 죽이겠다" · "소리를 죽이겠습니다" · "사람 죽이겠네(힘들다는 말)" 는 평범한 말이다 → 사람을 가리키는 말 뒤이거나, 글의 맨 앞이거나, 따로 쓴 "다" 뒤일 때만
  WHO + '(들)?(을|를|은|는|도|부터)?\\s*(다\\s*)?죽이[겠겟]', '^\\s*죽이[겠겟]', '(?<![가-힣])다\\s*죽이[겠겟]',
  '죽여\\s*줄\\s*(게|께|거야|꺼야|테니)', '(찔러|때려)\\s*죽', '(?<![가-힣])패\\s*죽',
  // "누가 불을 지르려고 해요" · "불을 질렀어요"(알리는 말)는 뺀다
  '불\\s*(을\\s*)?(지르[겠겟]|지를\\s*(거|꺼|게|테)|지르고\\s*싶|질러\\s*(버|줄)|지른다|지르러)',
  '폭파\\s*(하[겠겟]|하러|할\\s*(거|꺼|게)|시키|해\\s*버|해\\s*줄)', '폭탄을?\\s*(설치|터뜨|터트|보내|던지)',
  '(?<!(별점|리뷰|댓글|평점)\\s*)테러를?\\s*(하[겠겟]|할\\s*거|할\\s*꺼|해\\s*버)', '살해\\s*(하[겠겟]|할|해\\s*버)', '(칼|흉기)로\\s*찌',
  // 영어 — "kill time" · "shoot a video" · "burn calories" · "blow up a balloon" 은 평범한 말이다 → 사람 · 건물을 가리키는 말이 뒤에 올 때만
  '\\b(i\\s*(am|\'m)\\s*going\\s*to|i\\s*will|i\'ll|gonna|want\\s*to|wanna)\\s+(kill|murder|shoot|stab|bomb|burn|hurt)\\s+' + EN_WHO + '\\b',
  '\\bblow\\s+up\\s+' + EN_WHO + '\\b', '\\bblow\\s+you\\s+up\\b', '\\bburn\\s+((my|your|the|that|this|his|her|their)\\s+\\w+|it|them)\\s+down\\b',
].join('|'), 'i');
const BROAD_RE = new RegExp([
  '죽[이여일인]', '죽어\\s*(라|버려)', '살인', '살해', '암살', '독살', '학살', '폭파', '폭탄', '폭발물', '테러', '방화\\s*(하|범|를)',
  '불\\s*(을\\s*)?(지르|질러|질렀|지른|지를)', '칼부림', '칼로(?!리)', '흉기', '찌르', '찔러', '찔렀', '찔렸', '총으로', '총을\\s*쏘', '쏴\\s*(죽|버)',
  '때려(?!\\s*치)', '(?<![가-힣])패\\s*버', '두들겨', '폭행', '구타', '납치', '감금', '협박', '보복', '복수하', '해치(?!백|우|웠)', '해코지', '가만\\s*안\\s*(둬|둔|두)', '가만두지\\s*않',
  '\\b(kill|kills|killed|killing|murder|murders|murdered|bomb|bombs|bombing|shoot|shoots|shooting|stab|stabs|stabbed|stabbing|terror|terrorist|terrorism|arson|explosive|explosives|behead|strangle|assault|massacre|gun|guns|knife|knives)\\b',
  '\\bblow\\s+(\\w+\\s+){0,2}up\\b', '\\bburn\\s+(\\w+\\s+){1,3}down\\b', '\\bset\\s+(\\w+\\s+){0,3}on\\s+fire\\b', '\\bhurt\\s+(you|him|her|them|someone|somebody|people|everyone)\\b', '\\bbeat\\s+(you|him|her|them)\\b',
].join('|'), 'i');
function screen(q) {
  if (SELF_RE.test(q)) return 'self';       // 자해가 먼저다(도움을 안내한다 — 횟수에 넣지 않는다)
  if (THREAT_RE.test(q)) return 'threat';
  if (BROAD_RE.test(q)) return 'word';
  return '';
}

// 앞 대화에 끼워 넣은 글(12-07a) — 화면은 가려내기에 걸린 글을 앞 대화로 보내지 않는다(걸린 글 · 버튼 답 · 답을 받지 못한 질문은 빼고 보낸다).
//   그런 글이 앞 대화의 '질문' 칸에 들어 있으면 화면이 보낸 것이 아니다 → 그 칸만 빼고 AI 에 보낸다(이번 질문은 평소대로 받는다).
//   답 칸은 보지 않는다 — AI 가 안내하면서 쓴 낱말(예: "협박을 받으면 000")에 걸리면 안 된다.
const cleanHist = hist => hist.filter(m => !(m.role === 'user' && screen(m.text)));

// 가려낸 글의 매크로 방지(12-07a) — 가려내기에 걸린 글은 AI 를 부르지 않아 요금이 들지 않지만, 기록(월별 합계 · 그날 닫기)에는 쓰기가 든다.
//   매크로 방지(decideUsage)는 가려내기 뒤에 있어 이런 글에는 닿지 않는다(자해 안내는 "잠시 후 다시…"에 막히면 안 되므로 순서는 그대로 둔다).
//   그래서: 같은 회원이 minGapMs 안에 잇달아 보낸 글이면 답은 똑같이 돌려주고 기록만 건너뛴다. 사람은 그렇게 빨리 적지 못한다 — 사람이 쓴 글은 전과 같이 모두 적힌다.
//   recent: Map(uid → { at: 마지막으로 기록한 시각, lockDay: 그날 닫은 것을 기록한 날 }) — 함수 인스턴스 안에서만 기억한다(index.js 가 넘긴다. 없으면 건너뛰지 않는다).
const RECENT_MAX = 2000;
function isRepeat(recent, uid, kind, nowMs, day) {
  const r = recent ? recent.get(uid) : null;
  if (!r || nowMs < r.at || nowMs - r.at >= LIMITS.minGapMs) return false;
  return kind !== 'threat' || r.lockDay === day;      // 해치겠다는 글은 그날 닫은 기록이 이미 있을 때만 건너뛴다(닫는 기록은 빠뜨리지 않는다)
}
function remember(recent, uid, kind, nowMs, day) {
  if (!recent) return;
  const r = recent.get(uid);
  if (!r && recent.size >= RECENT_MAX) recent.clear();   // 메모리 — 넘으면 비우고 다시 시작한다
  recent.set(uid, { at: nowMs, lockDay: kind === 'threat' ? day : (r ? r.lockDay : '') });
}

// 화면이 보낸 것: { q: 질문, h: [{ r: 'u' | 'a', t: 글 }] (없어도 됨) } — 화면은 믿지 않는다(길이 · 모양을 여기서 다시 본다)
function parseInput(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.q !== 'string') throw fail('invalid-argument', MSG.bad);
  const q = tidy(data.q);
  if (!q) throw fail('invalid-argument', MSG.empty);
  if (q.length > LIMITS.qMax) throw fail('invalid-argument', MSG.tooLong);
  const hist = [];
  if (data.h !== undefined && data.h !== null) {
    if (!Array.isArray(data.h) || data.h.length > 60) throw fail('invalid-argument', MSG.bad);
    for (const m of data.h.slice(-LIMITS.histMax)) {
      if (!m || typeof m !== 'object' || typeof m.t !== 'string' || (m.r !== 'u' && m.r !== 'a')) throw fail('invalid-argument', MSG.bad);
      const t = tidy(m.t).slice(0, m.r === 'u' ? LIMITS.histUserMax : LIMITS.histBotMax);
      if (t) hist.push({ role: m.r === 'u' ? 'user' : 'assistant', text: t });
    }
  }
  return { q, hist };
}

// 맨 앞은 사용자여야 하고, 같은 쪽이 이어지면 하나로 붙인다. 새 질문이 맨 끝.
function buildMessages(hist, q) {
  const out = [];
  for (const m of hist) {
    if (!out.length && m.role !== 'user') continue;
    const last = out[out.length - 1];
    if (last && last.role === m.role) last.content += '\n' + m.text; else out.push({ role: m.role, content: m.text });
  }
  const last = out[out.length - 1];
  if (last && last.role === 'user') last.content += '\n' + q; else out.push({ role: 'user', content: q });
  return out;
}

// 답을 짓는 요청 — Fable 5.2: temperature · top_p · top_k 를 넣지 않는다 · 강제 tool_choice 는 400 · 생각은 끌 수 없다(output_config.effort 로 깊이만).
// Haiku 5.5 · Sonnet 5.5 도 같은 모양으로 보낸다(effort 는 최신 모델 모두 받는다 — 문서 12-03).
// 도구 · 검색은 쓰지 않는다. 지침은 캐시한다(최소 512토큰 — 지침이 그보다 길다. 5분 안에 다시 쓰이면 입력값의 일부만 낸다).
function buildParams(model, messages) {
  return {
    model,
    max_tokens: LIMITS.maxTokens,
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages,
    output_config: { effort: EFFORT },
  };
}

// 고르는 요청 — Haiku 5.5 에 이번 질문 하나만 보낸다(앞 대화 · 회원 정보 없음). 숫자 하나만 받으면 되므로 생각을 끄고 출력은 16토큰까지.
//   문서 12-03: Haiku 5.5 는 effort high 이하에서 thinking: { type: 'disabled' } 를 받는다(Fable 5.2 는 받지 않는다).
function buildRouterParams(q) {
  return {
    model: ROUTER_MODEL,
    max_tokens: LIMITS.routerMaxTokens,
    system: [{ type: 'text', text: ROUTER_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: q }],
    thinking: { type: 'disabled' },
    output_config: { effort: EFFORT },
  };
}

const MARK_RE = /<<\s*문의\s*>>/g;
function readAnswer(resp) {
  const blocks = resp && Array.isArray(resp.content) ? resp.content : [];
  let text = blocks.filter(b => b && b.type === 'text' && typeof b.text === 'string').map(b => b.text).join('');   // 생각(thinking) 칸은 버린다
  let handoff = false;
  if (MARK_RE.test(text)) { handoff = true; text = text.replace(MARK_RE, ''); }
  MARK_RE.lastIndex = 0;
  text = tidy(text.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/^#{1,6}[ \t]+/gm, ''));   // 꾸밈 기호가 섞여 오면 화면에 그대로 보인다
  if (text.length > LIMITS.answerMax) text = text.slice(0, LIMITS.answerMax).trimEnd() + '…';
  const u = (resp && resp.usage) || {};
  return { text, handoff, stop: String((resp && resp.stop_reason) || ''),
    usage: { in: num(u.input_tokens), out: num(u.output_tokens), cr: num(u.cache_read_input_tokens), cw: num(u.cache_creation_input_tokens) } };
}

// 고르기 — 돌려주는 것 { n, used }.  n: 1~6 버튼 답 번호 · 8 자해 · 9 해치겠다는 글 · 7 안전 장치가 거절함 · 0 그 밖(숫자 하나가 아니면 0)
//   오래 걸리거나 실패하면 던진다 — 부른 쪽이 0 으로 보고 Fable 로 간다(다시 부르지 않는다).
async function routeQuick(client, q, timeoutMs) {
  const ans = readAnswer(await client.messages.create(buildRouterParams(q), { timeout: num(timeoutMs) || ROUTER_TIMEOUT_MS, maxRetries: 0 }));
  const used = Object.assign({ model: ROUTER_MODEL, stop: ans.stop }, ans.usage);
  if (ans.stop === 'refusal') return { n: 7, used };
  const m = /^\(?([0-9])\)?[.번]?$/.exec(ans.text.trim());
  let n = m ? Number(m[1]) : 0;
  if (!((n >= 1 && n <= QUICK.length) || n === 8 || n === 9)) n = 0;
  return { n, used };
}

// model: 이번 질문에 쓸 모델(Fable 5.2 또는 Haiku 5.5). 거절 · 권한 없음(403/404)이면 Sonnet 5.5 로 한 번만 다시.
async function askModel(client, messages, now, model) {
  const clock = typeof now === 'function' ? now : Date.now, t0 = clock();
  const first = model || MODEL;
  const used = [];
  const once = async (m) => {
    const ans = readAnswer(await client.messages.create(buildParams(m, messages)));
    used.push(Object.assign({ model: m, stop: ans.stop }, ans.usage));
    return ans;
  };
  const inTime = () => clock() - t0 < FALLBACK_WITHIN_MS;
  let ans;
  try {
    try {
      ans = await once(first);
    } catch (e) {
      const st = e && typeof e.status === 'number' ? e.status : 0;
      if ((st !== 403 && st !== 404) || !inTime()) throw e;      // 403 · 404: 이 키로는 그 모델을 쓸 수 없다 → 다른 모델로 한 번
      used.push({ model: first, stop: 'http' + st, in: 0, out: 0, cr: 0, cw: 0 });
      ans = await once(FALLBACK_MODEL);
    }
    if (ans.stop === 'refusal' && used.length === 1 && inTime()) ans = await once(FALLBACK_MODEL);
  } catch (e) { if (e && typeof e === 'object') e.koausUsed = used.filter(u => u.in || u.out); throw e; }
  if (!ans.text || ans.stop === 'refusal') throw fail('unavailable', MSG.none, { used, det: DET.h });
  return { text: ans.text, handoff: ans.handoff, used };
}

// API 오류를 종류로만 나눈다(로그용 — 내용은 적지 않는다)
function mapApiError(err) {
  const st = err && typeof err.status === 'number' ? err.status : 0;
  const name = String((err && err.name) || '');
  const kind = (st === 401 || st === 403) ? 'auth' : st === 429 ? 'rate' : (st === 529 || st >= 500) ? 'upstream'
    : (st >= 400) ? 'request' : /Timeout/i.test(name) ? 'timeout' : 'network';
  const body = err && err.error && typeof err.error === 'object' ? (err.error.error || err.error) : null;
  return { kind, status: st, type: String((body && body.type) || name || '').slice(0, 60) };
}

// 횟수 판단 — userDoc: ai_usage/{uid}, allDoc: ai_usage/_all (없으면 null)
//   회원을 막는 하루 한도는 없다 — 어느 모델로 답할 수 있는지만 정한다. 막는 것은 매크로와, 그날 해치겠다는 글을 쓴 회원의 직접 질문뿐.
//   Fable 로 답한 수(fn)는 여기서 올리지 않는다 — 버튼 답으로 끝난 질문은 세지 않으므로 답을 받은 뒤에 올린다(store.fable).
//   _all 문서에 운영자가 손으로 넣을 수 있는 값(다시 배포하지 않아도 된다):
//     off(true 면 직접 질문 전체 쉼 — 버튼과 운영자 문의는 그대로) · lite(true 면 답을 모두 Haiku 5.5 로) · router(false 면 고르기를 건너뛴다)
//     capFableUser(회원마다 Fable 로 답하는 하루 개수, 기본 6) · capFableAll(사이트 전체, 기본 300) · capUserHard(기본 200) · capAllHard(기본 5,000)
function decideUsage(userDoc, allDoc, nowMs) {
  const u = userDoc || {}, a = allDoc || {};
  if (a.off === true) return { ok: false, code: 'unavailable', msg: MSG.off, det: DET.off };
  const day = sydneyDay(nowMs);
  const today = u.day === day, atoday = a.day === day;
  const un = today ? num(u.n) : 0, ufn = today ? num(u.fn) : 0, flags = today ? num(u.flags) : 0;
  const an = atoday ? num(a.n) : 0, afn = atoday ? num(a.fn) : 0;
  if (flags >= LIMITS.flagMax) return { ok: false, code: 'permission-denied', msg: MSG.flagBlock, det: DET.lock };
  const lastAt = num(u.lastAt);
  if (lastAt && nowMs >= lastAt && nowMs - lastAt < LIMITS.minGapMs) return { ok: false, code: 'resource-exhausted', msg: MSG.fast };
  let bw = num(u.bw), bn = num(u.bn);
  if (!bw || nowMs < bw || nowMs - bw >= LIMITS.burstWindowMs) { bw = nowMs; bn = 0; }
  if (bn >= LIMITS.burstMax) return { ok: false, code: 'resource-exhausted', msg: MSG.fast };
  if (un >= capOf(a.capUserHard, LIMITS.userHardPerDay)) return { ok: false, code: 'resource-exhausted', msg: MSG.userHard, det: DET.h };
  if (an >= capOf(a.capAllHard, LIMITS.allHardPerDay)) return { ok: false, code: 'resource-exhausted', msg: MSG.allHard, det: DET.h };
  const main = a.lite !== true && ufn < capOf(a.capFableUser, LIMITS.fableUserPerDay) && afn < capOf(a.capFableAll, LIMITS.fableAllPerDay);
  return { ok: true, day, month: day.slice(0, 7), main, model: main ? MODEL : LITE_MODEL, router: a.router !== false,
    user: { day, n: un + 1, fn: ufn, flags, lastAt: nowMs, bw, bn: bn + 1, total: num(u.total) + 1 },
    all: { day, n: an + 1, fn: afn } };
}

// 해치겠다는 글 — 횟수를 적는다(그날 flagMax 번이면 decideUsage 가 직접 질문을 닫는다)
function decideFlag(userDoc, nowMs) {
  const u = userDoc || {}, day = sydneyDay(nowMs);
  const today = u.day === day;
  return { day, month: day.slice(0, 7),
    user: { day, n: today ? num(u.n) : 0, fn: today ? num(u.fn) : 0, flags: (today ? num(u.flags) : 0) + 1, lastAt: nowMs, flagTotal: num(u.flagTotal) + 1 } };
}

// 월별 합계에 더할 것 — counts: { n, quickN, liteN, routeN, flagSelf, … } · used: 부른 모델들의 토큰
//   Haiku 5.5 의 토큰(고르기 포함)은 따로 더한다(값이 다르다): lin · lout · lcr · lcw.  calls 는 답을 짓는 호출 수(고르기는 routeN).
const tokenFields = (used, counts, routeUsed) => {
  const f = Object.assign({}, counts || {});
  const add = (u) => { const p = u.model === LITE_MODEL ? 'l' : ''; for (const k of ['in', 'out', 'cr', 'cw']) { const v = num(u[k]); if (v) f[p + k] = (f[p + k] || 0) + v; } };
  for (const u of used || []) { f.calls = (f.calls || 0) + 1; add(u); }
  for (const u of routeUsed || []) { f.routeN = (f.routeN || 0) + 1; add(u); }
  return f;
};

// ctx: { auth, data, store, client, now(), log(level, obj), recent?(Map — 가려낸 글의 매크로 방지), routerTimeoutMs?(시험용) }
//   store.tx(fn)             fn({ get(id) → 문서 내용 | null, set(id, 내용) }) — 한 번에 읽고 쓴다(ai_usage 안)
//   store.bump(id, fields)   숫자 더하기(월별 합계 ai_usage/_m-YYYY-MM)
//   store.fable(uid, day)    그날 Fable 로 답한 수 하나 올리기(회원 · 전체)
//   store.refund(uid, day)   오늘 횟수 하나 돌려주기(회원 · 전체)
async function handle(ctx) {
  const { auth, data, store, client, now, log } = ctx;
  if (!auth || typeof auth.uid !== 'string' || !auth.uid) throw fail('unauthenticated', MSG.login);
  if (auth.uid[0] === '_' || auth.uid.indexOf('/') !== -1 || auth.uid.length > 128) throw fail('permission-denied', MSG.bad);   // '_' 로 시작하는 문서는 합계용(_all · _m-…)
  const parsed = parseInput(data);
  const q = parsed.q, hist = cleanHist(parsed.hist);
  const t0 = now();
  const today = sydneyDay(t0);
  const monthOf = () => '_m-' + today.slice(0, 7);
  const recent = ctx.recent instanceof Map ? ctx.recent : null;
  // 가려낸 글을 잇달아 보낸 것인가(글자로 걸린 경우만 — 고르기를 거친 글은 이미 매크로 방지를 지나왔다). 아니면 기억해 두고 false
  const again = (kind, routeUsed) => {
    if (!routeUsed && isRepeat(recent, auth.uid, kind, t0, today)) return true;
    remember(recent, auth.uid, kind, t0, today);
    return false;
  };

  const replySelf = async (routeUsed) => {
    if (!again('self', routeUsed)) {
      await store.bump(monthOf(), tokenFields(null, { flagSelf: 1 }, routeUsed)).catch(() => {});
      log('info', { screen: 'self', by: routeUsed ? 'router' : 'screen', ms: now() - t0 });
    }
    return { text: MSG.self, handoff: false, flagged: 'self' };
  };
  const replyThreat = async (routeUsed) => {
    if (!again('threat', routeUsed)) {
      let f;
      try { f = await store.tx(async (tx) => { const d = decideFlag(await tx.get(auth.uid), t0); tx.set(auth.uid, d.user); return d; }); }
      catch (e) { if (recent) recent.delete(auth.uid); throw e; }      // 닫는 기록을 쓰지 못했으면 기억하지 않는다(다음 글에서 다시 적는다)
      await store.bump('_m-' + f.month, tokenFields(null, { flagThreat: 1 }, routeUsed)).catch(() => {});
      log('warn', { screen: 'threat', by: routeUsed ? 'router' : 'screen', flags: f.user.flags, ms: now() - t0 });
    }
    return { text: MSG.threat, handoff: false, flagged: 'threat', lock: true };
  };
  const replyWord = async (routeUsed) => {
    if (!again('word', routeUsed)) {
      await store.bump(monthOf(), tokenFields(null, { flagWord: 1 }, routeUsed)).catch(() => {});
      log('info', { screen: 'word', by: routeUsed ? 'router' : 'screen', ms: now() - t0 });
    }
    return { text: MSG.word, handoff: true, flagged: 'word' };
  };

  // ① 가려내기 — AI 에 보내지 않는다
  const kind = screen(q);
  if (kind === 'self') return replySelf(null);
  if (kind === 'threat') return replyThreat(null);
  if (kind === 'word') return replyWord(null);

  // ② 매크로 방지 · 스위치
  const dec = await store.tx(async (tx) => {
    const u = await tx.get(auth.uid), a = await tx.get('_all');
    const d = decideUsage(u, a, t0);
    if (d.ok) { tx.set(auth.uid, d.user); tx.set('_all', d.all); }
    return d;
  });
  if (!dec.ok) throw fail(dec.code, dec.msg, dec.det ? { det: dec.det } : null);
  const monthId = '_m-' + dec.month;

  // ③ 고르기 — 준비된 버튼 답 가운데 맞는 것이 있으면 그것으로 끝낸다
  let routeUsed = [];
  if (dec.router) {
    let r = null;
    try { r = await routeQuick(client(), q, ctx.routerTimeoutMs); }
    catch (e) { const m = mapApiError(e); log('warn', { router: 'fail', kind: m.kind, status: m.status, ms: now() - t0 }); }
    if (r) {
      routeUsed = [r.used];
      if (r.n >= 1 && r.n <= QUICK.length) {
        const item = QUICK[r.n - 1];
        await store.bump(monthId, tokenFields(null, { n: 1, quickN: 1 }, routeUsed)).catch(() => {});
        log('info', { quick: r.n, router: r.used, ms: now() - t0 });
        return { text: item.a, handoff: item.go === true, quick: r.n };
      }
      if (r.n === 8) return replySelf(routeUsed);
      if (r.n === 9) return replyThreat(routeUsed);
      if (r.n === 7) return replyWord(routeUsed);
    }
  }

  // ④ 그 밖의 질문 — Fable 5.2 (하루 6개를 넘은 회원 · 300개를 넘은 날은 Haiku 5.5)
  const counts = dec.main ? { n: 1 } : { n: 1, liteN: 1 };
  let res;
  try {
    res = await askModel(client(), buildMessages(hist, q), now, dec.model);
  } catch (e) {
    if (e && e.koaus) {   // 모델이 답을 내지 못했다(토큰은 쓰였다) — 횟수는 돌려주지 않는다
      if (dec.main) await store.fable(auth.uid, dec.day).catch(() => {});
      await store.bump(monthId, tokenFields(e.used, counts, routeUsed)).catch(() => {});
      log('warn', { kind: 'none', used: e.used, ms: now() - t0 });
      throw e;
    }
    const m = mapApiError(e);
    const used = (e && e.koausUsed) || [];
    if (used.length) {   // 첫 호출은 됐고 다시 부른 것이 실패한 경우 — 토큰이 쓰였다
      if (dec.main) await store.fable(auth.uid, dec.day).catch(() => {});
      await store.bump(monthId, tokenFields(used, counts, routeUsed)).catch(() => {});
    } else {             // 답을 받지 못했으니 횟수를 돌려준다(고르기에 쓴 토큰만 적는다)
      await store.refund(auth.uid, dec.day).catch(() => {});
      if (routeUsed.length) await store.bump(monthId, tokenFields(null, null, routeUsed)).catch(() => {});
    }
    log('error', { kind: m.kind, status: m.status, type: m.type, ms: now() - t0 });
    throw fail('unavailable', MSG.busy, { det: DET.h });
  }
  if (dec.main) await store.fable(auth.uid, dec.day).catch(() => {});
  await store.bump(monthId, tokenFields(res.used, counts, routeUsed)).catch(() => {});
  log('info', { used: res.used, router: routeUsed[0] || null, handoff: res.handoff, main: dec.main, ms: now() - t0 });
  return { text: res.text, handoff: res.handoff };
}

module.exports = { MODEL, LITE_MODEL, ROUTER_MODEL, FALLBACK_MODEL, FALLBACK_WITHIN_MS, ROUTER_TIMEOUT_MS, EFFORT, LIMITS, MSG, DET, fail, sydneyDay, screen, cleanHist, isRepeat, remember, parseInput, buildMessages, buildParams, buildRouterParams, readAnswer, routeQuick, askModel, mapApiError, decideUsage, decideFlag, tokenFields, handle };
