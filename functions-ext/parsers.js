'use strict';
// ═══════════════════════════════════════════════════════════════════
//  KoAus · 외부 사이트 목록 페이지 파서 — 제목·가격·종류·성별·입주·동네(이름만)·날짜·원문 링크만 뽑는다.
//  - 전화번호·링크는 어느 칸에서든 지운다(noContact). 번지수가 섞인 동네 칸은 통째로 버린다(동네 이름만 저장).
//  - 사진·본문·작성자는 가져오지 않는다.
//  - gnuboardWebzine: 그누보드5 eyoom 테마 '웹진형' 목록(선브리즈번 숙소정보) — .board-webzine .webzine-item
//  - gnuboardTable:   그누보드5 '표형' 목록(선브리즈번 구인구직) — .board-list tbody tr (공지·모바일 중복행 제외)
// ═══════════════════════════════════════════════════════════════════
const cheerio = require('cheerio');

const PHONE_RE = /(?:\+?61|0)[ -]?[2-9](?:[ -]?\d){7,9}|(?:\d[ .\-]?){8,}/g;   // 호주 번호·8자리 이상 숫자열
const LINK_RE = /https?:\/\/\S+|www\.\S+/gi;
const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const noContact = s => clean(s).replace(LINK_RE, '').replace(PHONE_RE, '').replace(/\s{2,}/g, ' ').trim();
const wrId = href => { const m = /wr_id=(\d+)/.exec(String(href || '')); return m ? m[1] : null; };
const parseDate = s => { const m = /(\d{4})[.\-\/](\d{1,2})[.\-\/](\d{1,2})/.exec(String(s || '')); return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : null; };
const stripNo = s => clean(s).replace(/^[\d,]+\.\s*/, '').replace(/^-\s*/, '');   // "13,190. 제목" → "제목"
const digitsOnly = s => { const d = String(s || '').replace(/[^\d+]/g, ''); return d.replace(/\D/g, '').length >= 8 && d.length <= 16 ? d : ''; };
const absUrl = (href, base) => { try { return new URL(String(href || '').replace(/&amp;/g, '&'), base).toString(); } catch (_) { return ''; } };

// 숙소 웹진형: 한 글 = 제목 + "가격 | 종류 | 성별 | 입주" + (전화) + "[존] 동네"
function gnuboardWebzine(html, baseUrl) {
  const $ = cheerio.load(html);
  const out = [];
  $('.board-webzine .webzine-item').each((_, el) => {
    const it = $(el);
    const a = it.find('h4 a[href*="wr_id="]').first();
    const href = absUrl(a.attr('href'), baseUrl);
    const id = wrId(href);
    if (!id) return;
    const title = noContact(stripNo(a.find('strong').text() || a.text()));
    if (!title) return;
    const ex = it.find('.ex-list').map((_, e) => clean($(e).text())).get();
    const row1 = (ex[0] || '').split('|').map(clean);               // [가격, 종류, 성별, 입주]
    const zone = clean(it.find('.cate_box').first().text());
    const last = ex.length >= 2 ? ex[ex.length - 1] : '';
    let suburb = clean(zone ? last.replace(zone, '') : last);
    if (/\d/.test(suburb) || suburb.length > 40) suburb = '';       // 번지·전화가 섞이면 동네 칸은 버린다
    suburb = noContact(suburb);
    const phoneText = ex.length >= 3 ? digitsOnly(ex[1]) : '';   // 둘째 줄 = 연락처(전체 수집 모드에서만 저장, 비공개 문서로)
    out.push({
      extId: id, url: href, title: title.slice(0, 120),
      priceText: row1[0] || '', kind: (row1[1] || '').slice(0, 20), genderText: row1[2] || '',
      moveIn: noContact(row1[3] || '').slice(0, 30), zone: zone.slice(0, 20), suburb, phoneText,
      dateStr: parseDate(it.find('.webzine-date').text()),
    });
  });
  return out;
}

