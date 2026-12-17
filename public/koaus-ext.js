// ═══════════════════════════════════════════════════════════════════
//  KoAus · 외부 한인 사이트 글(ext_posts) 화면 연결 (11-05)
//  - accom/rent/jobs 목록에 외부 글을 시간순으로 섞어 보여 준다. 카드는 KoAus 카드와 같은 규격 + 구석에 작은 출처 표시(*sunbrisbane).
//  - 사이트 모드(ext_sources.mode):
//      'full' — 카드를 누르면 KoAus 안 상세창(본문·올린 시각·동네·가격·전화(로그인 회원만)·문자 보내기·원문 보기). 선브리즈번.
//      'link' — 카드를 누르면 out.html 을 거쳐 원문으로(뒤로가기 한 번에 KoAus 목록).
//      'contact'(12-17d, 퀸비전) — 본문은 없다. 전화가 있는 글(hasPhone)은 글 창([문자 보내기] [전화] [원문 보기], 전화번호는 로그인 회원만), 없는 글은 link 처럼 원문으로.
//  - 데이터: ext_posts(서버 함수가 쓴 것, visible 만 읽힘) 최신 200건 + ext_sources(스위치·모드) + stats/public(숫자판) + ext_private(전화, 로그인 회원만).
//  - 꺼진 사이트(enabled:false)는 여기서 즉시 뺀다(서버는 다음 수집 때 숨김).
//  - 페이지 쪽 연결: window.koausExt.last[board] 와 'koaus:ext-posts' 이벤트(detail {board, posts}). 카드 빌더는 p.ext 면 koausExt.cardHtml(p), 클릭은 koausExt.open(id).
//  - 문자 보내기 본문은 koaus-contact-actions.js 와 같은 꼴: "[KoAus] 동네 \n 이 글 링크 \n\n 내 소개글" — 받는 쪽이 KoAus 를 자연스럽게 알게 된다(사용자 결정 11-05).
//  - 딥링크: accom.html?id=ext_<문서id> 로 들어오면 그 글의 상세창을 연다.
//  - 12-11a: 필터 연결 — 글자에서 읽은 값(p.fx: 방 형태 · 기간 · 집 종류 · 근무 형태 · 시급 · 세컨/써드)을 세 화면의 필터가 가져온 글에 한해 본다(아래 derive).
// ═══════════════════════════════════════════════════════════════════
import './koaus-appcheck-init.js';
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js';
import { getFirestore, collection, query, where, orderBy, limit, getDocs, doc, getDoc } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js';

