'use strict';
// ═══════════════════════════════════════════════════════════════════
//  KoAus Cloud Functions · ai 코드베이스(2026-12-05a · 12-07a) — AI 도우미(사이트 이용 안내 챗봇)
//  - 배포: npx firebase deploy --only functions:ai   (default · ext 코드베이스와 따로 배포된다)
//  - 키: Anthropic API 키는 비밀 값 ANTHROPIC_API_KEY 로만 들어온다.
//        넣기 · 바꾸기는 터미널에서만: npx firebase functions:secrets:set ANTHROPIC_API_KEY  (채팅 · 코드 · 로그에 적지 않는다)
//        키를 바꾸면 이 코드베이스를 다시 배포해야 새 키를 읽는다.
//  - 함수 하나: koausHelper(callable, 시드니 리전) — 화면은 public/koaus-helper.js
//      받는 것 { q: 질문(500자), h: 앞 대화 [{ r: 'u' | 'a', t }] }  →  돌려주는 것 { text, handoff, quick?, flagged?, lock? }
//      로그인 회원만 · App Check 필수. 회원을 막는 하루 한도는 없다(사용자 결정 12-03 밤).
//      질문이 지나가는 길(core.js): 가려내기(해치겠다는 글 · 폭력 낱말 · 자해 — AI 에 보내지 않는다) → 매크로 방지
//        → 고르기(Haiku 5.5 가 버튼 답 여섯 개 가운데 맞는 것을 숫자로) → 그 밖은 Fable 5.2 (하루 6개 뒤 · 전체 300개 뒤는 Haiku 5.5).
//      해치겠다는 글을 쓴 회원은 그날 직접 질문이 닫힌다(버튼과 운영자 문의만). 운영자 문의는 이 함수를 거치지 않는다(화면 → Formspree → 운영자 이메일).
//  - 모델 · 지침 · 버튼 답 · 판단은 core.js / knowledge.js 에 있다(시험: node test-helper.js).
//  - 저장하는 것: ai_usage/{uid} = { day, n, fn, flags, lastAt, bw, bn, total, flagTotal } · ai_usage/_all = { day, n, fn }
//      · ai_usage/_m-YYYY-MM = { n, quickN, liteN, routeN, calls, in, out, cr, cw, lin, lout, lcr, lcw, flagSelf, flagThreat, flagWord }
//        (월별 합계 — l 로 시작하는 것은 Haiku 5.5 의 토큰. quickN: 버튼 답으로 끝난 질문 · routeN: 고르기 호출)
//      질문 · 답의 내용은 저장하지 않는다. 로그에도 내용 · uid 를 남기지 않는다(토큰 수 · 걸린 시간 · 오류 종류만).
//      화면에서는 ai_usage 를 읽거나 쓸 수 없다(firestore.rules 의 '그 외 모든 경로: 기본 거부').
//  - 운영자 스위치(Firebase 콘솔에서 ai_usage/_all 문서에 손으로 넣는다 — 다시 배포하지 않아도 된다):
//      off: true(직접 질문 전체 쉼 — 버튼과 운영자 문의는 그대로) · lite: true(답을 모두 Haiku 5.5 로) · router: false(고르기를 건너뛴다)
//      · capFableUser(회원마다 Fable 로 답하는 하루 개수, 기본 6) · capFableAll(사이트 전체, 기본 300) · capUserHard(기본 200) · capAllHard(기본 5,000)
//  - 요금의 마지막 안전장치는 Claude 콘솔의 워크스페이스 월 한도다(platform.claude.com → Settings → Limits).
// ═══════════════════════════════════════════════════════════════════
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');
const core = require('./core');

if (!admin.apps.length) admin.initializeApp();
const ANTHROPIC_API_KEY = defineSecret('ANTHROPIC_API_KEY');
const COL = 'ai_usage';
const RECENT = new Map();   // 가려낸 글의 매크로 방지(12-07a) — 이 인스턴스 안에서만 기억한다(core.js isRepeat · remember). 내용은 담지 않는다(uid → 시각 · 날짜)

