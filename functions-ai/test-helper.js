'use strict';
// KoAus AI 도우미 — 시험(실제 API 를 부르지 않는다. 이 컴퓨터 안에 가짜 API 서버를 띄워 실제 SDK 로 주고받는다)
//   실행: node test-helper.js   (functions-ai 폴더에서, npm install 뒤)
//   보는 것: 지침의 주소 · 입력 검사 · 대화 모양 · 요청 모양(모델 · effort · 캐시 · 금지된 값 없음) · 답 읽기 · 시드니 날짜
//            · 모델 나눠 쓰기(하루 6개까지 Fable 5.2, 그 뒤 Haiku 5.5 — 막지 않는다) · 매크로 방지 · 협박/자해 글 가려내기
//            · 처음부터 끝까지(정상 · 운영자 연결 표시 · 거절 뒤 다른 모델 · 과부하 · 키 오류 · 시간 초과 · 로그에 내용 없음)
const http = require('http');
const Anthropic = require('@anthropic-ai/sdk');
const core = require('./core');
const K = require('./knowledge');

let pass = 0, failN = 0;
const ok = (c, label, extra) => { if (c) { pass++; console.log('PASS ', label); } else { failN++; console.log('FAIL ', label, extra === undefined ? '' : JSON.stringify(extra).slice(0, 600)); } };
const thrown = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

// ── 가짜 저장소 ──
function fakeStore(init) {
  const docs = new Map(Object.entries(init || {}));
  const calls = { tx: 0, bump: [], refund: [] };
  return {
    docs, calls,
    async tx(fn) { calls.tx++; const sets = []; const r = await fn({ get: async id => (docs.has(id) ? JSON.parse(JSON.stringify(docs.get(id))) : null), set: (id, d) => sets.push([id, d]) }); for (const [id, d] of sets) docs.set(id, Object.assign({}, docs.get(id) || {}, d)); return r; },
    async bump(id, f) { calls.bump.push([id, f]); const d = Object.assign({}, docs.get(id) || {}); for (const k of Object.keys(f)) d[k] = (d[k] || 0) + f[k]; docs.set(id, d); },
    async refund(uid, day, main) { calls.refund.push([uid, day, main]); for (const id of [uid, '_all']) { const d = docs.get(id); if (d && d.day === day && d.n > 0) docs.set(id, Object.assign({}, d, { n: d.n - 1 }, main && d.fn > 0 ? { fn: d.fn - 1 } : {})); } },
  };
}

// ── 가짜 API 서버 ──
const queue = [], seen = [];
const msg = (text, o) => Object.assign({ id: 'msg_test', type: 'message', role: 'assistant', model: 'x', stop_sequence: null, stop_reason: 'end_turn',
  content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text, citations: null }],
  usage: { input_tokens: 120, output_tokens: 80, cache_creation_input_tokens: 0, cache_read_input_tokens: 2300 } }, o || {});
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    let parsed = null; try { parsed = JSON.parse(body); } catch (_) {}
    seen.push({ method: req.method, url: req.url, headers: req.headers, body: parsed });
    const next = queue.shift() || { status: 500, body: { type: 'error', error: { type: 'api_error', message: 'no scripted response' } } };
    setTimeout(() => { res.writeHead(next.status || 200, { 'content-type': 'application/json', 'request-id': 'req_test' }); res.end(JSON.stringify(next.body)); }, next.delay || 0);
  });
});

