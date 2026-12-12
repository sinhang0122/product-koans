'use strict';
// 파서·사전 단위 테스트 — node test-parsers.js (실제 선브리즈번 목록에서 베낀 행 구조)
const assert = require('assert');
const { parseList, parseDetail, noContact } = require('./parsers');
const { findSuburb } = require('./suburbs-ko');
const { _internal } = require('./index.js');

const item = (id, no, title, row1, phone, zone, suburb, date) => `
<div class="webzine-item"><div class="webzine-item-body"><div class="webzine-noimg-desc">
 <div class="webzine-img"><a href="https://www.sunbrisbane.com/brsb/bbs/board.php?bo_table=home&amp;wr_id=${id}"><div class="webzine-img-box"><div class="webzine-img-box-in"><img src="/brsb/eyoom/theme/basic3/image/noimage.gif" alt="no-image"></div></div></a></div>
 <h4 class="ellipsis"><a href="https://www.sunbrisbane.com/brsb/bbs/board.php?bo_table=home&amp;wr_id=${id}"> ${no}. <strong>${title}</strong> </a></h4>
 <div class="ex-list"><div class="row"><div class="col col-12 ellipsis"> <span class="color-blue">${row1[0]}</span> | ${row1[1]} | ${row1[2]} | ${row1[3]} </div></div></div>
 <div class="ex-list"><div class="row"><ul><li class="col col-12 md-margin-bottom-10">${phone}</li></ul></div></div>
 <div class="ex-list"><div class="row"><div class="col col-12 ellipsis"> <span class="color-grey margin-right-5"><span class="cate_box" style="background:#2aac00;">${zone}</span> </span> ${suburb} </div></div></div>
 <div class="webzine-info"><span><i class="fa fa-eye"></i><strong class="color-black">14</strong></span> <span><span class="sv_wrap"><b>yxxth00</b></span></span> <span class="webzine-date"><i class="fa fa-clock-o"></i> ${date} </span></div>
</div></div></div>`;
const webzine = `<html><body><div class="board-webzine eyoom-form">
${item(214735, '13,190', '깨끗한 마스터룸에서 에어컨과 사생활 지키며 생활하실 분 오세요 당장', ['', '쉐어독방', '남녀무관', '바로 가능'], '', '시티', '', '2026.11.04')}
${item(214733, '13,188', '런콘 와리갈스퀘어 (Runcorn Warrigal Square Shopping Centre) 0426 020 919', ['215/주', '쉐어독방', '', '바로 입주 가능'], '0426020919', '2존', '', '2026.11.04')}
${item(214731, '13,186', 'Loganlea 독방 쉐어생 구해요', ['180(모든빌 포함)', '쉐어독방', '남녀무관', '바로가능'], '0434980013', '4존', '', '2026.11.03')}
${item(214734, '13,189', '단기 환영! 웰컴! www.example.com', ['', '쉐어독방', '여', ''], '', '시티', '써니뱅크', '2026.11.02')}
${item(214716, '13,171', '리버시티 렌트 받으실 분 구합니다 (테이크오버)', ['', '랜트', '', ''], '', '시티', '79 Albert st', '2026.10.01')}
</div></body></html>`;

const tr = (cls, id, cat, title, who, date) => `<tr class="${cls}"><td class="td-num hidden-md hidden-sm">16,719</td><td class="td-subj-wrap"><div class="td-subject ellipsis"><a href="https://www.sunbrisbane.com/brsb/bbs/board.php?bo_table=job&amp;wr_id=${id}"><span class="color-grey margin-right-5"><span class="cate_box" style="background:#7bcb7b;">${cat}</span> </span> <i class="fa fa-circle margin-right-5"></i> <span class="subject">${title}</span></a></div></td><td class="td-name hidden-xs"><span class="td-name-in"><span class="sv_wrap"><b>${who}</b></span></span></td><td class="td-date hidden-xs"> ${date} </td><td class="td-num hidden-xs">9</td></tr>`;
const table = `<html><body><div class="board-list"><table><tbody>
<tr class="board-notice"><td class="td-num"><strong class="color-red">공지</strong></td><td class="td-subj-wrap"><div class="td-subject ellipsis"><a href="https://www.sunbrisbane.com/brsb/bbs/board.php?bo_table=job&amp;wr_id=198199"><span class="cate_box">구인</span> <strong>CBD Medical Centre 에서 리셉셔니스트를 모집합니다</strong></a></div></td><td class="td-date hidden-xs">2026.10.29</td></tr>
<tr class="td-mobile visible-xs"><td colspan="5"><span class="td-mobile-name"><b>Sun Admin</b></span> <span>2026.10.29</span></td></tr>
${tr('', 198831, '한식', '◆써니뱅크 BBQ 레스토랑 주방 풀타임 &amp; 파트타임 직원 모집 ◆ 0412 345 678', 'CaseyB', '2026.11.04')}
${tr('', 198829, '청소', '사우스 브리즈번 호텔 하우스키핑 직원 구합니다', 'plainnote', '2026.11.04')}
${tr('', 198827, '운송', '금요일오전 브리즈번공항 drop 저렴하게 모십니다.', 'Weekend', '2026.11.04')}
</tbody></table></div></body></html>`;