// 구인 표형: 한 행 = [번호] [분류] 제목 | 작성자 | 날짜 | 조회
function gnuboardTable(html, baseUrl) {
  const $ = cheerio.load(html);
  const out = [];
  $('.board-list tbody tr').each((_, el) => {
    const tr = $(el);
    if (tr.hasClass('board-notice') || tr.hasClass('td-mobile')) return;
    const a = tr.find('.td-subject a[href*="wr_id="], a[href*="wr_id="]').first();
    const href = absUrl(a.attr('href'), baseUrl);
    const id = wrId(href);
    if (!id) return;
    const category = clean(tr.find('.cate_box').first().text());
    let title = a.find('.subject').text() || a.find('strong').text();
    if (!title) { title = clean(a.text()); if (category && title.startsWith(category)) title = title.slice(category.length); }
    title = noContact(stripNo(title));
    if (!title) return;
    out.push({ extId: id, url: href, title: title.slice(0, 120), category: category.slice(0, 20), dateStr: parseDate(tr.find('.td-date').first().text() || tr.text()) });
  });
  return out;
}

// 상세 페이지(전체 수집 모드) — 본문 글(줄바꿈 보존)·올린 시각·본문 속 전화번호·사진 수. 사진 자체는 가져오지 않는다.
//   선브리즈번(eyoom): .board-view-con.view-content 본문, .board-view-info 에 "2026.11.04 20:47"
function parseDetail(html) {
  const $ = cheerio.load(html);
  const con = $('.board-view-con, .view-content, #bo_v_con').first();
  if (!con.length) return null;
  con.find('script, style, iframe, noscript').remove();
  const imageCount = con.find('img').length;
  con.find('br').replaceWith('\n');
  con.find('p, div, li, tr, h1, h2, h3, h4').append('\n');
  let text = con.text().replace(/\u00a0/g, ' ').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const phones = Array.from(new Set((text.match(PHONE_RE) || []).map(x => digitsOnly(x)).filter(Boolean)));
  const w = /(\d{4})[.\-](\d{2})[.\-](\d{2})\s+(\d{2}):(\d{2})/.exec($('.board-view-info').first().text() || '');
  const postedAtStr = w ? `${w[1]}-${w[2]}-${w[3]} ${w[4]}:${w[5]}` : null;
  const bodyPublic = text.replace(LINK_RE, '').replace(PHONE_RE, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 3000);   // 공개 본문: 전화·링크 뺀 글
  return { bodyPublic, phones, postedAtStr, imageCount, bodyLen: text.length };
}

// 페이지 종류 자동 판별 — 웹진형이 있으면 웹진, 없으면 표형
function parseList(html, baseUrl) {
  if (/board-webzine/.test(html)) return { type: 'webzine', items: gnuboardWebzine(html, baseUrl) };
  return { type: 'table', items: gnuboardTable(html, baseUrl) };
}

