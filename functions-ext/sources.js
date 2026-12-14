'use strict';
// ═══════════════════════════════════════════════════════════════════
//  KoAus · 외부 한인 사이트 글 수집 — 사이트 목록(11-04 결정)
//  - 가져오는 것: 제목·가격·동네(동네 이름만, 번지·전화 없음)·날짜·원문 링크·출처. 사진·본문·연락처는 안 가져온다.
//  - 사이트마다 관리자 스위치(ext_sources/{id}.enabled) — 끄면 화면에서 즉시 빠지고, 다음 수집 때 저장된 글도 숨긴다.
//  - 경고·삭제 요청이 오면: 관리자 페이지에서 끄기 → [전부 삭제]. (사용자 결정: 전부 켜 두고 경고 오는 순간 그 사이트 해체)
//  - 파서가 없는 사이트는 boards 가 비어 있어 아무것도 안 가져온다(등록만). 12-12b: 퀸비전 · 호주나라 · 호주바다에 읽는 장치를 붙였다(아래).
//  - mode: 'link'(목록만, 누르면 원문) | 'full'(본문·올린 시각 + 전화는 ext_private 로그인 회원만). 기본은 link.
// ═══════════════════════════════════════════════════════════════════
const SB = 'https://www.sunbrisbane.com/brsb/bbs/board.php';