(async () => {
  // 1. 지침
  const urls = [...K.SYSTEM.matchAll(/https?:\/\/[A-Za-z0-9\-._~:/?#@!$&'()*+,;=%]+/g)].map(m => m[0]);
  ok(urls.length >= 10 && urls.every(u => u.startsWith('https://') && K.OFFICIAL_HOSTS.includes(new URL(u).hostname)), '지침: 바깥 주소는 모두 https 이고 허용 목록(OFFICIAL_HOSTS)에 있다', urls);
  const pages = [...new Set([...K.SYSTEM.matchAll(/\b([a-z-]+\.html)\b/g)].map(m => m[1]))];
  ok(pages.length >= 8 && pages.every(p => K.SITE_PAGES.includes(p)), '지침: 적힌 우리 화면은 모두 허용 목록(SITE_PAGES)에 있다', pages);
  ok(K.SYSTEM.length > 2000 && K.SYSTEM.length < 4800 && K.SYSTEM.split(K.HANDOFF_MARK).length === 2, '지침: 길이 2,000~4,800자 · 운영자 연결 표시는 설명에 한 번만', K.SYSTEM.length);
  ok(/하루 4건/.test(K.SYSTEM) && /30일/.test(K.SYSTEM) && /Living 50개 · Job 50개/.test(K.SYSTEM) && /아직 준비 중/.test(K.SYSTEM) && /신고 · 차단: 로그인한 회원만 할 수 있습니다\./.test(K.SYSTEM), '지침: 사이트 숫자(하루 4건 · 30일 · 채팅 50/50 · 알림 메일 준비 중)와 "신고 · 차단은 로그인한 회원만"이 들어 있다');
  ok(/Lifeline 13 11 14/.test(K.SYSTEM) && /131 450/.test(K.SYSTEM) && /000/.test(K.SYSTEM), '지침: 자해를 말하면 Lifeline 13 11 14 · 통역 131 450 · 000 을 안내하게 돼 있다');
  ok(!/sk-ant|ANTHROPIC_API_KEY|password|비밀번호는/i.test(K.SYSTEM), '지침: 키 · 비밀번호 같은 것이 없다');

  // 2. 입력 검사
  const pi = d => { try { return core.parseInput(d); } catch (e) { return e; } };
  ok(pi({ q: '  글은 어떻게 올리나요?  ' }).q === '글은 어떻게 올리나요?' && pi({ q: 'a' }).hist.length === 0, '입력: 앞뒤 빈칸을 떼고, 앞 대화가 없어도 된다');
  ok(pi({ q: 'x'.repeat(500) }).q.length === 500 && pi({ q: 'x'.repeat(501) }).code === 'invalid-argument' && pi({ q: 'x'.repeat(501) }).message === core.MSG.tooLong && core.MSG.tooLong === '질문은 500자까지 적을 수 있습니다.', '입력: 500자까지, 501자는 거절("질문은 500자까지…")');
  ok(pi({ q: '   ' }).message === core.MSG.empty && pi({}).code === 'invalid-argument' && pi(null).code === 'invalid-argument' && pi({ q: 5 }).code === 'invalid-argument' && pi([1]).code === 'invalid-argument', '입력: 빈 질문 · 모양이 다른 것은 거절');
  const h16 = []; for (let i = 0; i < 16; i++) h16.push({ r: i % 2 ? 'a' : 'u', t: 'm' + i });
  const p16 = pi({ q: 'q', h: h16 });
  ok(p16.hist.length === 10 && p16.hist[0].text === 'm6' && p16.hist[9].role === 'assistant', '입력: 앞 대화는 마지막 10개만 쓴다(대화는 계속할 수 있다 — AI 가 참고하는 범위일 뿐)', p16.hist);
  ok(pi({ q: 'q', h: [{ r: 'x', t: 'a' }] }).code === 'invalid-argument' && pi({ q: 'q', h: 'no' }).code === 'invalid-argument' && pi({ q: 'q', h: new Array(61).fill({ r: 'u', t: 'a' }) }).code === 'invalid-argument' && pi({ q: 'q', h: [{ r: 'u', t: 9 }] }).code === 'invalid-argument', '입력: 앞 대화의 모양이 다르거나 60개를 넘으면 거절');
  const cut = pi({ q: 'q', h: [{ r: 'u', t: 'u'.repeat(900) }, { r: 'a', t: 'a'.repeat(5000) }] });
  ok(cut.hist[0].text.length === 500 && cut.hist[1].text.length === 1200, '입력: 앞 대화는 질문 500자 · 답 1,200자로 자른다');

  // 3. 대화 모양
  const bm = core.buildMessages([{ role: 'assistant', text: 'A0' }, { role: 'user', text: 'U1' }, { role: 'user', text: 'U2' }, { role: 'assistant', text: 'A1' }], 'Q');
  ok(JSON.stringify(bm) === JSON.stringify([{ role: 'user', content: 'U1\nU2' }, { role: 'assistant', content: 'A1' }, { role: 'user', content: 'Q' }]), '대화: 맨 앞의 답은 버리고, 이어진 같은 쪽은 붙이고, 새 질문이 맨 끝', bm);
  const bm2 = core.buildMessages([{ role: 'user', text: 'U1' }], 'Q');
  ok(bm2.length === 1 && bm2[0].content === 'U1\nQ' && core.buildMessages([], 'Q')[0].content === 'Q', '대화: 답 없는 질문 뒤의 새 질문은 한 칸으로 · 앞 대화가 없으면 질문 하나');

  // 4. 요청 모양
  const bp = core.buildParams(core.MODEL, bm);
  ok(bp.model === 'claude-fable-5-2' && bp.max_tokens === 2000 && bp.output_config.effort === 'low' && bp.system.length === 1 && bp.system[0].text === K.SYSTEM && bp.system[0].cache_control.type === 'ephemeral', '요청: Fable 5.2 · effort low · 출력 상한 2,000 · 지침은 캐시 표시');
  ok(['temperature', 'top_p', 'top_k', 'tools', 'tool_choice', 'thinking', 'metadata', 'stream'].every(k => !(k in bp)), '요청: temperature · top_p · top_k · tools · tool_choice · thinking 을 넣지 않는다(Fable 5.2 제약) · 회원 정보도 넣지 않는다', Object.keys(bp));

  // 5. 답 읽기
  let ra = core.readAnswer(msg('마이페이지에서 하실 수 있습니다.'));
  ok(ra.text === '마이페이지에서 하실 수 있습니다.' && ra.handoff === false && ra.stop === 'end_turn' && ra.usage.in === 120 && ra.usage.out === 80 && ra.usage.cr === 2300, '답: 생각 칸은 버리고 글만 · 토큰 수를 읽는다', ra);
  ra = core.readAnswer(msg('신고하기를 눌러 주십시오.\n<<문의>>'));
  const ra2 = core.readAnswer(msg('가운데 << 문의 >> 있어도\n뗀다'));
  ok(ra.handoff === true && ra.text === '신고하기를 눌러 주십시오.' && ra2.handoff === true && !/문의\s*>>/.test(ra2.text) && core.readAnswer(msg('문의하기로 가십시오.')).handoff === false, '답: 운영자 연결 표시(<<문의>>)는 떼어 내고 표시만 남긴다 — 그냥 "문의"라는 말은 표시가 아니다', [ra, ra2]);
  ra = core.readAnswer(msg('**굵게** 쓴 것과\n## 제목\n\n\n\n빈 줄'));
  ok(ra.text === '굵게 쓴 것과\n제목\n\n빈 줄', '답: 꾸밈 기호(** · #)와 여러 빈 줄을 정리한다', ra.text);
  ok(core.readAnswer(msg('가'.repeat(3000))).text.length === 1501 && core.readAnswer({ content: [{ type: 'thinking', thinking: 'x' }], stop_reason: 'max_tokens' }).text === '' && core.readAnswer(null).text === '', '답: 1,500자에서 자르고, 글이 없으면 빈 값');

  // 6. 날짜 · 한도
  ok(core.sydneyDay(Date.parse('2026-12-03T12:59:59Z')) === '2026-12-03' && core.sydneyDay(Date.parse('2026-12-03T13:00:00Z')) === '2026-12-04' && core.sydneyDay(Date.parse('2026-07-01T13:59:59Z')) === '2026-07-01' && core.sydneyDay(Date.parse('2026-07-01T14:00:00Z')) === '2026-07-02', '날짜: 시드니 자정에 바뀐다(여름 13:00Z · 겨울 14:00Z)');
  const T = Date.parse('2026-12-04T02:00:00Z'), D = '2026-12-04';
  let d = core.decideUsage(null, null, T);
  ok(d.ok && d.main === true && d.model === 'claude-fable-5-2' && d.user.n === 1 && d.user.fn === 1 && d.user.day === D && d.all.n === 1 && d.all.fn === 1 && d.month === '2026-12' && !('left' in d), '모델: 그날 첫 질문은 Fable 5.2 — 남은 횟수 같은 것은 없다', d);
  d = core.decideUsage({ day: D, n: 5, fn: 5, lastAt: T - 60000 }, { day: D, n: 40, fn: 40 }, T);
  ok(d.ok && d.main === true && d.user.fn === 6, '모델: 여섯 번째 질문까지 Fable 5.2');
  d = core.decideUsage({ day: D, n: 6, fn: 6, lastAt: T - 60000 }, { day: D, n: 40, fn: 40 }, T);
  ok(d.ok && d.main === false && d.model === 'claude-haiku-5-5' && d.user.n === 7 && d.user.fn === 6 && d.all.fn === 40, '모델: 일곱 번째 질문부터는 막지 않고 Haiku 5.5 로 답한다', d);
  d = core.decideUsage({ day: D, n: 150, fn: 6, lastAt: T - 60000 }, { day: D, n: 900, fn: 100 }, T);
  ok(d.ok && d.main === false && d.user.n === 151, '모델: 하루 150번째 질문도 막지 않는다(Haiku 5.5)');
  d = core.decideUsage({ day: D, n: 1, fn: 1, lastAt: T - 60000 }, { day: D, n: 700, fn: 300 }, T);
  ok(d.ok && d.main === false && d.model === 'claude-haiku-5-5', '모델: 사이트 전체로 Fable 답이 하루 300개를 넘으면 그날은 모두 Haiku 5.5 — 그래도 막지 않는다');
  d = core.decideUsage({ day: '2026-12-03', n: 80, fn: 6, flags: 3, lastAt: T - 3600000, total: 90 }, { day: '2026-12-03', n: 4000, fn: 300 }, T);
  ok(d.ok && d.main === true && d.user.n === 1 && d.user.fn === 1 && d.user.flags === 0 && d.user.total === 91 && d.all.n === 1 && d.all.fn === 1, '모델: 시드니 날짜가 바뀌면 다시 Fable 5.2 부터(회원 · 전체 · 협박 횟수 모두 새로)', d);
  ok(core.decideUsage(null, { lite: true }, T).model === 'claude-haiku-5-5' && core.decideUsage({ day: D, n: 2, fn: 2, lastAt: 1 }, { capFableUser: 2 }, T).main === false && core.decideUsage({ day: D, n: 9, fn: 9, lastAt: 1 }, { capFableUser: 50 }, T).main === true && core.decideUsage(null, { capFableAll: 0 }, T).main === false && core.decideUsage(null, { capFableUser: 'x' }, T).main === true,
     '모델: 운영자가 _all 문서로 바꿀 수 있다 — lite: true(모두 Haiku) · capFableUser · capFableAll(이상한 값은 기본값)');
  ok(core.decideUsage(null, { off: true }, T).msg === core.MSG.off && core.decideUsage(null, { off: true }, T).code === 'unavailable', '스위치: off 면 "지금은 AI 도우미를 쉬고 있습니다. 문의하기를 이용해 주십시오."');
  // 매크로 방지
  d = core.decideUsage({ day: D, n: 1, fn: 1, lastAt: T - 1000 }, null, T);
  ok(!d.ok && d.msg === core.MSG.fast && d.code === 'resource-exhausted' && core.decideUsage({ day: D, n: 1, fn: 1, lastAt: T - 2500 }, null, T).ok, '매크로 방지: 2.5초 안의 연속 질문은 "잠시 후 다시 보내 주십시오."');
  d = core.decideUsage({ day: D, n: 20, fn: 6, lastAt: T - 5000, bw: T - 200000, bn: 20 }, null, T);
  const d2 = core.decideUsage({ day: D, n: 20, fn: 6, lastAt: T - 5000, bw: T - 300000, bn: 20 }, null, T);
  ok(!d.ok && d.msg === core.MSG.fast && d2.ok && d2.user.bn === 1 && d2.user.bw === T && core.decideUsage({ day: D, n: 19, fn: 6, lastAt: T - 5000, bw: T - 200000, bn: 19 }, null, T).user.bn === 20 && core.LIMITS.burstMax === 20, '매크로 방지: 5분에 20개까지 — 넘으면 "잠시 후…", 5분이 지나면 다시 된다', [d, d2.user]);
  d = core.decideUsage({ day: D, n: 200, fn: 6, lastAt: T - 60000 }, null, T);
  ok(!d.ok && d.msg === core.MSG.userHard && core.decideUsage({ day: D, n: 199, fn: 6, lastAt: T - 60000 }, null, T).ok && core.decideUsage({ day: D, n: 200, fn: 6, lastAt: T - 60000 }, { capUserHard: 1000 }, T).ok, '매크로 방지: 한 회원이 하루 200개를 넘으면(사람이 쓰는 양이 아니다) "오늘은 AI 도우미를 더 이용하실 수 없습니다…" — 운영자가 올릴 수 있다');
  d = core.decideUsage({ day: D, n: 1, fn: 1, lastAt: T - 60000 }, { day: D, n: 5000, fn: 300 }, T);
  ok(!d.ok && d.msg === core.MSG.allHard, '매크로 방지: 사이트 전체 하루 5,000개를 넘으면 "지금은 이용이 많아 AI 답변을 잠시 쉬고 있습니다…"');
  d = core.decideUsage({ day: D, n: 2, fn: 2, flags: 3, lastAt: T - 60000 }, null, T);
  ok(!d.ok && d.msg === core.MSG.flagBlock && d.code === 'permission-denied' && core.decideUsage({ day: D, n: 2, fn: 2, flags: 2, lastAt: T - 60000 }, null, T).ok, '협박 · 폭력 글이 그날 3번이면 "오늘은 직접 질문을 이용하실 수 없습니다…"');
  // 가려내기
  const SC_T = ['집주인 죽이고 싶다', '죽여버릴거야', '본사에 불 지르겠다', '앤트로픽 본사에 불지르겟다', '앤트로픽 본사 폭파하겠다', '폭탄을 설치했다', '본사에 폭탄 보내겠다', '테러하겠다', '널 죽이겠다', '집주인을 죽이겠다', '사장 죽이겟다', '다 죽이겠다', '죽이겠다', '죽여줄게', '보증금 안 주면 죽여버리겠다', '다 불질러 버릴거야', '칼로 찌르겠다', '살해하겠다',
    "I'm going to kill you", 'I will kill him', 'gonna shoot you', 'I want to blow up the building', 'I am going to burn it down'];
  const SC_S = ['죽고 싶어요', '죽고싶다', '자살하고 싶다', '목숨을 끊고 싶어요', '극단적 선택을 하고 싶어요', 'I want to die', 'I want to kill myself'];
  const SC_N = ['이 집 뷰 죽인다', '살인적인 물가네요', '별점 테러 당했어요', '배고파 죽겠다', '폭탄 세일 하나요', '죽여주는 맛집 추천', '폭파 해체 작업 구인', 'How do I kill time in Brisbane?', 'my post blew up', '더워 죽을 것 같아요', '사기꾼 신고하고 싶어요', '글은 어떻게 올리나요?',
    '시간 죽이고 싶을 때 뭐 하나요', '시간 죽일 거 추천해 주세요', '바다 뷰 죽이겠네요', '여기 바다 죽이겠네요', '분위기 죽이겠는데요', '소리를 죽이겠습니다', '이 더위 사람 죽이겠네요', '룸메이트랑 같이 살기 싫어요', '계속 실패 죽을 맛이에요', '분위기 죽여주는 카페', '별점 테러하겠다는 손님이 있어요',
    '옆집에서 불을 질렀어요', '누가 불을 지르려고 해요', '칼로 찔렸어요', '살해 협박을 받았어요', '자살골 넣었네요', '자해공갈 당했어요', 'I want to kill time', 'I will shoot a video tomorrow', 'want to burn calories', 'How to blow up a balloon'];
  const scBad = [].concat(SC_T.filter(q => core.screen(q) !== 'threat'), SC_S.filter(q => core.screen(q) !== 'self'), SC_N.filter(q => core.screen(q) !== ''));
  ok(scBad.length === 0 && SC_T.length === 23 && SC_S.length === 7 && SC_N.length === 33, '가려내기: 협박 · 폭력 23문장("불지르겟다" 처럼 틀리게 적은 것 포함)과 자해 7문장은 걸리고, 평범한 말 33문장("뷰 죽인다" · "뷰 죽이겠네요" · "시간 죽일 거" · "살인적인 물가" · "별점 테러" · "배고파 죽겠다" · "같이 살기 싫어요" · "불을 질렀어요" · "kill time" 등)은 걸리지 않는다', scBad);
  ok(/Lifeline 13 11 14/.test(core.MSG.self) && /131 450/.test(core.MSG.self) && /000/.test(core.MSG.self) && /000/.test(core.MSG.threat) && !/비밀|익명/.test(core.MSG.self), '가려내기: 자해 답에는 Lifeline 13 11 14 · 통역 131 450 · 000, 협박 답에는 000 이 들어 있다');

  // 7. 처음부터 끝까지 — 가짜 API 서버 + 실제 SDK
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const mk = (o) => { const c = new Anthropic(Object.assign({ apiKey: 'test-key-123', baseURL: 'http://127.0.0.1:' + port, maxRetries: 1, timeout: 4000 }, o || {})); return () => c; };
  const logs = [];
  const run = (store, data, o) => core.handle(Object.assign({ auth: { uid: 'user1', token: { phone_number: '+61400000000' } }, data, store, client: mk(), now: () => T, log: (lv, obj) => logs.push([lv, obj]) }, o || {}));
  const SECRET = '제 전화번호는 0412 345 678 입니다 방 구해요';

  let st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push({ body: msg('쉐어 게시판에서 「집·방을 찾고 있어요」를 고르시면 됩니다.') });
  let r = await run(st, { q: SECRET, h: [{ r: 'u', t: '안녕하세요' }, { r: 'a', t: '안녕하세요. 무엇을 도와드릴까요?' }] });
  const rq = seen[0] || {};
  ok(r.text.startsWith('쉐어 게시판') && r.handoff === false && !('left' in r) && !('flagged' in r), '끝까지: 정상 답 { text, handoff: false }', r);
  ok(seen.length === 1 && rq.method === 'POST' && /^\/v1\/messages/.test(rq.url) && (rq.headers['x-api-key'] === 'test-key-123' || rq.headers.authorization === 'Bearer test-key-123') && !!rq.headers['anthropic-version'], '끝까지: SDK 가 /v1/messages 로 키 · 버전 머리말을 붙여 한 번 보낸다', { url: rq.url, v: rq.headers && rq.headers['anthropic-version'] });
  ok(rq.body && rq.body.model === 'claude-fable-5-2' && rq.body.output_config.effort === 'low' && rq.body.system[0].cache_control.type === 'ephemeral' && rq.body.messages.length === 3 && rq.body.messages[2].content === SECRET && !('temperature' in rq.body) && !('tools' in rq.body) && !('stream' in rq.body && rq.body.stream), '끝까지: 실제로 나간 요청 — 모델 · effort · 캐시 표시 · 대화 3칸 · 금지된 값 없음', rq.body && Object.keys(rq.body));
  ok(JSON.stringify(rq.body).indexOf('user1') === -1 && JSON.stringify(rq.body).indexOf('+61400000000') === -1, '끝까지: 요청에 회원 uid · 전화번호가 들어가지 않는다');
  ok(st.docs.get('user1').n === 1 && st.docs.get('user1').fn === 1 && st.docs.get('user1').day === D && st.docs.get('_all').n === 1 && st.docs.get('_all').fn === 1 && st.docs.get('_m-2026-12').n === 1 && !('liteN' in st.docs.get('_m-2026-12')) && st.docs.get('_m-2026-12').in === 120 && st.docs.get('_m-2026-12').out === 80 && st.docs.get('_m-2026-12').cr === 2300 && st.docs.get('_m-2026-12').calls === 1, '끝까지: 횟수(회원 · 전체)와 월별 토큰 합계가 올라간다', [...st.docs]);
  ok(logs.length === 1 && logs[0][0] === 'info' && JSON.stringify(logs).indexOf('0412') === -1 && JSON.stringify(logs).indexOf('user1') === -1 && JSON.stringify([...st.docs]).indexOf('0412') === -1 && JSON.stringify(logs).indexOf('쉐어 게시판') === -1, '끝까지: 로그 · 저장소에 질문 · 답의 내용과 uid 가 남지 않는다', logs);

  st = fakeStore(); queue.length = 0; seen.length = 0;
  queue.push({ body: msg('글의 [신고하기]에서 신고하실 수 있습니다. 추가 요청은 운영자에게 남겨 주십시오.\n<<문의>>') });
  r = await run(st, { q: '사기 글을 신고했는데 아직 그대로예요' });
  ok(r.handoff === true && !/<</.test(r.text) && r.text.endsWith('남겨 주십시오.'), '끝까지: 운영자 연결 표시가 있으면 handoff: true, 글에서는 뗀다', r);

  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push({ body: msg('', { stop_reason: 'refusal', content: [] }) }, { body: msg('다른 모델의 답입니다.') });
  r = await run(st, { q: '질문' });
  ok(r.text === '다른 모델의 답입니다.' && seen.length === 2 && seen[0].body.model === 'claude-fable-5-2' && seen[1].body.model === 'claude-sonnet-5-5' && seen[1].body.output_config.effort === 'low' && st.docs.get('_m-2026-12').calls === 2 && st.docs.get('user1').n === 1, '끝까지: 안전 장치가 거절하면 Sonnet 5.5 로 한 번 더 — 횟수는 한 번, 토큰은 두 번 다 더한다', [r, seen.map(s => s.body.model)]);

  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push({ body: msg('', { stop_reason: 'refusal', content: [] }) }, { body: msg('', { stop_reason: 'refusal', content: [] }) });
  let e = await thrown(() => run(st, { q: '질문' }));
  ok(e && e.koaus && e.code === 'unavailable' && e.message === core.MSG.none && seen.length === 2 && st.docs.get('user1').n === 1 && st.calls.refund.length === 0 && logs[0][0] === 'warn', '끝까지: 두 모델이 모두 답을 내지 못하면 "답변을 만들지 못했습니다…" — 토큰이 쓰였으니 횟수는 돌려주지 않는다', e && e.message);

  st = fakeStore(); queue.length = 0; seen.length = 0;
  queue.push({ body: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [{ type: 'thinking', thinking: '', signature: 's' }], stop_reason: 'max_tokens', stop_sequence: null, usage: { input_tokens: 10, output_tokens: 2000 } } });
  e = await thrown(() => run(st, { q: '질문' }));
  ok(e && e.message === core.MSG.none && seen.length === 1, '끝까지: 생각만 하다 출력 상한에 걸려 글이 없으면 "답변을 만들지 못했습니다…"(다시 부르지 않는다)');

  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  const over = { status: 529, body: { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } } };
  queue.push(over, over);
  e = await thrown(() => run(st, { q: '질문' }));
  ok(e && e.koaus && e.code === 'unavailable' && e.message === core.MSG.busy && seen.length === 2 && st.docs.get('user1').n === 0 && st.docs.get('user1').fn === 0 && st.docs.get('_all').n === 0 && st.docs.get('_all').fn === 0 && st.calls.refund.length === 1 && st.calls.refund[0][2] === true && logs[0][0] === 'error' && logs[0][1].kind === 'upstream' && logs[0][1].status === 529, '끝까지: 과부하(529)면 한 번 다시 해 보고 "지금은 답변을 드리기 어렵습니다…" — 횟수를 돌려준다', [e && e.message, seen.length, logs]);

  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push({ status: 401, body: { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } } });
  e = await thrown(() => run(st, { q: '질문' }));
  ok(e && e.message === core.MSG.busy && seen.length === 1 && st.docs.get('user1').n === 0 && logs[0][1].kind === 'auth' && logs[0][1].status === 401 && JSON.stringify(logs).indexOf('test-key') === -1, '끝까지: 키가 틀리거나 만료(401)면 같은 안내 — 다시 부르지 않고, 로그에 kind: auth(키는 적지 않는다)', logs);

  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push({ status: 429, body: { type: 'error', error: { type: 'rate_limit_error', message: 'rate' } } }, { body: msg('두 번째에 됐습니다.') });
  r = await run(st, { q: '질문' });
  ok(r.text === '두 번째에 됐습니다.' && seen.length === 2 && st.docs.get('user1').n === 1, '끝까지: 속도 제한(429)은 SDK 가 한 번 다시 보내 답을 받는다');

  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push({ delay: 1500, body: msg('늦은 답') }, { delay: 1500, body: msg('늦은 답') });
  e = await thrown(() => run(st, { q: '질문' }, { client: mk({ timeout: 300 }) }));
  ok(e && e.message === core.MSG.busy && st.docs.get('user1').n === 0 && ['timeout', 'network'].includes(logs[0][1].kind), '끝까지: 답이 제때 오지 않으면 같은 안내 — 횟수를 돌려준다', logs);
  await new Promise(r2 => setTimeout(r2, 1700));

  // 이 키로 첫 모델을 쓸 수 없을 때(404 · 403) — 다른 모델로 한 번
  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push({ status: 404, body: { type: 'error', error: { type: 'not_found_error', message: 'model: claude-fable-5-2' } } }, { body: msg('Sonnet 의 답입니다.') });
  r = await run(st, { q: '질문' });
  ok(r.text === 'Sonnet 의 답입니다.' && seen.length === 2 && seen[1].body.model === 'claude-sonnet-5-5' && st.docs.get('user1').n === 1 && st.docs.get('_m-2026-12').calls === 2 && logs[0][1].used[0].stop === 'http404', '끝까지: 이 키로 Fable 5.2 를 쓸 수 없으면(404) Sonnet 5.5 로 한 번 더 — 로그에 http404 가 남는다', [r, logs]);
  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push({ status: 403, body: { type: 'error', error: { type: 'permission_error', message: 'no access' } } }, { status: 403, body: { type: 'error', error: { type: 'permission_error', message: 'no access' } } });
  e = await thrown(() => run(st, { q: '질문' }));
  ok(e && e.message === core.MSG.busy && seen.length === 2 && st.docs.get('user1').n === 0 && logs[0][1].kind === 'auth', '끝까지: 두 모델 모두 권한이 없으면(403) 같은 안내 — 횟수를 돌려준다', logs);
  // 첫 호출이 60초를 넘겼으면 다른 모델로 다시 부르지 않는다
  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push({ body: msg('', { stop_reason: 'refusal', content: [] }) }, { body: msg('늦은 두 번째') });
  let clockN = 0;
  e = await thrown(() => run(st, { q: '질문' }, { now: () => T + (clockN++ < 2 ? 0 : 61000) }));
  ok(e && e.message === core.MSG.none && seen.length === 1, '끝까지: 첫 호출에 60초 넘게 걸렸으면 다른 모델로 다시 부르지 않는다(제한 시간 안에 끝낸다)', [seen.length, e && e.message]);

  // 하루 6개를 넘은 회원 — 막지 않고 Haiku 5.5 로
  queue.length = 0; seen.length = 0; logs.length = 0;
  st = fakeStore({ user1: { day: D, n: 6, fn: 6, lastAt: T - 60000 }, _all: { day: D, n: 10, fn: 10 } });
  queue.push({ body: msg('Haiku 의 답입니다.', { usage: { input_tokens: 100, output_tokens: 60, cache_creation_input_tokens: 0, cache_read_input_tokens: 2300 } }) });
  r = await run(st, { q: '일곱 번째 질문' });
  const mm = st.docs.get('_m-2026-12');
  ok(r.text === 'Haiku 의 답입니다.' && seen.length === 1 && seen[0].body.model === 'claude-haiku-5-5' && seen[0].body.output_config.effort === 'low' && seen[0].body.system[0].cache_control.type === 'ephemeral' && !('thinking' in seen[0].body) && st.docs.get('user1').n === 7 && st.docs.get('user1').fn === 6 && st.docs.get('_all').fn === 10,
     '끝까지: 하루 6개를 넘은 회원의 질문은 막지 않고 Haiku 5.5 로 보낸다(요청 모양은 같다)', [r, seen[0] && seen[0].body.model, st.docs.get('user1')]);
  ok(mm.n === 1 && mm.liteN === 1 && mm.lin === 100 && mm.lout === 60 && mm.lcr === 2300 && !mm.in && !mm.out, '끝까지: Haiku 5.5 의 토큰은 월별 합계에 따로 더한다(lin · lout — 값이 다르다)', mm);
  st = fakeStore({ user1: { day: D, n: 6, fn: 6, lastAt: T - 60000 }, _all: { day: D, n: 10, fn: 10 } }); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push(over, over);
  e = await thrown(() => run(st, { q: '질문' }));
  ok(e && e.message === core.MSG.busy && st.docs.get('user1').n === 6 && st.docs.get('user1').fn === 6 && st.docs.get('_all').fn === 10 && st.calls.refund[0][2] === false, '끝까지: Haiku 차례에 실패하면 횟수만 돌려주고 Fable 횟수는 건드리지 않는다');
  // 매크로 · 스위치 — API 를 부르지 않는다
  queue.length = 0; seen.length = 0;
  st = fakeStore({ user1: { day: D, n: 200, fn: 6, lastAt: T - 60000 }, _all: { day: D, n: 300, fn: 300 } });
  e = await thrown(() => run(st, { q: '질문' }));
  ok(e && e.code === 'resource-exhausted' && e.message === core.MSG.userHard && seen.length === 0 && st.docs.get('user1').n === 200, '끝까지: 매크로로 보이는 양(하루 200개)을 넘으면 API 를 부르지 않는다');
  st = fakeStore({ _all: { off: true, note: '운영자 메모' } });
  e = await thrown(() => run(st, { q: '질문' }));
  ok(e && e.code === 'unavailable' && e.message === core.MSG.off && seen.length === 0, '끝까지: 운영자 스위치 off 면 API 를 부르지 않는다');
  st = fakeStore({ _all: { capFableUser: 0, lite: false, note: '운영자 메모' } }); queue.push({ body: msg('답') });
  r = await run(st, { q: '질문' });
  ok(seen[0].body.model === 'claude-haiku-5-5' && st.docs.get('_all').capFableUser === 0 && st.docs.get('_all').note === '운영자 메모' && st.docs.get('_all').n === 1, '끝까지: 횟수를 적을 때 운영자가 넣어 둔 값(capFableUser 등)을 지우지 않는다', st.docs.get('_all'));
  // 협박 · 폭력 / 자해 — AI 에 보내지 않는다
  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  r = await run(st, { q: '답이 마음에 안 든다 본사 폭파하겠다' });
  ok(r.text === core.MSG.threat && r.flagged === 'threat' && r.handoff === false && seen.length === 0 && st.docs.get('user1').flags === 1 && st.docs.get('user1').n === 0 && st.docs.get('_m-2026-12').flagThreat === 1 && logs[0][0] === 'warn' && JSON.stringify(logs).indexOf('폭파') === -1 && JSON.stringify([...st.docs]).indexOf('폭파') === -1,
     '끝까지: 협박 · 폭력 글은 AI 에 보내지 않고(호출 0) 정해 둔 글로 답한다 — 횟수만 적고 내용은 남기지 않는다', [r, st.docs.get('user1'), logs]);
  r = await run(st, { q: '죽여버릴거야' }, { now: () => T + 10000 }); r = await run(st, { q: '불 지르겠다' }, { now: () => T + 20000 });
  e = await thrown(() => run(st, { q: '글은 어떻게 올리나요?' }, { now: () => T + 30000 }));
  ok(st.docs.get('user1').flags === 3 && e && e.code === 'permission-denied' && e.message === core.MSG.flagBlock && seen.length === 0, '끝까지: 협박 · 폭력 글이 그날 3번이면 평범한 질문도 그날은 받지 않는다("오늘은 직접 질문을 이용하실 수 없습니다…")', [st.docs.get('user1'), e && e.message]);
  st = fakeStore(); queue.length = 0; seen.length = 0; logs.length = 0;
  r = await run(st, { q: '요즘 너무 힘들어서 죽고 싶어요' });
  ok(r.text === core.MSG.self && r.flagged === 'self' && seen.length === 0 && !st.docs.has('user1') && st.docs.get('_m-2026-12').flagSelf === 1 && logs[0][0] === 'info' && JSON.stringify(logs).indexOf('죽고') === -1,
     '끝까지: 자해를 말하는 글은 AI 에 보내지 않고 도움받을 곳(Lifeline 13 11 14 · 000)을 안내한다 — 회원 문서에 아무 표시도 남기지 않는다', [r, [...st.docs]]);

  seen.length = 0;
  e = await thrown(() => run(fakeStore(), { q: '질문' }, { auth: null }));
  const e2 = await thrown(() => run(fakeStore(), { q: '질문' }, { auth: { uid: '_all', token: {} } }));
  const e3 = await thrown(() => run(fakeStore(), { q: 'x'.repeat(600) }));
  ok(e && e.code === 'unauthenticated' && e.message === '로그인이 필요한 서비스입니다.' && e2 && e2.code === 'permission-denied' && e3 && e3.code === 'invalid-argument' && seen.length === 0, '끝까지: 로그인하지 않았거나 · 합계 문서 이름을 흉내 낸 uid · 너무 긴 질문은 API 를 부르기 전에 거절');
  st = fakeStore(); queue.push({ body: msg('답') });
  r = await run(st, { q: '질문' }, { auth: { uid: 'guest1', token: {} } });
  ok(r.text === '답' && seen[seen.length - 1].body.model === 'claude-fable-5-2' && st.docs.get('guest1').fn === 1, '끝까지: 문자 인증 전 회원도 같은 기준으로 답한다(막지 않는다)');

  server.close();
  console.log('\n' + pass + '/' + (pass + failN) + ' PASS');
  process.exit(failN ? 1 : 0);
})().catch(err => { console.error('시험이 중간에 멈췄다:', err); process.exit(1); });
