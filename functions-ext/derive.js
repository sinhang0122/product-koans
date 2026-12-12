'use strict';
// ═══════════════════════════════════════════════════════════════════
//  KoAus · 가져온 글에서 필터 칸 읽기(서버 쪽) — 12-12b
//  - public/koaus-ext.js 의 derive(x) 와 **글자까지 같은 코드**다(아래 FX_ROOM ~ derive). 한쪽을 고치면 다른 쪽도 같이 고친다
//    (test-parsers.js 가 두 파일의 이 부분이 같은지 본다).
//  - 본문을 화면에 내보내지 않는 사이트(퀸비전 · 호주나라 · 호주바다)는 서버가 본문까지 읽어 결과(fx)만 공개 문서에 적는다.
//    화면은 문서에 fx 가 있으면 그것을 쓰고, 없으면(선브리즈번) 전처럼 직접 읽는다.
// ═══════════════════════════════════════════════════════════════════
// ── koaus-ext.js 와 같은 부분 시작 ──
const FX_ROOM = [
  ['master',       /마스터\s*(룸|방|배드|베드)|master\s*(bed)?\s*room/i],
  ['second',       /세컨드?\s*(룸|방)|second\s*(bed)?\s*room/i],
  ['single',       /독\s*방|1\s*인\s*(실|룸|방)|싱글\s*(룸|방)|single\s*room|own\s*room/i],
  ['living_share', /거실\s*(쉐어|셰어|룸|방)|리빙\s*(쉐어|셰어|룸)|living\s*(room\s*)?share/i],
  ['sunroom',      /썬\s*룸|선\s*룸|sun\s*room/i],
];
const FX_PROP = [
  ['townhouse', /타운\s*하우스|town\s*house/i],
  ['house',     /(^|[^운\s])\s*하우스|단독\s*주택|(^|[^n])house/i],
  ['apartment', /아파트|apartment|\bapt\b/i],
  ['villa',     /빌라|villa/i],
  ['unit',      /유닛|\bunit\b/i],
];
const FX_EMP = [
  ['fulltime', /풀\s*타임|full[\s-]*time|정규직/i],
  ['parttime', /파트\s*타임|part[\s-]*time|알바|아르바이트/i],
  ['casual',   /캐주얼|캐쥬얼|casual/i],
  ['contract', /계약직|컨트랙|contract/i],
];
const fxPick = (rules, t) => rules.filter(r => r[1].test(t)).map(r => r[0]);
// 숙박 · 렌트 기간 — 쉐어(주 단위)와 렌트(달 단위)는 칸의 뜻이 달라 경계(주)를 따로 둔다
function fxTypes(t, rent) {
  const ALL = ['ultra_short', 'short', 'mid', 'long'];
  if (/기간\s*(무관|상관\s*없)|장\s*단기|단기\s*[·,\/&와과및\s]*\s*장기/.test(t)) return rent ? ALL.slice() : ALL.concat('any');
  const out = new Set();
  const no = k => new RegExp(k + '[^.,\\n]{0,6}(불가|안\\s*됨|안\\s*됩|안\\s*받|사절|[x×]\\b)', 'i').test(t);   // "단기 불가" 같은 말은 넣지 않는다
  if (/초\s*단기/.test(t) && !no('초\\s*단기')) out.add('ultra_short');
  if (/중\s*단기/.test(t) && !no('중\\s*단기')) out.add('mid');
  if (/(^|[^초중장\s])\s*단기/.test(t) && !no('(^|[^초중장\\s])\\s*단기')) { out.add('short'); if (!rent) out.add('mid'); }
  if (/장기/.test(t) && !no('장기')) out.add('long');
  const m = /(미니멈|최소|minimum|min\.?)\s*(거주\s*|stay\s*)?(\d{1,2})\s*(주|weeks?|개월|달|months?)/i.exec(t);
  if (m) {
    const w = Number(m[3]) * (/주|week/i.test(m[4]) ? 1 : 4.345);
    const B = rent ? [4.4, 26.1, 52.2] : [2, 4.4, 8.7];   // 칸의 위쪽 끝(주) — 최소 기간이 그보다 길면 그 칸에는 넣지 않는다
    if (w <= B[0]) out.add('ultra_short'); if (w <= B[1]) out.add('short'); if (w <= B[2]) out.add('mid'); out.add('long');
  }
  return ALL.filter(k => out.has(k));
}
function fxPay(t) {   // 시급만(15 ~ 150). "시급 $28~32" 는 28
  const m = /시급\s*[:：]?\s*(?:AUD\s*)?\$?\s*(\d{2,3}(?:\.\d{1,2})?)|시간당\s*(?:AUD\s*)?\$?\s*(\d{2,3}(?:\.\d{1,2})?)|\$\s*(\d{2,3}(?:\.\d{1,2})?)\s*(?:\/|per\s*|p\.?\s*)\s*(?:h(?:ou)?r?\b|시간)/i.exec(t);
  const n = m ? Number(m[1] || m[2] || m[3]) : 0;
  return n >= 15 && n <= 150 ? n : null;
}
function fxVisa(t) {
  const yes = /세컨|써드|서드\s*비자|(second|third|2nd|3rd)\s*(year\s*)?visa|88\s*일|179\s*일|비자\s*(연장|일수)|일수\s*(인정|카운트|가능)|데이\s*카운트|day\s*count/i.test(t);
  if (!yes) return false;
  return !/(세컨|써드|서드|비자\s*일수|일수|visa)[^.\n]{0,12}(불가|안\s*됨|안\s*됩니다|안\s*돼|안\s*되|해당\s*없|없습니다|지원\s*안|not\s+(eligible|available))/i.test(t);
}
function derive(x) {
  x = x || {};
  const fx = { rooms: [], types: [], props: [], emp: [], payHour: null, visa: false };
  const body = typeof x.body === 'string' ? x.body : '';
  if (x.board === 'jobs') {
    const t = [x.category, x.title, body].filter(Boolean).join('\n');
    fx.emp = fxPick(FX_EMP, t); fx.payHour = fxPay(t); fx.visa = fxVisa(t);
    return fx;
  }
  const head = [x.kind, x.title].filter(Boolean).join(' ');
  const rent = x.board === 'rent';
  fx.rooms = fxPick(FX_ROOM, head); if (!fx.rooms.length && body) fx.rooms = fxPick(FX_ROOM, body);
  fx.types = fxTypes(head, rent);   if (!fx.types.length && body) fx.types = fxTypes(body, rent);
  fx.props = fxPick(FX_PROP, head); if (!fx.props.length && body) fx.props = fxPick(FX_PROP, body);
  if (fx.props.includes('townhouse')) fx.props = fx.props.filter(k => k !== 'house');
  return fx;
}
// ── koaus-ext.js 와 같은 부분 끝 ──

module.exports = { derive };
