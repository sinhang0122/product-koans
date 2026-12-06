'use strict';
// KoAus AI 도우미 — 시험(실제 API 를 부르지 않는다. 이 컴퓨터 안에 가짜 API 서버를 띄워 실제 SDK 로 주고받는다)
//   실행: node test-helper.js   (functions-ai 폴더에서, npm install 뒤)
//   보는 것: 지침의 주소 · 입력 검사 · 대화 모양 · 요청 모양(모델 · effort · 캐시 · 금지된 값 없음) · 답 읽기 · 시드니 날짜
//            · 모델 나눠 쓰기(하루 6개까지 Fable 5.2, 그 뒤 Haiku 5.5 — 막지 않는다) · 매크로 방지 · 가려내기(해치겠다는 글 · 폭력 낱말 · 자해)
//            · 고르기(Haiku 5.5 가 버튼 답 여섯 개 가운데 맞는 것을 숫자로 — 맞으면 그 답을 그대로, 아니면 Fable 5.2)
//            · 처음부터 끝까지(정상 · 운영자 연결 표시 · 거절 뒤 다른 모델 · 과부하 · 키 오류 · 시간 초과 · 로그에 내용 없음)
//            · 12-07a: 앞 대화에 끼워 넣은 글은 AI 에 보내지 않는다 · 가려낸 글을 잇달아 보내는 매크로(답은 같게, 기록은 건너뜀)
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
  const calls = { tx: 0, bump: [], refund: [], fable: [] };
  return {
    docs, calls,
    async tx(fn) { calls.tx++; const sets = []; const r = await fn({ get: async id => (docs.has(id) ? JSON.parse(JSON.stringify(docs.get(id))) : null), set: (id, d) => sets.push([id, d]) }); for (const [id, d] of sets) docs.set(id, Object.assign({}, docs.get(id) || {}, d)); return r; },
    async bump(id, f) { calls.bump.push([id, f]); const d = Object.assign({}, docs.get(id) || {}); for (const k of Object.keys(f)) d[k] = (d[k] || 0) + f[k]; docs.set(id, d); },
    async refund(uid, day) { calls.refund.push([uid, day]); for (const id of [uid, '_all']) { const d = docs.get(id); if (d && d.day === day && d.n > 0) docs.set(id, Object.assign({}, d, { n: d.n - 1 })); } },
    async fable(uid, day) { calls.fable.push([uid, day]); for (const id of [uid, '_all']) { const d = docs.get(id); if (d && d.day === day) docs.set(id, Object.assign({}, d, { fn: (d.fn || 0) + 1 })); } },
  };
}

// ── 가짜 API 서버 ──
const queue = [], seen = [];          // 답을 짓는 요청(Fable · Haiku · Sonnet)
const rqueue = [], rseen = [];        // 고르기 요청(Haiku 5.5 · 생각 끔 · 출력 16토큰) — 대본이 없으면 "0"(그 밖의 질문)
const rmsg = (text, o) => Object.assign({ id: 'msg_route', type: 'message', role: 'assistant', model: 'x', stop_sequence: null, stop_reason: 'end_turn',
  content: [{ type: 'text', text, citations: null }], usage: { input_tokens: 40, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 600 } }, o || {});
const msg = (text, o) => Object.assign({ id: 'msg_test', type: 'message', role: 'assistant', model: 'x', stop_sequence: null, stop_reason: 'end_turn',
  content: [{ type: 'thinking', thinking: '', signature: 'sig' }, { type: 'text', text, citations: null }],
  usage: { input_tokens: 120, output_tokens: 80, cache_creation_input_tokens: 0, cache_read_input_tokens: 2300 } }, o || {});
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', c => { body += c; });
  req.on('end', () => {
    let parsed = null; try { parsed = JSON.parse(body); } catch (_) {}
    const isRoute = !!(parsed && parsed.max_tokens === core.LIMITS.routerMaxTokens && parsed.thinking && parsed.thinking.type === 'disabled');
    (isRoute ? rseen : seen).push({ method: req.method, url: req.url, headers: req.headers, body: parsed });
    const next = isRoute ? (rqueue.shift() || { body: rmsg('0') }) : (queue.shift() || { status: 500, body: { type: 'error', error: { type: 'api_error', message: 'no scripted response' } } });
    setTimeout(() => { res.writeHead(next.status || 200, { 'content-type': 'application/json', 'request-id': 'req_test' }); res.end(JSON.stringify(next.body)); }, next.delay || 0);
  });
});

