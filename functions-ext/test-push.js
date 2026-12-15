'use strict';
// 배포 전 확인용(네트워크 · 키 없음):  node test-push.js  → 끝줄 "12-16a push OK — <n>"
const assert = require('assert');
const P = require('./push-core');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// 기기 토큰
const T = 'fAbC123_-:' + 'x'.repeat(140);
ok(P.tokenOk(T) && P.tokenOk('a'.repeat(20)), '토큰 모양');
for (const bad of ['', 'short', 'a'.repeat(19), 'a b'.repeat(10), 'a/'.repeat(15), '<script>'.repeat(4), 'a'.repeat(4097), null, 12345678901234567890, {}])
  ok(!P.tokenOk(bad), '받지 않는 토큰: ' + String(bad).slice(0, 20));
ok(P.tokenId(T).length === 40 && /^[0-9a-f]{40}$/.test(P.tokenId(T)) && P.tokenId(T) === P.tokenId(T) && P.tokenId(T) !== P.tokenId(T + 'y'), '토큰 → 문서 id(sha256 40자)');
ok(P.tokenId(T).indexOf(T.slice(0, 10)) < 0, '문서 id 에 토큰 글자가 드러나지 않는다');
ok(P.isDeadToken('messaging/registration-token-not-registered') && P.isDeadToken('messaging/invalid-registration-token') && !P.isDeadToken('messaging/internal-error') && !P.isDeadToken(undefined), '죽은 토큰 판정');

// 갈 곳 — 우리 사이트 안의 주소만
for (const good of ['/chat.html?id=abc_123', '/jobs.html', '/accom.html?id=ext_qv-123', '/rent.html?id=a%2Fb', '/jobs.html?id=x&y=1'])
  ok(P.safePath(good) === good, '받는 주소: ' + good);
for (const bad of ['//evil.com/x', 'https://evil.com', 'javascript:alert(1)', 'chat.html', '/chat.html?id=<x>', '/x"onload', '/a b', '', null, '/' + 'a'.repeat(300)])
  ok(P.safePath(bad) === '', '버리는 주소: ' + String(bad).slice(0, 30));

// 채팅
const c = P.chatMessage({ chatId: 'post9_uidA', nick: '조용한코알라27', text: '  안녕하세요\n방 아직\t있나요?  ', hasImage: false });
ok(c.title === '조용한코알라27님의 새 메시지' && c.body === '안녕하세요 방 아직 있나요?', '채팅 제목 · 본문(메일과 같은 글자)');
ok(c.data.kind === 'chat' && c.data.chatId === 'post9_uidA' && c.data.url === '/chat.html?id=post9_uidA' && P.safePath(c.data.url) === c.data.url && c.tag === 'chat_post9_uidA', '채팅 갈 곳 · 같은 대화는 하나로(tag)');
ok(P.chatMessage({ chatId: 'x', nick: '', text: '', hasImage: true }).body === '사진' && P.chatMessage({ chatId: 'x', nick: '', text: '' }).title === '상대방님의 새 메시지', '사진만 · 닉네임 없음');
ok(P.chatMessage({ chatId: 'x', text: '' }).body === '(내용 없음)', '빈 메시지');
ok(P.chatMessage({ chatId: 'x', text: '가'.repeat(500) }).body.length === 120 && P.chatMessage({ chatId: 'x', text: '가'.repeat(500) }).body.endsWith('…'), '긴 메시지는 120자');

// 조건 알림 메일 → 알림(functions/index.js 의 메일 글자 그대로)
const one = P.mailMessage({ kind: 'listing', uid: 'u1', subject: '[KoAus] 조건에 맞는 방이 올라왔습니다 — 써니뱅크 마스터룸', text: '써니뱅크 마스터룸 · 주 $300 · Sunnybank · 약 1.2km\nhttps://koaus.com.au/accom.html?id=abc123' });
ok(one.title === '조건에 맞는 방이 올라왔습니다 — 써니뱅크 마스터룸' && one.body === '써니뱅크 마스터룸 · 주 $300 · Sunnybank · 약 1.2km' && one.data.url === '/accom.html?id=abc123' && one.data.kind === 'listing' && !one.tag, '방 한 건 → 그 글');
const many = P.mailMessage({ kind: 'listing', subject: '[KoAus] 조건에 맞는 방 5건이 올라왔습니다', text: '방 하나 · 주 $250 · https://koaus.com.au/rent.html?id=r1\n방 둘 · 주 $260 · https://koaus.com.au/accom.html?id=a2' });
ok(many.title === '조건에 맞는 방 5건이 올라왔습니다' && many.body === '방 하나 · 주 $250' && many.data.url === '/accom.html', '방 여러 건 → 목록, 본문은 첫 줄(주소 뗌)');
const job = P.mailMessage({ kind: 'job', subject: '[KoAus] 조건에 맞는 일자리가 올라왔습니다 — 바리스타 구함', text: '바리스타 구함 · 시급 $28 · Brisbane City\nhttps://koaus.com.au/jobs.html?id=ext_sb-1' });
ok(job.data.url === '/jobs.html?id=ext_sb-1' && job.body === '바리스타 구함 · 시급 $28 · Brisbane City', '일자리 한 건');
const jobs = P.mailMessage({ kind: 'job', subject: '[KoAus] 조건에 맞는 일자리 3건이 올라왔습니다', text: 'a · https://koaus.com.au/jobs.html?id=1' });
ok(jobs.data.url === '/jobs.html' && jobs.body === 'a', '일자리 여러 건 → 목록');
ok(P.mailMessage({ kind: 'chat', subject: '[KoAus] x님의 새 메시지', text: 'x' }) === null, '채팅 메일은 여기서 보내지 않는다(pushOnChat)');
ok(P.mailMessage({ kind: 'listing', subject: '', text: 'x' }) === null && P.mailMessage(null) === null && P.mailMessage({ kind: 'other', subject: 'x' }) === null, '모양이 다르면 보내지 않는다');
ok(P.mailMessage({ kind: 'listing', subject: '[KoAus] 조건에 맞는 방이 올라왔습니다 — x', text: 'x\nhttps://evil.com/accom.html' }).data.url === '/accom.html', '다른 사이트 주소면 목록');

// FCM 모양
const f = P.fcmMessage([T, T + 'b'], c);
ok(f.tokens.length === 2 && f.notification.title === c.title && f.notification.body === c.body && f.android.priority === 'high' && f.android.notification.channelId === 'koaus' && f.android.notification.tag === 'chat_post9_uidA', 'FCM 모양');
ok(Object.values(f.data).every(v => typeof v === 'string') && f.data.url === '/chat.html?id=post9_uidA', 'data 는 모두 글자');
const g = P.fcmMessage([T], { title: 't', body: '', data: { kind: 'job', url: '/jobs.html' }, tag: '' });
ok(!('body' in g.notification) && !('tag' in g.android.notification), '빈 본문 · 빈 tag 는 넣지 않는다');
ok(P.fcmMessage(new Array(600).fill(T), c).tokens.length === 500, '한 번에 500개까지');
ok(P.MAX_DEVICES === 10, '한 회원 기기 10대');
console.log('12-16a push OK — ' + n);
