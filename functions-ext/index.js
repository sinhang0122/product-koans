'use strict';
// ═══════════════════════════════════════════════════════════════════
//  KoAus Cloud Functions · ext 코드베이스(11-05) — 외부 한인 사이트 글 수집
//  - 배포: npx firebase deploy --only functions:ext   (메일 함수가 있는 'default' 코드베이스와 따로 배포된다)
//  - 두 가지 모드(ext_sources/{site}.mode, 관리자가 바꿈):
//      'link' — 목록만: 제목·가격·종류·성별·입주·동네 이름·날짜·원문 링크. 누르면 원문으로.
//      'full' — 목록 + 글마다 상세 페이지 1번: 본문 글(전화·링크 뺀 공개본)·올린 시각 → ext_posts, 전화번호 → ext_private(로그인 회원만 읽음).
//               사진은 가져오지 않는다(원문 링크로). 사용자 결정(11-05): 선브리즈번은 full, 나머지는 link. 경고 오면 link 로 내리면 다음 실행 때 본문·전화를 지운다.
//  - 30분마다: 켜진 사이트의 각 게시판 앞 2쪽(새 글). 2시간마다(짝수 시 정각): 14일치 전체를 훑어 원문에서 내려간 글(두 번 연속 안 보임)·14일 지난 글을 숨긴다.
//  - 스위치: ext_sources/{site}.enabled — 꺼지면 다음 실행 때 그 사이트 글을 전부 숨긴다(화면은 koaus-ext.js 가 즉시 뺀다).
//  - 숫자: stats/public — 사이트별·게시판별 보이는 글 수, KoAus 글 수, 오늘 글 수, 누적 수집 수.
//  - 관리자 호출(extAdmin): run(지금 수집·과거 글 되찾기) · hide(전부 숨김) · purge(전부 삭제) · stats(숫자 새로고침)
//  - 12-12b: 사이트마다 방식이 다르다(sources.js 의 vault · show). 퀸비전 = ext_posts(목록) + ext_vault / 호주나라 · 호주바다 = ext_ads(목록에 안 나옴) + ext_vault.
//           ext_vault(본문 · 전화번호)와 ext_ads 는 규칙에 match 가 없어 화면에서는 읽을 수 없다. 공개 문서에는 서버가 본문에서 읽은 필터 칸(fx, derive.js)만 적는다.
//  - 지오코딩: suburbs-ko.js 사전(한글 동네 → 좌표)이 1순위. 사전에 없으면 functions-ext/.env 의 GEOCODE_KEY(Geocoding API 전용 키)가 있을 때만 구글에 묻고 geo_cache 에 저장.
// ═══════════════════════════════════════════════════════════════════
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { setGlobalOptions } = require('firebase-functions/v2');
const logger = require('firebase-functions/logger');
const admin = require('firebase-admin');
const { SOURCES, UA } = require('./sources');
const { parseListFor, parseDetailFor } = require('./parsers');
const { derive } = require('./derive');
const { findSuburb } = require('./suburbs-ko');

if (!admin.apps.length) admin.initializeApp();
setGlobalOptions({ region: 'australia-southeast1', maxInstances: 2 });

const WINDOW_DAYS = 14;          // 사용자 결정(11-04): 14일. 그보다 오래된 글은 숨김
const PAGES_QUICK = 2;           // 30분 실행: 앞 2쪽
const PAGES_FULL = 20;           // 2시간 실행·관리자 '지금 수집': 14일치가 끝날 때까지, 최대 20쪽
const DETAIL_CAP = 40;           // full 모드: 한 실행에 게시판당 상세 페이지 최대 40개(나머지는 다음 실행에)
const DELAY_MS = 800;            // 요청 간격(상대 서버 예의)
const MISS_LIMIT = 2;            // 전체 훑기에서 두 번 연속 안 보이면 '원문에서 내려감'
const RUN_BUDGET_MS = 420000;    // 한 실행 7분 안에(함수 한도 9분)
const BRISBANE_OFFSET = '+10:00';