// API 클라이언트는 처음 부를 때 만든다(배포할 때 함수 목록을 읽는 단계에서는 키가 없다)
let _client = null;
function client() {
  if (_client) return _client;
  const Anthropic = require('@anthropic-ai/sdk');
  _client = new Anthropic({ apiKey: String(ANTHROPIC_API_KEY.value() || '').trim(), maxRetries: 1, timeout: 40000 });   // 한 번에 40초 · 한 번 더(과부하 · 끊김) — 다른 모델로 다시 부르는 것은 core.js 가 60초 안일 때만
  return _client;
}

const store = {
  tx(fn) {
    const db = admin.firestore();
    return db.runTransaction(t => fn({
      get: async (id) => { const s = await t.get(db.collection(COL).doc(id)); return s.exists ? s.data() : null; },
      set: (id, data) => { t.set(db.collection(COL).doc(id), data, { merge: true }); },   // merge — _all 의 운영자 스위치를 지우지 않는다
    }));
  },
  bump(id, fields) {
    const o = { updatedAt: admin.firestore.FieldValue.serverTimestamp() };
    for (const k of Object.keys(fields)) if (fields[k]) o[k] = admin.firestore.FieldValue.increment(fields[k]);
    return admin.firestore().collection(COL).doc(id).set(o, { merge: true });
  },
  fable(uid, day) {
    const db = admin.firestore();
    const ur = db.collection(COL).doc(uid), ar = db.collection(COL).doc('_all');
    return db.runTransaction(async (t) => {
      const u = await t.get(ur), a = await t.get(ar);
      const ud = u.exists ? u.data() : null, ad = a.exists ? a.data() : null;
      if (ud && ud.day === day) t.update(ur, { fn: (typeof ud.fn === 'number' && ud.fn > 0 ? ud.fn : 0) + 1 });
      if (ad && ad.day === day) t.update(ar, { fn: (typeof ad.fn === 'number' && ad.fn > 0 ? ad.fn : 0) + 1 });
    });
  },
  refund(uid, day) {
    const db = admin.firestore();
    const ur = db.collection(COL).doc(uid), ar = db.collection(COL).doc('_all');
    return db.runTransaction(async (t) => {
      const u = await t.get(ur), a = await t.get(ar);
      const ud = u.exists ? u.data() : null, ad = a.exists ? a.data() : null;
      if (ud && ud.day === day && ud.n > 0) t.update(ur, { n: ud.n - 1, total: Math.max(0, (ud.total || 1) - 1), bn: Math.max(0, (ud.bn || 1) - 1) });
      if (ad && ad.day === day && ad.n > 0) t.update(ar, { n: ad.n - 1 });
    });
  },
};

exports.koausHelper = onCall({
  region: 'australia-southeast1',   // CSP connect-src 의 australia-southeast1-koaus-f564c.cloudfunctions.net 과 맞춘다
  enforceAppCheck: true,            // App Check 토큰이 없는 호출(사이트 밖의 스크립트)을 막는다
  secrets: [ANTHROPIC_API_KEY],
  maxInstances: 2,                  // 요금 방어
  timeoutSeconds: 120,
  memory: '256MiB',
}, async (request) => {
  try {
    return await core.handle({
      auth: request.auth, data: request.data, store, client, recent: RECENT,
      now: () => Date.now(),
      log: (level, obj) => logger[level]('koausHelper', obj),
    });
  } catch (e) {
    if (e && e.koaus) throw (e.det ? new HttpsError(e.code, e.message, e.det) : new HttpsError(e.code, e.message));   // det: 화면에 알려 주는 것({ h, lock, off } — core.js DET)
    logger.error('koausHelper', { kind: 'internal', name: String((e && e.name) || '').slice(0, 60), code: String((e && e.code) || '').slice(0, 60) });
    throw new HttpsError('internal', core.MSG.busy);
  }
});
