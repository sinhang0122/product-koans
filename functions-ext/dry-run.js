'use strict';
// 배포 전 확인용(맥에서 실행, Firestore 안 씀):  node dry-run.js sunbrisbane home 1
//   → 그 게시판 1쪽을 실제로 받아 파서 결과(제목·가격·종류·동네·날짜·링크·핀 좌표)를 찍는다.
// 12-12b:  node dry-run.js hojunara recruit 1 detail
//   → 목록 1쪽 + 목록의 첫 글 페이지 하나를 받아 읽은 결과를 찍는다(요청 2번). 전화번호는 개수만 찍고 번호는 찍지 않는다.
//   끝줄: "DRYRUN OK items=<n> detail=<ok|skip|none|off>" — 목록을 못 읽으면 exit 2, 글 페이지를 못 읽으면 exit 3.
const { SOURCES, UA } = require('./sources');
const { parseListFor, parseDetailFor } = require('./parsers');
const { findSuburb } = require('./suburbs-ko');
const { derive } = require('./derive');
const [,, srcId = 'sunbrisbane', key = 'home', pageArg = '1', detailArg = ''] = process.argv;
const src = SOURCES[srcId]; if (!src) { console.error('모르는 사이트:', srcId); process.exit(1); }
const b = src.boards.find(x => x.key === key); if (!b) { console.error('모르는 게시판:', key, '→', src.boards.map(x => x.key).join(', ')); process.exit(1); }
const get = async url => {
  const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html,*/*;q=0.8', 'Accept-Language': 'ko,en;q=0.8' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  console.log('GET', url, '→', r.status, r.headers.get('content-type'));
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.text();
};
(async () => {
  const url = b.url(Number(pageArg) || 1);
  const parsedList = parseListFor(b.list || src.parser, await get(url), url, b.seg, Date.now());   // 12-12d: '전체 글' 주소를 읽는 게시판은 b.list
  const { type, items } = parsedList;
  if (b.cursor) console.log('다음 쪽 주소:', parsedList.next ? parsedList.next.replace(/before=.*/, 'before=…') : '(없음)');
  const live = items.filter(it => !it.skip);
  console.log('type:', type, '| items:', items.length, '| 넣지 않는 글(구직 · 매매 등):', items.length - live.length);
  let pins = 0;
  for (const it of items.slice(0, 30)) {
    const g = (src.geo === false || it.geo === false) ? null : findSuburb([it.suburb, it.title].filter(Boolean).join(' '));
    if (g) pins++;
    console.log(`- [${it.extId}] ${it.noDate ? '(날짜 없음)' : it.dateStr} | ${it.title.slice(0, 48)} | ${it.priceText || it.payText || it.category || ''} | ${it.kind || ''} ${it.genderText || ''} | ${it.zone || ''} ${it.suburb || ''} ${it.stateText || ''} | ${it.skip ? '(넣지 않음: ' + it.skip + ')' : (g ? g.en : '(핀 없음)')}`);
  }
  console.log(`핀 찍히는 글: ${pins}/${Math.min(items.length, 30)}`);
  if (!items.length) { console.error('파서가 아무것도 못 읽음 — 사이트 구조가 바뀌었을 수 있음'); process.exit(2); }
  let detail = 'off';
  if (detailArg === 'detail') {
    const it = live[0] || items[0];
    await new Promise(r => setTimeout(r, 800));
    const det = parseDetailFor(src.parser, await get(it.url), b.seg, Date.now());
    if (!det) { console.error('글 페이지를 못 읽음 — 사이트 구조가 저장한 견본과 다를 수 있음'); console.log(`DRYRUN FAIL items=${items.length} detail=none`); process.exit(3); }
    const board = det.board || it.board || b.board;
    const fx = det.skip ? null : derive({ board, kind: det.kind || it.kind, category: it.category, title: it.title, body: det.bodyFull || det.bodyPublic || '' });
    console.log('detail:', JSON.stringify({ title: (det.title || it.title).slice(0, 48), skip: det.skip || '', board, kind: det.kind || it.kind || '', label: det.label || '', state: det.stateText || '', suburbEn: det.suburbEn || '', priceText: det.priceText || '',
      postedAt: det.postedAtMs ? new Date(det.postedAtMs).toISOString() : (det.postedAtStr || ''), bodyLen: det.bodyLen || 0, phones: (det.phones || []).length, images: det.imageCount || 0, fx }));
    detail = det.skip ? 'skip' : 'ok';
    if (!det.skip && !(det.bodyLen > 0)) { console.error('본문이 비어 있음'); console.log(`DRYRUN FAIL items=${items.length} detail=empty`); process.exit(3); }
  }
  console.log(`DRYRUN OK items=${items.length} detail=${detail}`);
})().catch(e => { console.error('실패:', e.message || e); process.exit(1); });
