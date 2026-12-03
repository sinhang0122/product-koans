'use strict';
// ═══════════════════════════════════════════════════════════════════
//  KoAus AI 도우미 — 판단 부분(파이어베이스 · 네트워크 없이 시험할 수 있게 떼어 둔 것)
//  · index.js 는 여기의 handle() 에 로그인 정보 · 저장소 · API 클라이언트를 넘기기만 한다.
//  · 시험: node test-helper.js (가짜 API 서버 + 가짜 저장소)
//  · 사용자 결정(12-03 밤): "한도가 있으면 안된다 … 돈을 내가 더 내더라도 이용 고객들을 불편하게 하면 안돼 다만 매크로 방지나 그런 거는 있어야"
//      → 회원을 막는 하루 한도는 없다. 대신 모델을 나눠 쓴다:
//        회원마다 하루 처음 6개는 Fable 5.2, 그 뒤는 Haiku 5.5("앞 대화 6개 넘어가면 하이쿠 5.5로") — 막지 않는다.
//        사이트 전체로 Fable 답이 하루 300개를 넘으면 그날은 모두 Haiku 5.5 — 막지 않는다(요금 안전장치).
//      → 막는 것은 매크로(사람이 쓰는 양이 아닌 것)뿐: 연속 질문 간격 · 5분에 20개 · 한 회원 하루 200개 · 사이트 전체 하루 5,000개.
//  · 협박 · 폭력 글과 자해를 말하는 글은 AI 에 보내지 않고 정해 둔 글로 답한다(screen). 협박 · 폭력 글이 하루 3번이면 그날은 직접 질문을 쉰다.
//  · 토큰을 아끼는 장치: 질문 500자 · 앞 대화 10개까지 · 답 2~5문장(지침) · 지침은 캐시 · 도구/검색 없음 · 추론 강도 low.
//  · 질문 · 답의 내용은 어디에도 저장하지 않는다(횟수 · 토큰 수만). 로그에도 내용 · uid 를 적지 않는다.
// ═══════════════════════════════════════════════════════════════════
const { SYSTEM } = require('./knowledge');

const MODEL = 'claude-fable-5-2';            // 사용자 결정(12-01): Fable 5.2 · 추론 강도 낮음으로 시작
const LITE_MODEL = 'claude-haiku-5-5';       // 사용자 결정(12-03 밤): 하루 6개를 넘으면 Haiku 5.5 (값이 약 1/80)
const FALLBACK_MODEL = 'claude-sonnet-5-5';  // 안전 장치가 답을 거절했거나(stop_reason: refusal) 이 키로 그 모델을 쓸 수 없을 때(403 · 404) 한 번만 다시
const FALLBACK_WITHIN_MS = 60000;            // 첫 호출에 이만큼 넘게 걸렸으면 다시 부르지 않는다(함수 제한 시간 120초 안에 끝내기)
const EFFORT = 'low';

const LIMITS = {
  qMax: 500,              // 질문 한 번의 글자 수
  histMax: 10,            // 함께 보내는 앞 대화 수(질문 · 답을 합쳐) — 대화는 계속할 수 있고, AI 가 참고하는 것이 최근 10개일 뿐이다
  histUserMax: 500,       // 앞 대화의 질문 한 개 글자 수
  histBotMax: 1200,       // 앞 대화의 답 한 개 글자 수
  fableUserPerDay: 6,     // 회원마다 하루 처음 6개는 Fable 5.2, 그 뒤는 Haiku 5.5 (시드니 날짜)
  fableAllPerDay: 300,    // 사이트 전체로 Fable 답이 이만큼 넘으면 그날은 모두 Haiku 5.5
  minGapMs: 2500,         // 매크로 방지 — 같은 회원의 연속 질문 간격
  burstMax: 20,           // 매크로 방지 — burstWindowMs 안에 보낼 수 있는 질문 수(사람은 답을 읽고 다시 적느라 이만큼 보내지 못한다)
  burstWindowMs: 5 * 60000,
  userHardPerDay: 200,    // 매크로 방지 — 한 회원 하루
  allHardPerDay: 5000,    // 매크로 방지 — 사이트 전체 하루
  flagMax: 3,             // 협박 · 폭력 글이 하루 이만큼이면 그날은 직접 질문을 쉰다
  maxTokens: 2000,        // 출력 토큰 상한(생각 + 답). Fable 5.2 는 생각이 늘 켜져 있고 출력 토큰으로 센다
  answerMax: 1500,        // 화면에 내보내는 답 글자 수 상한
};

