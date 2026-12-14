'use strict';
// 12-15c: 시드니 · 멜번 동네 찾기(suburbs-city.js) — 네트워크 없이 도는 확인.   node test-city.js
const { locate, NSW, VIC } = require('./suburbs-city.js');
const T = [
  ['스트라스필드 마스터룸 여성분', '', 'nsw', 'Strathfield'], ['노스스트라 독방', '', 'nsw', 'North Strathfield'], ['스트라 역 5분 독방', '', 'nsw', 'Strathfield'],
  ['2베드 유닛 렌트', '스트라타 포함, 버우드 역 3분', 'nsw', 'Burwood'], ['스트라타 포함 유닛', '', 'nsw', null],
  ['웨스트라이드 세컨룸', '', 'nsw', 'West Ryde'], ['라이드 독방 구해요', '', 'nsw', 'Ryde'], ['탑라이드 쇼핑센터 앞', '', 'nsw', 'Ryde'],
  ['로즈 워터뷰 마스터룸', '', 'nsw', 'Rhodes'], ['로즈베이 하우스', '', 'nsw', 'Rose Bay'], ['멜로즈파크 아파트', '', 'nsw', null],
  ['독방 쉐어생 구합니다', '시티까지 20분, 리드컴역 도보 5분 거리입니다', 'nsw', 'Lidcombe'], ['독방 쉐어', '에핑에서 10분 거리 이스트우드 하우스', 'nsw', 'Eastwood'],
  ['독방 쉐어', '시티까지 30분', 'nsw', null], ['시티 2인실', '', 'nsw', 'Sydney'], ['Chatswood master room', '', 'nsw', 'Chatswood'], ['mascot unit', '', 'nsw', 'Mascot'],
  ['홀 스태프 구함', '위치: 캠시 역 앞', 'nsw', 'Campsie'], ['어번 독방', '', 'nsw', 'Auburn'], ['키친핸드', '어번던트 카페', 'nsw', null], ['홈부시웨스트 2인실', '', 'nsw', 'Homebush West'],
  ['맥쿼리파크 스튜디오', '', 'nsw', 'Macquarie Park'], ['파라다이스 같은 집', '', 'nsw', null], ['파라마타 방면 버스 5분, 웨스트미드 병원 앞', '', 'nsw', 'Parramatta'],
  ['박스힐 쉐어', '', 'vic', 'Box Hill'], ['버우드 독방', '', 'vic', 'Burwood'], ['버우드 독방', '', 'nsw', 'Burwood'], ['글렌웨이버리 하우스', '', 'vic', 'Glen Waverley'], ['글렌헌틀리 유닛', '', 'vic', null],
  ['시티 아파트 거실쉐어', '', 'vic', 'Melbourne'], ['독방', '시티에서 15분 클레이튼', 'vic', 'Clayton'], ['써니뱅크 독방', '', 'qld', null], ['퍼스 시티 독방', '', 'wa', null],
];
let bad = 0;
for (const [t, b, s, want] of T) { const r = locate(t, b, s); const got = r ? r.en : null; if (got !== want) { bad++; console.log('X', JSON.stringify([t, b, s]), '→', got, '(기대', want + ')'); } }
const names = l => new Set(l.map(x => x.en)).size;
if (bad) { console.log('FAIL', bad); process.exit(1); }
console.log(`12-15c city OK — ${T.length} (NSW ${names(NSW)}곳 · VIC ${names(VIC)}곳)`);
