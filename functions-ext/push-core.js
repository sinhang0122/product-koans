'use strict';
// ════════════════════════════════════════════════════════════════════
//  12-16a · 앱 푸시 — 파이어베이스 없이 시험되는 부분(node test-push.js). 보내는 일은 index.js 의 pushSend 가 한다.
//  · 기기 토큰: FCM 등록 토큰(영문 · 숫자 · _ : -). 문서 id 는 토큰의 sha256 앞 40자(토큰 자체를 id 로 쓰지 않는다).
//  · 알림 글자는 새로 짓지 않는다 — 채팅은 메일과 같은 "○○님의 새 메시지", 조건 알림은 메일의 제목 · 본문 첫 줄을 그대로 쓴다.
//  · 누르면 갈 곳은 우리 사이트 안의 주소만('/chat.html?id=…'). 화면(koaus-app-core.js safePath)도 한 번 더 거른다.
// ════════════════════════════════════════════════════════════════════
const crypto = require('crypto');

const TOKEN_RE = /^[A-Za-z0-9_:\-]{20,4096}$/;
const tokenOk = t => typeof t === 'string' && TOKEN_RE.test(t);
const tokenId = t => crypto.createHash('sha256').update(String(t)).digest('hex').slice(0, 40);
const MAX_DEVICES = 10;                       // 한 회원의 기기 — 넘으면 오래된 것부터 지운다
const DEAD = new Set(['messaging/registration-token-not-registered', 'messaging/invalid-registration-token', 'messaging/invalid-argument']);
const isDeadToken = code => DEAD.has(String(code || ''));

function safePath(u) {
  if (typeof u !== 'string' || u.length > 300) return '';
  return /^\/(?!\/)[A-Za-z0-9._~\-\/]*(\?[A-Za-z0-9._~\-=&%+]*)?$/.test(u) ? u : '';
}
function clip(s, n) {
  s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

// 채팅 새 메시지 → 알림 하나. 같은 대화의 알림은 tag 로 바꿔 끼운다(쌓이지 않게)
function chatMessage({ chatId, nick, text, hasImage }) {
  const id = String(chatId || '');
  return {
    title: clip(`${nick || '상대방'}님의 새 메시지`, 80),
    body: clip(text || (hasImage ? '사진' : ''), 120) || '(내용 없음)',
    data: { kind: 'chat', chatId: id, url: `/chat.html?id=${encodeURIComponent(id)}` },
    tag: `chat_${id}`.slice(0, 120),
  };
}

// 알림 메일 큐 문서(functions/index.js enqueue — kind 'listing' · 'job') → 알림 하나. 채팅 메일(kind 'chat')은 pushOnChat 이 따로 보낸다.
//   제목: 메일 제목에서 '[KoAus] ' 를 뗀 것. 본문: 메일 글의 첫 줄(끝의 주소는 뗀다).
//   갈 곳: 한 건이면 그 글, 여러 건(“N건이 올라왔습니다”)이면 목록(방 → /accom.html, 일자리 → /jobs.html).
function mailMessage(d) {
  if (!d || (d.kind !== 'listing' && d.kind !== 'job')) return null;
  const subject = String(d.subject || '').replace(/^\s*\[KoAus\]\s*/, '');
  if (!subject) return null;
  const lines = String(d.text || '').split('\n').map(s => s.trim()).filter(Boolean);
  const many = /\d+건이 올라왔습니다/.test(subject);
  const list = d.kind === 'job' ? '/jobs.html' : '/accom.html';
  let first = lines.length ? lines[0].replace(/\s*·?\s*https?:\/\/\S+\s*$/, '').trim() : '';
  if (/^https?:\/\//.test(first)) first = '';
  let path = list;
  if (!many) {
    for (const l of lines) {
      const m = l.match(/https:\/\/koaus\.com\.au(\/\S*)/);
      if (m && safePath(m[1])) { path = m[1]; break; }
    }
  }
  return { title: clip(subject, 80), body: clip(first, 120), data: { kind: d.kind, url: path }, tag: '' };
}

// FCM 한 번에 보낼 모양(admin.messaging().sendEachForMulticast). data 값은 모두 글자.
function fcmMessage(tokens, m) {
  const data = {};
  for (const [k, v] of Object.entries(m.data || {})) data[k] = String(v);
  const notification = { title: String(m.title || 'KoAus') };
  if (m.body) notification.body = String(m.body);
  const an = { channelId: 'koaus', defaultSound: true };
  if (m.tag) an.tag = String(m.tag);
  return { tokens: tokens.slice(0, 500), notification, data, android: { priority: 'high', notification: an } };
}

module.exports = { TOKEN_RE, tokenOk, tokenId, MAX_DEVICES, isDeadToken, safePath, clip, chatMessage, mailMessage, fcmMessage };