const SOURCES = {
  sunbrisbane: {
    name: '선브리즈번', home: 'https://www.sunbrisbane.com/', state: 'qld', defaultEnabled: false, defaultMode: 'full',   // 11-05: 결제 카드 정지 중이라 처음엔 꺼 둠 — 관리자 페이지에서 켠다   // 사용자 결정(11-05): 선브리즈번은 본문·전화까지(full). 경고 오면 관리자가 link 로
    // 구인 게시판의 '구직'(일 구함)·'운송'(공항 픽업 광고)·'우대'(업체 광고)는 뺀다
    skipCategories: ['구직', '운송', '우대', '공지'],
    boards: [
      { key: 'home',     board: 'accom', region: '브리즈번',   url: p => `${SB}?bo_table=home&page=${p}` },
      { key: 'gc_home',  board: 'accom', region: '골드코스트', url: p => `${SB}?bo_table=gc_home&page=${p}` },
      { key: 'qld_home', board: 'accom', region: 'QLD',       url: p => `${SB}?bo_table=qld_home&page=${p}` },
      { key: 'job',      board: 'jobs',  region: '브리즈번',   url: p => `${SB}?bo_table=job&page=${p}` },
      { key: 'gc_job',   board: 'jobs',  region: '골드코스트', url: p => `${SB}?bo_table=gc_job&page=${p}` },
      { key: 'qld_job',  board: 'jobs',  region: 'QLD',       url: p => `${SB}?bo_table=qld_job&page=${p}` },
      { key: 'farm_job', board: 'jobs',  region: 'QLD 농장',  url: p => `${SB}?bo_table=farm_job&page=${p}` },
    ],
  },
  // ── 12-12b: 본문 · 전화번호를 화면에 내보내지 않는 사이트 ──
  //   (12-14a: vault 사이트도 관리자 화면에서 방식을 고른다 — mode 'full' 이면 화면용 본문을 공개 문서에 함께 두고, 목록에 나오는 사이트(퀸비전)는 전화번호를 ext_private 에도 둔다. 처음 값은 link 그대로.)
  //   vault: true  → 본문 · 전화번호는 ext_vault(규칙에 match 가 없어 화면에서는 읽을 수 없다)에만 둔다. 공개 문서에는 제목 · 가격 · 동네 · 원문 링크와,
  //                  서버가 본문에서 읽은 필터 칸(fx)만 적는다. 관리자 화면의 모드(link/full)와 상관없이 언제나 이렇게 한다.
  //   show: 'ad'   → 쉐어 · 렌트 · 구인 목록(ext_posts)에 넣지 않고 ext_ads 에 따로 둔다. 글 페이지를 읽어 분류(구인 · 쉐어 …)가 정해진 뒤에만 visible.
  //                  사용자 전달(12-12): 호주나라 · 호주바다는 "우리 사이트에 글 올라가는 거는 안되지만 수집은 해도 돼", 광고 형식으로 띄우고 누르면 그쪽 사이트가 열리게.
  //   pages: 1     → 쪽 넘김이 자바스크립트라 첫 쪽만 본다. 이런 게시판은 '원문에서 내려감' 판정을 하지 않는다(첫 쪽에서 밀려난 것과 구별할 수 없다) — 14일 뒤에 내린다.
  //   list: 'archive' + cursor: true (12-12d) → '전체 글' 주소(/archive/<seg>)를 읽는다. 쪽 번호가 아니라 맨 아래 '이전 글 더 보기'(?before=<시각>)를 따라간다.
  //                  실행마다 새 글 쪽 2쪽 + 옛 글 쪽 2쪽씩 이어 읽어 14일치를 채운다(어디까지 읽었는지는 ext_sources.backfill). 이런 게시판도 '원문에서 내려감' 판정은 하지 않는다.
  qvision: {
    name: '퀸비전', home: 'https://www.qldvision.com.au/', state: 'qld', defaultEnabled: false, defaultMode: 'link', parser: 'qvision', vault: true,
    todo: '목록에는 제목 · 가격 · 동네 · 원문 링크만. 약관 18조(사전 승낙)',   // 12-12a: 주소 고침(qvision.com.au 는 틀린 주소). 12-12 에 읽은 robots.txt 는 이름 붙인 로봇(AI 학습 · SEO)만 통째로 막고, 그 밖의 로봇은 /adm · /data 등만 막는다
    boards: [
      { key: 'realestate', seg: 'realestate', board: 'accom', region: 'QLD', url: p => `https://www.qldvision.com.au/realestate?page=${p}` },
      { key: 'job',        seg: 'job',        board: 'jobs',  region: 'QLD', url: p => `https://www.qldvision.com.au/job?page=${p}` },
    ],
  },
  melbhanul: { name: '멜번하늘', home: '',                            state: 'vic', defaultEnabled: false, defaultMode: 'link', boards: [], todo: '자동 수집 금지 문구. 주소·구조 확인 필요' },
  hojunara: {
    name: '호주나라', home: 'https://hojunara.com/', state: 'nsw', defaultEnabled: false, defaultMode: 'link', parser: 'hojunara', vault: true, show: 'ad', geo: false,
    windowDays: 7,   // 12-12e(사용자 "호주나라는 개수보고 4일이나 7일로가자"): 글이 많다(하루 약 580건) — 7일로 시작하고 관리자 화면에서 4 · 7 · 14 로 바꾼다(ext_sources.windowDays)
    todo: '목록에 올리지 않음 — 수집 + 지도 핀(12-15c: 글 페이지를 읽은 뒤 동네 중심 좌표, index.js adGeo). 광고 형식 줄은 다음 묶음. 운영자가 메일로 확인(12-12)',
    boards: [
      { key: 'realestate', seg: 'realestate', board: 'accom', region: '시드니', list: 'archive', cursor: true, url: () => 'https://hojunara.com/archive/realestate' },
      { key: 'recruit',    seg: 'recruit',    board: 'jobs',  region: '시드니', list: 'archive', cursor: true, url: () => 'https://hojunara.com/archive/recruit' },
    ],
  },
  hojubada: {
    name: '호주바다', home: 'https://hojubada.com/', state: 'vic', defaultEnabled: false, defaultMode: 'link', parser: 'hojubada', vault: true, show: 'ad', geo: false,
    todo: '목록에 올리지 않음 — 수집 + 지도 핀(12-15c: 글 페이지를 읽은 뒤 동네 중심 좌표, index.js adGeo). 광고 형식 줄은 다음 묶음. 운영자가 메일로 확인(12-12)',
    boards: [
      { key: 'housing', seg: 'housing', board: 'accom', region: '멜번', list: 'archive', cursor: true, url: () => 'https://hojubada.com/archive/housing' },
      { key: 'jobs',    seg: 'jobs',    board: 'jobs',  region: '멜번', list: 'archive', cursor: true, url: () => 'https://hojubada.com/archive/jobs' },
    ],
  },
};

// 상대 사이트에 남기는 이름(수집 장치 · 배포 전 확인 스크립트가 같이 쓴다)
const UA = 'KoAusBot/1.0 (+https://koaus.com.au/contact.html; community listings mirror; removal requests welcome)';

module.exports = { SOURCES, UA };