const db = () => admin.firestore();
const TS = admin.firestore.Timestamp;
const FV = admin.firestore.FieldValue;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const dayMs = dateStr => (dateStr ? Date.parse(dateStr + 'T00:00:00' + BRISBANE_OFFSET) : 0);
const minuteMs = s => (s ? Date.parse(String(s).replace(' ', 'T') + ':00' + BRISBANE_OFFSET) : 0);
const priceOf = t => { const m = /(\d{2,4})/.exec(String(t || '').replace(/,/g, '')); const n = m ? Number(m[1]) : 0; return n >= 50 && n <= 2500 ? n : null; };
const genderOf = t => (/남녀/.test(t) ? '' : (/여/.test(t) ? 'female' : (/남/.test(t) ? 'male' : '')));
const todayStartMs = () => { const now = new Date(Date.now() + 10 * 3600000); return Date.parse(now.toISOString().slice(0, 10) + 'T00:00:00' + BRISBANE_OFFSET); };

// ── HTML 가져오기(문자셋 자동) ──
//   12-12b(사용자 "실패한 것들이 생기면 왜 실패하는지도 알아본다음 알려줘"): 연결 단계의 실패는 전에는 'fetch failed' 로만 남았다 —
//   이유(연결이 끊김 ECONNRESET · 연결 시간 초과 · 주소를 못 찾음 ENOTFOUND · 15초 안에 답이 없음)를 같이 적고, 1초 뒤 한 번만 다시 해 본다.
//   상대 서버가 답한 오류(HTTP 403 · 404 · 500 …)는 다시 하지 않는다.
const netWhy = e => {
  const c = e && e.cause;
  if (e && (e.name === 'TimeoutError' || e.name === 'AbortError')) return '15초 안에 답이 없음';
  return String((c && (c.code || c.name || c.message)) || (e && e.message) || e).slice(0, 80);
};
async function fetchHtml(url) {
  for (let i = 0; ; i++) {
    let r;
    try {
      r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.8', 'Accept-Language': 'ko,en;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
      if (r.ok) {
        const buf = Buffer.from(await r.arrayBuffer());
        let enc = (/charset=([\w-]+)/i.exec(r.headers.get('content-type') || '') || [])[1];
        if (!enc) enc = (/charset=["']?([\w-]+)/i.exec(buf.subarray(0, 4096).toString('latin1')) || [])[1];
        enc = (enc || 'utf-8').toLowerCase();
        try { return new TextDecoder(enc).decode(buf); } catch (_) { return buf.toString('utf8'); }
      }
    } catch (e) {
      if (i >= 1) throw new Error('연결 실패(' + netWhy(e) + ' · 두 번 시도) ' + url);
      await sleep(1000);
      continue;
    }
    throw new Error('HTTP ' + r.status + ' ' + url);
  }
}

// ── 동네 → 좌표: 사전 → (키 있을 때만) 구글 지오코딩 + geo_cache ──
const geoMem = new Map();
async function geoFor(it, board) {
  const hit = findSuburb([it.suburb, it.title].filter(Boolean).join(' '));   // 동네 칸·제목에서 사전 찾기(긴 이름 우선)
  if (hit) return { lat: hit.lat, lng: hit.lng, suburbEn: hit.en };
  if (it.zone === '시티') {   // 존(시티/2존/4존)은 동네가 아니라 '시티'만 지역별 중심지로
    if (board.region === '브리즈번') return { lat: -27.470, lng: 153.025, suburbEn: 'Brisbane City' };
    if (board.region === '골드코스트') return { lat: -28.000, lng: 153.430, suburbEn: 'Surfers Paradise' };
  }
  const q = it.suburb; const key = process.env.GEOCODE_KEY || '';
  if (!q || !key) return null;
  const state = String(board.state || '').toLowerCase();
  const ck = (q + '|' + state).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 80);
  if (geoMem.has(ck)) return geoMem.get(ck);
  const ref = db().collection('geo_cache').doc(ck);
  const snap = await ref.get();
  if (snap.exists) { const d = snap.data() || {}; const v = d.ok ? { lat: d.lat, lng: d.lng, suburbEn: d.name } : null; geoMem.set(ck, v); return v; }
  let v = null;
  try {
    const url = 'https://maps.googleapis.com/maps/api/geocode/json?address=' + encodeURIComponent(q + ' ' + state.toUpperCase() + ' Australia') + '&components=country:AU&language=en&region=au&key=' + key;
    const j = await (await fetch(url, { signal: AbortSignal.timeout(8000) })).json();
    const okTypes = ['locality', 'sublocality', 'neighborhood', 'postal_town'];
    const r = (j.results || []).find(x => (x.types || []).some(t => okTypes.includes(t)) && (x.address_components || []).some(c => c.types.includes('administrative_area_level_1') && String(c.short_name).toLowerCase() === state));
    if (r) { const loc = r.address_components.find(c => c.types.includes('locality')) || r.address_components[0]; v = { lat: r.geometry.location.lat, lng: r.geometry.location.lng, suburbEn: String(loc.long_name).slice(0, 60) }; }
  } catch (e) { logger.warn('geocode 실패', q, e.message); return null; }   // 실패는 캐시하지 않음
  await ref.set({ q, state, ok: !!v, lat: v ? v.lat : null, lng: v ? v.lng : null, name: v ? v.suburbEn : null, at: TS.now() });
  geoMem.set(ck, v);
  return v;
}

// ── 게시판 하나 수집 ──
//   full=false: 앞 PAGES_QUICK 쪽만(새 글·바뀐 글). full=true: 14일이 끝날 때까지 + 안 보이는 글 숨기기
//   cfg.mode === 'full' 이면 본문 없는 글은 상세 페이지를 받아 본문·시각·전화(비공개)를 채운다
//   12-12b: src.vault 인 사이트(퀸비전 · 호주나라 · 호주바다)는 모드와 상관없이 글 페이지를 읽되, 본문 · 전화번호는 ext_vault 에만 두고
//           공개 문서에는 서버가 읽은 필터 칸(fx)만 적는다. src.show === 'ad' 인 사이트는 목록(ext_posts)이 아니라 ext_ads 에 두고,
//           글 페이지에서 분류(구인 · 쉐어 …)가 정해진 뒤에만 visible 로 바꾼다.
const colOf = src => db().collection(src && src.show === 'ad' ? 'ext_ads' : 'ext_posts');
const vaultCol = () => db().collection('ext_vault');
const STATE_CODE = { NSW: 'nsw', VIC: 'vic', QLD: 'qld', WA: 'wa', SA: 'sa', TAS: 'tas', ACT: 'act', NT: 'nt' };
const MAX_TRIES = 6;             // 글 페이지를 여섯 번 읽어도 못 읽으면 그 글은 더 받으러 가지 않는다
async function runBoard(srcId, src, b, opts, cfg) {
  const cutoffMs = Date.now() - WINDOW_DAYS * 86400000;
  let cap = opts.full ? (opts.pageCap || PAGES_FULL) : PAGES_QUICK;
  if (b.pages) cap = Math.min(cap, b.pages);   // 쪽 넘김이 자바스크립트인 사이트는 첫 쪽만
  const deadline = opts.deadline || (Date.now() + RUN_BUDGET_MS);
  const seen = new Map();
  let pages = 0, stop = false, type = '';
  for (let p = 1; p <= cap && !stop && Date.now() < deadline; p++) {
    const url = b.url(p);
    const html = await fetchHtml(url);
    pages++;
    const parsed = parseListFor(src.parser, html, url, b.seg, Date.now());
    type = parsed.type;
    if (!parsed.items.length) break;
    let olderOnPage = 0;
    for (const it of parsed.items) {
      const ms = dayMs(it.dateStr);
      if (!ms) continue;
      if (ms < cutoffMs) { olderOnPage++; continue; }
      if (!seen.has(it.extId)) seen.set(it.extId, it);
    }
    if (olderOnPage >= parsed.items.length) stop = true;   // 한 쪽이 전부 14일보다 오래되면 끝
    if (p < cap && !stop) await sleep(DELAY_MS);
  }
  // 저장할 모양으로
  const gate = src.show === 'ad';
  const docs = new Map();
  for (const it of seen.values()) {
    if (it.skip) continue;   // 12-12b: 목록에서 이미 걸러지는 글(구직 · 방 구하는 글 · 매매)
    let board = it.board || b.board;
    if (board === 'jobs' && Array.isArray(src.skipCategories) && src.skipCategories.includes(it.category)) continue;
    if (board === 'accom' && /랜트|렌트/.test(it.kind || '')) board = 'rent';
    const ms = dayMs(it.dateStr);
    const d = {
      source: srcId, sourceName: src.name, boardKey: b.key, board, region: it.region || b.region, state: STATE_CODE[it.stateText] || src.state,
      extId: it.extId, extNum: Number(it.extId) || 0, url: it.url, title: it.title,
      // noDate: 목록에 날짜가 없는 사이트(호주바다) — 글 페이지에서 읽기 전까지는 처음 본 시각
      postedAt: TS.fromMillis(it.approxMs || (it.noDate ? Date.now() : ms)), visible: !gate, gone: false, expired: false, hiddenBySwitch: false,
    };
    if (board === 'jobs') { d.category = it.category || ''; if (it.payText) d.payText = it.payText; if (it.suburb) d.suburb = it.suburb; }
    else Object.assign(d, { price: priceOf(it.priceText), kind: it.kind || '', gender: genderOf(it.genderText || ''), moveIn: it.moveIn || '', zone: it.zone || '', suburb: it.suburb || '' });
    if (gate) d.pending = true;
    const g = (src.geo === false || it.geo === false) ? null : await geoFor(it, { region: d.region, state: d.state });   // 구인 글도 제목의 동네(써니뱅크 BBQ…)로 핀을 찍는다
    if (g) { d.lat = g.lat; d.lng = g.lng; d.suburbEn = g.suburbEn; }
    docs.set(`${srcId}_${b.key}_${it.extId}`, { d, it });
  }
  // 기존 문서와 비교해 바뀐 것만 쓴다
  const col = colOf(src);
  const existing = new Map();   // docId → data
  if (opts.full) {
    const snap = await col.where('source', '==', srcId).where('boardKey', '==', b.key).where('visible', '==', true).get();
    snap.forEach(s => existing.set(s.id, s.data()));
  }
  if (docs.size && (!opts.full || src.vault)) {   // vault: 숨겨 둔 문서(구직 글 · 아직 못 읽은 글)도 알아야 글 페이지를 다시 받지 않는다
    const refs = Array.from(docs.keys()).filter(id => !existing.has(id)).map(id => col.doc(id));
    for (let i = 0; i < refs.length; i += 100) {
      const got = await db().getAll(...refs.slice(i, i + 100));
      got.forEach(s => { if (s.exists) existing.set(s.id, s.data()); });
    }
  }
  // full 모드: 본문 없는 글은 상세 페이지(게시판당 DETAIL_CAP 개, 시간 예산 안에서). vault 사이트는 모드와 상관없이 읽는다
  const fullMode = cfg && cfg.mode === 'full' && !src.vault;
  const privCol = db().collection('ext_private');
  let details = 0, detailErr = 0;
  if (fullMode || src.vault) {
    for (const [id, entry] of docs) {
      const { d, it } = entry;
      const ex = existing.get(id);
      if (src.vault) {
        if (ex && ex.bodyAt && ex.title === d.title && !ex.gone) { entry.keep = true; continue; }           // 이미 읽은 글 — 글 페이지에서 정한 분류 · 숨김을 그대로 둔다(내려갔다 다시 보이는 글은 다시 읽는다)
        if (ex && !ex.bodyAt && (Number(ex.tries) || 0) >= MAX_TRIES) { entry.keep = true; continue; }      // 여러 번 못 읽은 글
      } else if (ex && ex.bodyAt) continue;
      if (details >= DETAIL_CAP || Date.now() > deadline) continue;
      try {
        await sleep(DELAY_MS);
        const html = await fetchHtml(it.url);
        const det = parseDetailFor(src.parser, html, b.seg, Date.now());
        details++;
        if (!det) { if (src.vault) d.tries = (Number(ex && ex.tries) || 0) + 1; continue; }
        if (src.vault) {
          d.bodyAt = TS.now(); d.hasDetail = true; d.hasPhone = false; d.imageCount = det.imageCount || 0; d.pending = false; d.tries = 0;
          const pm = det.postedAtMs || minuteMs(det.postedAtStr); if (pm) d.postedAt = TS.fromMillis(pm);
          if (det.skip) { d.visible = false; d.skipped = String(det.skip).slice(0, 20); continue; }   // 구직 · 매매 · 분류 모름 — 넣지 않는다(다시 받지 않게 표시만)
          if (det.board) d.board = det.board;
          if (det.kind) d.kind = det.kind;
          if (det.suburbEn && !d.suburbEn) d.suburbEn = det.suburbEn;
          if (det.org) d.org = det.org;
          if (d.board !== 'jobs' && d.price == null && det.priceText) d.price = priceOf(det.priceText);
          if (STATE_CODE[det.stateText]) d.state = STATE_CODE[det.stateText];
          d.fx = derive({ board: d.board, kind: d.kind, category: d.category, title: d.title, body: det.bodyFull || '' });
          d.visible = d.postedAt.toMillis() >= cutoffMs;   // 14일이 지난 글(오래 걸려 있는 광고 글 등)은 처음부터 보이지 않게
          if (!d.visible) { d.expired = true; continue; }
          await vaultCol().doc(id).set({ source: srcId, boardKey: b.key, board: d.board, title: d.title, url: d.url, body: det.bodyFull || '', phones: det.phones || [], postedAt: d.postedAt, updatedAt: TS.now() });
          continue;
        }
        d.body = det.bodyPublic; d.bodyAt = TS.now(); d.hasDetail = true; d.imageCount = det.imageCount || 0;
        const pm = minuteMs(det.postedAtStr); if (pm) d.postedAt = TS.fromMillis(pm);
        const phones = Array.from(new Set([it.phoneText, ...(det.phones || [])].filter(Boolean)));
        d.hasPhone = phones.length > 0;
        if (phones.length) await privCol.doc(id).set({ phone: phones[0], phones: phones.slice(0, 3), source: srcId, boardKey: b.key, updatedAt: TS.now() }, { merge: true });
      } catch (e) { detailErr++; if (src.vault) d.tries = (Number(ex && ex.tries) || 0) + 1; logger.warn('[ext] detail 실패', id, e.message || e); }
    }
  }
  const same = (a, b2) => a && a.visible === true && a.title === b2.title && (a.price || null) === (b2.price || null) && (a.kind || '') === (b2.kind || '') && (a.suburb || '') === (b2.suburb || '') && (a.category || '') === (b2.category || '') && (a.moveIn || '') === (b2.moveIn || '') && a.board === b2.board && !b2.bodyAt;
  const msOf = x => (x && x.postedAt && x.postedAt.toMillis ? x.postedAt.toMillis() : 0);
  let batch = db().batch(), n = 0, written = 0, expired = 0, gone = 0;
  const flush = async () => { if (n) { await batch.commit(); batch = db().batch(); n = 0; } };
  const put = async (ref, data, merge) => { batch.set(ref, data, { merge: !!merge }); n++; if (n >= 400) await flush(); };
  const del = async ref => { batch.delete(ref); n++; if (n >= 400) await flush(); };
  for (const [id, entry] of docs) {
    const { d } = entry;
    const ex = existing.get(id);
    if (entry.keep) {   // vault: 이미 읽은 글은 그대로 둔다. 스위치로 숨겼던 글이 다시 보이면 되살린다
      if (ex && ex.bodyAt && ex.visible !== true && !ex.skipped && ex.hiddenBySwitch && msOf(ex) >= cutoffMs) { await put(col.doc(id), { visible: true, hiddenBySwitch: false, missCount: 0, lastSeenAt: TS.now() }, true); written++; }
      continue;
    }
    if (same(ex, d)) continue;
    if (ex && ex.bodyAt && !d.bodyAt && ex.postedAt) d.postedAt = ex.postedAt;   // 이미 받은 상세의 정확한 시각 유지
    await put(col.doc(id), { ...d, lastSeenAt: TS.now(), missCount: 0 }, true); written++;
  }
  if (opts.full) {
    for (const [id, ex] of existing) {
      if (docs.has(id)) { if (ex.missCount) { await put(col.doc(id), { missCount: 0 }, true); } continue; }
      if (ex.visible !== true) continue;
      const ms = msOf(ex);
      if (ms && ms < cutoffMs) { await put(col.doc(id), { visible: false, expired: true, hiddenAt: TS.now() }, true); if (src.vault) await del(vaultCol().doc(id)); expired++; continue; }   // vault: 14일이 지나면 본문 · 전화번호를 지운다
      if (b.pages) continue;   // 첫 쪽만 보는 게시판은 '원문에서 내려감' 판정을 하지 않는다(첫 쪽에서 밀려난 것과 구별할 수 없다)
      const miss = (Number(ex.missCount) || 0) + 1;
      if (miss >= MISS_LIMIT) { await put(col.doc(id), { visible: false, gone: true, missCount: miss, hiddenAt: TS.now() }, true); if (src.vault) await del(vaultCol().doc(id)); gone++; }
      else await put(col.doc(id), { missCount: miss }, true);
    }
  }
  await flush();
  return { key: b.key, type, pages, found: seen.size, kept: docs.size, written, expired, gone, details, detailErr };
}

// ── 사이트 설정 문서(ext_sources) 보장 ──
async function ensureSource(id, src) {
  const ref = db().collection('ext_sources').doc(id);
  const snap = await ref.get();
  const base = { name: src.name, home: src.home || '', state: src.state, boards: (src.boards || []).map(b => b.key), hasParser: (src.boards || []).length > 0, todo: src.todo || '' };
  if (!snap.exists) {
    const init = { ...base, enabled: !!src.defaultEnabled, mode: src.defaultMode || 'link', counts: {}, createdAt: TS.now(), updatedAt: TS.now() };
    await ref.set(init, { merge: true });
    return init;
  }
  const d = snap.data() || {};
  const fix = {}; for (const k of Object.keys(base)) if (JSON.stringify(d[k]) !== JSON.stringify(base[k])) fix[k] = base[k];
  if (!d.mode) fix.mode = src.defaultMode || 'link';
  if (Object.keys(fix).length) await ref.set(fix, { merge: true });
  return { ...d, ...base, mode: d.mode || fix.mode };
}

async function countsFor(srcId) {
  const out = {};
  for (const board of ['accom', 'rent', 'jobs']) {
    const agg = await colOf(SOURCES[srcId]).where('source', '==', srcId).where('board', '==', board).where('visible', '==', true).count().get();
    out[board] = agg.data().count;
  }
  return out;
}

// 보이는 글 전부 숨기기(스위치 OFF·관리자 hide) — 문서는 남긴다(다시 켜면 다음 수집 때 되살아남)
async function hideSource(srcId) {
  const col = colOf(SOURCES[srcId]);   // 12-12b: 광고 형식 사이트는 ext_ads
  let hidden = 0;
  for (;;) {
    const snap = await col.where('source', '==', srcId).where('visible', '==', true).limit(400).get();
    if (snap.empty) break;
    const batch = db().batch();
    snap.forEach(s => batch.set(s.ref, { visible: false, hiddenBySwitch: true, hiddenAt: TS.now() }, { merge: true }));
    await batch.commit(); hidden += snap.size;
    if (snap.size < 400) break;
  }
  await db().collection('ext_sources').doc(srcId).set({ counts: { accom: 0, rent: 0, jobs: 0 }, hasVisible: false, updatedAt: TS.now() }, { merge: true });
  return { hidden };
}

// link 모드로 내렸을 때: 저장된 본문·전화를 지운다("뭐라 하면 그때부터 원문만")
async function stripDetails(srcId) {
  const col = db().collection('ext_posts');
  let stripped = 0;
  for (;;) {
    const snap = await col.where('source', '==', srcId).where('hasDetail', '==', true).limit(300).get();
    if (snap.empty) break;
    const batch = db().batch();
    snap.forEach(s => { batch.set(s.ref, { body: FV.delete(), bodyAt: FV.delete(), imageCount: FV.delete(), hasDetail: false, hasPhone: false }, { merge: true }); batch.delete(db().collection('ext_private').doc(s.id)); });
    await batch.commit(); stripped += snap.size;
    if (snap.size < 300) break;
  }
  await db().collection('ext_sources').doc(srcId).set({ detailsStripped: true, updatedAt: TS.now() }, { merge: true });
  return { stripped };
}

// 전부 삭제(경고·삭제 요청 대응) — 되돌릴 수 없음. 비공개 전화 문서도 같이
async function purgeSource(srcId) {
  let deleted = 0;
  for (const colName of ['ext_private', 'ext_vault', 'ext_posts', 'ext_ads']) {   // 12-12b: 본문 · 전화번호(ext_vault)와 광고 형식 글(ext_ads)도 같이
    const col = db().collection(colName);
    for (;;) {
      const snap = await col.where('source', '==', srcId).limit(400).get();
      if (snap.empty) break;
      const batch = db().batch();
      snap.forEach(s => batch.delete(s.ref));
      await batch.commit(); deleted += snap.size;
      if (snap.size < 400) break;
    }
  }
  await db().collection('ext_sources').doc(srcId).set({ enabled: false, counts: { accom: 0, rent: 0, jobs: 0 }, hasVisible: false, purgedAt: TS.now(), updatedAt: TS.now() }, { merge: true });
  return { deleted };
}

// ── 사이트 하나 실행 ──
async function runSource(id, opts) {
  const src = SOURCES[id]; if (!src) throw new Error('unknown source ' + id);
  const cfg = await ensureSource(id, src);
  const ref = db().collection('ext_sources').doc(id);
  if (!cfg.enabled) {
    if (cfg.hasVisible !== false) { const h = await hideSource(id); return { id, skipped: 'off', hidden: h.hidden }; }
    return { id, skipped: 'off' };
  }
  if (!src.boards.length) return { id, skipped: 'no-parser' };
  if (src.vault) { /* 12-12b: 본문 · 전화번호를 공개 문서에 두지 않는 사이트 — 모드와 상관없이 ext_vault 에만 둔다(지울 공개 본문이 없다) */ }
  else if (cfg.mode !== 'full') { if (!cfg.detailsStripped) await stripDetails(id); }
  else if (cfg.detailsStripped) await ref.set({ detailsStripped: false }, { merge: true });
  const runningMs = cfg.runningAt && cfg.runningAt.toMillis ? cfg.runningAt.toMillis() : 0;
  if (runningMs && Date.now() - runningMs < 12 * 60000 && !opts.force) return { id, skipped: 'running', note: '이미 수집이 돌고 있습니다(' + Math.max(1, Math.round((Date.now() - runningMs) / 60000)) + '분 전에 시작). 끝난 뒤 다시 눌러 주십시오 — 겹쳐 돌면 상대 사이트에 요청이 두 배로 간다.' };
  await ref.set({ runningAt: TS.now() }, { merge: true });
  try { return await runBoards(id, src, cfg, opts, ref); }
  catch (e) {   // 12-12b: 중간에 멈춰도 '실행 중' 표시를 지우고 이유를 남긴다(전에는 12분 동안 표시가 남았다)
    try { await ref.set({ runningAt: null, lastError: ('중단: ' + String((e && e.message) || e)).slice(0, 500), updatedAt: TS.now() }, { merge: true }); } catch (_) { /* 표시를 못 지워도 원래 오류를 올린다 */ }
    throw e;
  }
}
async function runBoards(id, src, cfg, opts, ref) {
  const boards = [], errors = [];
  for (const b of src.boards) {
    if (Date.now() > (opts.deadline || Infinity)) { errors.push(b.key + ': 시간 예산 초과(다음 실행에 계속)'); continue; }
    try { boards.push(await runBoard(id, src, b, opts, cfg)); }
    catch (e) { errors.push(b.key + ': ' + (e.message || e)); logger.warn('[ext] board 실패', id, b.key, e.message || e); }
    await sleep(DELAY_MS);
  }
  const counts = await countsFor(id);
  await ref.set({ runningAt: null, lastRunAt: TS.now(), lastMode: opts.full ? 'full' : 'quick', lastError: errors.join(' · ').slice(0, 500) || '', lastBoards: boards, counts, hasVisible: true, runs: FV.increment(1), updatedAt: TS.now() }, { merge: true });
  return { id, mode: cfg.mode, boards, errors, counts };
}

// ── 숫자판(stats/public) — 홈·목록 상단 표시용. 외부 글은 보이는 것만, KoAus 글은 승인된 것만 ──
async function refreshStats() {
  const ext = {}, bySource = {}, today = {};
  const t0 = TS.fromMillis(todayStartMs());
  for (const board of ['accom', 'rent', 'jobs']) {
    ext[board] = (await db().collection('ext_posts').where('board', '==', board).where('visible', '==', true).count().get()).data().count;
    today[board] = (await db().collection('ext_posts').where('board', '==', board).where('visible', '==', true).where('postedAt', '>=', t0).count().get()).data().count;
  }
  for (const id of Object.keys(SOURCES)) {
    const s = await db().collection('ext_sources').doc(id).get();
    const d = s.exists ? s.data() : {};
    bySource[id] = { name: SOURCES[id].name, enabled: !!d.enabled, mode: d.mode || 'link', counts: d.counts || {} };
  }
  const own = {};
  try {
    own.accom = (await db().collection('accom_posts').where('status', '==', 'approved').count().get()).data().count;
    own.rent = (await db().collection('rent_posts').where('status', '==', 'approved').count().get()).data().count;
    own.jobs = (await db().collection('jobs_posts').count().get()).data().count;
  } catch (e) { logger.warn('[ext] own count 실패', e.message || e); }
  const cumulative = (await db().collection('ext_posts').count().get()).data().count;
  const doc = { ext, own, bySource, today, cumulative, windowDays: WINDOW_DAYS, updatedAt: TS.now() };
  await db().collection('stats').doc('public').set(doc, { merge: true });
  return doc;
}

async function runAll(opts) {
  const results = [];
  opts.deadline = opts.deadline || (Date.now() + RUN_BUDGET_MS);
  for (const id of Object.keys(SOURCES)) {
    try { results.push(await runSource(id, opts)); }
    catch (e) { results.push({ id, error: e.message || String(e) }); logger.error('[ext] source 실패', id, e); }
  }
  let stats = null;
  try { stats = await refreshStats(); } catch (e) { logger.error('[ext] stats 실패', e); }
  logger.info('[ext] run', JSON.stringify({ mode: opts.full ? 'full' : 'quick', results }));
  return { results, stats };
}

// 30분마다. 짝수 시 정각 실행은 14일치 전체 훑기(삭제 동기화), 나머지는 앞 2쪽(새 글)
exports.extScrape = onSchedule({ schedule: 'every 30 minutes', timeZone: 'Australia/Brisbane', timeoutSeconds: 540, memory: '512MiB', retryCount: 0 }, async () => {
  const now = new Date();
  const full = now.getUTCMinutes() < 15 && now.getUTCHours() % 2 === 0;
  await runAll({ full, trigger: 'schedule' });
});

// 관리자: 지금 수집 / 전부 숨김 / 전부 삭제 / 숫자 새로고침
exports.extAdmin = onCall({ timeoutSeconds: 540, memory: '512MiB' }, async (req) => {
  const t = req.auth && req.auth.token;
  // 12-12a(사용자 결정 "관리자만 표시하고"): 계정의 관리자 표시(custom claim)만 본다 — 전에는 이 파일에 적힌 로그인 주소로도 통과했다(12-10a 의 화면과 같은 방식으로 맞춤)
  if (!t || t.admin !== true) throw new HttpsError('permission-denied', '관리자만 쓸 수 있습니다.');
  const { action, source, pages } = req.data || {};
  // 12-12a: 숫자판 새로고침이 실패해도 수집 · 숨김 · 삭제 결과는 돌려준다(결과에 statsError 로 이유를 적는다)
  const withStats = async r => { try { await refreshStats(); } catch (e) { logger.error('[ext] stats 실패', e); r.statsError = String((e && e.message) || e).slice(0, 300); } return r; };
  try {
    if (action === 'stats') return await refreshStats();
    if (!SOURCES[source]) throw new HttpsError('invalid-argument', '모르는 사이트입니다.');
    const deadline = Date.now() + RUN_BUDGET_MS;
    if (action === 'run') return await withStats(await runSource(source, { full: true, pageCap: Math.min(Math.max(Number(pages) || PAGES_FULL, 1), 60), trigger: 'admin', deadline }));   // 12-12b: 겹쳐 돌지 않는다(force 뺌) — 이미 돌고 있으면 skipped: 'running'
    if (action === 'hide') return await withStats(await hideSource(source));
    if (action === 'purge') return await withStats(await purgeSource(source));
    throw new HttpsError('invalid-argument', 'action 은 run · hide · purge · stats 중 하나입니다.');
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    // 12-12a: 전에는 이유 없이 'internal' 만 화면에 갔다 — 관리자만 부르는 함수라 이유를 그대로 돌려준다(기록에도 남긴다)
    logger.error('[ext] extAdmin 실패', action || '', source || '', e);
    throw new HttpsError('internal', '수집 장치 오류(' + (action || '?') + '): ' + String((e && e.message) || e).slice(0, 300));
  }
});

module.exports._internal = { priceOf, genderOf, dayMs, minuteMs, todayStartMs };