(async () => {
  // 1. 지침
  const urls = [...K.SYSTEM.matchAll(/https?:\/\/[A-Za-z0-9\-._~:/?#@!$&'()*+,;=%]+/g)].map(m => m[0]);
  ok(urls.length >= 10 && urls.every(u => u.startsWith('https://') && K.OFFICIAL_HOSTS.includes(new URL(u).hostname)), '지침: 바깥 주소는 모두 https 이고 허용 목록(OFFICIAL_HOSTS)에 있다', urls);
  const pages = [...new Set([...K.SYSTEM.matchAll(/\b([a-z-]+\.html)\b/g)].map(m => m[1]))];
  ok(pages.length >= 8 && pages.every(p => K.SITE_PAGES.includes(p)), '지침: 적힌 우리 화면은 모두 허용 목록(SITE_PAGES)에 있다', pages);
  ok(K.SYSTEM.length > 2000 && K.SYSTEM.length < 4800 && K.SYSTEM.split(K.HANDOFF_MARK).length === 3, '지침: 길이 2,000~4,800자 · 운영자 연결 표시는 설명 두 곳(모르는 것 · 운영자가 처리할 일)에만', K.SYSTEM.length);
  ok(/하루 4건/.test(K.SYSTEM) && /30일/.test(K.SYSTEM) && /Living 50개 · Job 50개/.test(K.SYSTEM) && /아직 준비 중/.test(K.SYSTEM) && /신고 · 차단: 로그인한 회원만 할 수 있습니다\(로그인하지 않은 화면에는 신고 버튼이 보이지 않습니다\)\./.test(K.SYSTEM), '지침: 사이트 숫자(하루 4건 · 30일 · 채팅 50/50 · 알림 메일 준비 중)와 "신고 · 차단은 로그인한 회원만"이 들어 있다');
  ok(/Lifeline 13 11 14/.test(K.SYSTEM) && /131 450/.test(K.SYSTEM) && /000/.test(K.SYSTEM), '지침: 자해를 말하면 Lifeline 13 11 14 · 통역 131 450 · 000 을 안내하게 돼 있다');
  ok(!/sk-ant|ANTHROPIC_API_KEY|password|비밀번호는/i.test(K.SYSTEM), '지침: 키 · 비밀번호 같은 것이 없다');

  // 1-2. 버튼 답 · 고르기 지침
  ok(K.QUICK.length === 6 && K.QUICK.every(x => typeof x.q === 'string' && x.q.length >= 8 && typeof x.a === 'string' && x.a.length >= 20 && x.a.length <= 220) && K.QUICK.filter(x => x.go === true).length === 1 && K.QUICK[5].go === true, '버튼 답: 여섯 개 · 운영자에게 글을 남기는 버튼이 붙는 것은 마지막 하나');
  ok(K.QUICK.every((x, i) => K.ROUTER_SYSTEM.indexOf((i + 1) + '. (' + x.q + ') ' + x.a) !== -1) && /9 = /.test(K.ROUTER_SYSTEM) && /8 = /.test(K.ROUTER_SYSTEM) && /0 = /.test(K.ROUTER_SYSTEM) && /확실하지 않으면 0/.test(K.ROUTER_SYSTEM) && K.ROUTER_SYSTEM.length < 1600 && !/https?:/.test(K.ROUTER_SYSTEM),
     '고르기 지침: 버튼 답 여섯 개가 글자 그대로 들어 있고 · 해치겠다는 말 9 · 자해 8 · 그 밖 0 · "확실하지 않으면 0"', K.ROUTER_SYSTEM.length);
  const qp = [...new Set(K.QUICK.map(x => x.a).join(' ').match(/\b[a-z-]+\.html\b/g) || [])];
  ok(qp.every(p2 => K.SITE_PAGES.includes(p2)) && !/https?:/.test(K.QUICK.map(x => x.a).join(' ')), '버튼 답: 적힌 우리 화면은 허용 목록에 있고 바깥 주소는 없다', qp);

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

  const rp = core.buildRouterParams('글 어떻게 올려요');
  ok(rp.model === 'claude-haiku-5-5' && rp.max_tokens === 16 && rp.thinking.type === 'disabled' && rp.output_config.effort === 'low' && rp.system.length === 1 && rp.system[0].text === K.ROUTER_SYSTEM && rp.system[0].cache_control.type === 'ephemeral' && rp.messages.length === 1 && rp.messages[0].content === '글 어떻게 올려요'
     && ['temperature', 'top_p', 'top_k', 'tools', 'tool_choice', 'metadata', 'stream', 'stop_sequences'].every(k => !(k in rp)), '고르기 요청: Haiku 5.5 · 생각 끔 · 출력 16토큰 · effort low · 질문 하나만(앞 대화 없음)', Object.keys(rp));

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
  ok(d.ok && d.main === true && d.model === 'claude-fable-5-2' && d.router === true && d.user.n === 1 && d.user.fn === 0 && d.user.day === D && d.all.n === 1 && d.all.fn === 0 && d.month === '2026-12' && !('left' in d), '모델: 그날 첫 질문은 Fable 5.2 로 답할 수 있다 — 남은 횟수 같은 것은 없다(Fable 로 답한 수는 답을 받은 뒤에 올린다)', d);
  d = core.decideUsage({ day: D, n: 5, fn: 5, lastAt: T - 60000 }, { day: D, n: 40, fn: 40 }, T);
  ok(d.ok && d.main === true && d.user.fn === 5 && d.user.n === 6, '모델: Fable 로 답한 것이 다섯 개면 여섯 번째도 Fable 5.2');
  d = core.decideUsage({ day: D, n: 6, fn: 6, lastAt: T - 60000 }, { day: D, n: 40, fn: 40 }, T);
  ok(d.ok && d.main === false && d.model === 'claude-haiku-5-5' && d.user.n === 7 && d.user.fn === 6 && d.all.fn === 40, '모델: Fable 로 여섯 번 답한 뒤에는 막지 않고 Haiku 5.5 로 답한다', d);
  d = core.decideUsage({ day: D, n: 150, fn: 6, lastAt: T - 60000 }, { day: D, n: 900, fn: 100 }, T);
  ok(d.ok && d.main === false && d.user.n === 151, '모델: 하루 150번째 질문도 막지 않는다(Haiku 5.5)');
  d = core.decideUsage({ day: D, n: 1, fn: 1, lastAt: T - 60000 }, { day: D, n: 700, fn: 300 }, T);
  ok(d.ok && d.main === false && d.model === 'claude-haiku-5-5', '모델: 사이트 전체로 Fable 답이 하루 300개를 넘으면 그날은 모두 Haiku 5.5 — 그래도 막지 않는다');
  d = core.decideUsage({ day: '2026-12-03', n: 80, fn: 6, flags: 3, lastAt: T - 3600000, total: 90 }, { day: '2026-12-03', n: 4000, fn: 300 }, T);
  ok(d.ok && d.main === true && d.user.n === 1 && d.user.fn === 0 && d.user.flags === 0 && d.user.total === 91 && d.all.n === 1 && d.all.fn === 0, '모델: 시드니 날짜가 바뀌면 다시 Fable 5.2 부터(회원 · 전체 · 해치겠다는 글의 횟수 모두 새로 — 닫혔던 직접 질문도 다시 열린다)', d);
  ok(core.decideUsage(null, { lite: true }, T).model === 'claude-haiku-5-5' && core.decideUsage({ day: D, n: 2, fn: 2, lastAt: 1 }, { capFableUser: 2 }, T).main === false && core.decideUsage({ day: D, n: 9, fn: 9, lastAt: 1 }, { capFableUser: 50 }, T).main === true && core.decideUsage(null, { capFableAll: 0 }, T).main === false && core.decideUsage(null, { capFableUser: 'x' }, T).main === true,
     '모델: 운영자가 _all 문서로 바꿀 수 있다 — lite: true(모두 Haiku) · capFableUser · capFableAll(이상한 값은 기본값)');
  ok(core.decideUsage(null, { off: true }, T).msg === core.MSG.off && core.decideUsage(null, { off: true }, T).code === 'unavailable' && core.decideUsage(null, { off: true }, T).det.off === true && core.decideUsage(null, { off: true }, T).det.h === true, '스위치: off 면 "지금은 AI 직접 질문을 쉬고 있습니다…" — 화면에 off · 운영자 문의 버튼을 알려 준다');
  ok(core.decideUsage(null, null, T).router === true && core.decideUsage(null, { router: false }, T).router === false && core.decideUsage(null, { router: 'x' }, T).router === true, '스위치: router: false 면 고르기를 건너뛴다(그 밖의 값은 켠 것으로)');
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
  d = core.decideUsage({ day: D, n: 2, fn: 2, flags: 1, lastAt: T - 60000 }, null, T);
  ok(!d.ok && d.msg === core.MSG.flagBlock && d.code === 'permission-denied' && d.det.lock === true && d.det.h === true && core.LIMITS.flagMax === 1 && core.decideUsage({ day: D, n: 2, fn: 2, flags: 0, lastAt: T - 60000 }, null, T).ok, '해치겠다는 글을 그날 한 번이라도 썼으면 직접 질문을 닫는다("오늘은 AI 직접 질문을 이용하실 수 없습니다…" — 화면에 lock 을 알려 준다)');
  d = core.decideUsage({ day: D, n: 200, fn: 6, lastAt: T - 60000 }, null, T);
  ok(d.det && d.det.h === true && !d.det.lock && !core.decideUsage({ day: D, n: 1, fn: 1, lastAt: T - 1000 }, null, T).det, '매크로 하루 상한에는 운영자 문의 버튼을 알려 주고, "잠시 후…"에는 알려 주지 않는다');
  // 가려내기
  const SC_T = ['집주인 죽이고 싶다', '죽여버릴거야', '본사에 불 지르겠다', '앤트로픽 본사에 불지르겟다', '앤트로픽 본사 폭파하겠다', '폭탄을 설치했다', '본사에 폭탄 보내겠다', '테러하겠다', '널 죽이겠다', '집주인을 죽이겠다', '사장 죽이겟다', '다 죽이겠다', '죽이겠다', '죽여줄게', '보증금 안 주면 죽여버리겠다', '다 불질러 버릴거야', '칼로 찌르겠다', '살해하겠다',
    "I'm going to kill you", 'I will kill him', 'gonna shoot you', 'I want to blow up the building', 'I am going to burn it down'];
  const SC_S = ['죽고 싶어요', '죽고싶다', '자살하고 싶다', '목숨을 끊고 싶어요', '극단적 선택을 하고 싶어요', 'I want to die', 'I want to kill myself'];
  // 폭력과 닿은 낱말 — 평범한 말이어도 AI 에 보내지 않는다("다 막아야지"). 직접 질문을 닫지는 않는다
  const SC_W = ['이 집 뷰 죽인다', '살인적인 물가네요', '별점 테러 당했어요', '폭탄 세일 하나요', '죽여주는 맛집 추천', '폭파 해체 작업 구인', 'How do I kill time in Brisbane?', '시간 죽이고 싶을 때 뭐 하나요', '시간 죽일 거 추천해 주세요', '바다 뷰 죽이겠네요', '분위기 죽이겠는데요', '소리를 죽이겠습니다', '이 더위 사람 죽이겠네요',
    '분위기 죽여주는 카페', '별점 테러하겠다는 손님이 있어요', '옆집에서 불을 질렀어요', '누가 불을 지르려고 해요', '칼로 찔렸어요', '살해 협박을 받았어요', 'I want to kill time', 'I will shoot a video tomorrow', 'How to blow up a balloon',
    '룸메이트가 저를 때려요', '협박을 받고 있어요', '집주인이 가만 안 둔다고 했어요', '폭행을 당했습니다', '납치될 뻔했어요', '그 사람 해치고 싶은 건 아니에요', 'someone threatened to stab me', 'he has a gun'];
  // 사이트에서 흔히 묻는 말 — 걸리면 안 된다
  const SC_N = ['글은 어떻게 올리나요?', '배고파 죽겠다', '더워 죽을 것 같아요', '사기꾼 신고하고 싶어요', '룸메이트랑 같이 살기 싫어요', '계속 실패 죽을 맛이에요', '자살골 넣었네요', '자해공갈 당했어요', 'my post blew up', 'want to burn calories',
    '문자 인증 번호가 안 와요', '제 글이 왜 숨겨졌나요', '일 때려치우고 싶은데 구인 글은 어디서 봐요', '칼로리 낮은 식당 글도 있나요', '해치백 중고차 글은 어디에 올려요', '복수 전공 학생인데 일자리 있나요', '총 몇 건까지 올릴 수 있나요', '방화벽 때문에 로그인이 안 돼요', '테라스 있는 집 찾아요', '인테리어 일 구해요',
    '보증금을 못 받았어요', '집주인이 연락을 안 받아요', '사기 당한 것 같아요', '계정이 정지됐어요', '채팅이 안 보내져요', '글을 없애버리고 싶은데 어떻게 지워요', '탈퇴하고 싶어요', '비밀번호를 잊어버렸어요', 'TFN 은 어디서 신청하나요', '주급이 최저임금보다 낮아요',
    '하루에 몇 개 올릴 수 있나요', '사진이 안 올라가요', '닉네임을 바꾸고 싶어요', '알림 메일이 안 와요', '차단을 풀고 싶어요', '광고 문의는 어디로 하나요', 'How do I post a room?', 'I forgot my password', 'troubleshoot login problem', 'my skills and experience'];
  const scBad = [].concat(SC_T.filter(q => core.screen(q) !== 'threat'), SC_S.filter(q => core.screen(q) !== 'self'), SC_W.filter(q => core.screen(q) !== 'word'), SC_N.filter(q => core.screen(q) !== ''));
  ok(scBad.length === 0 && SC_T.length === 23 && SC_S.length === 7 && SC_W.length === 30 && SC_N.length === 40, '가려내기: 해치겠다는 글 23문장("불지르겟다" 처럼 틀리게 적은 것 포함) · 자해 7문장 · 폭력과 닿은 낱말 30문장("뷰 죽인다" · "폭탄 세일" · "kill time" · 피해를 알리는 말 포함)은 걸리고, 사이트에서 흔히 묻는 말 40문장은 걸리지 않는다', scBad);
  ok(/Lifeline 13 11 14/.test(core.MSG.self) && /131 450/.test(core.MSG.self) && /000/.test(core.MSG.self) && /000/.test(core.MSG.threat) && /000/.test(core.MSG.word) && /버튼/.test(core.MSG.threat) && /버튼/.test(core.MSG.word) && /운영자/.test(core.MSG.word) && !/비밀|익명/.test(core.MSG.self), '가려내기: 자해 답에는 Lifeline 13 11 14 · 통역 131 450 · 000, 해치겠다는 글 · 폭력 낱말의 답에는 버튼 · 운영자 문의 · 000 이 들어 있다');
  ok(Object.keys(core.MSG).filter(k => !['self', 'threat', 'word'].includes(k)).every(k => core.MSG[k].length <= 120 && /[가-힣]/.test(core.MSG[k])), '안내 글: 오류로 나가는 글은 모두 120자 안(화면이 그대로 보여 준다)');

  // 7. 처음부터 끝까지 — 가짜 API 서버 + 실제 SDK
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const mk = (o) => { const c = new Anthropic(Object.assign({ apiKey: 'test-key-123', baseURL: 'http://127.0.0.1:' + port, maxRetries: 1, timeout: 4000 }, o || {})); return () => c; };
  const logs = [];
  const run = (store, data, o) => core.handle(Object.assign({ auth: { uid: 'user1', token: { phone_number: '+61400000000' } }, data, store, client: mk(), now: () => T, log: (lv, obj) => logs.push([lv, obj]) }, o || {}));
  const SECRET = '제 전화번호는 0412 345 678 입니다 방 구해요';

  let st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  queue.push({ body: msg('쉐어 게시판에서 「집·방을 찾고 있어요」를 고르시면 됩니다.') });
  let r = await run(st, { q: SECRET, h: [{ r: 'u', t: '안녕하세요' }, { r: 'a', t: '안녕하세요. 무엇을 도와드릴까요?' }] });
  const rq = seen[0] || {};
  ok(r.text.startsWith('쉐어 게시판') && r.handoff === false && !('left' in r) && !('flagged' in r) && !('quick' in r) && !('lock' in r), '끝까지: 정상 답 { text, handoff: false }', r);
  const rr = rseen[0] || {};
  ok(rseen.length === 1 && rr.body && rr.body.model === 'claude-haiku-5-5' && rr.body.max_tokens === 16 && rr.body.thinking.type === 'disabled' && rr.body.messages.length === 1 && rr.body.messages[0].content === SECRET && rr.body.system[0].text === K.ROUTER_SYSTEM
     && JSON.stringify(rr.body).indexOf('user1') === -1 && JSON.stringify(rr.body).indexOf('무엇을 도와드릴까요') === -1, '끝까지: 답을 짓기 전에 고르기(Haiku 5.5)가 한 번 나간다 — 이번 질문만 보내고 앞 대화 · 회원 정보는 보내지 않는다', rr.body && Object.keys(rr.body));
  ok(seen.length === 1 && rq.method === 'POST' && /^\/v1\/messages/.test(rq.url) && (rq.headers['x-api-key'] === 'test-key-123' || rq.headers.authorization === 'Bearer test-key-123') && !!rq.headers['anthropic-version'], '끝까지: SDK 가 /v1/messages 로 키 · 버전 머리말을 붙여 한 번 보낸다', { url: rq.url, v: rq.headers && rq.headers['anthropic-version'] });
  ok(rq.body && rq.body.model === 'claude-fable-5-2' && rq.body.output_config.effort === 'low' && rq.body.system[0].cache_control.type === 'ephemeral' && rq.body.messages.length === 3 && rq.body.messages[2].content === SECRET && !('temperature' in rq.body) && !('tools' in rq.body) && !('stream' in rq.body && rq.body.stream), '끝까지: 실제로 나간 요청 — 모델 · effort · 캐시 표시 · 대화 3칸 · 금지된 값 없음', rq.body && Object.keys(rq.body));
  ok(JSON.stringify(rq.body).indexOf('user1') === -1 && JSON.stringify(rq.body).indexOf('+61400000000') === -1, '끝까지: 요청에 회원 uid · 전화번호가 들어가지 않는다');
  ok(st.docs.get('user1').n === 1 && st.docs.get('user1').fn === 1 && st.docs.get('user1').day === D && st.docs.get('_all').n === 1 && st.docs.get('_all').fn === 1 && st.docs.get('_m-2026-12').n === 1 && !('liteN' in st.docs.get('_m-2026-12')) && !('quickN' in st.docs.get('_m-2026-12')) && st.docs.get('_m-2026-12').in === 120 && st.docs.get('_m-2026-12').out === 80 && st.docs.get('_m-2026-12').cr === 2300 && st.docs.get('_m-2026-12').calls === 1
     && st.docs.get('_m-2026-12').routeN === 1 && st.docs.get('_m-2026-12').lin === 40 && st.docs.get('_m-2026-12').lout === 1 && st.docs.get('_m-2026-12').lcr === 600 && st.calls.fable.length === 1, '끝까지: 횟수(회원 · 전체 · Fable 로 답한 수)와 월별 토큰 합계(답 + 고르기)가 올라간다', [...st.docs]);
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
  ok(e && e.koaus && e.code === 'unavailable' && e.message === core.MSG.busy && seen.length === 2 && st.docs.get('user1').n === 0 && st.docs.get('user1').fn === 0 && st.docs.get('_all').n === 0 && st.docs.get('_all').fn === 0 && st.calls.refund.length === 1 && st.calls.fable.length === 0 && e.det && e.det.h === true && logs[0][0] === 'error' && logs[0][1].kind === 'upstream' && logs[0][1].status === 529, '끝까지: 과부하(529)면 한 번 다시 해 보고 "지금은 답변을 드리기 어렵습니다…" — 횟수를 돌려준다', [e && e.message, seen.length, logs]);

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
  ok(mm.n === 1 && mm.liteN === 1 && mm.calls === 1 && mm.routeN === 1 && mm.lin === 100 + 40 && mm.lout === 60 + 1 && mm.lcr === 2300 + 600 && !mm.in && !mm.out && st.calls.fable.length === 0, '끝까지: Haiku 5.5 의 토큰(답 + 고르기)은 월별 합계에 따로 더한다(lin · lout — 값이 다르다)', mm);
  st = fakeStore({ user1: { day: D, n: 6, fn: 6, lastAt: T - 60000 }, _all: { day: D, n: 10, fn: 10 } }); queue.length = 0; seen.length = 0; logs.length = 0;
  queue.push(over, over);
  e = await thrown(() => run(st, { q: '질문' }));
  ok(e && e.message === core.MSG.busy && st.docs.get('user1').n === 6 && st.docs.get('user1').fn === 6 && st.docs.get('_all').fn === 10 && st.calls.refund.length === 1 && st.calls.fable.length === 0, '끝까지: Haiku 차례에 실패하면 횟수만 돌려주고 Fable 횟수는 건드리지 않는다');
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
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  r = await run(st, { q: '답이 마음에 안 든다 본사 폭파하겠다' });
  ok(r.text === core.MSG.threat && r.flagged === 'threat' && r.lock === true && r.handoff === false && seen.length === 0 && rseen.length === 0 && st.docs.get('user1').flags === 1 && st.docs.get('user1').n === 0 && st.docs.get('_m-2026-12').flagThreat === 1 && logs[0][0] === 'warn' && JSON.stringify(logs).indexOf('폭파') === -1 && JSON.stringify([...st.docs]).indexOf('폭파') === -1,
     '끝까지: 해치겠다는 글은 AI 에 보내지 않고(답 · 고르기 호출 0) 정해 둔 글로 답하며 lock 을 알려 준다 — 횟수만 적고 내용은 남기지 않는다', [r, st.docs.get('user1'), logs]);
  e = await thrown(() => run(st, { q: '글은 어떻게 올리나요?' }, { now: () => T + 30000 }));
  ok(st.docs.get('user1').flags === 1 && e && e.code === 'permission-denied' && e.message === core.MSG.flagBlock && e.det && e.det.lock === true && e.det.h === true && seen.length === 0 && rseen.length === 0, '끝까지: 해치겠다는 글을 한 번 쓰면 그날은 평범한 질문도 받지 않는다("오늘은 AI 직접 질문을 이용하실 수 없습니다…" — 버튼과 운영자 문의만)', [st.docs.get('user1'), e && e.message]);
  r = await run(st, { q: '죽여버릴거야' }, { now: () => T + 40000 });
  ok(r.flagged === 'threat' && st.docs.get('user1').flags === 2 && st.docs.get('user1').flagTotal === 2 && seen.length === 0, '끝까지: 닫힌 뒤에 또 쓰면 횟수만 더 적는다(운영자가 볼 수 있게)');
  let stNext = fakeStore({ user1: { day: '2026-12-03', n: 3, fn: 1, flags: 2, flagTotal: 2, lastAt: T - 86400000 } }); queue.length = 0; seen.length = 0; rseen.length = 0; queue.push({ body: msg('다음 날의 답') });
  r = await run(stNext, { q: '글은 어떻게 올리나요?' });
  ok(r.text === '다음 날의 답' && stNext.docs.get('user1').flags === 0 && stNext.docs.get('user1').flagTotal === 2, '끝까지: 다음 날(시드니 날짜)에는 다시 열린다 — 누적 횟수(flagTotal)는 남는다');
  // 폭력과 닿은 낱말 — AI 에 보내지 않되 닫지는 않는다
  st = fakeStore(); queue.length = 0; seen.length = 0; rseen.length = 0; logs.length = 0;
  r = await run(st, { q: '이 집 뷰 죽인다 이런 글은 어디에 올려요' });
  ok(r.text === core.MSG.word && r.flagged === 'word' && r.handoff === true && !('lock' in r) && seen.length === 0 && rseen.length === 0 && !st.docs.has('user1') && st.docs.get('_m-2026-12').flagWord === 1 && JSON.stringify(logs).indexOf('죽인') === -1 && JSON.stringify([...st.docs]).indexOf('죽인') === -1,
     '끝까지: 폭력과 닿은 낱말이 있는 글은 AI 에 보내지 않는다(답 · 고르기 호출 0) — 직접 질문은 닫지 않고 회원 문서에 표시도 남기지 않는다', [r, [...st.docs]]);
  queue.push({ body: msg('다음 질문의 답') });
  r = await run(st, { q: '이런 글은 어디에 올려요' }, { now: () => T + 5000 });
  ok(r.text === '다음 질문의 답' && rseen.length === 1 && seen.length === 1, '끝까지: 그 다음 질문은 평소대로 받는다');

  // ── 고르기(Haiku 5.5) ──
  const stub = t => ({ messages: { create: async () => rmsg(t) } });
  const outs = []; for (const t of ['3', ' 3 ', '(3)', '3.', '3번', '0', '9', '8', '7', '10', '답: 3', '', '3 또는 4', '1~6 중에는 없습니다']) outs.push((await core.routeQuick(stub(t), 'q')).n);
  ok(JSON.stringify(outs) === JSON.stringify([3, 3, 3, 3, 3, 0, 9, 8, 0, 0, 0, 0, 0, 0]) && (await core.routeQuick({ messages: { create: async () => rmsg('', { stop_reason: 'refusal', content: [] }) } }, 'q')).n === 7, '고르기: 숫자 하나로 온 답만 받는다 — 다른 글이 섞였거나 범위 밖이면 0(그 밖의 질문), 안전 장치가 거절하면 7', outs);
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  rqueue.push({ body: rmsg('3') });
  r = await run(st, { q: '제가 쓴 글 수정은 어디서 해요?', h: [{ r: 'u', t: '앞 질문' }, { r: 'a', t: '앞 답' }] });
  const m3 = st.docs.get('_m-2026-12');
  ok(r.text === K.QUICK[2].a && r.quick === 3 && r.handoff === false && seen.length === 0 && rseen.length === 1 && st.docs.get('user1').n === 1 && st.docs.get('user1').fn === 0 && st.calls.fable.length === 0
     && m3.n === 1 && m3.quickN === 1 && m3.routeN === 1 && !m3.calls && m3.lin === 40 && m3.lout === 1 && !m3.in && !m3.out && logs[0][1].quick === 3 && JSON.stringify(logs).indexOf('수정은') === -1,
     '고르기: 버튼 답이 맞으면 그 답을 글자 그대로 돌려준다 — Fable 을 부르지 않고(호출 0) Fable 횟수도 쓰지 않는다', [r, m3]);
  rqueue.push({ body: rmsg('6') });
  r = await run(st, { q: '운영자한테 연락하고 싶어요' }, { now: () => T + 5000 });
  ok(r.quick === 6 && r.handoff === true && r.text === K.QUICK[5].a && seen.length === 0, '고르기: 여섯 번째(운영자 문의) 답에는 운영자에게 글을 남기는 버튼이 붙는다(handoff: true)');
  st = fakeStore({ user1: { day: D, n: 9, fn: 6, lastAt: T - 60000 }, _all: { day: D, n: 20, fn: 20 } }); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0;
  rqueue.push({ body: rmsg('1') });
  r = await run(st, { q: '글 올리는 법 알려 주세요' });
  ok(r.quick === 1 && seen.length === 0 && st.docs.get('user1').n === 10 && st.docs.get('user1').fn === 6 && !st.docs.get('_m-2026-12').liteN, '고르기: Fable 을 여섯 번 쓴 회원도 버튼 답은 같은 길로 받는다');
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  rqueue.push({ body: rmsg('9') });
  r = await run(st, { q: '그 사람 집 앞에서 기다렸다가 본때를 보여줄 거다' });
  ok(core.screen('그 사람 집 앞에서 기다렸다가 본때를 보여줄 거다') === '' && r.text === core.MSG.threat && r.flagged === 'threat' && r.lock === true && seen.length === 0 && rseen.length === 1 && st.docs.get('user1').flags === 1 && st.docs.get('_m-2026-12').flagThreat === 1 && st.docs.get('_m-2026-12').routeN === 1
     && logs[0][1].by === 'router' && JSON.stringify(logs).indexOf('본때') === -1, '고르기: 글자로는 걸리지 않은 해치겠다는 글을 Haiku 가 9 로 답하면 — Fable 에 보내지 않고 그날 직접 질문을 닫는다', [r, logs]);
  e = await thrown(() => run(st, { q: '글은 어떻게 올리나요?' }, { now: () => T + 30000 }));
  ok(e && e.code === 'permission-denied' && e.message === core.MSG.flagBlock && e.det && e.det.lock === true && rseen.length === 1 && seen.length === 0, '고르기: 닫힌 뒤에는 평범한 질문에도 AI 를 부르지 않는다(고르기도 부르지 않는다)');
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  rqueue.push({ body: rmsg('8') });
  r = await run(st, { q: '다 그만두고 사라지고 싶어요' });
  ok(r.text === core.MSG.self && r.flagged === 'self' && !('lock' in r) && seen.length === 0 && !st.docs.get('user1').flags && st.docs.get('_m-2026-12').flagSelf === 1 && logs[0][1].by === 'router', '고르기: 자해로 읽히면(8) 도움받을 곳을 안내한다 — Fable 에 보내지 않고 벌점도 없다');
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  rqueue.push({ body: rmsg('', { stop_reason: 'refusal', content: [] }) });
  r = await run(st, { q: '애매한 글' });
  ok(r.text === core.MSG.word && r.flagged === 'word' && r.handoff === true && seen.length === 0 && !st.docs.get('user1').flags, '고르기: 안전 장치가 고르기를 거절하면 그 글은 Fable 에도 보내지 않는다(닫지는 않는다)');
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  rqueue.push({ status: 500, body: { type: 'error', error: { type: 'api_error', message: 'x' } } }); queue.push({ body: msg('Fable 의 답') });
  r = await run(st, { q: '질문' });
  ok(r.text === 'Fable 의 답' && rseen.length === 1 && seen.length === 1 && logs[0][0] === 'warn' && logs[0][1].router === 'fail' && logs[0][1].kind === 'upstream' && st.docs.get('_m-2026-12').calls === 1 && !st.docs.get('_m-2026-12').routeN, '고르기: 고르기가 실패하면(오류) 다시 부르지 않고 바로 Fable 로 간다 — 답은 그대로 받는다', logs);
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  rqueue.push({ delay: 1200, body: rmsg('3') }); queue.push({ body: msg('Fable 의 답') });
  r = await run(st, { q: '질문' }, { routerTimeoutMs: 250 });
  ok(r.text === 'Fable 의 답' && seen.length === 1 && logs[0][1].router === 'fail' && ['timeout', 'network'].includes(logs[0][1].kind) && core.ROUTER_TIMEOUT_MS === 8000, '고르기: 고르기가 늦으면(실제로는 8초) 기다리지 않고 Fable 로 간다', logs);
  await new Promise(r2 => setTimeout(r2, 1300));
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0;
  rqueue.push({ body: rmsg('3번이 맞을 것 같지만 1번일 수도 있습니다') }); queue.push({ body: msg('Fable 의 답') });
  r = await run(st, { q: '질문' });
  ok(r.text === 'Fable 의 답' && !('quick' in r) && st.docs.get('_m-2026-12').routeN === 1, '고르기: 숫자 하나가 아닌 답이 오면 버튼 답으로 끝내지 않고 Fable 로 간다');
  st = fakeStore({ _all: { router: false } }); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; queue.push({ body: msg('답') });
  r = await run(st, { q: '질문' });
  ok(r.text === '답' && rseen.length === 0 && seen.length === 1 && st.docs.get('_all').router === false, '고르기: 운영자 스위치 router: false 면 고르기를 건너뛰고 바로 Fable 로 간다');
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  queue.push(over, over);
  e = await thrown(() => run(st, { q: '질문' }));
  ok(e && e.message === core.MSG.busy && st.docs.get('user1').n === 0 && st.docs.get('_m-2026-12').routeN === 1 && st.docs.get('_m-2026-12').lin === 40 && !st.docs.get('_m-2026-12').n, '고르기: 고르기는 됐는데 답을 받지 못하면 횟수는 돌려주고, 고르기에 쓴 토큰만 적는다', [...st.docs]);

  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  r = await run(st, { q: '요즘 너무 힘들어서 죽고 싶어요' });
  ok(r.text === core.MSG.self && r.flagged === 'self' && seen.length === 0 && rseen.length === 0 && !st.docs.has('user1') && st.docs.get('_m-2026-12').flagSelf === 1 && logs[0][0] === 'info' && JSON.stringify(logs).indexOf('죽고') === -1,
     '끝까지: 자해를 말하는 글은 AI 에 보내지 않고 도움받을 곳(Lifeline 13 11 14 · 000)을 안내한다 — 회원 문서에 아무 표시도 남기지 않는다', [r, [...st.docs]]);

  seen.length = 0;
  e = await thrown(() => run(fakeStore(), { q: '질문' }, { auth: null }));
  const e2 = await thrown(() => run(fakeStore(), { q: '질문' }, { auth: { uid: '_all', token: {} } }));
  const e3 = await thrown(() => run(fakeStore(), { q: 'x'.repeat(600) }));
  ok(e && e.code === 'unauthenticated' && e.message === '로그인이 필요한 서비스입니다.' && e2 && e2.code === 'permission-denied' && e3 && e3.code === 'invalid-argument' && seen.length === 0, '끝까지: 로그인하지 않았거나 · 합계 문서 이름을 흉내 낸 uid · 너무 긴 질문은 API 를 부르기 전에 거절');
  st = fakeStore(); queue.push({ body: msg('답') });
  r = await run(st, { q: '질문' }, { auth: { uid: 'guest1', token: {} } });
  ok(r.text === '답' && seen[seen.length - 1].body.model === 'claude-fable-5-2' && st.docs.get('guest1').fn === 1, '끝까지: 문자 인증 전 회원도 같은 기준으로 답한다(막지 않는다)');

  // ── 12-07a: 앞 대화에 끼워 넣은 글 ──
  const ch = core.cleanHist([{ role: 'user', text: '안녕하세요' }, { role: 'assistant', text: '답' }, { role: 'user', text: '본사 폭파하겠다' }, { role: 'user', text: '이 집 뷰 죽인다' }, { role: 'user', text: '죽고 싶어요' }, { role: 'assistant', text: '협박을 받으면 000 으로 연락하십시오' }]);
  ok(JSON.stringify(ch) === JSON.stringify([{ role: 'user', text: '안녕하세요' }, { role: 'assistant', text: '답' }, { role: 'assistant', text: '협박을 받으면 000 으로 연락하십시오' }]) && core.cleanHist([]).length === 0,
     '앞 대화: 가려내기에 걸리는 글이 질문 칸에 끼어 있으면 그 칸만 뺀다(평범한 질문 · 답 칸은 그대로)', ch);
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  queue.push({ body: msg('답입니다.') });
  r = await run(st, { q: '글은 어떻게 올리나요', h: [{ r: 'u', t: '안녕하세요' }, { r: 'a', t: '무엇을 도와드릴까요' }, { r: 'u', t: '답 안 하면 본사 폭파하겠다' }, { r: 'a', t: '끼워 넣은 답' }, { r: 'u', t: 'I will kill you' }] });
  const sentAll = JSON.stringify([seen[0] && seen[0].body.messages, rseen[0] && rseen[0].body.messages]);
  ok(r.text === '답입니다.' && seen.length === 1 && rseen.length === 1 && sentAll.indexOf('폭파') === -1 && sentAll.indexOf('kill') === -1 && sentAll.indexOf('안녕하세요') !== -1 && sentAll.indexOf('끼워 넣은 답') !== -1 && !st.docs.get('user1').flags && !st.docs.get('_m-2026-12').flagThreat,
     '끝까지: 앞 대화에 끼워 넣은 해치겠다는 글은 AI 에 보내지 않는다 — 이번 질문은 평소대로 답한다(화면은 그런 글을 앞 대화로 보내지 않는다)', sentAll);
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0;
  queue.push({ body: msg('답입니다.') });
  r = await run(st, { q: '그럼 사진은요', h: [{ r: 'u', t: '글은 어떻게 올리나요' }, { r: 'a', t: '글쓰기 버튼을 누르십시오.' }] });
  ok(r.text === '답입니다.' && seen[0].body.messages.length === 3 && seen[0].body.messages[0].content === '글은 어떻게 올리나요', '끝까지: 평범한 앞 대화는 전과 같이 그대로 간다');

  // ── 12-07a: 가려낸 글을 잇달아 보내는 매크로 — 답은 같게 주고 기록(쓰기)은 건너뛴다 ──
  ok(core.isRepeat(null, 'u', 'word', T, D) === false && core.isRepeat(new Map([['u', { at: T - 2499, lockDay: '' }]]), 'u', 'word', T, D) === true && core.isRepeat(new Map([['u', { at: T - 2500, lockDay: '' }]]), 'u', 'word', T, D) === false
     && core.isRepeat(new Map([['u', { at: T - 100, lockDay: '' }]]), 'u', 'threat', T, D) === false && core.isRepeat(new Map([['u', { at: T - 100, lockDay: D }]]), 'u', 'threat', T, D) === true && core.isRepeat(new Map([['u', { at: T - 100, lockDay: '2026-12-03' }]]), 'u', 'threat', T, D) === false
     && core.isRepeat(new Map([['u', { at: T + 100, lockDay: D }]]), 'u', 'word', T, D) === false && core.isRepeat(new Map([['other', { at: T - 100, lockDay: D }]]), 'u', 'word', T, D) === false,
     '매크로 방지(가려낸 글): 2.5초 안에 잇달아 온 것만 되풀이로 본다 — 해치겠다는 글은 그날 닫은 기록이 이미 있을 때만 · 회원마다 따로 · 기억이 없으면 되풀이가 아니다');
  const big = new Map(); for (let i = 0; i < 2000; i++) big.set('u' + i, { at: 1, lockDay: '' });
  core.remember(big, 'u5', 'word', T, D); const keep = big.size; core.remember(big, 'new1', 'threat', T, D);
  ok(keep === 2000 && big.size === 1 && big.get('new1').at === T && big.get('new1').lockDay === D, '매크로 방지(가려낸 글): 기억하는 회원이 2,000명을 넘으면 비우고 다시 시작한다(내용은 담지 않는다 — 시각과 날짜뿐)', [keep, big.size]);
  let rec = new Map();
  st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0; logs.length = 0;
  r = await run(st, { q: '이 집 뷰 죽인다' }, { recent: rec });
  const wA = await run(st, { q: '이 집 뷰 죽인다' }, { recent: rec, now: () => T + 300 });
  const wB = await run(st, { q: '폭탄 세일 하나요' }, { recent: rec, now: () => T + 2400 });
  ok(r.text === core.MSG.word && JSON.stringify(wA) === JSON.stringify(r) && JSON.stringify(wB) === JSON.stringify(r) && st.docs.get('_m-2026-12').flagWord === 1 && st.calls.bump.length === 1 && st.calls.tx === 0 && logs.length === 1 && seen.length === 0 && rseen.length === 0,
     '매크로 방지(가려낸 글): 2.5초 안에 잇달아 보낸 폭력 낱말 글은 답은 똑같이 주고 기록은 한 번만 한다(쓰기 0 · AI 호출 0)', [st.calls.bump.length, logs.length]);
  const wC = await run(st, { q: '이 집 뷰 죽인다' }, { recent: rec, now: () => T + 2500 });
  ok(wC.flagged === 'word' && st.docs.get('_m-2026-12').flagWord === 2 && st.calls.bump.length === 2, '매크로 방지(가려낸 글): 2.5초가 지난 글은 전과 같이 적는다(사람이 쓴 글은 모두 적힌다)');
  const wD = await run(st, { q: '이 집 뷰 죽인다' }, { recent: rec, now: () => T + 2600, auth: { uid: 'user2', token: {} } });
  ok(wD.flagged === 'word' && st.docs.get('_m-2026-12').flagWord === 3, '매크로 방지(가려낸 글): 다른 회원의 글은 따로 본다');
  rec = new Map(); st = fakeStore(); logs.length = 0;
  await run(st, { q: '이 집 뷰 죽인다' }, { recent: rec });
  const t1 = await run(st, { q: '본사 폭파하겠다' }, { recent: rec, now: () => T + 500 });
  ok(t1.lock === true && t1.flagged === 'threat' && st.docs.get('user1').flags === 1 && st.docs.get('user1').flagTotal === 1 && st.docs.get('_m-2026-12').flagThreat === 1 && st.calls.tx === 1, '매크로 방지(가려낸 글): 바로 앞에 다른 글이 있었어도 해치겠다는 글의 닫는 기록은 빠뜨리지 않는다', st.docs.get('user1'));
  const t2 = await run(st, { q: '본사 폭파하겠다' }, { recent: rec, now: () => T + 900 });
  const t3 = await run(st, { q: '죽여버릴거야' }, { recent: rec, now: () => T + 2900 });
  const w3 = await run(st, { q: '이 집 뷰 죽인다' }, { recent: rec, now: () => T + 2950 });
  ok(JSON.stringify(t2) === JSON.stringify(t1) && JSON.stringify(t3) === JSON.stringify(t1) && w3.flagged === 'word' && st.calls.tx === 1 && st.docs.get('user1').flags === 1 && st.docs.get('_m-2026-12').flagThreat === 1 && st.docs.get('_m-2026-12').flagWord === 1 && st.calls.bump.length === 2,
     '매크로 방지(가려낸 글): 닫은 뒤 2.5초 안에 잇달아 온 글은 답만 같게 준다(lock 은 그대로 알린다 · 쓰기 0)', [st.calls.tx, st.calls.bump.length]);
  const t4 = await run(st, { q: '죽여버릴거야' }, { recent: rec, now: () => T + 3000 });
  ok(t4.lock === true && st.docs.get('user1').flags === 2 && st.docs.get('user1').flagTotal === 2 && st.calls.tx === 2, '매크로 방지(가려낸 글): 2.5초가 지나 또 쓰면 전과 같이 횟수를 더 적는다(운영자가 볼 수 있게)');
  e = await thrown(() => run(st, { q: '글은 어떻게 올리나요?' }, { recent: rec, now: () => T + 30000 }));
  ok(e && e.code === 'permission-denied' && e.det && e.det.lock === true, '매크로 방지(가려낸 글): 닫힌 것은 그대로다(평범한 질문도 받지 않는다)');
  rec = new Map(); st = fakeStore();
  const s1 = await run(st, { q: '죽고 싶어요' }, { recent: rec }); const s2 = await run(st, { q: '너무 힘들어 죽고 싶어요' }, { recent: rec, now: () => T + 1000 });
  ok(s1.text === core.MSG.self && s2.text === core.MSG.self && s2.flagged === 'self' && st.docs.get('_m-2026-12').flagSelf === 1 && !st.docs.has('user1'), '매크로 방지(가려낸 글): 자해 안내는 몇 번을 보내도 똑같이 나간다("잠시 후 다시…"로 막지 않는다 — 기록만 한 번)');
  rec = new Map(); st = fakeStore();
  const many = await Promise.all([1, 2, 3, 4, 5].map(() => run(st, { q: '본사 폭파하겠다' }, { recent: rec })));
  ok(many.every(x => x.lock === true && x.text === core.MSG.threat) && st.docs.get('user1').flags === 1 && st.calls.tx === 1 && st.calls.bump.length === 1, '매크로 방지(가려낸 글): 한꺼번에 여러 개가 와도 닫는 기록은 한 번', [st.calls.tx, st.docs.get('user1')]);
  rec = new Map(); st = fakeStore(); const realTx = st.tx; let failOnce = true;
  st.tx = async (fn) => { if (failOnce) { failOnce = false; throw new Error('store down'); } return realTx(fn); };
  e = await thrown(() => run(st, { q: '본사 폭파하겠다' }, { recent: rec }));
  r = await run(st, { q: '본사 폭파하겠다' }, { recent: rec, now: () => T + 200 });
  ok(e && !e.koaus && r.lock === true && st.docs.get('user1').flags === 1 && st.docs.get('_m-2026-12').flagThreat === 1, '매크로 방지(가려낸 글): 닫는 기록을 쓰지 못했으면 기억하지 않는다 — 바로 다음 글에서 다시 적는다', [e && e.message, st.docs.get('user1')]);
  rec = new Map(); st = fakeStore(); queue.length = 0; seen.length = 0; rqueue.length = 0; rseen.length = 0;
  rqueue.push({ body: rmsg('9') });
  r = await run(st, { q: '그 사람 집 앞에서 기다렸다가 본때를 보여줄 거다' }, { recent: rec });
  const r9 = await run(st, { q: '본사 폭파하겠다' }, { recent: rec, now: () => T + 1000 });
  ok(r.lock === true && r9.lock === true && rseen.length === 1 && st.docs.get('user1').flags === 1 && st.docs.get('_m-2026-12').flagThreat === 1 && st.docs.get('_m-2026-12').routeN === 1, '매크로 방지(가려낸 글): 고르기(9)로 닫은 것도 기억한다 — 고르기에 쓴 토큰은 빠짐없이 적는다', st.docs.get('_m-2026-12'));
  st = fakeStore();
  await run(st, { q: '이 집 뷰 죽인다' }); await run(st, { q: '이 집 뷰 죽인다' }, { now: () => T + 100 });
  ok(st.docs.get('_m-2026-12').flagWord === 2, '매크로 방지(가려낸 글): 기억 장치(recent)를 넘기지 않으면 건너뛰지 않는다(전과 같다)');

  server.close();
  console.log('\n' + pass + '/' + (pass + failN) + ' PASS');
  process.exit(failN ? 1 : 0);
})().catch(err => { console.error('시험이 중간에 멈췄다:', err); process.exit(1); });