(function () {
  'use strict';
  if (window.koausExt) return;
  const firebaseConfig = {
    apiKey: 'AIzaSyCamqnt0bNUD9uz1N5BbCuQjSkWLSpPqlU',
    authDomain: 'koaus-f564c.firebaseapp.com',
    projectId: 'koaus-f564c',
    storageBucket: 'koaus-f564c.firebasestorage.app',
    messagingSenderId: '663988594088',
    appId: '1:663988594088:web:ef30c2fd557407b00b299d',
    measurementId: 'G-DERZ9MTKPL',
  };
  let db = null;
  try { db = getFirestore(getApps().length ? getApp() : initializeApp(firebaseConfig)); } catch (e) { try { console.warn('[koaus-ext] init 실패', e); } catch (_) {} }

  const LIMIT = 200;                           // rules: list 는 200건 이하만
  const SHOW_SOURCE_BAR = false;               // 출처별 건수 칩 — 사용자 결정(11-05): KoAus 글이 많아지면 켠다. '총 N건'만 둔다
  const BOARD = (function () { const b = document.body && document.body.dataset && document.body.dataset.koausBoard; if (b) return b; const f = (location.pathname.split('/').pop() || '').toLowerCase(); if (f.includes('accom')) return 'accom'; if (f.includes('rent')) return 'rent'; if (f.includes('jobs')) return 'jobs'; return ''; })();
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root) => (root || document).querySelector(sel);

  const api = { board: BOARD, last: {}, raw: {}, ads: {}, adsRaw: {}, byId: Object.create(null), sources: {}, stats: null, ready: null };   // 12-15c: ads — 광고 형식 사이트의 글(지도 핀 전용)   // 11-15: byId 는 프로토타입 없는 객체(id 'constructor' 같은 값으로 속이지 못하게)
  const normMode = m => (m === 'full' ? 'full' : m === 'contact' ? 'contact' : 'link');   // 12-17d: 'contact' = 본문 없이 문자 · 전화만
  const modeOf = src => normMode((api.sources[src] || {}).mode);

  // ── 12-17(사용자 "우리 기기에 저장된 거랑 다 같이 동시에 바로 보여졌으면 좋겠어 딜레이 없이") ─────────────
  //   전에는 가져온 글이 서버를 세 번 차례로 읽은 뒤에야(ext_sources → stats → ext_posts) 나왔다 — 우리 글보다 2초쯤 늦었다.
  //   ① 화면이 기기에 저장해 둔 목록(koaus-<board>-posts — 우리 글과 가져온 글이 함께 들어 있다)에서 가져온 글을 꺼내 처음 값으로 쓴다.
  //      화면은 그 저장본으로 첫 그림을 그리므로, 우리 글과 가져온 글이 같이 나온다. 새로 받은 목록이 오면 통째로 바꾼다(emit).
  //   ② 사이트 설정(켜짐 · 방식)도 지난번 값을 먼저 쓴다 — 없으면 저장본의 글을 눌렀을 때 글 창 대신 원문으로 가 버린다.
  //   저장본을 믿는 범위: 우리 글 문서(_fsDocId 가 있다)는 받지 않는다 · id 는 'ext_' + docId 여야 한다 · 원문 주소(outUrl)는 여기서 다시 만든다.
  //   내린 글: 그 기기의 저장본에는 새 목록이 올 때까지(보통 1~2초) 남는다 — 전화번호는 저장본에 없다(ext_private 는 누를 때 읽는다).
  const STORE_OF = { accom: 'koaus-accom-posts', rent: 'koaus-rent-posts', jobs: 'koaus-jobs-posts' };
  const SRC_KEY = 'koaus-ext-sources-v1';
  function seedSaved(board) {
    try {
      const raw = JSON.parse(localStorage.getItem(SRC_KEY) || 'null');
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) { const out = {}; Object.keys(raw).slice(0, 20).forEach(k => { const v = raw[k] || {}; out[k] = { id: k, enabled: v.enabled !== false, mode: normMode(v.mode) }; }); api.sources = out; }
    } catch (_) {}
    try {
      const key = STORE_OF[board]; if (!key) return;
      const cur = JSON.parse(localStorage.getItem(key) || '[]');
      const list = (Array.isArray(cur) ? cur : [])
        .filter(p => p && p.ext === true && !p._fsDocId && !p.adOnly && typeof p.docId === 'string' && p.docId && p.id === 'ext_' + p.docId)
        .slice(0, LIMIT)
        .map(p => Object.assign({}, p, { outUrl: 'out.html?id=' + encodeURIComponent(p.docId) }));
      if (!list.length) return;
      list.forEach(p => { api.byId[p.id] = p; });
      api.raw[board] = list; api.last[board] = filterOn(list); api.seeded = board;
    } catch (_) {}
  }


  // ── 12-11a: 가져온 글을 필터에 연결 ─────────────────────────────────────────────
  //   가져온 글에는 KoAus 글의 고르는 칸(방 형태 · 숙박 기간 · 근무 형태 · 급여 · 세컨/써드)이 없다. 전에는 그 필터를 고르면 가져온 글이 통째로 빠졌다.
  //   글자(종류 칸 · 제목 · 본문)에서 읽어 p.fx 에 담고, 세 화면의 필터가 가져온 글에 한해 p.fx 를 본다. 화면에 그리는 값은 바꾸지 않는다(필터 전용).
  //   · 집: 종류 칸 + 제목에서 먼저 읽고, 거기서 못 읽은 항목만 본문에서 읽는다(본문에는 집 안의 다른 방 이야기가 섞인다).
  //   · 일: 분류 + 제목 + 본문 전체에서 읽는다(제목이 짧다).
  //   · 못 읽은 글은 그 필터를 골랐을 때 전처럼 빠진다(틀리게 넣는 것보다 빠지는 쪽).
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
  api.derive = derive;

  function mapDoc(d) {
    const x = d.data() || {};
    const ms = x.postedAt && x.postedAt.toMillis ? x.postedAt.toMillis() : 0;
    // 11-28e: 날짜 · 시각은 '원래 사이트에 적힌 그대로'(브리즈번 시각, UTC+10 — 서버가 그 시간대로 읽어 postedAt 에 적는다: functions-ext dayMs · minuteMs).
    //   전에는 보는 기기의 시간대로 바꿔 적었다 — 날짜만 아는 글(postedAt = 브리즈번 0시)은 퍼스 · 한국처럼 더 늦은 시간대에서 하루 앞 날짜가 됐다.
    //   이제 날짜가 카드마다 보이므로 어디서 보든 같은 날짜가 나오게 한다. 다른 시간대의 사이트를 더하면 서버의 시간대와 이 줄을 같이 고친다.
    const dt = ms ? new Date(ms + 36000000) : null; const p2 = n => String(n).padStart(2, '0');
    const where = x.suburbEn || x.suburb || x.zone || x.region || '';
    const st = String(x.state || '').toLowerCase();
    const p = {
      id: 'ext_' + d.id, docId: d.id, ext: true, source: x.source, sourceName: x.sourceName || x.source, extUrl: x.url || '', outUrl: 'out.html?id=' + encodeURIComponent(d.id),
      title: x.title || '', price: typeof x.price === 'number' ? x.price : null, kind: x.kind || '', gender: x.gender || '', moveIn: x.moveIn || '', category: x.category || '',
      suburb: x.suburb || '', suburbEn: x.suburbEn || '', zone: x.zone || '', region: x.region || '',
      address: where ? (where + ' ' + st.toUpperCase()) : '', state: st,
      lat: typeof x.lat === 'number' ? x.lat : undefined, lng: typeof x.lng === 'number' ? x.lng : undefined,
      body: typeof x.body === 'string' ? x.body : '', hasDetail: !!x.hasDetail, hasPhone: !!x.hasPhone, imageCount: Number(x.imageCount) || 0,
      mode: 'offer', types: [], roomTypes: [], imageUrls: [], status: 'approved', isHidden: false, postType: 'hiring', locationPrivate: true,   // 핀은 동네 중심(비공개 주소와 같은 취급)
      date: dt ? `${p2(dt.getUTCMonth() + 1)}/${p2(dt.getUTCDate())}` : '', time: dt && x.hasDetail ? `${p2(dt.getUTCHours())}:${p2(dt.getUTCMinutes())}` : '',
      postedMs: ms,
      fx: (x.fx && Array.isArray(x.fx.rooms) && Array.isArray(x.fx.emp)) ? x.fx : derive(x),   // 12-11a: 필터 전용(위 derive) · 12-12b: 본문을 내보내지 않는 사이트는 서버가 읽어 둔 fx 를 쓴다
      // 상세를 받은 글은 실제 올린 시각, 아니면 그 날 안에서 글 번호 순(KoAus 글보다 아래)
      _ts: x.hasDetail ? ms : ms + ((Number(x.extNum) || 0) % 43200000),
    };
    api.byId[p.id] = p;
    return p;
  }
  const filterOn = list => list.filter(p => { const s = api.sources[p.source]; return !s || s.enabled !== false; });

  async function loadSources() {
    if (!db) return {};
    try {
      const snap = await getDocs(query(collection(db, 'ext_sources'), limit(20)));
      const out = {}; snap.forEach(d => { out[d.id] = Object.assign({ id: d.id }, d.data() || {}); });
      api.sources = out;
      try { const keep = {}; Object.keys(out).forEach(k => { keep[k] = { enabled: out[k].enabled !== false, mode: normMode(out[k].mode) }; }); localStorage.setItem(SRC_KEY, JSON.stringify(keep)); } catch (_) {}   // 12-17
    } catch (e) { console.warn('[koaus-ext] sources 실패', e); }
    return api.sources;
  }
  async function loadStats() {
    if (!db) return null;
    try { const s = await getDoc(doc(db, 'stats', 'public')); api.stats = s.exists() ? s.data() : null; }
    catch (e) { console.warn('[koaus-ext] stats 실패', e); }
    try { window.dispatchEvent(new CustomEvent('koaus:ext-stats', { detail: { stats: api.stats } })); } catch (_) {}
    return api.stats;
  }
  async function load(board, wait) {
    board = board || BOARD;
    if (!db || !board) return [];
    let posts = null;
    try {
      const snap = await getDocs(query(collection(db, 'ext_posts'), where('board', '==', board), where('visible', '==', true), orderBy('postedAt', 'desc'), limit(LIMIT)));
      posts = snap.docs.map(mapDoc);
    } catch (e) { console.warn('[koaus-ext] posts 실패', e); }
    if (wait) { try { await wait; } catch (_) {} }   // 12-17: 사이트 설정(꺼 둔 사이트)을 알고 나서 내보낸다 — 읽기는 동시에 시작했다
    if (posts) api.raw[board] = posts;               // 12-17: 못 읽었으면(통신 끊김) 저장본을 그대로 둔다 — 우리 글과 같은 취급
    else if (!api.raw[board]) api.raw[board] = [];
    emit(board);
    return api.last[board];
  }
  function emit(board) {
    api.last[board] = filterOn(api.raw[board] || []);
    try { window.dispatchEvent(new CustomEvent('koaus:ext-posts', { detail: { board, posts: api.last[board] } })); } catch (_) {}
    if (SHOW_SOURCE_BAR) renderBar(board);
  }
  // 12-15c: 광고 형식 사이트(호주나라 · 호주바다)의 글 — 목록에는 넣지 않고 지도 핀으로만 쓴다(사용자 결정 12-12: 지도에는 띄워도 된다, 누르면 그쪽 사이트).
  //   ext_ads 에서 좌표가 있는 글(hasGeo)만 최신 200건. 지도를 처음 열 때 한 번만 읽는다(세 화면의 updateMapMarkers 가 loadAds 를 부른다) — 목록만 보는 사람은 읽지 않는다.
  //   결과는 api.ads[board] + 'koaus:ext-ads' 이벤트. 글마다 adOnly:true — 누르면 open() 이 KoAus 상세창을 열지 않고 out.html 을 거쳐 원문으로 보낸다(사이트의 방식 설정과 상관없이).
  //   주소는 그 사이트의 것만 받는다(AD_HOME). 꺼 둔 사이트의 글은 filterOn 이 뺀다.
  const AD_HOME = { hojunara: 'https://hojunara.com/', hojubada: 'https://hojubada.com/' };
  // 12-17: 지도 핀 전용 글도 지난번에 받은 것을 먼저 쓴다(지도 보기에서 새로고침하면 핀이 한참 뒤에 나왔다 — 읽기 네 번이 차례로 끝난 뒤였다).
  //   기기에 두는 것: 핀 · 지도 아래 카드에 쓰는 값(본문 없음). 7일이 지난 저장본은 쓰지 않는다. 받는 조건은 서버에서 읽을 때와 같다(좌표 · 그 사이트의 주소).
  const ADS_KEY = b => 'koaus-ext-ads-v1:' + b, ADS_KEEP_MS = 7 * 86400000;
  const adOk = p => !!p && typeof p.lat === 'number' && typeof p.lng === 'number' && !!AD_HOME[p.source] && String(p.extUrl).indexOf(AD_HOME[p.source]) === 0;
  function seedAds(board) {
    try {
      if (api.adsRaw[board]) return;
      const raw = JSON.parse(localStorage.getItem(ADS_KEY(board)) || 'null');
      if (!raw || !Array.isArray(raw.posts) || !(Date.now() - Number(raw.at) < ADS_KEEP_MS)) return;
      const list = raw.posts.filter(p => p && p.ext === true && p.adOnly === true && !p._fsDocId && typeof p.docId === 'string' && p.docId && p.id === 'ext_' + p.docId && adOk(p)).slice(0, LIMIT)
        .map(p => Object.assign({}, p, { body: '', hasDetail: false, hasPhone: false, outUrl: 'out.html?id=' + encodeURIComponent(p.docId) }));
      if (!list.length) return;
      list.forEach(p => { api.byId[p.id] = p; });
      api.adsRaw[board] = list; api.ads[board] = filterOn(list);
    } catch (_) {}
  }
  function saveAds(board, posts) { try { localStorage.setItem(ADS_KEY(board), JSON.stringify({ at: Date.now(), posts })); } catch (_) {} }
  const adsAsked = {};
  async function loadAds(board) {
    board = board || BOARD;
    if (!db || !board) return [];
    if (adsAsked[board]) return adsAsked[board];
    seedAds(board);   // 12-17: 저장본을 먼저(이 줄은 기다리지 않고 끝난다 — 부른 쪽이 곧바로 api.ads 를 읽는다)
    adsAsked[board] = (async () => {
      let posts = null;
      try {
        const asked = getDocs(query(collection(db, 'ext_ads'), where('board', '==', board), where('visible', '==', true), where('hasGeo', '==', true), orderBy('postedAt', 'desc'), limit(LIMIT))).then(s => ({ s }), e => ({ e }));   // 12-17: 읽기는 바로 시작하고, 사이트 설정(꺼 둔 사이트)만 기다린다
        try { await (api.srcReady || api.ready); } catch (_) {}
        const got = await asked; if (got.e) throw got.e; const snap = got.s;
        posts = snap.docs.map(d => { const p = mapDoc(d); p.adOnly = true; p.body = ''; p.hasDetail = false; p.hasPhone = false; return p; })
          .filter(p => { const ok = typeof p.lat === 'number' && typeof p.lng === 'number' && !!AD_HOME[p.source] && String(p.extUrl).indexOf(AD_HOME[p.source]) === 0; if (!ok) delete api.byId[p.id]; return ok; });
      } catch (e) { console.warn('[koaus-ext] 지도 핀 글 실패', e); }
      if (posts) { api.adsRaw[board] = posts; saveAds(board, posts); } else if (!api.adsRaw[board]) api.adsRaw[board] = [];   // 12-17: 못 읽었으면 저장본을 그대로 둔다
      api.ads[board] = filterOn(api.adsRaw[board]);
      try { window.dispatchEvent(new CustomEvent('koaus:ext-ads', { detail: { board, posts: api.ads[board] } })); } catch (_) {}
      return api.ads[board];
    })();
    return adsAsked[board];
  }
  // (꺼 둠) 출처 칩 — #boardCount 옆
  function renderBar(board) {
    const anchor = document.getElementById('boardCount'); if (!anchor) return;
    let bar = document.getElementById('extSourceBar');
    if (!bar) { bar = document.createElement('div'); bar.id = 'extSourceBar'; bar.className = 'ext-bar'; anchor.insertAdjacentElement('afterend', bar); injectCss(); }
    const raw = api.raw[board] || []; const bySrc = {}; raw.forEach(p => { bySrc[p.source] = (bySrc[p.source] || 0) + 1; });
    const own = api.stats && api.stats.own && typeof api.stats.own[board] === 'number' ? api.stats.own[board] : null;
    bar.innerHTML = (own != null ? `<span class="ext-chip on">KoAus <b>${own}</b></span>` : '') + Object.keys(bySrc).map(id => `<span class="ext-chip on">${esc((api.sources[id] || {}).name || id)} <b>${bySrc[id]}</b></span>`).join('');
  }

  function injectCss() {
    if (document.getElementById('koausExtCss')) return;
    const st = document.createElement('style'); st.id = 'koausExtCss';
    st.textContent = `
      .ext-bar{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0 10px;font-size:12px}
      .ext-chip{display:inline-flex;gap:4px;padding:3px 9px;border-radius:999px;border:1.5px solid var(--text-primary,#111);background:var(--text-primary,#111);color:var(--bg-base,#fff);font-size:12px;font-weight:700}
      .ext-tag{display:inline-block;font-size:10px;font-weight:700;letter-spacing:.01em;color:var(--text-muted,#777);opacity:.85;white-space:nowrap;line-height:1.2;padding-top:2px}
      .kxt-ovl{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9300;display:none;align-items:flex-end;justify-content:center}
      .kxt-ovl.open{display:flex}
      @media(min-width:720px){.kxt-ovl{align-items:center}}
      .kxt-box{width:100%;max-width:640px;max-height:92vh;overflow:auto;background:var(--bg-base,#fff);color:var(--text-primary,#111);border-radius:20px 20px 0 0;padding:16px 16px 22px;box-shadow:0 -10px 40px rgba(0,0,0,.25)}
      @media(min-width:720px){.kxt-box{border-radius:20px;padding:22px}}
      .kxt-head{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-muted,#666);font-weight:700}
      .kxt-head .kxt-src{font-weight:800;color:var(--text-primary,#111)}
      .kxt-head .kxt-date{font-size:11px;font-weight:600;opacity:.65;white-space:nowrap;font-variant-numeric:tabular-nums}
      .kxt-x{margin-left:auto;border:1.5px solid var(--text-primary,#111);background:transparent;color:var(--text-primary,#111);border-radius:999px;width:32px;height:32px;font-size:16px;font-weight:800;cursor:pointer}
      .kxt-title{font-size:19px;font-weight:900;line-height:1.3;margin:10px 0 8px;letter-spacing:-.01em}
      .kxt-meta{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
      .kxt-meta span{display:inline-block;padding:4px 10px;border-radius:999px;border:1.5px solid var(--text-primary,#111);font-size:12px;font-weight:700}
      .kxt-meta span.price{background:var(--text-primary,#111);color:var(--bg-base,#fff)}
      .kxt-body{white-space:pre-wrap;word-break:break-word;font-size:14px;line-height:1.65;border-top:1px solid rgba(0,0,0,.08);padding-top:12px;margin-bottom:12px;max-height:46vh;overflow:auto}
      .kxt-body.empty{color:var(--text-muted,#666)}
      .kxt-actions{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 6px}
      .kxt-btn{flex:1 1 calc(50% - 8px);display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:12px 14px;border-radius:999px;border:1.5px solid var(--text-primary,#111);background:var(--text-primary,#111);color:var(--bg-base,#fff);font-weight:800;font-size:14px;text-decoration:none;cursor:pointer}
      .kxt-btn.sec{background:transparent;color:var(--text-primary,#111)}
      .kxt-btn.full{flex-basis:100%}
      .kxt-note{font-size:11px;color:var(--text-muted,#666);line-height:1.5;margin-top:8px}
      .kxt-note a{color:inherit;text-decoration:underline}`;
    document.head.appendChild(st);
  }

  // 카드(목록·지도 서랍 공용) — KoAus 카드 규격(.accom-card) 그대로. 액션 버튼 대신 구석에 *출처
  //   11-28a(사용자 지시 "다른 사이트들에서 글 가져오면 사진 없잖아 사진 없는 글은 다 사진 없애고 제목이랑 지금 나온느 것들만"):
  //   그림 칸을 두지 않는다(.no-thumb) — 가져온 글에는 사진이 없다. 전에는 그 자리에 핀 + 동네 이름을 그려 넣었다(동네는 가격 옆 줄에 그대로 있다).
  //   카드 높이를 푸는 규칙(.accom-card.no-thumb{min-height:0})은 세 게시판 화면에 있다. 화면은 이 파일을 koaus-ext.js?v=1128e 로 싣는다 — 카드 모양을 바꾸면 그 v 도 바꾼다.
  //   11-28e(사용자 지시 "날짜가 작게 … 썬브리즈번처럼" · 답 "목록 카드 + 상세"): 카드 구석에 작은 날짜(.accom-card-date — 원래 사이트에 올라온 날 p.date, 월/일).
  //   날짜 모양(.accom-card-date · .has-date)은 세 게시판 화면의 <style> 에 있다(KoAus 글 카드와 같은 규칙).
  function cardHtml(p, opts) {
    // 11-15(보안): 넘겨받은 객체를 믿지 않는다 — ext_posts 에서 읽어 만든 목록(api.byId)에 있는 글만 그린다.
    //   일반 글 문서에 ext/outUrl 을 심어 외부 글인 척하는 것을 막는다(글 주인은 자기 글 문서를 고칠 수 있다).
    p = (p && api.byId[p.id]) || null;
    if (!p) return '';
    opts = opts || {};
    injectCss();
    const st = String(p.state || '').toUpperCase();
    const where = esc(p.suburbEn || p.suburb || p.zone || p.region || '');
    let priceHtml;
    if (opts.board === 'jobs') priceHtml = p.category ? `<span class="accom-card-find">${esc(p.category)}</span>` : '<span class="accom-card-find">원문 참고</span>';
    else priceHtml = p.price ? `<span class="accom-price">$${esc(p.price)}<small>/wk</small></span>` : '<span class="accom-card-find">가격 협의</span>';
    const sub = [where, p.kind, p.moveIn].filter(Boolean).map(esc).join(' · ');
    return `
        <div class="accom-card accom-card-ext no-thumb" data-id="${esc(p.id)}" data-ext="1" data-out="${esc(p.outUrl)}">
          <div class="accom-card-info">
            <div class="accom-card-row1">
              <div class="accom-card-title2">${esc(p.title)}</div>
              <div class="accom-card-actions"><span class="ext-tag" title="${esc(p.sourceName)} 글">*${esc(p.source)}</span></div>
            </div>
            <div class="accom-card-row2${p.date ? ' has-date' : ''}">
              <div class="accom-card-price-wrap">${priceHtml}${st ? `<div class="accom-card-state">${esc(st)}</div>` : ''}</div>
              ${sub ? `<div class="accom-card-sub">${sub}</div>` : ''}
              ${p.date ? `<div class="accom-card-date">${esc(p.date)}</div>` : ''}
            </div>
          </div>
        </div>`;
  }

  // ── 상세창(full 모드) ──
  let ovl = null, cur = null;
  function mount() {
    if (ovl) return;
    injectCss();
    ovl = document.createElement('div'); ovl.className = 'kxt-ovl'; ovl.setAttribute('role', 'dialog'); ovl.setAttribute('aria-modal', 'true');
    ovl.innerHTML = '<div class="kxt-box" id="kxtBox"></div>';
    document.body.appendChild(ovl);
    ovl.addEventListener('click', e => { if (e.target === ovl || e.target.closest('[data-kxt-close]')) close(); const lg = e.target.closest('[data-kxt-login]'); if (lg) { try { window.koausAuth && window.koausAuth.openAuthModal && window.koausAuth.openAuthModal(); } catch (_) {} } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && ovl.classList.contains('open')) close(); });
  }
  function close() { if (!ovl) return; ovl.classList.remove('open'); document.body.style.overflow = ''; cur = null; }
  const ago = ms => { if (!ms) return ''; const h = Math.floor((Date.now() - ms) / 3600000); if (h < 1) return '방금'; if (h < 24) return h + '시간 전'; const d = Math.floor(h / 24); return d === 0 ? '오늘' : d + '일 전'; };
  function myIntro(board) {
    try {
      if (board === 'jobs') return (localStorage.getItem('koaus-my-intro-work') || '').trim();
      return (localStorage.getItem('koaus-my-intro-living') || localStorage.getItem('koaus-my-intro') || '').trim();
    } catch (_) { return ''; }
  }
  function deepLink(p) { try { return location.origin + location.pathname + '?id=' + encodeURIComponent(p.id); } catch (_) { return ''; } }
  // 문자 본문 — koaus-contact-actions.js inquiryBody 와 같은 꼴([KoAus] 동네 / 이 글 링크 / 내 소개글)
  function smsBody(p) {
    const lines = ['[KoAus]' + (p.suburbEn || p.suburb ? ' ' + (p.suburbEn || p.suburb) : '')];
    const link = deepLink(p); if (link) lines.push(link);
    lines.push('');
    const intro = myIntro(BOARD);
    lines.push(intro || '(성함과 문의 내용을 입력해 주세요)');
    return lines.join('\n');
  }
  function render(p) {
    const box = $('#kxtBox', ovl);
    const meta = [];
    if (BOARD === 'jobs') { if (p.category) meta.push(`<span>${esc(p.category)}</span>`); }
    else { meta.push(p.price ? `<span class="price">$${esc(p.price)}/wk</span>` : '<span>가격 협의</span>'); if (p.kind) meta.push(`<span>${esc(p.kind)}</span>`); if (p.gender) meta.push(`<span>${p.gender === 'female' ? '여성' : '남성'}</span>`); if (p.moveIn) meta.push(`<span>${esc(p.moveIn)}</span>`); }
    const where = [p.suburbEn || p.suburb, p.zone && p.zone !== (p.suburbEn || p.suburb) ? p.zone : '', p.region].filter(Boolean);
    if (where.length) meta.push(`<span>${esc(where.join(' · '))}</span>`);
    // 11-28e(사용자 지시 "그 시간보다는 날짜가 작게 나어게 하자"): 전에는 상세를 받은 글이면 "3시간 전" 같은 글자가 나왔다 — 이제는 언제나 날짜(월/일)만, 작게(.kxt-date). ago() 는 남겨 둔다(쓰지 않는다).
    const when = p.postedMs ? p.date : '';
    box.innerHTML = `
      <div class="kxt-head"><span class="kxt-src">*${esc(p.source)}</span><span>${esc(p.sourceName)}</span>${when ? `<span class="kxt-date">${esc(when)}</span>` : ''}<button type="button" class="kxt-x" data-kxt-close aria-label="닫기">×</button></div>
      <h3 class="kxt-title">${esc(p.title)}</h3>
      <div class="kxt-meta">${meta.join('')}</div>
      <div class="kxt-body${p.body ? '' : ' empty'}">${p.body ? esc(p.body) : '본문은 원문에서 볼 수 있습니다.'}</div>
      ${p.imageCount ? `<div class="kxt-note">사진 ${esc(p.imageCount)}장은 원문에 있습니다.</div>` : ''}
      <div class="kxt-actions" id="kxtActions"></div>
      <div class="kxt-note">다른 한인 사이트(${esc(p.sourceName)})에 올라온 글을 KoAus 가 모아 보여 드립니다. 문자·전화는 글쓴이에게 직접 갑니다. 이 글에 문제가 있으면 <a href="contact.html">문의하기</a>로 알려 주십시오.</div>`;
    renderActions(p);
  }
  async function renderActions(p) {
    const box = $('#kxtActions', ovl); if (!box) return;
    const orig = `<a class="kxt-btn sec" href="out.html?id=${encodeURIComponent(p.docId)}">원문 보기 ›</a>`;
    const user = window.koausAuth && window.koausAuth.user;
    if (!p.hasPhone) { box.innerHTML = orig.replace('kxt-btn sec', 'kxt-btn sec full'); return; }
    if (!user) { box.innerHTML = `<button type="button" class="kxt-btn full" data-kxt-login>로그인하고 연락처 보기</button>${orig}`; return; }
    box.innerHTML = '<span class="kxt-note">연락처 불러오는 중…</span>' + orig;
    let phone = '';
    try { const s = await getDoc(doc(db, 'ext_private', p.docId)); phone = s.exists() ? String((s.data() || {}).phone || '') : ''; }
    catch (e) { console.warn('[koaus-ext] 전화 조회 실패', e); }
    if (cur !== p) return;
    phone = phone.replace(/[^\d+]/g, '');
    if (!phone) { box.innerHTML = orig.replace('kxt-btn sec', 'kxt-btn sec full'); return; }
    const sms = 'sms:' + phone + '?&body=' + encodeURIComponent(smsBody(p));
    box.innerHTML = `<a class="kxt-btn" href="${esc(sms)}">문자 보내기</a><a class="kxt-btn sec" href="${esc('tel:' + phone)}" aria-label="전화 걸기">전화</a>${orig.replace('kxt-btn sec', 'kxt-btn sec full')}`;
  }
  function openModal(p) {
    mount(); cur = p; render(p);
    ovl.classList.add('open'); document.body.style.overflow = 'hidden';
    try { if (window.koausExtTrack) window.koausExtTrack(p); } catch (_) {}
  }
  // 글 하나 열기 — full 모드면 상세창, link 모드면 원문(out.html), contact 모드면 전화가 있는 글만 상세창
  async function open(idOrPost) {
    // 11-15(보안): 객체로 받아도 id 로 우리 목록에서 다시 찾는다. 주소는 p.outUrl 을 쓰지 않고 여기서 만든다(javascript: 주소 차단).
    const id = (idOrPost && typeof idOrPost === 'object') ? String(idOrPost.id || '') : String(idOrPost || '');
    let p = api.byId[id];
    if (!p && id.startsWith('ext_') && db) {
      try { const s = await getDoc(doc(db, 'ext_posts', id.slice(4))); if (s.exists()) p = mapDoc(s); } catch (e) { console.warn('[koaus-ext] 글 조회 실패', e); }
    }
    if (!p) return false;
    if (p.adOnly) { window.location.href = 'out.html?id=' + encodeURIComponent(p.docId) + '&c=ads'; return true; }   // 12-15c: 지도 핀 전용 글은 언제나 원문으로
    const md = modeOf(p.source);   // 12-17d: 'contact' — 전화가 있는 글만 글 창(문자 · 전화 단추), 없으면 원문으로
    if (md === 'full' || (md === 'contact' && p.hasPhone)) openModal(p); else window.location.href = 'out.html?id=' + encodeURIComponent(p.docId);
    return true;
  }
  const go = open;

  // 12-12c: 내 글 옮기기 — 마이페이지 [KoAus 글로 옮기기]로 글쓰기 창에 채운 글(window.__koausExtImport = 가져온 글의 문서 id)을 등록하면,
  //   서버(extMine done)가 인증 번호와 새 글의 주인을 다시 확인한 뒤 가져온 글을 내린다(같은 글이 두 번 보이지 않게).
  //   실패해도 새 글 등록에는 영향이 없다(가져온 글이 남아 있으면 마이페이지에서 [KoAus 에서 내리기]로 내릴 수 있다).
  async function importDone(board, postId) {
    let id = '';
    try { id = String(window.__koausExtImport || ''); window.__koausExtImport = ''; } catch (_) {}
    if (!id || !postId) return false;
    try {
      const mod = await import('https://www.gstatic.com/firebasejs/12.13.0/firebase-functions.js');
      await mod.httpsCallable(mod.getFunctions(getApp(), 'australia-southeast1'), 'extMine', { timeout: 60000 })({ action: 'done', id, postId: String(postId), board: String(board || '') });
    } catch (e) { try { console.warn('[koaus-ext] 옮긴 글 정리 실패', e); } catch (_) {} return false; }
    const key = 'ext_' + id; delete api.byId[key];
    Object.keys(api.raw).forEach(b => { const left = (api.raw[b] || []).filter(x => x.id !== key); if (left.length !== (api.raw[b] || []).length) { api.raw[b] = left; emit(b); } });
    return true;
  }

  Object.assign(api, { load, loadAds, loadSources, loadStats, cardHtml, open, go, close, injectCss, modeOf, importDone });
  window.koausExt = api;
  if (BOARD) seedSaved(BOARD);   // 12-17: 저장본의 가져온 글을 처음 값으로(화면 모듈이 koausExt.last 를 읽기 전에)
  api.ready = (async () => {
    const sp = loadSources(), tp = loadStats();   // 12-17: 차례로 읽지 않고 동시에 시작한다
    api.srcReady = sp;
    if (BOARD) await load(BOARD, sp);
    await sp; await tp;
    // 딥링크 ?id=ext_… — 페이지의 자체 딥링크는 ext 글을 못 찾으므로 여기서 연다
    try { const id = new URLSearchParams(location.search).get('id'); if (id && id.startsWith('ext_')) setTimeout(() => { if (!(ovl && ovl.classList.contains('open'))) open(id); }, 300); } catch (_) {}
  })();
})();