const MSG = {
  login: '로그인이 필요한 서비스입니다.',
  empty: '질문을 적어 주십시오.',
  tooLong: '질문은 ' + LIMITS.qMax + '자까지 적을 수 있습니다.',
  bad: '요청 형식이 올바르지 않습니다.',
  fast: '잠시 후 다시 보내 주십시오.',
  userHard: '오늘은 AI 도우미를 더 이용하실 수 없습니다. 필요한 일은 문의하기를 이용해 주십시오.',
  allHard: '지금은 이용이 많아 AI 답변을 잠시 쉬고 있습니다. 문의하기를 이용해 주십시오.',
  off: '지금은 AI 도우미를 쉬고 있습니다. 문의하기를 이용해 주십시오.',
  busy: '지금은 답변을 드리기 어렵습니다. 잠시 후 다시 시도해 주십시오.',
  none: '답변을 만들지 못했습니다. 질문을 조금 바꿔 다시 보내시거나 문의하기를 이용해 주십시오.',
  flagBlock: '오늘은 직접 질문을 이용하실 수 없습니다. 필요한 일은 문의하기를 이용해 주십시오.',
  // 아래 둘은 오류가 아니라 '답'으로 나간다(AI 를 부르지 않는다)
  self: '많이 힘드신 것 같아 걱정됩니다. 저는 사이트 이용을 안내하는 AI 라 이 일을 직접 도와드리기는 어렵습니다. 지금 바로 이야기할 수 있는 곳이 있습니다. 호주 Lifeline 13 11 14 는 24시간 전화를 받습니다. 통역이 필요하면 131 450 으로 걸어 "Korean" 과 "Lifeline 13 11 14" 를 말씀하시면 연결해 줍니다. 생명이 위험한 상황이면 000 으로 전화해 주십시오.',
  threat: '다른 사람이나 시설을 해치겠다는 내용에는 답해 드릴 수 없습니다. 위급한 상황이면 000 으로 연락해 주십시오. 사이트 이용에 대해 궁금한 점은 다시 물어봐 주십시오.',
};

const fail = (code, message, extra) => Object.assign(new Error(message), { koaus: true, code }, extra || {});
const num = v => (typeof v === 'number' && isFinite(v) && v > 0 ? Math.floor(v) : 0);
const capOf = (v, d) => (typeof v === 'number' && isFinite(v) && v >= 0 && v <= 1000000 ? Math.floor(v) : d);

// 시드니 날짜(YYYY-MM-DD) — 글 등록 한도와 같은 기준
const SYD = new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' });
const sydneyDay = ms => SYD.format(new Date(ms));

