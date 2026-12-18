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
//  - 12-12c: 글 하나 내리기(extAdmin findPost · hidePost · unhidePost · listHidden) · 번호 막기(ext_block) · 내 글 찾기(extMine — 문자 인증한 번호가 적힌 글을 본인에게만). 맨 아래 묶음 참고.
//  - 12-12d: 호주나라 · 호주바다는 '전체 글' 주소(/archive/…)를 읽는다 — 새 글 쪽 2쪽 + 옛 글 쪽 2쪽씩 이어 읽어 14일치를 채우고(ext_sources.backfill), 글 페이지를 아직 못 읽은 글(pending)은 다음 실행에 이어 읽는다.
//  - 12-14a(사용자 "본문처럼 바꿀 수 있는 드롭다운 추가해줘 타 사이트들도"): vault 사이트(퀸비전 · 호주나라 · 호주바다)도 mode 를 따른다.
//           'link'(처음 값) = 12-12b 그대로. 'full' = ext_vault 는 그대로 두고, 화면용 본문(전화 · 링크 뺀 것)을 공개 문서에 함께 적는다(bodyOpen: true).
//           목록에 나오는 사이트(퀸비전)는 전화번호를 ext_private(로그인 회원만 읽음)에도 둔다 — 선브리즈번의 full 과 같은 화면이 된다.
//           호주나라 · 호주바다(ext_ads)는 화면에서 읽는 곳이 아직 없다(규칙에 match 없음) — 지도 핀 · 광고 형식 칸을 만들 때 쓸 본문만 함께 적어 둔다. 전화번호는 ext_vault 에만.
//           바꿀 때 상대 사이트를 다시 읽지 않는다: full 로 바꾸면 ext_vault 의 본문으로 연다(openVault, 실행마다 OPEN_CAP 건), link 로 바꾸면 화면용 본문 · ext_private 를 지운다(closeVault).
//           ext_sources.openApplied('full' | 'opening' | 'link')가 어디까지 했는지를 적는다.
//  - 12-17d(사용자 "퀸비전도 문자로 보낼 수 있게 진행해주고" · "전화번호는 숨겨져있어야지"): 세 번째 방식 'contact' — 목록에 나오는 vault 사이트(퀸비전)만.
//           본문은 공개 문서에 두지 않는다(link 와 같다). 전화번호만 ext_private(로그인 회원만 읽음)에 두고 공개 문서에는 hasPhone · phoneOpen 만 적는다.
//           화면은 전화가 있는 글을 누르면 글 창([문자 보내기] [전화] [원문 보기])을, 없는 글은 전처럼 원문으로 보낸다.
//           바꿀 때 상대 사이트를 다시 읽지 않는다(contactVault — ext_vault 의 번호로). openApplied 에 'contact' | 'contacting' 이 더해진다.
//           저장은 extAdmin 의 setMode 로 한다(규칙은 mode 를 full · link 만 받는다 — 규칙을 고치지 않고 서버가 적는다). setEnabled 는 그 방식일 때 스위치가 쓰는 길.
//  - 12-18a: 히어로 배너를 본 수 · 누른 수 — heroHit(callable, 로그인 없이) · extAdmin 의 heroStats(관리자). 맨 아래 묶음 참고.
//  - 12-16a: 앱 푸시 — pushToken(callable) · pushOnChat · pushOnMail(Firestore 트리거). 맨 아래 묶음과 push-core.js 참고.
//  - 12-14b: 유튜브 채널의 새 영상을 홈 영상 칸(videos)으로 — ytSync(3시간마다) · ytAdmin(관리자). 맨 아래 묶음과 yt.js 참고. 키는 Secret Manager 의 YT_API_KEY.
//  - 지오코딩: suburbs-ko.js 사전(한글 동네 → 좌표)이 1순위. 사전에 없으면 GEOCODE_KEY(Geocoding API 전용 키 — 12-15c 부터 Secret Manager 의 것을 extScrape · extAdmin 에 연결. 전에는 functions-ext/.env)가 있을 때만 구글에 묻고 geo_cache 에 저장.
// ═══════════════════════════════════════════════════════════════════
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');   // 12-14b: YT_API_KEY
const { setGlobalOptions } = require('firebase-functions/v2');
const logger = require('firebase-functions/logger');
// 12-15c: 지오코딩 키 — Secret Manager 의 GEOCODE_KEY(터미널에서 npx firebase functions:secrets:set GEOCODE_KEY 로만 넣는다). 수집하는 두 함수에만 연결한다.
//   연결하면 실행할 때 process.env.GEOCODE_KEY 로 들어온다(geoName). ⚠️ 이 secret 이 없으면 extScrape · extAdmin 배포가 실패한다. functions-ext/.env 에 같은 이름을 두면 겹쳐서 실패한다.
const GEOCODE_KEY = defineSecret('GEOCODE_KEY');
const admin = require('firebase-admin');
const { SOURCES, UA } = require('./sources');
const { parseListFor, parseDetailFor, publicBody } = require('./parsers');
const { derive } = require('./derive');
const { findSuburb } = require('./suburbs-ko');
const { locate } = require('./suburbs-city');   // 12-15c: 시드니 · 멜번 동네 이름(광고 형식 사이트의 지도 핀)
const YT = require('./yt');   // 12-14b: 유튜브 채널의 새 영상(셈만 하는 부분)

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