// ── 웹진형 ──
const w = parseList(webzine, 'https://www.sunbrisbane.com/brsb/bbs/board.php?bo_table=home&page=1');
assert.strictEqual(w.type, 'webzine');
assert.strictEqual(w.items.length, 5);
const a = w.items[0];
assert.strictEqual(a.extId, '214735');
assert.strictEqual(a.title, '깨끗한 마스터룸에서 에어컨과 사생활 지키며 생활하실 분 오세요 당장');
assert.strictEqual(a.url, 'https://www.sunbrisbane.com/brsb/bbs/board.php?bo_table=home&wr_id=214735');
assert.deepStrictEqual([a.kind, a.genderText, a.moveIn, a.zone, a.suburb, a.dateStr], ['쉐어독방', '남녀무관', '바로 가능', '시티', '', '2026-11-04']);
const b = w.items[1];
assert.strictEqual(b.priceText, '215/주');
assert.ok(!/0426/.test(b.title), '제목의 전화번호 제거: ' + b.title);
assert.strictEqual(_internal.priceOf(b.priceText), 215);
assert.strictEqual(_internal.priceOf(w.items[2].priceText), 180);
assert.strictEqual(_internal.priceOf(''), null);
assert.strictEqual(_internal.genderOf('남녀무관'), '');
assert.strictEqual(_internal.genderOf('여'), 'female');
assert.strictEqual(_internal.genderOf('남'), 'male');
assert.ok(!/example/.test(w.items[3].title), '제목의 링크 제거: ' + w.items[3].title);
assert.strictEqual(w.items[3].suburb, '써니뱅크');
assert.strictEqual(w.items[4].suburb, '', '번지수 섞인 동네 칸은 버림');
assert.strictEqual(w.items[4].kind, '랜트');
// ── 표형 ──
const t = parseList(table, 'https://www.sunbrisbane.com/brsb/bbs/board.php?bo_table=job&page=1');
assert.strictEqual(t.type, 'table');
assert.deepStrictEqual(t.items.map(x => x.extId), ['198831', '198829', '198827'], '공지·모바일 중복행 제외');
assert.strictEqual(t.items[0].category, '한식');
assert.ok(/써니뱅크 BBQ 레스토랑 주방 풀타임 & 파트타임 직원 모집/.test(t.items[0].title), t.items[0].title);
assert.ok(!/0412/.test(t.items[0].title), '구인 제목의 전화번호 제거');
assert.strictEqual(t.items[0].dateStr, '2026-11-04');
// ── 사전 ──
assert.strictEqual(findSuburb('1인실/2인1실 써니뱅크힐스 꼬불 3분거리').en, 'Sunnybank Hills');
assert.strictEqual(findSuburb('써니뱅크 독방').en, 'Sunnybank');
assert.strictEqual(findSuburb('브리즈번 시티 여자 2인1실').en, 'Brisbane City');
assert.strictEqual(findSuburb('첨사이드 옆 Taigum 에서 장, 단기').en, 'Taigum');   // 긴 키 우선(taigum 6자 > 첨사이드 4자) — 실제로도 Taigum 이 맞음
assert.strictEqual(findSuburb('mascot 근처'), null, '영문은 단어 경계');
assert.strictEqual(findSuburb('ascot 근처').en, 'Ascot');
assert.strictEqual(findSuburb('아무 동네 없음'), null);
// ── 날짜 ──
assert.strictEqual(_internal.dayMs('2026-11-04'), Date.parse('2026-11-04T00:00:00+10:00'));
assert.strictEqual(noContact('연락 0412 345 678 주세요 https://x.y/z'), '연락 주세요');