// ═══════════════════════════════════════════════════════════════════
//  12-12b: 호주나라 · 호주바다(Next.js 로 만든 사이트) · 퀸비전(그누보드 · 짧은 주소 /job/123)
//  - 이 세 곳은 본문 · 전화번호를 화면에 내보내지 않는다(index.js 가 ext_vault 에만 둔다). 여기서는 읽기만 한다.
//  - 클래스 이름이 자주 바뀌는 사이트(호주나라 · 호주바다)는 클래스가 아니라 주소 모양 · 글자 모양(상대 시각 · 주 이름)과
//    검색 엔진용 정보(JSON-LD)로 읽는다. 못 읽으면 빈 결과를 돌려준다(틀리게 넣는 것보다 안 넣는 쪽).
// ═══════════════════════════════════════════════════════════════════
const STATE_RE = /^(NSW|VIC|QLD|WA|SA|TAS|ACT|NT)$/;
const REL_UNIT = { 초: 1000, 분: 60000, 시간: 3600000, 일: 86400000, 주: 604800000, 개월: 2592000000, 달: 2592000000, 년: 31536000000 };
// "약 3시간 전" · "12일 전" · "방금 전" · "어제" → 그 시각(ms). 모르는 모양이면 0
function relMs(label, nowMs) {
  const s = clean(label);
  if (/^방금(\s*전)?$/.test(s)) return nowMs;
  if (s === '어제') return nowMs - 86400000;
  const m = /^(?:약\s*)?(\d{1,4})\s*(초|분|시간|일|주|개월|달|년)\s*전$/.exec(s);
  return m ? nowMs - Number(m[1]) * REL_UNIT[m[2]] : 0;
}
const brisDate = ms => new Date(ms + 36000000).toISOString().slice(0, 10);   // index.js 의 dayMs 와 같은 기준(브리즈번, UTC+10)
// 호주 번호만 10자리로 맞춘다(+61 4xx → 04xx). 그 밖의 숫자열은 버린다 — '내 글 찾기'는 인증된 호주 번호로만 맞춘다
function normPhone(s) {
  let d = String(s || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+61')) d = '0' + d.slice(3);
  d = d.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('61')) d = '0' + d.slice(2);
  return /^0[2-9]\d{8}$/.test(d) ? d : '';
}
// 자식이 없는 요소의 글자를 차례대로
function leafTexts($, root) {
  const out = [];
  root.find('*').each((_, el) => { const e = $(el); if (!e.children().length) { const t = clean(e.text()); if (t) out.push({ tag: el.tagName, text: t }); } });
  return out;
}
// 본문 글자(줄바꿈 보존) — 위 parseDetail 과 같은 방식
function blockText($, con) {
  const c = con.clone();
  c.find('script, style, iframe, noscript').remove();
  c.find('br').replaceWith('\n');
  c.find('p, div, li, tr, h1, h2, h3, h4').append('\n');
  return c.text().replace(/ /g, ' ').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
const publicBody = text => String(text || '').replace(LINK_RE, '').replace(PHONE_RE, '').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 3000);
function phonesOf($, root, text) {
  const out = [];
  if (root && root.length) root.find('a[href^="tel:"], a[href^="sms:"]').each((_, el) => out.push(normPhone(String($(el).attr('href')).replace(/^(tel|sms):/i, '').split('?')[0])));
  for (const m of (String(text || '').match(PHONE_RE) || [])) out.push(normPhone(m));
  return Array.from(new Set(out.filter(Boolean))).slice(0, 5);
}
// 검색 엔진용 정보(JSON-LD) — 배열 · @graph 를 펴서 돌려준다. 깨진 것은 건너뛴다
function ldObjects($) {
  const out = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const j = JSON.parse($(el).contents().text());
      for (const o of (Array.isArray(j) ? j : [j])) { if (!o || typeof o !== 'object') continue; if (Array.isArray(o['@graph'])) out.push(...o['@graph'].filter(x => x && typeof x === 'object')); else out.push(o); }
    } catch (_) { /* 건너뜀 */ }
  });
  return out;
}
const idFrom = (href, seg) => { const m = new RegExp('/' + seg + '/([A-Za-z0-9_-]{8,})/?$').exec(String(href || '').split(/[?#]/)[0]); return m ? m[1] : null; };
const NOT_TITLE = /^(HOT|N|NEW|AD|고정|·|\|)$/;

// ── 호주나라 목록(/recruit · /realestate): 글 링크 하나 = 제목 + 미리보기(<p>) + ($230/주) + "약 1시간 전" · NSW ──
//   쪽 넘김이 없다(스크롤로 더 불러오는 방식) — 첫 쪽만 본다. 구인 · 구직, 쉐어 · 렌트 · 매매의 구분은 글 페이지에만 있다.
function hojunaraList(html, baseUrl, seg, nowMs) {
  const $ = cheerio.load(html); const out = []; const seen = new Set();
  $('a[href]').each((_, el) => {
    const a = $(el); const href = absUrl(a.attr('href'), baseUrl); const id = idFrom(href, seg);
    if (!id || seen.has(id)) return;
    const leafs = leafTexts($, a);
    const timeLeaf = leafs.find(l => relMs(l.text, nowMs));
    const titleLeaf = leafs.find(l => l.tag !== 'p' && !NOT_TITLE.test(l.text) && !relMs(l.text, nowMs) && !STATE_RE.test(l.text) && !/^\/\s*(주|월|일)$/.test(l.text) && !/^\d+$/.test(l.text));
    const title = noContact(titleLeaf ? titleLeaf.text : '');
    if (!title || !timeLeaf) return;   // 제목 · 시각이 없는 링크(옆 칸의 인기글 등)는 글 목록이 아니다
    seen.add(id);
    const st = leafs.find(l => STATE_RE.test(l.text));
    const pms = clean(a.text()).match(/\$\s?[\d,]{2,6}\s*\/\s*주/g); const pm = pms ? /([\d,]{2,6})/.exec(pms[pms.length - 1]) : null;
    const ms = relMs(timeLeaf.text, nowMs);
    out.push({ extId: id, url: 'https://hojunara.com/' + seg + '/' + id, title: title.slice(0, 120), dateStr: brisDate(ms), approxMs: ms, priceText: pm ? '$' + pm[1] : '', stateText: st ? st.text : '' });
  });
  return out;
}

// ── 호주나라 글 페이지: 칩(구인 · 구직 · 쉐어 · 렌트 … / NSW) → h1 → ($230/ 주) → 글쓴이 · 시각 → .rich-content 본문 → 전화하기 · 문자하기 ──
function hojunaraDetail(html, seg, nowMs) {
  const $ = cheerio.load(html);
  const h1 = $('h1').first(); const con = $('.rich-content').first();
  if (!h1.length || !con.length) return null;
  const chips = leafTexts($, h1.prev()).map(l => l.text);
  const label = chips.find(t => /^(구인|구직|과외|성인구인19\+|쉐어|렌트|매매)$/.test(t)) || '';
  const stateText = chips.find(t => STATE_RE.test(t)) || '';
  const ld = ldObjects($).find(o => o['@type'] === 'Article') || {};
  const text = blockText($, con);
  let priceText = '';
  h1.nextAll().each((_, el) => { const t = clean($(el).text()); const m = /^\$\s?([\d,]{2,6})\s*\/\s*주$/.exec(t); if (m && !priceText) priceText = '$' + m[1]; });
  let postedAtMs = Date.parse(ld.datePublished || '') || 0;
  if (!postedAtMs) { const tl = leafTexts($, h1.parent()).find(l => relMs(l.text, nowMs)); postedAtMs = tl ? relMs(tl.text, nowMs) : 0; }
  const det = { title: clean(h1.text()).slice(0, 120), label, stateText, priceText, bodyFull: text.slice(0, 5000), bodyPublic: publicBody(text), phones: phonesOf($, h1.parent(), text), postedAtMs, imageCount: con.find('img').length + (Array.isArray(ld.image) ? ld.image.length : 0), bodyLen: text.length };
  if (seg === 'recruit') { if (label !== '구인') det.skip = label || 'no-label'; else det.board = 'jobs'; }
  else if (label === '쉐어') { det.board = 'accom'; det.kind = '쉐어'; }
  else if (label === '렌트') { det.board = 'rent'; det.kind = '렌트'; }
  else det.skip = label || 'no-label';   // 매매 · 모르는 분류는 넣지 않는다
  return det;
}

// ── 호주바다 목록(/jobs · /housing): 글 링크 하나 = h3 제목 + 칩(NEW · 분류) + 글쓴이 + 급여/가격 + "약 3시간 전" ──
//   쪽 넘김은 버튼(자바스크립트)이라 첫 쪽만 본다.
//   12-12b 배포 전 확인에서 알게 된 것: "약 3시간 전" 같은 시각은 브라우저가 그린 뒤에만 생긴다 — 서버가 보내는 페이지의 목록에는 날짜가 없다.
//   그래서 시각이 없으면 noDate 로 표시하고(오늘 날짜로 통과), 올린 시각은 글 페이지(JobPosting.datePosted · <time>)에서 읽는다.
function hojubadaList(html, baseUrl, seg, nowMs) {
  const $ = cheerio.load(html); const out = []; const seen = new Set();
  $('a[href]').each((_, el) => {
    const a = $(el); const href = absUrl(a.attr('href'), baseUrl); const id = idFrom(href, seg);
    if (!id || id === 'new' || seen.has(id) || /\/area\//.test(href)) return;
    const leafs = leafTexts($, a);
    const head = a.find('h1, h2, h3, h4').first();
    const titleLeaf = leafs.find(l => !NOT_TITLE.test(l.text) && !relMs(l.text, nowMs));
    const title = noContact(clean(head.length ? head.text() : (titleLeaf ? titleLeaf.text : '')));
    const timeLeaf = leafs.find(l => relMs(l.text, nowMs));
    if (!title || leafs.length < 3) return;   // 제목만 있는 링크(옆 칸 · 아래쪽 바로가기)는 글 목록이 아니다
    seen.add(id);
    const chips = leafs.filter(l => l.tag === 'div' && !NOT_TITLE.test(l.text)).map(l => l.text);
    const spans = leafs.filter(l => l.tag === 'span' && !relMs(l.text, nowMs) && !NOT_TITLE.test(l.text) && !/^(\d+\s*)?회 조회$/.test(l.text));
    const ms = timeLeaf ? relMs(timeLeaf.text, nowMs) : 0;
    const it = { extId: id, url: 'https://hojubada.com/' + seg + '/' + id, title: title.slice(0, 120), dateStr: brisDate(ms || nowMs), approxMs: ms, stateText: 'VIC' };
    if (!ms) it.noDate = true;
    if (seg === 'housing') {
      const kind = chips.find(t => /^(쉐어|렌트|하숙|매매)$/.test(t)) || '';
      it.kind = kind; it.priceText = spans[1] ? noContact(spans[1].text).slice(0, 40) : '';
      if (kind === '렌트') it.board = 'rent'; else if (kind === '매매' || !kind) it.skip = kind || 'no-label';
    } else {
      it.category = (chips[0] || '').slice(0, 20); it.payText = spans[1] ? noContact(spans[1].text).slice(0, 60) : '';
    }
    out.push(it);
  });
  return out;
}

// ── 12-12d: '전체 글' 목록(호주나라 · 호주바다 /archive/<seg>) ──
//   <ul><li><a href="…/<seg>/<id>"><span>제목</span><time datetime="2026-12-12T10:59:59.410Z">…</time></a></li>…</ul>
//   한 쪽 50건, 맨 아래 <a rel="next" href="…/archive/<seg>?before=<마지막 글의 시각>">이전 글 더 보기 →</a> 를 따라가면 옛 글이 이어진다.
//   구인 · 구직, 쉐어 · 렌트 · 매매의 구분과 가격은 여기에 없다 — 글 페이지에서 읽는다. 시각이 없는 링크(메뉴 · 바로가기)는 글로 치지 않는다.
function archiveList(html, baseUrl, seg, nowMs) {
  const $ = cheerio.load(html); const items = []; const seen = new Set();
  let origin = ''; try { origin = new URL(baseUrl).origin; } catch (_) { return { type: 'archive', items, next: '' }; }
  $('a[href]').each((_, el) => {
    const a = $(el); const href = absUrl(a.attr('href'), baseUrl); const id = idFrom(href, seg);
    if (!id || id === 'new' || seen.has(id) || !href.startsWith(origin + '/' + seg + '/')) return;
    let tm = a.find('time').first(); if (!tm.length) tm = a.closest('li').find('time').first();
    let ms = tm.length ? Date.parse(tm.attr('datetime') || '') : 0;
    const dm = /(\d{4})-(\d{2})-(\d{2})\s*$/.exec(clean(tm.length ? tm.text() : a.text()));
    if (!ms && dm) ms = Date.parse(dm[0].trim() + 'T12:00:00+10:00');   // 날짜만 적힌 모양: 그날 낮 12시(브리즈번)
    if (!ms) return;
    if (ms > nowMs) ms = nowMs;
    const c = a.clone(); c.find('time').remove();
    const title = noContact(clean(c.text()).replace(/\s*\d{4}-\d{2}-\d{2}\s*$/, ''));
    if (!title) return;
    seen.add(id);
    items.push({ extId: id, url: origin + '/' + seg + '/' + id, title: title.slice(0, 120), dateStr: brisDate(ms), approxMs: ms });
  });
  // 다음 쪽: 같은 주소에 ?before= 가 붙은 것만 받는다(다른 곳으로 가는 링크는 따라가지 않는다)
  let next = ''; const self = String(baseUrl).split(/[?#]/)[0];
  $('a[href]').each((_, el) => { if (next) return; const h = absUrl($(el).attr('href'), baseUrl); if (h.startsWith(self + '?before=') && h !== baseUrl) next = h; });
  return { type: 'archive', items, next };
}

// ── 호주바다 글 페이지: 검색 엔진용 정보(JobPosting · RealEstateListing)에 제목 · 본문 · 동네 · 올린 시각이 있다 ──
const EMP_KO = { FULL_TIME: '풀타임', PART_TIME: '파트타임', CONTRACTOR: '계약직', TEMPORARY: '캐주얼', OTHER: '' };
// 글 페이지의 <time>: datetime 속성 → "9분 전" → "2026년 12월 12일"(날짜만 — 오늘이면 지금, 아니면 그날 낮 12시) 차례로 읽는다. 못 읽으면 0
function timeTagMs($, nowMs) {
  let out = 0;
  $('time').each((_, el) => {
    if (out) return;
    const e = $(el); const t = clean(e.text());
    const iso = Date.parse(e.attr('datetime') || '');
    if (iso) { out = iso; return; }
    const r = relMs(t, nowMs); if (r) { out = r; return; }
    const m = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/.exec(t);
    if (m) { const day = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; out = day === brisDate(nowMs) ? nowMs : Date.parse(day + 'T12:00:00+10:00'); }
  });
  return out > nowMs ? nowMs : out;
}
function hojubadaDetail(html, seg, nowMs) {
  const $ = cheerio.load(html);
  const want = seg === 'jobs' ? 'JobPosting' : 'RealEstateListing';
  const ld = ldObjects($).find(o => o['@type'] === want);
  if (!ld) return null;   // 구인 글이 아니거나(구직 등) 정보를 못 읽었다 — 넣지 않는다(index.js 가 몇 번 더 읽어 보고 그만둔다)
  const text = String(ld.description || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const addr = (seg === 'jobs' ? ((ld.jobLocation || {}).address) : ld.address) || {};
  const emp = [].concat(ld.employmentType || []).map(k => EMP_KO[k] || '').filter(Boolean).join(' ');
  const det = { title: clean(ld.title || ld.name || '').slice(0, 120), stateText: 'VIC', suburbEn: clean(addr.addressLocality || '').slice(0, 60),
    bodyFull: (emp ? emp + '\n' : '') + text.slice(0, 5000), bodyPublic: publicBody(text), phones: phonesOf($, null, text), postedAtMs: Date.parse(ld.datePosted || '') || timeTagMs($, nowMs),
    imageCount: Array.isArray(ld.image) ? ld.image.length : (ld.image ? 1 : 0), bodyLen: text.length };
  if (seg === 'jobs') { det.board = 'jobs'; const org = clean((ld.hiringOrganization || {}).name || ''); if (org) det.org = org.slice(0, 60); }
  else {
    // 12-12d: '전체 글' 목록에는 종류 · 가격이 없다 — 글 머리(제목 옆 칩 · 가격 줄)에서 읽는다. 목록에서 이미 정해 준 경우(옛 목록)는 index.js 가 그대로 쓴다
    const art = $('h1').first().closest('article'); const leafs = leafTexts($, art.length ? art : $('body'));
    const kind = (leafs.find(l => /^(쉐어|렌트|하숙|매매)$/.test(l.text)) || {}).text || '';
    if (kind) { det.kind = kind; if (kind === '렌트') det.board = 'rent'; }
    const pr = leafs.find(l => /^(주|월)\s*\$?\s*\d{2,5}/.test(l.text) || /^\$\s*[\d,]{2,9}/.test(l.text));
    if (pr) det.priceText = noContact(pr.text).slice(0, 40);
    det.kindRead = kind || 'no-label';
  }
  return det;
}

// ── 퀸비전 목록(/job · /realestate, ?page=N): #bo_list .post_list ul > li ──
//   공지 · 한줄홍보(bo_busad) · 배너 · 완료(exdone)는 뺀다. 구인구직은 '구인중'만, 부동산은 '세입자구해요'만(방 구하는 글 · 매매는 뺀다).
const QV_REGION = { 골코: '골드코스트', 브번: '브리즈번', 선코: '선샤인코스트' };
function qvisionList(html, baseUrl, seg) {
  const $ = cheerio.load(html); const out = [];
  $('#bo_list .post_list ul > li').each((_, el) => {
    const li = $(el);
    if (/\b(title|bo_notice|bo_busad|mid_banner|exdone)\b/.test(li.attr('class') || '')) return;
    const a = li.find('a[href]').first(); const href = absUrl(a.attr('href'), baseUrl);
    const m = new RegExp('/' + seg + '/(\\d+)/?$').exec(href.split(/[?#]/)[0]); if (!m) return;
    const cats = li.find('.category').map((i, c) => clean($(c).text())).get().filter(Boolean);
    const badges = li.find('.badge').map((i, c) => clean($(c).text())).get();
    const tEl = (seg === 'job' ? li.find('.subject') : li.find('.title')).first().clone();
    tEl.find('.badge, .category, .num_comm, .new_icon, i').remove();
    const title = noContact(clean(tEl.text()).replace(/\s*…$/, '…'));
    const dateStr = parseDate(li.find('.post_time').first().text());
    if (!title || !dateStr) return;
    const reg = clean(li.find('.bl_weak_yellow').first().text());   // "골코" · "골코 Southport" · "골코|브번|선코|기타 …" · "기타 Howlong"
    const code = (/^(골코|브번|선코|기타)(?![|])/.exec(reg) || [])[1] || '';
    const sub = /[|]/.test(reg.split(' ')[0]) ? '' : clean(reg.replace(/^(골코|브번|선코|기타)\s*/, ''));
    const it = { extId: m[1], url: 'https://www.qldvision.com.au/' + seg + '/' + m[1], title: title.slice(0, 120), dateStr, region: QV_REGION[code] || 'QLD', suburb: /\d/.test(sub) ? '' : noContact(sub).slice(0, 40) };
    if (seg === 'job') {
      if (!badges.includes('구인중')) it.skip = badges[0] || 'no-label';
      it.category = (cats[0] || '').slice(0, 20);
      it.payText = noContact(clean(li.find('.bl_outline_red').first().text()).replace(/^급여\s*[:：]\s*/, '')).slice(0, 40);
      if (code === '기타') it.geo = false;   // 퀸즐랜드 밖(예: NSW Howlong)일 수 있다 — 핀을 찍지 않는다
    } else {
      it.kind = cats[0] || ''; it.priceText = clean(li.find('.post_price').first().text()).slice(0, 30);
      if (cats[1] !== '세입자구해요' || !it.kind || it.kind === '매매') it.skip = cats[1] || it.kind || 'no-label';
      else if (/^(렌트|테이크오버)$/.test(it.kind)) it.board = 'rent';
    }
    out.push(it);
  });
  return out;
}

// ── 퀸비전 글 페이지: #bo_v_con 본문 · .option_info_box(주당 · 지역 · 연락처 · 입주 가능일) · "작성일 2026-12-11 22:01" ──
function qvisionDetail(html) {
  const $ = cheerio.load(html);
  const con = $('#bo_v_con').first(); if (!con.length) return null;
  const text = blockText($, con);
  const opt = $('.option_info_box').first(); const optText = opt.length ? blockText($, opt) : '';
  const w = /작성일\s*(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/.exec(clean($('#bo_v').first().text()));
  const full = [optText, text].filter(Boolean).join('\n\n');
  return { bodyFull: full.slice(0, 5000), bodyPublic: publicBody(text), phones: phonesOf($, $('#bo_v_atc').first(), full), postedAtStr: w ? `${w[1]}-${w[2]}-${w[3]} ${w[4]}:${w[5]}` : null, postedAtMs: 0, imageCount: con.find('img').length, bodyLen: text.length };
}

// 사이트별 읽는 장치 — sources.js 의 parser 이름으로 고른다. 이름이 없으면 전과 같이 그누보드(선브리즈번) 자동 판별
function parseListFor(parser, html, baseUrl, seg, nowMs) {
  if (parser === 'archive') return archiveList(html, baseUrl, seg, nowMs);   // 12-12d
  if (parser === 'hojunara') return { type: 'hojunara', items: hojunaraList(html, baseUrl, seg, nowMs) };
  if (parser === 'hojubada') return { type: 'hojubada', items: hojubadaList(html, baseUrl, seg, nowMs) };
  if (parser === 'qvision') return { type: 'qvision', items: qvisionList(html, baseUrl, seg) };
  return parseList(html, baseUrl);
}
function parseDetailFor(parser, html, seg, nowMs) {
  if (parser === 'hojunara') return hojunaraDetail(html, seg, nowMs);
  if (parser === 'hojubada') return hojubadaDetail(html, seg, nowMs);
  if (parser === 'qvision') return qvisionDetail(html);
  return parseDetail(html);
}

module.exports = { gnuboardWebzine, gnuboardTable, parseList, parseDetail, clean, noContact, parseDate, digitsOnly,
  parseListFor, parseDetailFor, hojunaraList, hojunaraDetail, hojubadaList, hojubadaDetail, qvisionList, qvisionDetail, relMs, normPhone, ldObjects, archiveList, publicBody };