// 12-15c: 광고 형식 사이트(호주나라 · 호주바다 — 목록에는 안 나오고 지도 핀으로만)의 글 하나 → 동네 중심 좌표. 글 페이지를 읽은 뒤에 부른다.
//   ① 글 페이지에 영문 동네가 적혀 있으면(호주바다) 그 이름 ② QLD 는 suburbs-ko.js 사전 ③ 시드니 · 멜번은 제목 → 본문 앞부분에서 찾은 동네(suburbs-city.js)
//   좌표는 ②를 빼면 구글 지오코딩의 답(geo_cache). 못 찾으면 null — 그 글은 핀이 없다. 번지 · 도로명은 쓰지 않는다(동네 중심).
async function adGeo(d, det) {
  try {
    const st = String(d.state || '').toLowerCase();
    if (det && det.suburbEn) { const g = await geoName(det.suburbEn, st); if (g) return g; }
    if (st === 'qld') { const hit = findSuburb(d.title); return hit ? { lat: hit.lat, lng: hit.lng, suburbEn: hit.en } : null; }
    const loc = locate(d.title, (det && det.bodyFull) || '', st);
    return loc ? await geoName(loc.en, st) : null;
  } catch (e) { logger.warn('[ext] adGeo 실패', e.message || e); return null; }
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
  return geoName(it.suburb, board.state);
}
// 이름(동네) + 주 → 좌표: geo_cache → 구글 지오코딩(키가 있을 때만). 12-15c: geoFor 에서 떼어 냈다 — 광고 형식 사이트의 핀(adGeo)도 쓴다
async function geoName(q, st) {
  const key = process.env.GEOCODE_KEY || '';
  if (!q || !key) return null;
  const state = String(st || '').toLowerCase();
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
const WINDOW_CHOICES = [4, 7, 14];   // 12-12e: 사이트별 보관 기간으로 고를 수 있는 값
const NEW_PAGES = 2;             // 12-12d: '전체 글' 주소 — 실행마다 새 글 쪽 2쪽(100건)
const BACKFILL_PAGES = 2;        // 12-12d: 그리고 옛 글 쪽으로 2쪽씩 이어 읽는다(14일 전까지)
const OPEN_CAP = 500;            // 12-14a: full 로 바꿨을 때 한 실행에 본문을 여는 글 수(남은 글은 다음 실행에)
// 12-12c: 전화번호를 견줄 때 쓰는 한 가지 모양(0 으로 시작하는 10자리). +61 · 61 · 0 없이 적힌 것도 같은 번호로 본다
const localPhone = s => {
  let d = String(s == null ? '' : s).replace(/[^\d+]/g, '');
  if (d.startsWith('+61')) d = '0' + d.slice(3);
  d = d.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('61')) d = '0' + d.slice(2);
  if (d.length === 9 && /^[2-9]/.test(d)) d = '0' + d;
  return /^0[2-9]\d{8}$/.test(d) ? d : '';
};
const blockCol = () => db().collection('ext_block');   // 막아 둔 번호(문서 id = 번호) — 그 번호가 적힌 글은 넣지 않는다
async function loadBlocked() { const out = new Set(); (await blockCol().limit(2000).get()).forEach(s => { const l = localPhone(s.id); if (l) out.add(l); }); return out; }
async function runBoard(srcId, src, b, opts, cfg) {
  // 12-12e: 사이트별 보관 기간 — 관리자 화면에서 정한 값(ext_sources.windowDays: 4 · 7 · 14) → sources.js 의 값 → 14일
  const winDays = WINDOW_CHOICES.includes(Number(cfg && cfg.windowDays)) ? Number(cfg.windowDays) : (src.windowDays || WINDOW_DAYS);
  const cutoffMs = Date.now() - winDays * 86400000;
  let cap = opts.full ? (opts.pageCap || PAGES_FULL) : PAGES_QUICK;
  if (b.pages) cap = Math.min(cap, b.pages);   // 쪽 넘김이 자바스크립트인 사이트는 첫 쪽만
  if (b.cursor) cap = NEW_PAGES;               // 12-12d: '전체 글' 주소는 쪽 번호가 없다 — 아래의 다음 쪽 주소를 따라간다
  const listKind = b.list || src.parser;
  const base0 = String(b.url(1)).split(/[?#]/)[0];
  const okNext = u => (typeof u === 'string' && u.startsWith(base0 + '?before=')) ? u : '';   // 같은 게시판의 다음 쪽 주소만 따라간다
  let nextUrl = '', atEnd = false;
  const deadline = opts.deadline || (Date.now() + RUN_BUDGET_MS);
  const seen = new Map();
  let pages = 0, stop = false, type = '';
  for (let p = 1; p <= cap && !stop && Date.now() < deadline; p++) {
    const url = (b.cursor && p > 1) ? nextUrl : b.url(p);
    if (!url) break;
    const html = await fetchHtml(url);
    pages++;
    const parsed = parseListFor(listKind, html, url, b.seg, Date.now());
    type = parsed.type;
    if (!parsed.items.length) break;
    if (b.cursor) { nextUrl = okNext(parsed.next); atEnd = !nextUrl; }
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
  // 12-12d: 지난 14일치 채우기 — 실행마다 BACKFILL_PAGES 쪽씩 옛 글 쪽으로 이어 읽는다. 14일보다 오래된 쪽이나 끝에 닿으면 done.
  //   빈 쪽이 오면(상대 사이트가 잠깐 다른 화면을 준 경우) 상태를 바꾸지 않고 다음 실행에 같은 자리부터 다시 읽는다.
  let bf = null;
  if (b.cursor) {
    const st = ((cfg && cfg.backfill) || {})[b.key] || {};
    bf = { next: okNext(st.next), done: st.done === true };
    if (!bf.done && !bf.next && (stop || atEnd)) bf.done = true;   // 새 글 쪽만으로 14일이 끝났거나 더 옛 글이 없다
    let u = bf.next || nextUrl;
    for (let i = 0; i < BACKFILL_PAGES && u && !bf.done && Date.now() < deadline; i++) {
      await sleep(DELAY_MS);
      const html = await fetchHtml(u); pages++;
      const parsed = parseListFor(listKind, html, u, b.seg, Date.now());
      if (!parsed.items.length) break;
      let older = 0;
      for (const it of parsed.items) { const ms = dayMs(it.dateStr); if (!ms) continue; if (ms < cutoffMs) { older++; continue; } if (!seen.has(it.extId)) seen.set(it.extId, it); }
      const nx = okNext(parsed.next);
      if (older >= parsed.items.length || !nx) { bf.done = true; bf.next = ''; break; }
      bf.next = nx; u = nx;
    }
    bf.at = Date.now();
  }
  // 12-12c: 운영자 · 글쓴이가 내린 글(opHidden)은 다시 수집돼도 올리지 않는다. 막아 둔 번호(ext_block)의 글은 넣지 않는다
  const blocked = opts.blocked || new Set();
  const opIds = new Set();
  (await colOf(src).where('source', '==', srcId).where('boardKey', '==', b.key).where('opHidden', '==', true).get()).forEach(s => opIds.add(s.id));
  // 저장할 모양으로
  const gate = src.show === 'ad';
  const docs = new Map();
  for (const it of seen.values()) {
    if (it.skip) continue;   // 12-12b: 목록에서 이미 걸러지는 글(구직 · 방 구하는 글 · 매매)
    if (opIds.has(`${srcId}_${b.key}_${it.extId}`)) continue;                      // 12-12c: 내린 글
    if (it.phoneText && blocked.has(localPhone(it.phoneText))) continue;           // 12-12c: 막아 둔 번호(목록에 번호가 적힌 사이트)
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
  const openMode = !!src.vault && !!cfg && cfg.mode === 'full';   // 12-14a: vault 사이트의 full — 화면용 본문을 공개 문서에 함께 둔다
  const contactMode = !!src.vault && src.show !== 'ad' && !!cfg && cfg.mode === 'contact';   // 12-17d: 본문은 두지 않고 전화번호만 로그인 회원용 문서에
  const privCol = db().collection('ext_private');
  let details = 0, detailErr = 0;
  if (fullMode || src.vault) {
    const doDetail = async (id, entry) => {
      const { d, it } = entry;
      const ex = existing.get(id);
      if (src.vault) {
        if (ex && ex.bodyAt && ex.title === d.title && !ex.gone) { entry.keep = true; return; }           // 이미 읽은 글 — 글 페이지에서 정한 분류 · 숨김을 그대로 둔다(내려갔다 다시 보이는 글은 다시 읽는다)
        if (ex && !ex.bodyAt && (Number(ex.tries) || 0) >= MAX_TRIES) { entry.keep = true; return; }      // 여러 번 못 읽은 글
      } else if (ex && ex.bodyAt) return;
      if (details >= DETAIL_CAP || Date.now() > deadline) return;
      try {
        await sleep(DELAY_MS);
        const html = await fetchHtml(it.url);
        const det = parseDetailFor(src.parser, html, b.seg, Date.now());
        details++;
        if (!det) { if (src.vault) { d.tries = (Number(ex && ex.tries) || 0) + 1; if (gate && d.tries >= MAX_TRIES) d.pending = false; } return; }   // 12-12d: 여섯 번 못 읽으면 밀린 글 줄에서 뺀다
        if (src.vault) {
          d.bodyAt = TS.now(); d.hasDetail = true; d.hasPhone = false; d.imageCount = det.imageCount || 0; d.pending = false; d.tries = 0;
          const pm = det.postedAtMs || minuteMs(det.postedAtStr); if (pm) d.postedAt = TS.fromMillis(pm);
          if ((det.phones || []).some(x => blocked.has(localPhone(x)))) { d.visible = false; d.opHidden = true; d.opBy = 'block'; d.opNote = '막아 둔 번호'; d.opAt = TS.now(); return; }   // 12-12c: 본문 · 전화번호를 보관하지 않는다
          if (!det.skip && det.kindRead && !d.kind && (det.kindRead === '매매' || det.kindRead === 'no-label')) det.skip = det.kindRead;   // 12-12d: 종류를 글 페이지에서만 아는 경우(호주바다 '전체 글')
          if (det.skip) { d.visible = false; d.skipped = String(det.skip).slice(0, 20); return; }   // 구직 · 매매 · 분류 모름 — 넣지 않는다(다시 받지 않게 표시만)
          if (det.board) d.board = det.board;
          if (det.kind) d.kind = det.kind;
          if (det.suburbEn && !d.suburbEn) d.suburbEn = det.suburbEn;
          if (det.org) d.org = det.org;
          if (d.board !== 'jobs' && d.price == null && det.priceText) d.price = priceOf(det.priceText);
          if (STATE_CODE[det.stateText]) d.state = STATE_CODE[det.stateText];
          d.fx = derive({ board: d.board, kind: d.kind, category: d.category, title: d.title, body: det.bodyFull || '' });
          d.visible = d.postedAt.toMillis() >= cutoffMs;   // 14일이 지난 글(오래 걸려 있는 광고 글 등)은 처음부터 보이지 않게
          if (!d.visible) { d.expired = true; return; }
          if (gate && typeof d.lat !== 'number') {   // 12-15c: 지도 핀(동네 중심). hasGeo 는 화면이 핀 있는 글만 물어보는 데 쓴다(색인: board · visible · hasGeo · postedAt)
            const g = await adGeo(d, det); if (g) { d.lat = g.lat; d.lng = g.lng; d.suburbEn = g.suburbEn; }
            d.hasGeo = !!g;
          }
          await vaultCol().doc(id).set({ source: srcId, boardKey: b.key, board: d.board, title: d.title, url: d.url, body: det.bodyFull || '', phones: det.phones || [], postedAt: d.postedAt, updatedAt: TS.now() });
          if (openMode) {   // 12-14a: 방식이 full 이면 화면용 본문도 함께(퀸비전은 전화번호를 로그인 회원용 문서에도)
            d.body = String(det.bodyPublic || publicBody(det.bodyFull || '')).slice(0, 3000); d.bodyOpen = true;
            if (!gate) {
              const phones = Array.from(new Set((det.phones || []).filter(Boolean)));
              d.hasPhone = phones.length > 0;
              if (phones.length) await privCol.doc(id).set({ phone: phones[0], phones: phones.slice(0, 3), source: srcId, boardKey: b.key, updatedAt: TS.now() }, { merge: true });
            }
          } else if (contactMode) {   // 12-17d: 전화번호만(본문은 공개 문서에 적지 않는다)
            const phones = Array.from(new Set((det.phones || []).filter(Boolean)));
            d.hasPhone = phones.length > 0; d.phoneOpen = true;
            if (phones.length) await privCol.doc(id).set({ phone: phones[0], phones: phones.slice(0, 3), source: srcId, boardKey: b.key, updatedAt: TS.now() }, { merge: true });
          }
          return;
        }
        d.body = det.bodyPublic; d.bodyAt = TS.now(); d.hasDetail = true; d.imageCount = det.imageCount || 0;
        const pm = minuteMs(det.postedAtStr); if (pm) d.postedAt = TS.fromMillis(pm);
        const phones = Array.from(new Set([it.phoneText, ...(det.phones || [])].filter(Boolean)));
        if (phones.some(x => blocked.has(localPhone(x)))) { delete d.body; d.hasDetail = false; d.hasPhone = false; d.visible = false; d.opHidden = true; d.opBy = 'block'; d.opNote = '막아 둔 번호'; d.opAt = TS.now(); return; }   // 12-12c
        d.hasPhone = phones.length > 0;
        if (phones.length) await privCol.doc(id).set({ phone: phones[0], phones: phones.slice(0, 3), source: srcId, boardKey: b.key, updatedAt: TS.now() }, { merge: true });
      } catch (e) { detailErr++; if (src.vault) { d.tries = (Number(ex && ex.tries) || 0) + 1; if (gate && d.tries >= MAX_TRIES) d.pending = false; } logger.warn('[ext] detail 실패', id, e.message || e); }
    };
    for (const [id, entry] of docs) await doDetail(id, entry);
    // 12-12d: 밀린 글 — 목록에서는 봤지만 글 페이지를 아직 못 읽은 글(pending)을 이어서 읽는다. 한 실행의 한도(DETAIL_CAP)는 같다.
    //   '전체 글'을 옛 글 쪽으로 읽으면 한 번에 100건씩 들어오는데 글 페이지는 40건씩만 읽으므로, 남은 글은 여기서 차례로 읽는다.
    if (gate && Date.now() < deadline) {
      const rows = [];
      (await col.where('source', '==', srcId).where('boardKey', '==', b.key).where('pending', '==', true).limit(DETAIL_CAP * 3).get()).forEach(s => rows.push([s.id, s.data() || {}]));
      for (const [id, ex] of rows) {
        if (docs.has(id) || ex.opHidden) continue;
        const pms = ex.postedAt && ex.postedAt.toMillis ? ex.postedAt.toMillis() : 0;
        if (pms && pms < cutoffMs) { docs.set(id, { d: { pending: false, visible: false, expired: true }, it: { url: ex.url }, queued: true }); existing.set(id, ex); continue; }   // 읽기 전에 14일이 지난 글
        if (details >= DETAIL_CAP || Date.now() > deadline) break;
        if (!ex.url) continue;
        const entry = { d: { ...ex }, it: { url: ex.url, extId: ex.extId }, queued: true };
        docs.set(id, entry); existing.set(id, ex);
        await doDetail(id, entry);
      }
    }
  }
  const same = (a, b2) => a && a.visible === true && a.title === b2.title && (a.price || null) === (b2.price || null) && (a.kind || '') === (b2.kind || '') && (a.suburb || '') === (b2.suburb || '') && (a.category || '') === (b2.category || '') && (a.moveIn || '') === (b2.moveIn || '') && a.board === b2.board && !b2.bodyAt;
  const msOf = x => (x && x.postedAt && x.postedAt.toMillis ? x.postedAt.toMillis() : 0);
  let batch = db().batch(), n = 0, written = 0, expired = 0, gone = 0, reopen = false;
  const flush = async () => { if (n) { await batch.commit(); batch = db().batch(); n = 0; } };
  const put = async (ref, data, merge) => { batch.set(ref, data, { merge: !!merge }); n++; if (n >= 400) await flush(); };
  const del = async ref => { batch.delete(ref); n++; if (n >= 400) await flush(); };
  for (const [id, entry] of docs) {
    const { d } = entry;
    const ex = existing.get(id);
    if (entry.keep) {   // vault: 이미 읽은 글은 그대로 둔다. 스위치로 숨겼던 글이 다시 보이면 되살린다
      if (ex && ex.bodyAt && ex.visible !== true && !ex.skipped && ex.hiddenBySwitch && msOf(ex) >= cutoffMs) { await put(col.doc(id), { visible: true, hiddenBySwitch: false, missCount: 0, lastSeenAt: TS.now() }, true); written++; if ((openMode && !ex.bodyOpen) || (contactMode && !ex.phoneOpen)) reopen = true; }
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
      if (ms && ms < cutoffMs) { await put(col.doc(id), { visible: false, expired: true, hiddenAt: TS.now() }, true); if (src.vault) { await del(vaultCol().doc(id)); if (ex.bodyOpen || ex.phoneOpen) await del(privCol.doc(id)); } expired++; continue; }   // vault: 14일이 지나면 본문 · 전화번호를 지운다
      if (b.pages || b.cursor) continue;   // 첫 쪽만 보는 게시판 · '전체 글'을 이어 읽는 게시판(12-12d)은 '원문에서 내려감' 판정을 하지 않는다(첫 쪽에서 밀려난 것과 구별할 수 없다)
      const miss = (Number(ex.missCount) || 0) + 1;
      if (miss >= MISS_LIMIT) { await put(col.doc(id), { visible: false, gone: true, missCount: miss, hiddenAt: TS.now() }, true); if (src.vault) { await del(vaultCol().doc(id)); if (ex.bodyOpen || ex.phoneOpen) await del(privCol.doc(id)); } gone++; }
      else await put(col.doc(id), { missCount: miss }, true);
    }
  }
  await flush();
  const out = { key: b.key, type, pages, found: seen.size, kept: docs.size, written, expired, gone, details, detailErr };
  if (bf) out.backfill = bf;
  if (reopen) out.reopen = true;   // 12-14a
  return out;
}

// ── 사이트 설정 문서(ext_sources) 보장 ──
async function ensureSource(id, src) {
  const ref = db().collection('ext_sources').doc(id);
  const snap = await ref.get();
  const base = { name: src.name, home: src.home || '', state: src.state, boards: (src.boards || []).map(b => b.key), hasParser: (src.boards || []).length > 0, todo: src.todo || '',
    vault: !!src.vault, show: src.show || '' };
  const winDefault = src.windowDays || WINDOW_DAYS;   // 12-12d: 관리자 화면이 '본문을 가져오지 않는 사이트'를 알아보게(모드 고르기를 막는다)
  if (!snap.exists) {
    const init = { ...base, enabled: !!src.defaultEnabled, mode: src.defaultMode || 'link', windowDays: winDefault, counts: {}, createdAt: TS.now(), updatedAt: TS.now() };
    await ref.set(init, { merge: true });
    return init;
  }
  const d = snap.data() || {};
  const fix = {}; for (const k of Object.keys(base)) if (JSON.stringify(d[k]) !== JSON.stringify(base[k])) fix[k] = base[k];
  if (!d.mode) fix.mode = src.defaultMode || 'link';
  if (!WINDOW_CHOICES.includes(Number(d.windowDays))) fix.windowDays = winDefault;   // 12-12e
  if (Object.keys(fix).length) await ref.set(fix, { merge: true });
  return { ...d, ...base, mode: d.mode || fix.mode, windowDays: fix.windowDays || d.windowDays };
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

// ── 12-14a: vault 사이트의 방식 바꾸기 — 상대 사이트를 다시 읽지 않는다 ──
// full 로: 보이는 글 가운데 본문이 아직 안 열린 글을, 이미 읽어 둔 본문(ext_vault)으로 연다. 한 실행에 OPEN_CAP 건 — 남은 수(left)를 돌려준다
async function openVault(srcId, src) {
  const col = colOf(src), gate = src.show === 'ad', priv = db().collection('ext_private');
  const ids = [];
  (await col.where('source', '==', srcId).where('visible', '==', true).get()).forEach(s => { const x = s.data() || {}; if (x.bodyAt && !x.bodyOpen && !x.opHidden) ids.push(s.id); });
  const take = ids.slice(0, OPEN_CAP);
  let opened = 0;
  for (let i = 0; i < take.length; i += 100) {
    const part = take.slice(i, i + 100);
    const got = await db().getAll(...part.map(id => vaultCol().doc(id)));
    const batch = db().batch();
    got.forEach(s => {
      const v = s.exists ? (s.data() || {}) : {};
      const upd = { body: publicBody(v.body || ''), bodyOpen: true };   // 보관 문서가 없는 글도 표시는 한다(다음 실행에 다시 잡히지 않게) — 본문은 빈 채로, 글 창은 원문 링크를 보여 준다
      if (!gate) {
        const phones = Array.from(new Set((Array.isArray(v.phones) ? v.phones : []).filter(Boolean)));
        upd.hasPhone = phones.length > 0; upd.phoneOpen = false;   // 12-17d: 'contact' 에서 온 글 — 표시를 본문 쪽(bodyOpen)으로 옮긴다
        if (phones.length) batch.set(priv.doc(s.id), { phone: phones[0], phones: phones.slice(0, 3), source: srcId, boardKey: v.boardKey || '', updatedAt: TS.now() }, { merge: true });
      }
      batch.set(col.doc(s.id), upd, { merge: true }); opened++;
    });
    await batch.commit();
  }
  return { opened, left: ids.length - take.length };
}
// link 로: 화면용 본문과 로그인 회원용 전화 문서를 지운다. ext_vault(필터 · 내 글 찾기에 쓰는 보관 문서)와 bodyAt 은 그대로 — 글 페이지를 다시 읽지 않는다
async function closeVault(srcId, src) {
  const col = colOf(src), priv = db().collection('ext_private');
  let closed = 0;
  for (;;) {
    const snap = await col.where('source', '==', srcId).where('bodyOpen', '==', true).limit(200).get();
    if (snap.empty) break;
    const batch = db().batch();
    snap.forEach(s => { batch.set(s.ref, { body: FV.delete(), bodyOpen: false, hasPhone: false }, { merge: true }); batch.delete(priv.doc(s.id)); });
    await batch.commit(); closed += snap.size;
    if (snap.size < 200) break;
  }
  for (;;) {   // 12-17d: 'contact' 로 열어 둔 글(전화만) — 표시와 로그인 회원용 전화 문서를 지운다
    const snap = await col.where('source', '==', srcId).where('phoneOpen', '==', true).limit(200).get();
    if (snap.empty) break;
    const batch = db().batch();
    snap.forEach(s => { batch.set(s.ref, { phoneOpen: false, hasPhone: false }, { merge: true }); batch.delete(priv.doc(s.id)); });
    await batch.commit(); closed += snap.size;
    if (snap.size < 200) break;
  }
  return { closed };
}
// 12-17d: 'contact' 로 — ① full 로 열려 있던 글은 본문만 지운다(전화 문서 · hasPhone 은 그대로) ② 나머지 보이는 글은 ext_vault 의 번호로 전화 문서를 만든다.
//   상대 사이트를 다시 읽지 않는다. 한 실행에 OPEN_CAP 건 — 남은 수(left)를 돌려준다
async function bodyToContact(srcId, src) {
  const col = colOf(src);
  let converted = 0;
  for (;;) {
    const snap = await col.where('source', '==', srcId).where('bodyOpen', '==', true).limit(200).get();
    if (snap.empty) break;
    const batch = db().batch();
    snap.forEach(s => batch.set(s.ref, { body: FV.delete(), bodyOpen: false, phoneOpen: true }, { merge: true }));
    await batch.commit(); converted += snap.size;
    if (snap.size < 200) break;
  }
  return { converted };
}
async function contactVault(srcId, src) {
  const col = colOf(src), priv = db().collection('ext_private');
  const ids = [];
  (await col.where('source', '==', srcId).where('visible', '==', true).get()).forEach(s => { const x = s.data() || {}; if (x.bodyAt && !x.phoneOpen && !x.bodyOpen && !x.opHidden) ids.push(s.id); });
  const take = ids.slice(0, OPEN_CAP);
  let opened = 0, withPhone = 0;
  for (let i = 0; i < take.length; i += 100) {
    const part = take.slice(i, i + 100);
    const got = await db().getAll(...part.map(id => vaultCol().doc(id)));
    const batch = db().batch();
    got.forEach(s => {
      const v = s.exists ? (s.data() || {}) : {};
      const phones = Array.from(new Set((Array.isArray(v.phones) ? v.phones : []).filter(Boolean)));
      if (phones.length) { batch.set(priv.doc(s.id), { phone: phones[0], phones: phones.slice(0, 3), source: srcId, boardKey: v.boardKey || '', updatedAt: TS.now() }, { merge: true }); withPhone++; }
      batch.set(col.doc(s.id), { hasPhone: phones.length > 0, phoneOpen: true }, { merge: true }); opened++;   // 번호가 없는 글도 표시는 한다(다음 실행에 다시 잡히지 않게) — 화면은 원문으로 보낸다
    });
    await batch.commit();
  }
  return { opened, withPhone, left: ids.length - take.length };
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
  await db().collection('ext_sources').doc(srcId).set({ enabled: false, counts: { accom: 0, rent: 0, jobs: 0 }, hasVisible: false, purgedAt: TS.now(), updatedAt: TS.now(), backfill: FV.delete() }, { merge: true });   // 12-12d: 다시 켜면 14일치를 처음부터 다시 채운다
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
  if (src.vault) {
    // 12-12b: 본문 · 전화번호는 ext_vault 에 둔다. 12-14a: 방식이 full 이면 화면용 본문을 함께 열고, link 로 돌아오면 지운다(openVault · closeVault)
    const want = cfg.mode === 'full' ? 'full' : (cfg.mode === 'contact' && src.show !== 'ad') ? 'contact' : 'link';   // 12-17d: 'contact' 는 목록에 나오는 사이트(퀸비전)만
    if (want === 'contact') {
      if (cfg.openApplied !== 'contact') {
        const c = await bodyToContact(id, src); const r = await contactVault(id, src);
        cfg.openApplied = r.left > 0 ? 'contacting' : 'contact';
        await ref.set({ openApplied: cfg.openApplied, updatedAt: TS.now() }, { merge: true });
        logger.info('[ext] contactVault', id, JSON.stringify({ ...c, ...r }));
      }
    }
    else if (want === 'link') { if (cfg.openApplied && cfg.openApplied !== 'link') { const r = await closeVault(id, src); await ref.set({ openApplied: 'link', updatedAt: TS.now() }, { merge: true }); cfg.openApplied = 'link'; logger.info('[ext] closeVault', id, JSON.stringify(r)); } }
    else if (cfg.openApplied !== 'full') { const r = await openVault(id, src); cfg.openApplied = r.left > 0 ? 'opening' : 'full'; await ref.set({ openApplied: cfg.openApplied, updatedAt: TS.now() }, { merge: true }); logger.info('[ext] openVault', id, JSON.stringify(r)); }
  }
  else if (cfg.mode !== 'full') { if (!cfg.detailsStripped) await stripDetails(id); }
  else if (cfg.detailsStripped) await ref.set({ detailsStripped: false }, { merge: true });
  const runningMs = cfg.runningAt && cfg.runningAt.toMillis ? cfg.runningAt.toMillis() : 0;
  if (runningMs && Date.now() - runningMs < 12 * 60000 && !opts.force) return { id, skipped: 'running', note: '이미 수집이 돌고 있습니다(' + Math.max(1, Math.round((Date.now() - runningMs) / 60000)) + '분 전에 시작). 끝난 뒤 다시 눌러 주십시오 — 겹쳐 돌면 상대 사이트에 요청이 두 배로 간다.' };
  await ref.set({ runningAt: TS.now() }, { merge: true });
  try {
    if (!opts.blocked) opts.blocked = await loadBlocked();   // 12-12c: 막아 둔 번호(한 실행에 한 번 읽는다)
    return await runBoards(id, src, cfg, opts, ref);
  }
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
  const bfAll = { ...((cfg && cfg.backfill) || {}) }; let hasBf = false;
  boards.forEach(r => { if (r && r.backfill) { bfAll[r.key] = r.backfill; hasBf = true; } });
  if (hasBf) await ref.set({ backfill: bfAll }, { merge: true });   // 12-12d: 옛 글을 어디까지 읽었는지
  if (boards.some(r => r && r.reopen)) await ref.set({ openApplied: cfg.mode === 'contact' ? 'contacting' : 'opening' }, { merge: true });   // 12-14a: 스위치로 숨겼다 되살아난 글 — 다음 실행에 본문을 연다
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
exports.extScrape = onSchedule({ schedule: 'every 30 minutes', timeZone: 'Australia/Brisbane', timeoutSeconds: 540, memory: '512MiB', retryCount: 0, secrets: [GEOCODE_KEY] }, async () => {
  const now = new Date();
  const full = now.getUTCMinutes() < 15 && now.getUTCHours() % 2 === 0;
  await runAll({ full, trigger: 'schedule' });
});

// 관리자: 지금 수집 / 전부 숨김 / 전부 삭제 / 숫자 새로고침
exports.extAdmin = onCall({ timeoutSeconds: 540, memory: '512MiB', secrets: [GEOCODE_KEY] }, async (req) => {
  const t = req.auth && req.auth.token;
  // 12-12a(사용자 결정 "관리자만 표시하고"): 계정의 관리자 표시(custom claim)만 본다 — 전에는 이 파일에 적힌 로그인 주소로도 통과했다(12-10a 의 화면과 같은 방식으로 맞춤)
  if (!t || t.admin !== true) throw new HttpsError('permission-denied', '관리자만 쓸 수 있습니다.');
  const { action, source, pages } = req.data || {};
  // 12-12a: 숫자판 새로고침이 실패해도 수집 · 숨김 · 삭제 결과는 돌려준다(결과에 statsError 로 이유를 적는다)
  const withStats = async r => { try { await refreshStats(); } catch (e) { logger.error('[ext] stats 실패', e); r.statsError = String((e && e.message) || e).slice(0, 300); } return r; };
  try {
    if (action === 'stats') return await refreshStats();
    if (action === 'heroStats') return await heroStats((req.data || {}).ids);   // 12-18a: 배너를 본 수 · 누른 수(광고 관리 화면)
    // 12-12c: 글 하나만 내리기
    if (action === 'findPost') return await adminFind((req.data || {}).q);
    if (action === 'hidePost') return await withStats(await adminHide((req.data || {}).id, (req.data || {}).blockPhone === true));
    if (action === 'unhidePost') return await adminUnhide((req.data || {}).id);
    if (action === 'listHidden') return await adminListHidden();
    if (!SOURCES[source]) throw new HttpsError('invalid-argument', '모르는 사이트입니다.');
    if (action === 'setWindow') {   // 12-12e: 이 사이트 글을 며칠 치 둘지. 옛 글 채우기를 처음부터 다시 하게 backfill 을 지운다(기간을 늘렸을 때 더 옛 글까지 읽도록)
      const days = Number((req.data || {}).days);
      if (!WINDOW_CHOICES.includes(days)) throw new HttpsError('invalid-argument', '보관 기간은 4 · 7 · 14일 중 하나입니다.');
      await db().collection('ext_sources').doc(source).set({ windowDays: days, backfill: FV.delete(), updatedAt: TS.now() }, { merge: true });
      return { id: source, windowDays: days, note: '다음 수집부터 적용됩니다. 기간보다 오래된 글은 다음 전체 확인(2시간 안) 때 내려갑니다.' };
    }
    // 12-17d: 방식 · 스위치를 서버가 적는다. 규칙(firestore.rules)은 mode 를 full · link 만 받으므로 'contact' 는 이 길로만 저장된다.
    //   'contact' 는 목록에 나오는 vault 사이트(퀸비전)만 — 본문을 두지 않고 전화번호만 로그인 회원용 문서에 둔다.
    if (action === 'setMode') {
      const mode = String((req.data || {}).mode || ''), sc = SOURCES[source];
      if (!['link', 'full', 'contact'].includes(mode)) throw new HttpsError('invalid-argument', '방식은 link · full · contact 중 하나입니다.');
      if (mode === 'contact' && !(sc.vault && sc.show !== 'ad')) throw new HttpsError('invalid-argument', '이 사이트는 문자 · 전화만 여는 방식을 쓸 수 없습니다.');
      await ensureSource(source, sc);
      await db().collection('ext_sources').doc(source).set({ mode, updatedAt: TS.now() }, { merge: true });
      return { id: source, mode, note: '다음 수집(30분 안)부터 적용됩니다. 상대 사이트를 다시 읽지 않습니다.' };
    }
    if (action === 'setEnabled') {
      const on = (req.data || {}).enabled;
      if (typeof on !== 'boolean') throw new HttpsError('invalid-argument', 'enabled 는 true · false 여야 합니다.');
      await ensureSource(source, SOURCES[source]);
      await db().collection('ext_sources').doc(source).set({ enabled: on, updatedAt: TS.now() }, { merge: true });
      return { id: source, enabled: on };
    }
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

// ═══ 12-12c: 글 하나 내리기 · 번호 막기 · 내 글 찾기 ═══════════════════════════════
//   사용자 결정(12-12 "6번 만들어주고 글 하나만 내리기도 같이 해줘"):
//     ① 글 하나만 내리기 — 다시 수집돼도 올라오지 않는다  ② 그 번호의 글을 앞으로 가져오지 않기
//     ③ 내 글 찾기 — 문자 인증을 마친 회원의 번호가 가져온 글에 적힌 번호와 같으면("어느 사이트든 같은 번호면") 본인에게만 알려 주고,
//        KoAus 글로 옮기거나 내릴 수 있게 한다.
//   · 번호는 서버 안에서만 견준다. 화면에는 '내 번호가 적힌 글'의 제목 · 날짜 · 사이트 이름만 간다 — 남의 번호 · 남의 글은 물어볼 방법이 없다.
//   · 내린 글: visible:false + opHidden:true. 공개 문서의 본문과 ext_vault · ext_private(전화번호)를 지운다. runBoard 가 opHidden 글을 건너뛴다.
//   · ext_block/{0 으로 시작하는 10자리}: 막아 둔 번호.  ext_claims: 누가 언제 무엇을 했는지(서버 전용 기록).
//     둘 다 규칙에 match 가 없어 화면에서는 읽을 수 없다(firestore.rules 의 마지막 줄이 막는다).
const claimCol = () => db().collection('ext_claims');
const phoneForms = l => [l, '+61' + l.slice(1), '61' + l.slice(1), l.slice(1)];   // 선브리즈번 글의 번호는 적힌 모양 그대로(숫자만) 저장돼 있다
const BOARD_COL = { accom: 'accom_posts', rent: 'rent_posts', jobs: 'jobs_posts' };
const msAt = x => (x && x.toMillis ? x.toMillis() : 0);
// 붙여 넣은 글자에서 문서 id 를 읽는다: KoAus 주소(accom.html?id=ext_…) · out.html?id=… · ext_… · 문서 id 그대로
const cleanExtId = q => {
  let s = String(q == null ? '' : q).trim().slice(0, 400);
  const m = /[?&]id=([^&#\s]+)/.exec(s);
  if (m) { try { s = decodeURIComponent(m[1]); } catch (_) { s = m[1]; } }
  s = s.replace(/^ext_/, '');
  return /^[A-Za-z0-9_\-]{3,160}$/.test(s) ? s : '';
};
async function findExtDoc(id) {
  if (!id) return null;
  for (const name of ['ext_posts', 'ext_ads']) {
    const s = await db().collection(name).doc(id).get();
    if (s.exists) return { id, ref: s.ref, data: s.data() || {}, col: name };
  }
  return null;
}
async function findExtByUrl(url) {   // 원래 사이트의 글 주소로 찾기
  for (const name of ['ext_posts', 'ext_ads']) {
    const snap = await db().collection(name).where('url', '==', url).limit(1).get();
    let hit = null;
    snap.forEach(s => { hit = hit || { id: s.id, ref: s.ref, data: s.data() || {}, col: name }; });
    if (hit) return hit;
  }
  return null;
}
async function phonesOfPost(id) {
  const out = new Set();
  for (const name of ['ext_vault', 'ext_private']) {
    const s = await db().collection(name).doc(id).get();
    if (!s.exists) continue;
    const d = s.data() || {};
    [d.phone].concat(Array.isArray(d.phones) ? d.phones : []).forEach(p => { const l = localPhone(p); if (l) out.add(l); });
  }
  return Array.from(out);
}
async function idsByPhone(local) {
  const ids = new Set(); const forms = phoneForms(local);
  const add = snap => snap.forEach(s => ids.add(s.id));
  add(await db().collection('ext_vault').where('phones', 'array-contains-any', forms).limit(200).get());
  add(await db().collection('ext_private').where('phones', 'array-contains-any', forms).limit(200).get());
  add(await db().collection('ext_private').where('phone', 'in', forms).limit(200).get());
  return Array.from(ids);
}
// 글 하나 내리기: 화면에서 빼고, 본문 · 전화번호를 지우고, 다시 수집돼도 올라오지 않게 표시한다
async function takeDown(hit, by, note, from) {
  const upd = { visible: false, opHidden: true, opBy: by, opNote: String(note || '').slice(0, 80), opAt: TS.now(), hiddenAt: TS.now(), body: FV.delete(), hasPhone: false, bodyOpen: false, phoneOpen: false };
  if (from) upd.opFrom = from;
  await hit.ref.set(upd, { merge: true });
  await db().collection('ext_vault').doc(hit.id).delete();
  await db().collection('ext_private').doc(hit.id).delete();
}
async function recount(ids) {
  for (const id of new Set(ids)) {
    if (!SOURCES[id]) continue;
    try { await db().collection('ext_sources').doc(id).set({ counts: await countsFor(id), updatedAt: TS.now() }, { merge: true }); }
    catch (e) { logger.warn('[ext] recount 실패', id, e.message || e); }
  }
}
// 번호 하나를 막고, 그 번호가 적힌 지금 글도 같이 내린다
async function blockPhone(local, by, fromId) {
  await blockCol().doc(local).set({ phone: local, by, from: fromId || '', at: TS.now() }, { merge: true });
  let also = 0; const touched = [];
  for (const oid of await idsByPhone(local)) {
    if (oid === fromId) continue;
    const h = await findExtDoc(oid);
    if (!h || h.data.opHidden) continue;
    await takeDown(h, by, '같은 번호의 글', fromId || '');
    also++; touched.push(h.data.source);
  }
  return { also, touched };
}
const postView = h => ({
  id: h.id, where: h.col, source: h.data.source || '', sourceName: h.data.sourceName || '', board: h.data.board || '', title: String(h.data.title || '').slice(0, 120), url: h.data.url || '',
  visible: h.data.visible === true, opHidden: h.data.opHidden === true, opBy: h.data.opBy || '', opNote: h.data.opNote || '', opAt: msAt(h.data.opAt), postedAt: msAt(h.data.postedAt),
});
async function adminFind(q) {
  const raw = String(q == null ? '' : q).trim().slice(0, 400);
  let hit = await findExtDoc(cleanExtId(raw));
  if (!hit && /^https?:\/\//i.test(raw)) hit = await findExtByUrl(raw);
  if (!hit) return { found: false };
  const phones = await phonesOfPost(hit.id);
  const same = new Set();
  for (const p of phones) (await idsByPhone(p)).forEach(x => { if (x !== hit.id) same.add(x); });
  return { found: true, post: postView(hit), phones: phones.length, samePhone: same.size };
}
async function adminHide(idRaw, alsoBlock) {
  const hit = await findExtDoc(cleanExtId(idRaw));
  if (!hit) throw new HttpsError('not-found', '그 글을 찾지 못했습니다.');
  if (hit.data.opHidden) return { id: hit.id, hidden: false, note: '이미 내린 글입니다.' };
  const phones = await phonesOfPost(hit.id);   // 지우기 전에 읽는다
  await takeDown(hit, 'admin', '운영자가 내림');
  const out = { id: hit.id, hidden: true, phones: phones.length, blocked: 0, also: 0 };
  const touched = [hit.data.source];
  if (alsoBlock) {
    for (const p of phones) { const r = await blockPhone(p, 'admin', hit.id); out.blocked++; out.also += r.also; touched.push(...r.touched); }
    if (!phones.length) out.note = '이 글에는 저장해 둔 전화번호가 없어 번호는 막지 못했습니다. 글만 내렸습니다.';
  }
  await claimCol().doc(hit.id).set({ kind: 'admin-hide', blocked: out.blocked, at: TS.now() }, { merge: true });
  await recount(touched);
  return out;
}
async function adminUnhide(idRaw) {
  const hit = await findExtDoc(cleanExtId(idRaw));
  if (!hit) throw new HttpsError('not-found', '그 글을 찾지 못했습니다.');
  if (!hit.data.opHidden) return { id: hit.id, restored: false, note: '내린 글이 아닙니다.' };
  if (hit.data.opBy === 'owner') return { id: hit.id, restored: false, note: '글쓴이 본인이 내리거나 KoAus 글로 옮긴 글은 되돌리지 않습니다.' };
  // 본문 · 전화번호는 지웠으므로 다음 수집 때 글 페이지를 다시 읽게 한다(bodyAt 을 지운다)
  const clear = { opHidden: false, opBy: FV.delete(), opNote: FV.delete(), opAt: FV.delete(), opFrom: FV.delete(), bodyAt: FV.delete(), hasDetail: false, tries: 0, missCount: 0 };
  await hit.ref.set(clear, { merge: true });
  let also = 0, unblocked = 0;
  // 이 글을 내리면서 막은 번호 · 같이 내린 글도 되돌린다
  const bRefs = []; (await blockCol().where('from', '==', hit.id).limit(20).get()).forEach(s => bRefs.push(s.ref));
  for (const r of bRefs) { await r.delete(); unblocked++; }
  for (const name of ['ext_posts', 'ext_ads']) {
    const refs = []; (await db().collection(name).where('opFrom', '==', hit.id).limit(100).get()).forEach(s => refs.push(s.ref));
    for (const r of refs) { await r.set(clear, { merge: true }); also++; }
  }
  await claimCol().doc(hit.id).set({ kind: 'admin-unhide', at: TS.now() }, { merge: true });
  return { id: hit.id, restored: true, also, unblocked, note: '원래 사이트에 아직 있으면 다음 수집 때 다시 올라옵니다(새 글은 30분 안, 오래된 글은 2시간 안).' };
}
async function adminListHidden() {
  const items = [];
  for (const name of ['ext_posts', 'ext_ads']) {
    (await db().collection(name).where('opHidden', '==', true).limit(100).get()).forEach(s => items.push(postView({ id: s.id, data: s.data() || {}, col: name })));
  }
  items.sort((a, b) => b.opAt - a.opAt);
  const blockedPhones = (await blockCol().limit(500).get()).size;
  return { items: items.slice(0, 100), blockedPhones };
}

// ── 내 글 찾기(회원) ──
const MINE_PER_HOUR = 120;   // 사람이 쓰는 속도로는 닿지 않는다 — 기계로 두드리는 것만 막는다
async function mineThrottle(uid) {
  const ref = claimCol().doc('u_' + uid);
  const s = await ref.get(); const d = s.exists ? (s.data() || {}) : {};
  if (Date.now() - msAt(d.windowAt) > 3600000) { await ref.set({ windowAt: TS.now(), n: 1 }, { merge: true }); return; }
  if ((Number(d.n) || 0) >= MINE_PER_HOUR) throw new HttpsError('resource-exhausted', '잠시 뒤에 다시 해 주십시오.');
  await ref.set({ n: FV.increment(1) }, { merge: true });
}
// 내 번호가 적힌, 지금 보이는 글인지 서버에서 다시 확인한다(화면이 보낸 id 를 믿지 않는다)
async function myHit(me, idRaw) {
  const hit = await findExtDoc(cleanExtId(idRaw));
  if (!hit || hit.data.visible !== true || hit.data.opHidden) throw new HttpsError('not-found', '그 글을 찾지 못했습니다. 이미 내려갔거나 옮겨진 글일 수 있습니다.');
  const phones = await phonesOfPost(hit.id);
  if (!phones.includes(me)) throw new HttpsError('permission-denied', '문자 인증을 한 번호가 적힌 글만 옮기거나 내릴 수 있습니다.');
  return hit;
}
exports.extMine = onCall({ timeoutSeconds: 60, memory: '256MiB' }, async (req) => {
  const uid = req.auth && req.auth.uid; const t = req.auth && req.auth.token;
  if (!uid || !t) throw new HttpsError('unauthenticated', '로그인이 필요합니다.');
  const { action, id, postId, board } = req.data || {};
  const me = localPhone(t.phone_number);
  try {
    if (!me) return { items: [], blocked: false, needPhone: !t.phone_number };   // 문자 인증 전이거나 호주 번호가 아니면 견줄 번호가 없다
    await mineThrottle(uid);
    if (action === 'list') {
      const items = [];
      for (const pid of await idsByPhone(me)) {
        const h = await findExtDoc(pid);
        if (!h || h.data.visible !== true || h.data.opHidden) continue;
        items.push({ id: h.id, source: h.data.source || '', sourceName: h.data.sourceName || '', board: h.data.board || '', title: String(h.data.title || '').slice(0, 120), postedAt: msAt(h.data.postedAt) });
      }
      items.sort((a, b) => b.postedAt - a.postedAt);
      const b = await blockCol().doc(me).get();
      return { items: items.slice(0, 30), blocked: b.exists, blockedBy: b.exists ? ((b.data() || {}).by || '') : '' };
    }
    if (action === 'get') {   // 글쓰기 창에 미리 채울 내용(본인 글만)
      const hit = await myHit(me, id); const x = hit.data;
      if (!BOARD_COL[x.board]) throw new HttpsError('failed-precondition', '이 글은 옮길 게시판이 없습니다.');
      const v = await db().collection('ext_vault').doc(hit.id).get();
      const body = String((v.exists && (v.data() || {}).body) || x.body || '').slice(0, 5000);
      const fx = (x.fx && Array.isArray(x.fx.rooms) && Array.isArray(x.fx.emp)) ? x.fx : derive({ board: x.board, kind: x.kind, category: x.category, title: x.title, body });
      const address = [x.suburbEn || x.suburb || '', String(x.state || '').toUpperCase()].filter(Boolean).join(' ');
      const data = { title: String(x.title || '').slice(0, 120), body, phone: me, address, _ext: hit.id };
      if (x.board === 'jobs') Object.assign(data, { postType: 'hiring', empType: (fx.emp || [])[0] || '', payUnit: 'hour', payAmount: fx.payHour || '', visaEligible: !!fx.visa });
      else Object.assign(data, { mode: 'offer', price: typeof x.price === 'number' ? x.price : '', gender: x.gender || '', types: fx.types || [], roomTypes: fx.rooms || [] });
      return { board: x.board, data };
    }
    if (action === 'done') {   // KoAus 글로 올린 뒤: 가져온 글을 내린다(같은 글이 두 번 보이지 않게)
      const hit = await myHit(me, id);
      const colName = BOARD_COL[board] || BOARD_COL[hit.data.board]; const pid = String(postId || '');
      if (!colName || !/^[A-Za-z0-9_\-]{6,80}$/.test(pid)) throw new HttpsError('invalid-argument', '글 번호가 올바르지 않습니다.');
      const ps = await db().collection(colName).doc(pid).get();
      if (!ps.exists || (ps.data() || {}).uid !== uid) throw new HttpsError('failed-precondition', 'KoAus 에 올린 글을 찾지 못했습니다.');
      await takeDown(hit, 'owner', 'KoAus 글로 옮김');
      await claimCol().doc(hit.id).set({ kind: 'claim', uid, postId: pid, board: hit.data.board || '', at: TS.now() }, { merge: true });
      await recount([hit.data.source]);
      return { ok: true };
    }
    if (action === 'hide') {   // 글쓴이가 그 글만 내린다
      const hit = await myHit(me, id);
      await takeDown(hit, 'owner', '글쓴이가 내림');
      await claimCol().doc(hit.id).set({ kind: 'owner-hide', uid, at: TS.now() }, { merge: true });
      await recount([hit.data.source]);
      return { ok: true };
    }
    if (action === 'block') {   // 내 번호의 글을 전부 내리고 앞으로도 가져오지 않게
      const r = await blockPhone(me, 'owner', '');
      await claimCol().doc('p_' + uid).set({ kind: 'owner-block', also: r.also, at: TS.now() }, { merge: true });
      await recount(r.touched);
      return { ok: true, also: r.also };
    }
    if (action === 'unblock') {
      const b = await blockCol().doc(me).get();
      if (b.exists && (b.data() || {}).by !== 'owner') throw new HttpsError('failed-precondition', '운영자가 막아 둔 번호입니다. 문의하기로 알려 주십시오.');
      if (b.exists) await blockCol().doc(me).delete();
      await claimCol().doc('p_' + uid).set({ kind: 'owner-unblock', at: TS.now() }, { merge: true });
      return { ok: true };
    }
    throw new HttpsError('invalid-argument', 'action 은 list · get · done · hide · block · unblock 중 하나입니다.');
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    logger.error('[ext] extMine 실패', action || '', e);
    throw new HttpsError('internal', '잠시 뒤에 다시 해 주십시오.');
  }
});


// ═══ 12-14b: 유튜브 채널의 새 영상을 홈 영상 칸으로 ═══════════════════════════════
//   사용자 결정(11-29 "홈 숏츠 영상은 링크를 일일이 넣기 힘들어 자동 수집·등록", 12-14 "유튜브 먼저 바로 진행하자"):
//     관리자 화면에서 채널을 넣어 두면 3시간마다 새 영상을 확인해 videos 컬렉션(홈 영상 칸이 읽는 곳)에 넣는다.
//   · YouTube 가 제공하는 공식 연결(YouTube Data API v3)만 쓴다(yt.js 머리말). 키는 Secret Manager 의 YT_API_KEY —
//     터미널에서 `npx firebase functions:secrets:set YT_API_KEY` 로만 넣는다(채팅 · Claude Code 에 붙여 넣지 않는다).
//     ⚠️ 오류 글 · 기록에 요청 주소를 넣지 않는다(주소에 키가 들어 있다).
//   · yt_channels/{UC…}: { channelId, title, uploads, kind('shorts' | 'all'), auto, enabled, seen[], imported, lastRunAt, lastAdded, lastError }
//     규칙에 match 가 없어 화면에서는 읽고 쓸 수 없다 — 관리자 화면은 ytAdmin 으로만 다룬다.
//   · videos/{yt_<영상 id>}: 유저가 등록한 영상과 같은 칸(videoId · url · title · status · authorUid · createdAt) +
//     source:'yt' · channelId · channelTitle · publishedAt · durationSec · checkedAt.  authorUid 는 'yt:<채널 id>'(회원 uid 가 아니다).
//   · 처음 넣은 채널은 최근 YT_FIRST 개만 가져온다(홈 영상 칸은 20개 — 한 채널이 칸을 다 채우지 않게). 그 뒤로는 새 영상만.
//     이미 본 영상(seen)은 다시 넣지 않는다 — 관리자가 내린(지운) 영상이 다음 확인 때 되살아나지 않는다.
//   · kind 'shorts' = YT_SHORT_SEC(60)초 이하만(관리자 화면의 승인 기준 "60초 이하"와 같다. 세로 영상인지는 API 가 알려 주지 않는다).
//   · 공개가 아니거나 다른 사이트에 넣을 수 없는 영상 · 생방송은 넣지 않는다. 넣은 영상은 7일마다 다시 확인해
//     내려갔거나 막힌 영상은 status:'removed' 로 숨긴다(문서는 남긴다), 제목은 새로 받아 적는다(받아 둔 자료를 30일 넘게 묵히지 않는다).
const YT_API_KEY = defineSecret('YT_API_KEY');
const YT_API = 'https://www.googleapis.com/youtube/v3/';
const YT_FIRST = 3, YT_FEED = 15, YT_SEEN_CAP = 100, YT_MAX_CHANNELS = 30, YT_SHORT_SEC = 60, YT_RECHECK_DAYS = 7, YT_RECHECK_CAP = 50;
const ytCol = () => db().collection('yt_channels');
const videosCol = () => db().collection('videos');
async function ytGet(path, params) {
  let key = '';
  try { key = String(YT_API_KEY.value() || '').trim(); } catch (_) { key = ''; }
  if (!key) throw new Error('YT_API_KEY 가 없습니다 — 터미널에서 npx firebase functions:secrets:set YT_API_KEY 로 넣은 뒤 functions:ext 를 다시 배포해야 합니다.');
  let r;
  try { r = await fetch(YT_API + path + '?' + new URLSearchParams({ ...params, key }).toString(), { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) }); }
  catch (e) { throw new Error('YouTube 연결 실패(' + netWhy(e) + ') ' + path); }   // 주소는 적지 않는다(키가 들어 있다)
  let j = null;
  try { j = await r.json(); } catch (_) { j = null; }
  if (!r.ok) throw new Error('YouTube API ' + r.status + ' ' + path + ((j && j.error && j.error.message) ? ' — ' + String(j.error.message).replace(/key=[^&\s]+/g, 'key=…').slice(0, 200) : ''));
  return j || {};
}
const ytChannelView = (id, d) => ({ id, title: d.title || '', kind: d.kind === 'all' ? 'all' : 'shorts', auto: d.auto !== false, enabled: d.enabled !== false,
  imported: Number(d.imported) || 0, lastAdded: Number(d.lastAdded) || 0, lastRunAt: msAt(d.lastRunAt), lastError: d.lastError || '' });
// 채널 하나 확인 — 새 영상을 videos 에 넣고 몇 개 넣었는지 돌려준다
async function ytSyncChannel(id, ch) {
  const ref = ytCol().doc(id);
  const up = YT.pickUploads(await ytGet('playlistItems', { part: 'snippet,contentDetails', playlistId: ch.uploads, maxResults: String(YT_FEED) }));
  const seen = Array.isArray(ch.seen) ? ch.seen.filter(x => typeof x === 'string') : [];
  const seenSet = new Set(seen);
  const fresh = up.filter(v => !seenSet.has(v.videoId));
  const first = !ch.lastRunAt;
  const kind = ch.kind === 'all' ? 'all' : 'shorts';
  let added = 0, skipped = 0;
  if (fresh.length) {
    const info = YT.pickVideos(await ytGet('videos', { part: 'snippet,contentDetails,status', id: fresh.map(v => v.videoId).join(','), maxResults: '50' }));
    let ok = fresh.filter(v => YT.okToShow(info.get(v.videoId), kind, YT_SHORT_SEC));
    skipped = fresh.length - ok.length;
    ok.sort((a, b) => b.publishedMs - a.publishedMs);
    if (first) ok = ok.slice(0, YT_FIRST);
    ok.reverse();   // 오래된 것부터 넣는다 — createdAt 순서가 올린 순서와 같아진다(홈은 createdAt 이 큰 것부터 보여 준다)
    const base = Date.now();
    for (let i = 0; i < ok.length; i++) {
      const v = ok[i], x = info.get(v.videoId);
      const vref = videosCol().doc('yt_' + v.videoId);
      if ((await vref.get()).exists) continue;
      if (!(await videosCol().where('videoId', '==', v.videoId).limit(1).get()).empty) continue;   // 회원이 이미 등록한 영상
      await vref.set({ videoId: v.videoId, url: (kind === 'shorts' ? 'https://www.youtube.com/shorts/' : 'https://www.youtube.com/watch?v=') + v.videoId,
        title: (x.title || v.title || '').slice(0, 200), status: ch.auto === false ? 'pending' : 'approved', authorUid: 'yt:' + id, createdAt: TS.fromMillis(base + i),
        source: 'yt', channelId: id, channelTitle: (ch.title || '').slice(0, 100), publishedAt: TS.fromMillis(v.publishedMs || base), durationSec: x.sec, checkedAt: TS.now() });
      added++;
    }
  }
  const nextSeen = Array.from(new Set(up.map(v => v.videoId).concat(seen))).slice(0, YT_SEEN_CAP);   // 이번에 본 것 + 전에 본 것(새 것부터)
  await ref.set({ seen: nextSeen, lastRunAt: TS.now(), lastAdded: added, lastError: '', imported: FV.increment(added), updatedAt: TS.now() }, { merge: true });
  return { id, title: ch.title || '', found: up.length, fresh: fresh.length, added, skipped, first };
}
// 켜 둔 채널 전부(또는 하나) 확인. 채널 하나가 실패해도 나머지는 계속한다(실패 이유는 그 채널 문서에)
async function ytSyncAll(onlyId) {
  const rows = [];
  if (onlyId) { const s = await ytCol().doc(onlyId).get(); if (!s.exists) throw new HttpsError('not-found', '목록에 없는 채널입니다.'); rows.push([s.id, s.data() || {}]); }
  else (await ytCol().where('enabled', '==', true).limit(YT_MAX_CHANNELS).get()).forEach(s => rows.push([s.id, s.data() || {}]));
  const results = [];
  for (const [id, ch] of rows) {
    try { results.push(await ytSyncChannel(id, ch)); }
    catch (e) {
      const why = String((e && e.message) || e).slice(0, 300);
      try { await ytCol().doc(id).set({ lastError: why, lastTriedAt: TS.now() }, { merge: true }); } catch (_) { /* 적지 못해도 계속 */ }
      results.push({ id, title: ch.title || '', error: why });
      logger.warn('[yt] 채널 확인 실패', id, why);
    }
  }
  return results;
}
// 넣어 둔 영상 다시 확인(7일마다, 한 번에 50개) — 내려갔거나 막힌 영상은 숨기고, 제목은 새로 적는다
async function ytRecheck() {
  const cut = TS.fromMillis(Date.now() - YT_RECHECK_DAYS * 86400000);
  const rows = [];
  (await videosCol().where('checkedAt', '<', cut).limit(YT_RECHECK_CAP).get()).forEach(s => { const d = s.data() || {}; if (d.source === 'yt' && YT.VID_RE.test(String(d.videoId || ''))) rows.push([s.ref, d]); });
  if (!rows.length) return { checked: 0, removed: 0 };
  const info = YT.pickVideos(await ytGet('videos', { part: 'snippet,contentDetails,status', id: rows.map(([, d]) => d.videoId).join(','), maxResults: '50' }));
  let removed = 0;
  for (const [ref, d] of rows) {
    const x = info.get(d.videoId);
    if (!x || !x.isPublic || !x.embeddable) { await ref.set({ status: 'removed', removedWhy: !x ? 'gone' : !x.isPublic ? 'private' : 'noembed', removedFrom: d.status || '', checkedAt: TS.now() }, { merge: true }); removed++; }
    else await ref.set({ title: (x.title || d.title || '').slice(0, 200), checkedAt: TS.now() }, { merge: true });
  }
  return { checked: rows.length, removed };
}
// 3시간마다
exports.ytSync = onSchedule({ schedule: 'every 3 hours', timeZone: 'Australia/Brisbane', timeoutSeconds: 300, memory: '256MiB', retryCount: 0, secrets: [YT_API_KEY] }, async () => {
  let results = [], recheck = null;
  try { results = await ytSyncAll(''); } catch (e) { logger.error('[yt] 확인 실패', String((e && e.message) || e)); }
  try { recheck = await ytRecheck(); } catch (e) { logger.warn('[yt] 다시 확인 실패', String((e && e.message) || e)); }
  logger.info('[yt] run', JSON.stringify({ results, recheck }));
});
// 관리자: 채널 목록 · 추가 · 설정 · 빼기 · 지금 확인
exports.ytAdmin = onCall({ timeoutSeconds: 120, memory: '256MiB', secrets: [YT_API_KEY] }, async (req) => {
  const t = req.auth && req.auth.token;
  if (!t || t.admin !== true) throw new HttpsError('permission-denied', '관리자만 쓸 수 있습니다.');
  const data = req.data || {}, action = data.action;
  const list = async () => { const out = []; (await ytCol().limit(YT_MAX_CHANNELS + 10).get()).forEach(s => out.push(ytChannelView(s.id, s.data() || {}))); out.sort((a, b) => a.title.localeCompare(b.title)); return out; };
  try {
    if (action === 'list') return { channels: await list(), max: YT_MAX_CHANNELS, first: YT_FIRST, shortSec: YT_SHORT_SEC };
    if (action === 'add') {
      const who = YT.parseChannelInput(data.q);
      if (!who) throw new HttpsError('invalid-argument', '채널 주소를 읽지 못했습니다. https://www.youtube.com/@이름 · @이름 · https://www.youtube.com/channel/UC… 가운데 하나로 넣어 주십시오.');
      if ((await ytCol().limit(YT_MAX_CHANNELS + 1).get()).size >= YT_MAX_CHANNELS) throw new HttpsError('failed-precondition', '채널은 ' + YT_MAX_CHANNELS + '개까지 넣을 수 있습니다.');
      const ch = YT.pickChannel(await ytGet('channels', Object.assign({ part: 'snippet,contentDetails', maxResults: '1' }, who.id ? { id: who.id } : { forHandle: who.handle })));
      if (!ch) throw new HttpsError('not-found', '그 채널을 찾지 못했습니다. 주소를 다시 확인해 주십시오.');
      const ref = ytCol().doc(ch.id);
      if ((await ref.get()).exists) throw new HttpsError('already-exists', '이미 목록에 있는 채널입니다: ' + ch.title);
      const doc = { channelId: ch.id, title: ch.title, uploads: ch.uploads, kind: data.kind === 'all' ? 'all' : 'shorts', auto: data.auto !== false, enabled: true, seen: [], imported: 0, lastAdded: 0, lastError: '', addedAt: TS.now(), updatedAt: TS.now() };
      await ref.set(doc);
      let first = null;
      try { first = await ytSyncChannel(ch.id, doc); }
      catch (e) { first = { id: ch.id, error: String((e && e.message) || e).slice(0, 300) }; await ref.set({ lastError: first.error }, { merge: true }); }
      return { added: ytChannelView(ch.id, (await ref.get()).data() || doc), first, channels: await list() };
    }
    const id = String(data.id || '');
    if (action === 'run' && !id) return { results: await ytSyncAll(''), channels: await list() };
    if (!YT.UC_RE.test(id)) throw new HttpsError('invalid-argument', '채널을 골라 주십시오.');
    const ref = ytCol().doc(id), snap = await ref.get();
    if (!snap.exists) throw new HttpsError('not-found', '목록에 없는 채널입니다.');
    if (action === 'run') return { results: await ytSyncAll(id), channels: await list() };
    if (action === 'set') {
      const upd = { updatedAt: TS.now() };
      if (typeof data.enabled === 'boolean') upd.enabled = data.enabled;
      if (typeof data.auto === 'boolean') upd.auto = data.auto;
      if (data.kind === 'all' || data.kind === 'shorts') upd.kind = data.kind;
      if (Object.keys(upd).length === 1) throw new HttpsError('invalid-argument', '바꿀 값이 없습니다.');
      await ref.set(upd, { merge: true });
      return { channels: await list() };
    }
    if (action === 'remove') { await ref.delete(); return { removed: id, note: '이미 가져온 영상은 그대로 둡니다(영상 승인 칸의 [내리기]로 하나씩 내립니다).', channels: await list() }; }
    throw new HttpsError('invalid-argument', 'action 은 list · add · set · remove · run 중 하나입니다.');
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    logger.error('[yt] ytAdmin 실패', action || '', String((e && e.message) || e));
    throw new HttpsError('internal', '유튜브 가져오기 오류(' + (action || '?') + '): ' + String((e && e.message) || e).slice(0, 300));
  }
});

// ════════════════════════════════════════════════════════════════════
//  12-16a · 앱 푸시(안드로이드 앱 — FCM). 사용자 12-15 "푸시 알림까지 … 허용 누르거나 해야하는 거 제외한 작업들로".
//  · push_tokens/{토큰 sha256 앞 40자} = { uid, token, platform, ver, sdk, createdAt, updatedAt } — 규칙에 match 가 없어 화면은 읽고 쓸 수 없다.
//    적고 지우는 것은 pushToken(callable)만: 'set'(로그인 필요 — 마지막으로 로그인한 회원이 그 기기의 주인), 'clear'(토큰을 가진 쪽 — 로그아웃).
//    한 회원 기기 10대(MAX_DEVICES)까지. 보내다가 '없는 토큰'이 나오면 지운다.
//  · pushOnChat: 채팅 새 메시지 → 받는 사람의 기기에(대화마다 알림 하나 — tag). 메일(functions/index.js onChatMessageCreated)과 따로 돈다.
//    받는 쪽이 그 대화를 막았거나(blockedBy) 정지 · 탈퇴 신청 · 탈퇴한 계정이면 보내지 않는다.
//  · pushOnMail: 조건 알림 메일이 큐(mail_queue)에 들어올 때(방 · 일자리 — 바로/5건/하루 한 번 설정 그대로) 같은 내용을 기기에도.
//    채팅 메일은 여기서 보내지 않는다(pushOnChat). 메일 큐는 default 코드베이스가 쓰고, 이 함수는 읽기만 한다.
//  · 알림 글자는 메일과 같다(push-core.js). 로그에는 uid · 내용 · 토큰을 남기지 않는다(건수만).
//  · 앱에 google-services.json 이 없으면 기기가 토큰을 받지 못해 push_tokens 가 비어 있다 — 그동안 이 함수들은 읽기 한 번으로 끝난다.
// ════════════════════════════════════════════════════════════════════
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const PUSH = require('./push-core');
const pushCol = () => db().collection('push_tokens');
const msOf = v => (v && typeof v.toMillis === 'function' ? v.toMillis() : 0);
async function pushTokensOf(uid) {
  const q = await pushCol().where('uid', '==', uid).limit(PUSH.MAX_DEVICES * 3).get();
  return q.docs.map(s => ({ id: s.id, token: (s.data() || {}).token, at: msOf((s.data() || {}).updatedAt) }))
    .filter(x => PUSH.tokenOk(x.token)).sort((a, b) => b.at - a.at).slice(0, PUSH.MAX_DEVICES);
}
async function pushAccountOk(uid) {
  if (!uid || typeof uid !== 'string') return false;
  const s = await db().collection('users').doc(uid).get().catch(() => null);
  const u = (s && s.exists && s.data()) || {};
  return !(u.status === 'suspended' || u.deletionStatus === 'scheduled' || u.deletionStatus === 'closed');
}
async function pushSend(uid, m) {
  const list = await pushTokensOf(uid);
  if (!list.length) return { sent: 0, failed: 0, removed: 0 };
  const res = await admin.messaging().sendEachForMulticast(PUSH.fcmMessage(list.map(x => x.token), m));
  let removed = 0;
  const rs = (res && res.responses) || [];
  for (let i = 0; i < rs.length; i++) {
    if (rs[i] && !rs[i].success && PUSH.isDeadToken(rs[i].error && rs[i].error.code)) {
      await pushCol().doc(list[i].id).delete().catch(() => {});
      removed++;
    }
  }
  return { sent: (res && res.successCount) || 0, failed: (res && res.failureCount) || 0, removed };
}
exports.pushToken = onCall({ timeoutSeconds: 20, memory: '256MiB', maxInstances: 5 }, async (req) => {
  const d = req.data || {};
  const token = typeof d.token === 'string' ? d.token : '';
  if (!PUSH.tokenOk(token)) throw new HttpsError('invalid-argument', '기기 토큰이 올바르지 않습니다.');
  const ref = pushCol().doc(PUSH.tokenId(token));
  if (d.op === 'clear') { await ref.delete(); return { ok: true }; }
  if (d.op !== 'set') throw new HttpsError('invalid-argument', "op 은 'set' · 'clear' 가운데 하나입니다.");
  const uid = req.auth && req.auth.uid;
  if (!uid) throw new HttpsError('unauthenticated', '로그인이 필요합니다.');
  const cur = await ref.get();
  const doc = { uid, token, platform: 'android', ver: String(d.ver || '').slice(0, 20), sdk: Math.max(0, Math.min(99, Number(d.sdk) || 0)), updatedAt: TS.now() };
  if (!cur.exists) doc.createdAt = TS.now();
  await ref.set(doc, { merge: true });
  const all = await pushCol().where('uid', '==', uid).limit(PUSH.MAX_DEVICES * 3).get();
  if (all.size > PUSH.MAX_DEVICES) {
    const rows = all.docs.map(s => [s.id, msOf((s.data() || {}).updatedAt)]).sort((a, b) => b[1] - a[1]);
    for (const [id] of rows.slice(PUSH.MAX_DEVICES)) await pushCol().doc(id).delete().catch(() => {});
  }
  return { ok: true };
});
exports.pushOnChat = onDocumentCreated({ document: 'chats/{chatId}/messages/{msgId}', timeoutSeconds: 30, memory: '256MiB', maxInstances: 3, retry: false }, async (event) => {
  const m = event.data && event.data.data();
  if (!m || typeof m.senderUid !== 'string' || !m.senderUid) return;
  const chatId = event.params.chatId;
  const cs = await db().collection('chats').doc(chatId).get().catch(() => null);
  if (!cs || !cs.exists) return;
  const c = cs.data() || {};
  const parts = Array.isArray(c.participants) ? c.participants : [];
  if (!parts.includes(m.senderUid)) return;
  const to = parts.find(u => u !== m.senderUid);
  if (!to) return;
  if (Array.isArray(c.blockedBy) && c.blockedBy.length) return;   // 막힌 대화(어느 쪽이든)에는 보내지 않는다
  if (!(await pushAccountOk(to))) return;
  const nick = m.senderUid === c.ownerUid ? (c.ownerNick || '상대방') : (c.inquirerNick || '상대방');
  const msg = PUSH.chatMessage({ chatId, nick, text: m.text, hasImage: Array.isArray(m.imageUrls) && m.imageUrls.length > 0 });
  try {
    const r = await pushSend(to, msg);
    if (r.sent || r.failed) logger.info('[push] chat', JSON.stringify(r));
  } catch (e) { logger.warn('[push] chat 실패', String((e && e.code) || (e && e.message) || e).slice(0, 200)); }
});
exports.pushOnMail = onDocumentCreated({ document: 'mail_queue/{id}', timeoutSeconds: 30, memory: '256MiB', maxInstances: 3, retry: false }, async (event) => {
  const d = event.data && event.data.data();
  const msg = PUSH.mailMessage(d);
  if (!msg || !d || typeof d.uid !== 'string' || !d.uid) return;
  if (!(await pushAccountOk(d.uid))) return;
  try {
    const r = await pushSend(d.uid, msg);
    if (r.sent || r.failed) logger.info('[push] ' + d.kind, JSON.stringify(r));
  } catch (e) { logger.warn('[push] mail 실패', String((e && e.code) || (e && e.message) || e).slice(0, 200)); }
});

// ═══════════════════════════════════════════════════════════════════
//  12-18a: 히어로 배너를 본 수 · 누른 수 (사용자 12-15 "배너를 몇 명이 보고 눌렀는지 세는 기능 만들어줘")
//   - 화면(koaus-hero-stats.js)이 heroHit 를 부른다. 로그인이 없어도 된다(방문자도 센다) — 그래서 숫자는 대략의 값이다(막으려 들면 부풀릴 수 있다).
//   - 한 번 부를 때 배너 5개까지, 배너마다 본 것 1 · 누른 것 1 까지만 더한다. 없는 배너 id 는 버린다(hero_banners 에 있는 것만 — 10분 기억).
//   - hero_stats/{배너 id}: 전체 { v, c } · hero_stats/{배너 id}_{YYYYMMDD}: 그 날(브리즈번 날짜) { v, c }.
//   - 누가 봤는지는 적지 않는다(숫자만). "본 수"는 화면이 기기마다 하루 한 번만 보내므로 '하루에 본 기기 수'에 가깝다.
//   - 읽기: 규칙(firestore.rules)에 hero_stats 의 match 가 없어 화면에서는 읽을 수 없다. 광고 관리 화면은 extAdmin 의 heroStats(관리자만)로 읽는다.
// ═══════════════════════════════════════════════════════════════════
const heroMem = new Map();   // 배너 id → { ok, at }
async function heroKnown(id) {
  const m = heroMem.get(id); if (m && Date.now() - m.at < 600000) return m.ok;
  let ok = false; try { ok = (await db().collection('hero_banners').doc(id).get()).exists; } catch (_) { return false; }
  heroMem.set(id, { ok, at: Date.now() }); if (heroMem.size > 500) heroMem.clear();
  return ok;
}
const heroDay = ms => { const d = new Date(ms + 36000000); return String(d.getUTCFullYear()) + String(d.getUTCMonth() + 1).padStart(2, '0') + String(d.getUTCDate()).padStart(2, '0'); };   // 브리즈번(UTC+10) 날짜
exports.heroHit = onCall({ timeoutSeconds: 20, memory: '256MiB', maxInstances: 5 }, async (req) => {
  const raw = req.data && Array.isArray(req.data.hits) ? req.data.hits.slice(0, 20) : [];
  const agg = new Map();
  for (const h of raw) {
    const id = String((h && h.id) || ''), t = h && h.t;
    if (!/^[A-Za-z0-9_-]{6,40}$/.test(id) || (t !== 'v' && t !== 'c')) continue;
    if (!agg.has(id)) { if (agg.size >= 5) continue; agg.set(id, { v: 0, c: 0 }); }
    agg.get(id)[t] = 1;
  }
  let n = 0; const day = heroDay(Date.now());
  for (const [id, a] of agg) {
    if (!(await heroKnown(id))) continue;
    const inc = { banner: id, updatedAt: TS.now() };
    if (a.v) inc.v = FV.increment(1);
    if (a.c) inc.c = FV.increment(1);
    try {
      await db().collection('hero_stats').doc(id).set(inc, { merge: true });
      await db().collection('hero_stats').doc(id + '_' + day).set(Object.assign({ day }, inc), { merge: true });
      n++;
    } catch (e) { logger.warn('[hero] 적기 실패', id, e.message || e); }
  }
  return { ok: true, n };
});
// 관리자: 배너마다 전체 · 오늘 · 최근 7일(브리즈번 날짜)의 본 수 · 누른 수. 한 번에 30개까지
async function heroStats(idsRaw) {
  const ids = Array.from(new Set((Array.isArray(idsRaw) ? idsRaw : []).map(x => String(x || '')).filter(x => /^[A-Za-z0-9_-]{6,40}$/.test(x)))).slice(0, 30);
  const col = db().collection('hero_stats'), stats = {}, now = Date.now();
  const days = []; for (let i = 0; i < 7; i++) days.push(heroDay(now - i * 86400000));
  const n = (sn, k) => { const d = sn.exists ? (sn.data() || {}) : {}; return typeof d[k] === 'number' ? d[k] : 0; };
  for (const id of ids) {
    const sn = await db().getAll(col.doc(id), ...days.map(d => col.doc(id + '_' + d)));
    const week = { v: 0, c: 0 }; for (let i = 1; i < sn.length; i++) { week.v += n(sn[i], 'v'); week.c += n(sn[i], 'c'); }
    stats[id] = { v: n(sn[0], 'v'), c: n(sn[0], 'c'), today: { v: n(sn[1], 'v'), c: n(sn[1], 'c') }, week };
  }
  return { stats };
}

module.exports._internal = { priceOf, genderOf, dayMs, minuteMs, todayStartMs, localPhone, cleanExtId, geoMem, heroMem, heroDay };   // 12-15c: geoMem — 시험이 기억해 둔 좌표를 비울 때