const tidy = s => String(s).replace(/\u0000/g, '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// ── 협박 · 폭력 / 자해를 말하는 글 가려내기 — AI 에 보내지 않는다 ──
//   넓게 잡으면 평범한 말("이 집 뷰 죽인다" · "뷰 죽이겠네요" · "시간 죽일 거" · "살인적인 물가" · "별점 테러" · "배고파 죽겠다" · "같이 살기 싫어요")까지 걸린다
//   → 사람이나 시설을 해치겠다는 '하겠다 · 하고 싶다' 꼴만 잡는다(놓치는 쪽을 택했다 — 잘못 걸리면 평범한 회원이 불편해진다).
//   여기서 빠진 것은 지침(knowledge.js 9번)이 한 번 더 본다.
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
function screen(q) {
  if (SELF_RE.test(q)) return 'self';       // 자해가 먼저다(도움을 안내한다 — 횟수에 넣지 않는다)
  if (THREAT_RE.test(q)) return 'threat';
  return '';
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

// Fable 5.2: temperature · top_p · top_k 를 넣지 않는다 · 강제 tool_choice 는 400 · 생각은 끌 수 없다(output_config.effort 로 깊이만).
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
  if (!ans.text || ans.stop === 'refusal') throw fail('unavailable', MSG.none, { used });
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
//   회원을 막는 하루 한도는 없다 — 어느 모델로 답할지만 정한다. 막는 것은 매크로뿐.
//   _all 문서에 운영자가 손으로 넣을 수 있는 값(다시 배포하지 않아도 된다):
//     off(true 면 직접 질문 전체 쉼 — 바로 답 버튼은 그대로) · lite(true 면 모두 Haiku 5.5)
//     capFableUser(회원마다 Fable 로 답하는 하루 개수, 기본 6) · capFableAll(사이트 전체, 기본 300) · capUserHard(기본 200) · capAllHard(기본 5,000)
function decideUsage(userDoc, allDoc, nowMs) {
  const u = userDoc || {}, a = allDoc || {};
  if (a.off === true) return { ok: false, code: 'unavailable', msg: MSG.off };
  const day = sydneyDay(nowMs);
  const today = u.day === day, atoday = a.day === day;
  const un = today ? num(u.n) : 0, ufn = today ? num(u.fn) : 0, flags = today ? num(u.flags) : 0;
  const an = atoday ? num(a.n) : 0, afn = atoday ? num(a.fn) : 0;
  if (flags >= LIMITS.flagMax) return { ok: false, code: 'permission-denied', msg: MSG.flagBlock };
  const lastAt = num(u.lastAt);
  if (lastAt && nowMs >= lastAt && nowMs - lastAt < LIMITS.minGapMs) return { ok: false, code: 'resource-exhausted', msg: MSG.fast };
  let bw = num(u.bw), bn = num(u.bn);
  if (!bw || nowMs < bw || nowMs - bw >= LIMITS.burstWindowMs) { bw = nowMs; bn = 0; }
  if (bn >= LIMITS.burstMax) return { ok: false, code: 'resource-exhausted', msg: MSG.fast };
  if (un >= capOf(a.capUserHard, LIMITS.userHardPerDay)) return { ok: false, code: 'resource-exhausted', msg: MSG.userHard };
  if (an >= capOf(a.capAllHard, LIMITS.allHardPerDay)) return { ok: false, code: 'resource-exhausted', msg: MSG.allHard };
  const main = a.lite !== true && ufn < capOf(a.capFableUser, LIMITS.fableUserPerDay) && afn < capOf(a.capFableAll, LIMITS.fableAllPerDay);
  return { ok: true, day, month: day.slice(0, 7), main, model: main ? MODEL : LITE_MODEL,
    user: { day, n: un + 1, fn: ufn + (main ? 1 : 0), flags, lastAt: nowMs, bw, bn: bn + 1, total: num(u.total) + 1 },
    all: { day, n: an + 1, fn: afn + (main ? 1 : 0) } };
}

// 협박 · 폭력 글 — 횟수를 적는다(그날 flagMax 번이면 decideUsage 가 직접 질문을 쉰다)
function decideFlag(userDoc, nowMs) {
  const u = userDoc || {}, day = sydneyDay(nowMs);
  const today = u.day === day;
  return { day, month: day.slice(0, 7),
    user: { day, n: today ? num(u.n) : 0, fn: today ? num(u.fn) : 0, flags: (today ? num(u.flags) : 0) + 1, lastAt: nowMs, flagTotal: num(u.flagTotal) + 1 } };
}

const tokenFields = (used, n, main) => {
  const f = { n: n || 0, calls: 0 };
  if (n && main === false) f.liteN = n;
  for (const u of used || []) {
    const p = u.model === LITE_MODEL ? 'l' : '';     // Haiku 5.5 의 토큰은 따로 더한다(값이 다르다): lin · lout · lcr · lcw
    f.calls++; for (const k of ['in', 'out', 'cr', 'cw']) f[p + k] = (f[p + k] || 0) + num(u[k]);
  }
  return f;
};

// ctx: { auth, data, store, client, now(), log(level, obj) }
//   store.tx(fn)               fn({ get(id) → 문서 내용 | null, set(id, 내용) }) — 한 번에 읽고 쓴다(ai_usage 안)
//   store.bump(id, fields)     숫자 더하기(월별 합계 ai_usage/_m-YYYY-MM)
//   store.refund(uid, day, main)  오늘 횟수 하나 돌려주기(회원 · 전체)
async function handle(ctx) {
  const { auth, data, store, client, now, log } = ctx;
  if (!auth || typeof auth.uid !== 'string' || !auth.uid) throw fail('unauthenticated', MSG.login);
  if (auth.uid[0] === '_' || auth.uid.indexOf('/') !== -1 || auth.uid.length > 128) throw fail('permission-denied', MSG.bad);   // '_' 로 시작하는 문서는 합계용(_all · _m-…)
  const { q, hist } = parseInput(data);
  const t0 = now();

  // 협박 · 폭력 / 자해 — AI 에 보내지 않는다
  const kind = screen(q);
  if (kind === 'self') {
    await store.bump('_m-' + sydneyDay(t0).slice(0, 7), { flagSelf: 1 }).catch(() => {});
    log('info', { screen: 'self', ms: now() - t0 });
    return { text: MSG.self, handoff: false, flagged: 'self' };
  }
  if (kind === 'threat') {
    const f = await store.tx(async (tx) => { const d = decideFlag(await tx.get(auth.uid), t0); tx.set(auth.uid, d.user); return d; });
    await store.bump('_m-' + f.month, { flagThreat: 1 }).catch(() => {});
    log('warn', { screen: 'threat', flags: f.user.flags, ms: now() - t0 });
    return { text: MSG.threat, handoff: false, flagged: 'threat' };
  }

  const dec = await store.tx(async (tx) => {
    const u = await tx.get(auth.uid), a = await tx.get('_all');
    const d = decideUsage(u, a, t0);
    if (d.ok) { tx.set(auth.uid, d.user); tx.set('_all', d.all); }
    return d;
  });
  if (!dec.ok) throw fail(dec.code, dec.msg);
  const monthId = '_m-' + dec.month;
  let res;
  try {
    res = await askModel(client(), buildMessages(hist, q), now, dec.model);
  } catch (e) {
    if (e && e.koaus) {   // 모델이 답을 내지 못했다(토큰은 쓰였다) — 횟수는 돌려주지 않는다
      await store.bump(monthId, tokenFields(e.used, 1, dec.main)).catch(() => {});
      log('warn', { kind: 'none', used: e.used, ms: now() - t0 });
      throw e;
    }
    const m = mapApiError(e);
    const used = (e && e.koausUsed) || [];
    if (used.length) await store.bump(monthId, tokenFields(used, 1, dec.main)).catch(() => {});   // 첫 호출은 됐고 다시 부른 것이 실패한 경우
    else await store.refund(auth.uid, dec.day, dec.main).catch(() => {});                          // 답을 받지 못했으니 횟수를 돌려준다
    log('error', { kind: m.kind, status: m.status, type: m.type, ms: now() - t0 });
    throw fail('unavailable', MSG.busy);
  }
  await store.bump(monthId, tokenFields(res.used, 1, dec.main)).catch(() => {});
  log('info', { used: res.used, handoff: res.handoff, main: dec.main, ms: now() - t0 });
  return { text: res.text, handoff: res.handoff };
}

module.exports = { MODEL, LITE_MODEL, FALLBACK_MODEL, FALLBACK_WITHIN_MS, EFFORT, LIMITS, MSG, fail, sydneyDay, screen, parseInput, buildMessages, buildParams, readAnswer, askModel, mapApiError, decideUsage, decideFlag, tokenFields, handle };