// ── 상세 페이지(full 모드) ──
const detail = `<html><body><div class="board-view"><div class="board-view-info"><div class="view-info-box"><div class="info-box-top"><span class="view-nick"><b>김루이</b></span></div><div class="info-box-bottom"><span><i class="fa fa-clock-o"></i>2026.11.04 20:47</span> <span><i class="fa fa-eye"></i>92</span></div></div></div>
<div class="board-view-atc"><h2 class="board-view-atc-title">본문</h2><div class="board-view-con view-content"><p>런콘 와리갈스퀘어 근처 2층 집 하우스에서 같이 쉐어하실분 찾습니다</p><p>2주 디파짓, 2주 노티스 // ($215/주) &lt; 모든 빌포함입니다.</p><p>주소는 연락주시면 답장드리겠습니다.<br>0426 020 919 로 연락주세요 https://open.kakao.com/o/abc</p><img src="/brsb/data/editor/x.jpg"><img src="/brsb/data/editor/y.jpg"><script>alert(1)</script></div></div></div>
<div class="board-list"><div class="board-webzine"></div></div></body></html>`;
const dd = parseDetail(detail);
assert.ok(dd, 'detail parsed');
assert.strictEqual(dd.postedAtStr, '2026-11-04 20:47');
assert.strictEqual(dd.imageCount, 2);
assert.deepStrictEqual(dd.phones, ['0426020919']);
assert.ok(!/0426|kakao|alert/.test(dd.bodyPublic), '공개 본문에 전화·링크·스크립트 없음: ' + dd.bodyPublic);
assert.ok(/런콘 와리갈스퀘어 근처/.test(dd.bodyPublic) && /\n/.test(dd.bodyPublic), '본문 줄바꿈 보존');
assert.strictEqual(w.items[1].phoneText, '0426020919', '목록 둘째 줄 전화 → phoneText');
assert.strictEqual(w.items[0].phoneText, '');
assert.strictEqual(_internal.minuteMs('2026-11-04 20:47'), Date.parse('2026-11-04T20:47:00+10:00'));
console.log('detail OK');
console.log('parsers OK —', w.items.length, 'webzine,', t.items.length, 'table rows');

// ═══ 12-12b: 호주나라 · 호주바다 · 퀸비전 (fixtures 의 견본은 지어낸 글이다 — 구조만 같다) ═══
const fs = require('fs');
const path = require('path');
const P = require('./parsers');
const { derive } = require('./derive');
const NOW = Date.parse('2026-11-05T02:00:00Z');
const fx = f => fs.readFileSync(path.join(__dirname, 'fixtures', f), 'utf8');
// 상대 시각 · 전화번호
assert.strictEqual(P.relMs('약 3시간 전', NOW), NOW - 3 * 3600000);
assert.strictEqual(P.relMs('12일 전', NOW), NOW - 12 * 86400000);
assert.strictEqual(P.relMs('방금 전', NOW), NOW);
assert.strictEqual(P.relMs('NSW', NOW), 0);
assert.strictEqual(P.relMs('그 전', NOW), 0);
assert.strictEqual(P.normPhone('+61 491 570 156'), '0491570156');
assert.strictEqual(P.normPhone('0491-570-156'), '0491570156');
assert.strictEqual(P.normPhone('61491570156'), '0491570156');
assert.strictEqual(P.normPhone('010-1234-5678'), '', '호주 번호가 아니면 버린다');
assert.strictEqual(P.normPhone('1300 123 456'), '');
// 호주나라 목록
const hnJ = P.parseListFor('hojunara', fx('hojunara-list.html'), 'https://hojunara.com/recruit', 'recruit', NOW);
assert.strictEqual(hnJ.type, 'hojunara');
assert.deepStrictEqual(hnJ.items.map(i => i.extId), ['AAAAbbbbCCCCdddd0001', 'AAAAbbbbCCCCdddd0002', 'AAAAbbbbCCCCdddd0003'], '같은 글은 한 번 · 옆 칸 링크와 공지는 뺀다');
assert.strictEqual(hnJ.items[0].title, '[시티] 견본 식당 홀 풀타임 구인', '제목의 전화번호 제거');
assert.strictEqual(hnJ.items[0].url, 'https://hojunara.com/recruit/AAAAbbbbCCCCdddd0001');
assert.strictEqual(hnJ.items[0].dateStr, '2026-11-05'); assert.strictEqual(hnJ.items[1].dateStr, '2026-11-03'); assert.strictEqual(hnJ.items[2].dateStr, '2026-10-06');
assert.strictEqual(hnJ.items[0].stateText, 'NSW');
const hnR = P.parseListFor('hojunara', fx('hojunara-list.html'), 'https://hojunara.com/realestate', 'realestate', NOW);
assert.deepStrictEqual(hnR.items.map(i => i.priceText), ['$230', '$650', '']);
// 호주나라 글 페이지
let hd = P.parseDetailFor('hojunara', fx('hojunara-detail-recruit.html'), 'recruit', NOW);
assert.strictEqual(hd.board, 'jobs'); assert.ok(!hd.skip);
assert.deepStrictEqual(hd.phones, ['0491570156', '0491570157']);
assert.strictEqual(hd.postedAtMs, Date.parse('2026-11-04T23:35:39.958Z'));
assert.ok(!/0491|example\.com/.test(hd.bodyPublic) && /0491 570 156/.test(hd.bodyFull), '공개본에는 전화 · 링크가 없고 보관본에는 있다');
assert.strictEqual(P.parseDetailFor('hojunara', fx('hojunara-detail-seeker.html'), 'recruit', NOW).skip, '구직');
hd = P.parseDetailFor('hojunara', fx('hojunara-detail-share.html'), 'realestate', NOW);
assert.strictEqual(hd.board, 'accom'); assert.strictEqual(hd.kind, '쉐어'); assert.strictEqual(hd.priceText, '$230'); assert.strictEqual(hd.stateText, 'NSW');
assert.strictEqual(P.parseDetailFor('hojunara', fx('hojunara-detail-rent.html'), 'realestate', NOW).board, 'rent');
assert.strictEqual(P.parseDetailFor('hojunara', fx('hojunara-detail-sale.html'), 'realestate', NOW).skip, '매매');
assert.strictEqual(P.parseDetailFor('hojunara', fx('hojunara-list.html'), 'recruit', NOW), null, '글 페이지 모양이 아니면 null');
// 호주바다
const hbJ = P.parseListFor('hojubada', fx('hojubada-list.html'), 'https://hojubada.com/jobs', 'jobs', NOW);
assert.deepStrictEqual(hbJ.items.map(i => i.extId), ['JJJJbbbbCCCCdddd0001', '1111aaaa-2222-3333-4444-555566667777'], '/jobs/new · /jobs/area 는 뺀다');
assert.strictEqual(hbJ.items[1].category, '영업/마케팅'); assert.strictEqual(hbJ.items[1].payText, '시급 $30'); assert.strictEqual(hbJ.items[0].dateStr, '2026-10-31');
const hbH = P.parseListFor('hojubada', fx('hojubada-list.html'), 'https://hojubada.com/housing', 'housing', NOW);
assert.deepStrictEqual(hbH.items.map(i => [i.kind, i.board || '', i.skip || '']), [['쉐어', '', ''], ['렌트', 'rent', ''], ['매매', '', '매매']]);
let bd = P.parseDetailFor('hojubada', fx('hojubada-detail-job.html'), 'jobs', NOW);
assert.strictEqual(bd.board, 'jobs'); assert.strictEqual(bd.suburbEn, 'Cheltenham'); assert.strictEqual(bd.org, '견본카페'); assert.deepStrictEqual(bd.phones, ['0491570157']);
assert.ok(/^파트타임\n/.test(bd.bodyFull), '근무 형태를 본문 앞에 붙인다(필터가 읽는다)');
assert.strictEqual(bd.postedAtMs, Date.parse('2026-11-04T21:07:39.239Z'));
bd = P.parseDetailFor('hojubada', fx('hojubada-detail-housing.html'), 'housing', NOW);
assert.strictEqual(bd.suburbEn, 'Melbourne'); assert.strictEqual(bd.imageCount, 2);
assert.strictEqual(bd.postedAtMs, Date.parse('2026-11-04T12:00:00+10:00'), '집 글의 올린 날은 글 페이지의 첫 <time>(날짜만 있으면 그날 낮 12시)');
// 서버가 보내는 목록에는 시각이 없다(12-12b 배포 전 확인에서 0건이 나온 원인) — 시각 없이도 읽는다
const hbS = P.parseListFor('hojubada', fx('hojubada-list-ssr.html'), 'https://hojubada.com/jobs', 'jobs', NOW);
assert.deepStrictEqual(hbS.items.map(i => [i.extId.slice(-4), i.noDate === true, i.dateStr, i.payText]), [['0001', true, '2026-11-05', '면접 후 협의'], ['7777', true, '2026-11-05', '시급 $30']]);
const hbSH = P.parseListFor('hojubada', fx('hojubada-list-ssr.html'), 'https://hojubada.com/housing', 'housing', NOW);
assert.deepStrictEqual(hbSH.items.map(i => [i.kind, i.board || '', i.skip || '', i.priceText, !!i.noDate]), [['쉐어', '', '', '주 240(빌포함)', true], ['렌트', 'rent', '', '주 620', true], ['매매', '', '매매', '협의', true]]);
assert.ok(!hbJ.items[0].noDate && hbJ.items[1].dateStr === '2026-11-05', '시각이 있는 모양(브라우저가 그린 뒤)도 전처럼 읽는다');
assert.strictEqual(findSuburb('가든시티 주변 아파트').en, 'Upper Mount Gravatt', "'가든시티'는 브리즈번 시티가 아니다");
assert.strictEqual(P.parseDetailFor('hojubada', fx('hojubada-detail-housing.html'), 'jobs', NOW), null, '구인 정보가 없으면 null');
// 퀸비전
const qJ = P.parseListFor('qvision', fx('qvision-list.html'), 'https://www.qldvision.com.au/job?page=1', 'job', NOW);
assert.deepStrictEqual(qJ.items.map(i => [i.extId, i.skip || '']), [['120342', '구직중'], ['120383', ''], ['120380', ''], ['120370', '']], '공지 · 한줄홍보 · 배너는 뺀다');
assert.strictEqual(qJ.items[1].title, '서퍼스 견본 아파트 클리너 구인'); assert.strictEqual(qJ.items[1].region, '골드코스트'); assert.strictEqual(qJ.items[1].category, '청소');
assert.strictEqual(qJ.items[2].payText, '$33.05'); assert.strictEqual(qJ.items[2].geo, false); assert.strictEqual(qJ.items[3].suburb, '써니뱅크');
const qR = P.parseListFor('qvision', fx('qvision-list.html'), 'https://www.qldvision.com.au/realestate?page=1', 'realestate', NOW);
assert.deepStrictEqual(qR.items.map(i => [i.extId, i.kind, i.board || '', i.skip || '']), [['7634', '쉐어', '', ''], ['59920', '쉐어', '', ''], ['59915', '렌트', 'rent', ''], ['59910', '단기숙박', '', '방구해요']], '완료(exdone)는 뺀다');
assert.strictEqual(qR.items[1].priceText, '$285'); assert.strictEqual(qR.items[1].suburb, 'Southport');
const qd = P.parseDetailFor('qvision', fx('qvision-detail.html'), 'realestate', NOW);
assert.strictEqual(qd.postedAtStr, '2026-11-04 22:01'); assert.deepStrictEqual(qd.phones, ['0491570156', '0491570157']);
assert.ok(/주당 : \$285/.test(qd.bodyFull) && !/0491/.test(qd.bodyPublic) && !/kakao/.test(qd.bodyFull));
// 12-12d: '전체 글' 목록(/archive/<seg>)
const aR = P.parseListFor('archive', fx('hojunara-archive-recruit.html'), 'https://hojunara.com/archive/recruit', 'recruit', NOW);
assert.strictEqual(aR.type, 'archive');
assert.deepStrictEqual(aR.items.map(i => [i.extId.slice(-4), i.dateStr, i.url]), [['0001', '2026-11-05', 'https://hojunara.com/recruit/AAAAbbbbCCCCdddd0001'], ['0002', '2026-11-05', 'https://hojunara.com/recruit/AAAAbbbbCCCCdddd0002']], '메뉴 · 글쓰기 · 다른 사이트 링크는 글이 아니다');
assert.strictEqual(aR.items[0].approxMs, Date.parse('2026-11-04T23:35:39.958Z')); assert.strictEqual(aR.items[0].title, '(견본) 스트라스필드 카페 풀타임 구인', '제목의 전화번호는 뺀다');
assert.strictEqual(aR.next, 'https://hojunara.com/archive/recruit?before=2026-11-04T20%3A00%3A00.000Z', '다음 쪽 주소');
assert.strictEqual(P.parseListFor('archive', fx('hojunara-archive-recruit.html'), 'https://hojunara.com/archive/realestate', 'realestate', NOW).items.length, 0, '다른 게시판의 글은 읽지 않는다');
assert.strictEqual(P.parseListFor('archive', fx('hojunara-archive-recruit.html').replace('https://hojunara.com/archive/recruit?before=', 'https://example.com/archive/recruit?before='), 'https://hojunara.com/archive/recruit', 'recruit', NOW).next, '', '다른 곳으로 가는 다음 쪽 주소는 받지 않는다');
const aB = P.parseListFor('archive', fx('hojubada-archive-jobs.html'), 'https://hojubada.com/archive/jobs', 'jobs', NOW);
assert.deepStrictEqual(aB.items.map(i => [i.extId.slice(-4), i.approxMs]), [['7777', Date.parse('2026-11-04T12:00:00+10:00')], ['0001', Date.parse('2026-11-04T12:00:00+10:00')]], '날짜만 적힌 줄은 그날 낮 12시');
assert.strictEqual(aB.next, '');
const hS = P.parseDetailFor('hojubada', fx('hojubada-detail-housing-share.html'), 'housing', NOW), hR = P.parseDetailFor('hojubada', fx('hojubada-detail-housing-rent.html'), 'housing', NOW), hX = P.parseDetailFor('hojubada', fx('hojubada-detail-housing-sale.html'), 'housing', NOW);
assert.deepStrictEqual([hS.kind, hS.board || '', hS.priceText, hS.suburbEn, hS.kindRead], ['쉐어', '', '주 240(빌 포함)', 'Melbourne', '쉐어']);
assert.deepStrictEqual([hR.kind, hR.board, hR.priceText, hR.kindRead], ['렌트', 'rent', '주 620', '렌트']); assert.strictEqual(hX.kindRead, '매매');
assert.deepStrictEqual(hS.phones, ['0491570158']);
// 이름이 없으면 전과 같이(선브리즈번)
assert.strictEqual(P.parseListFor(undefined, fs.readFileSync(path.join(__dirname, 'fixtures', 'sunbrisbane-home.html'), 'utf8'), 'https://www.sunbrisbane.com/brsb/bbs/board.php?bo_table=home', undefined, NOW).type, 'webzine');
// 서버의 필터 읽기(derive.js)는 화면(public/koaus-ext.js)과 글자까지 같아야 한다
const cut = (s, a, b) => s.slice(s.indexOf(a), s.indexOf(b));
const srv = cut(fs.readFileSync(path.join(__dirname, 'derive.js'), 'utf8'), 'const FX_ROOM = [', '// ── koaus-ext.js 와 같은 부분 끝 ──');
const cliPath = path.join(__dirname, '..', 'public', 'koaus-ext.js');
if (fs.existsSync(cliPath)) {
  const cli = cut(fs.readFileSync(cliPath, 'utf8'), '  const FX_ROOM = [', '  api.derive = derive;').split('\n').map(l => (l.startsWith('  ') ? l.slice(2) : l)).join('\n');
  assert.strictEqual(srv.trim(), cli.trim(), 'functions-ext/derive.js 와 public/koaus-ext.js 의 derive 부분이 다르다 — 같이 고칠 것');
  console.log('derive 같음');
}
assert.deepStrictEqual(derive({ board: 'jobs', title: '카페 풀타임', body: '시급 $28 세컨 가능' }), { rooms: [], types: [], props: [], emp: ['fulltime'], payHour: 28, visa: true });
console.log('12-12d parsers OK — 호주나라', hnJ.items.length + hnR.items.length, '· 호주바다', hbJ.items.length + hbH.items.length, '· 퀸비전', qJ.items.length + qR.items.length, '· 전체 글', aR.items.length + aB.items.length);
