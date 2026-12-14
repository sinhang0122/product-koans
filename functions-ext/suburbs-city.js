'use strict';
// ═══════════════════════════════════════════════════════════════════
//  시드니(NSW) · 멜번(VIC)의 한글 동네 이름 → 영문 이름 (12-15c: 호주나라 · 호주바다 글의 지도 핀)
//  - 좌표는 여기 적지 않는다 — 영문 이름으로 구글 지오코딩에 묻고(geo_cache 에 저장) 그 답을 쓴다(index.js geoName).
//    QLD 는 suburbs-ko.js(좌표까지 적힌 사전)를 그대로 쓴다.
//  - 찾는 순서(locate): ① 제목 ② 본문 앞부분. 긴 이름이 먼저 맞는다('웨스트라이드'가 '라이드'에 안 먹힘).
//  - t:1 = 제목에서만, 그리고 낱말의 처음일 때만 찾는다 — 짧거나 다른 말과 겹치는 이름(시티 · 로즈 · 라이드 · 스트라 …). 본문에서는 "시티까지 20분" 같은 말에 잘못 걸린다.
//  - 본문에서는 이름 바로 뒤가 '까지' · '에서 N분' · '방면' · '행' 이면 건너뛴다(거리 설명이지 그 집의 동네가 아니다).
//  - 영문 이름(소문자)은 단어 경계로만 맞춘다. 여기 없는 동네의 글은 핀이 없다(목록에는 원래 안 나온다).
// ═══════════════════════════════════════════════════════════════════
const NSW = [
  { en: 'Sydney', ko: ['시드니시티', '시드니 시티', '타운홀', '시티', 'sydney cbd', 'town hall'], t: 1 },
  { en: 'Haymarket', ko: ['헤이마켓', '차이나타운', 'haymarket'] },
  { en: 'Ultimo', ko: ['울티모', 'ultimo'] }, { en: 'Pyrmont', ko: ['피어몬트', '피몬트', 'pyrmont'] },
  { en: 'Chippendale', ko: ['치펜데일', 'chippendale'] }, { en: 'Surry Hills', ko: ['서리힐', '써리힐', 'surry hills'] },
  { en: 'Redfern', ko: ['레드펀', 'redfern'] }, { en: 'Waterloo', ko: ['워털루', 'waterloo'] }, { en: 'Zetland', ko: ['제틀랜드', '제트랜드', 'zetland'] },
  { en: 'Glebe', ko: ['글리브', 'glebe'] }, { en: 'Newtown', ko: ['뉴타운', 'newtown'] },
  { en: 'Mascot', ko: ['마스코트', 'mascot'] }, { en: 'Wolli Creek', ko: ['울리크릭', '울리 크릭', '월리크릭', 'wolli creek'] },
  { en: 'Rosebery', ko: ['로즈베리', 'rosebery'] }, { en: 'Kensington', ko: ['켄싱턴', 'kensington'] }, { en: 'Kingsford', ko: ['킹스포드', 'kingsford'] },
  { en: 'Randwick', ko: ['랜드윅', 'randwick'] }, { en: 'Maroubra', ko: ['마로브라', '마루브라', 'maroubra'] },
  { en: 'Bondi Junction', ko: ['본다이정션', '본다이 정션', 'bondi junction'] }, { en: 'Bondi', ko: ['본다이', 'bondi'] },
  { en: 'North Sydney', ko: ['노스시드니', '노스 시드니', 'north sydney'] }, { en: 'St Leonards', ko: ['세인트레오나드', '세인트 레오나드', 'st leonards'] },
  { en: 'Artarmon', ko: ['아타몬', 'artarmon'] }, { en: 'Lane Cove', ko: ['레인코브', '레인 코브', 'lane cove'] },
  { en: 'Chatswood', ko: ['채스우드', '챗스우드', '체스우드', '챗우드', 'chatswood'] }, { en: 'Roseville', ko: ['로즈빌', 'roseville'] },
  { en: 'Lindfield', ko: ['린필드', '린드필드', 'lindfield'] }, { en: 'Killara', ko: ['킬라라', 'killara'] }, { en: 'Pymble', ko: ['핌블', 'pymble'] },
  { en: 'Hornsby', ko: ['혼스비', 'hornsby'] }, { en: 'Waitara', ko: ['와이타라', 'waitara'] }, { en: 'Wahroonga', ko: ['와룽가', 'wahroonga'] },
  { en: 'Pennant Hills', ko: ['페넌트힐', '페넌트 힐', 'pennant hills'] }, { en: 'Thornleigh', ko: ['쏜리', '손리', 'thornleigh'] },
  { en: 'Epping', ko: ['에핑', 'epping'] }, { en: 'Eastwood', ko: ['이스트우드', 'eastwood'] }, { en: 'Carlingford', ko: ['칼링포드', '칼링퍼드', 'carlingford'] },
  { en: 'Marsfield', ko: ['마스필드', 'marsfield'] }, { en: 'Macquarie Park', ko: ['맥쿼리파크', '맥쿼리 파크', '맥콰리파크', '맥쿼리', 'macquarie park'] },
  { en: 'North Ryde', ko: ['노스라이드', '노스 라이드', 'north ryde'] }, { en: 'West Ryde', ko: ['웨스트라이드', '웨스트 라이드', 'west ryde'] },
  { en: 'Ryde', ko: ['탑라이드', '탑 라이드', 'top ryde'] }, { en: 'Ryde', ko: ['라이드', 'ryde'], t: 1 },
  { en: 'Meadowbank', ko: ['메도뱅크', '메도우뱅크', 'meadowbank'] }, { en: 'Denistone', ko: ['데니스톤', 'denistone'] }, { en: 'Ermington', ko: ['어밍턴', 'ermington'] },
  { en: 'Rhodes', ko: ['로즈', 'rhodes'], t: 1 }, { en: 'Rose Bay', ko: ['로즈베이', '로즈 베이', 'rose bay'] }, { en: 'Rosehill', ko: ['로즈힐', 'rosehill'] },
  { en: 'Wentworth Point', ko: ['웬트워스포인트', '웬트워스 포인트', '웬트월스포인트', 'wentworth point'] }, { en: 'Newington', ko: ['뉴잉턴', '뉴잉톤', 'newington'] },
  { en: 'Sydney Olympic Park', ko: ['올림픽파크', '올림픽 파크', 'olympic park'] }, { en: 'Concord', ko: ['콩코드', 'concord'] },
  { en: 'Homebush West', ko: ['홈부시웨스트', '홈부쉬웨스트', '플레밍턴', 'homebush west', 'flemington'] }, { en: 'Homebush', ko: ['홈부시', '홈부쉬', 'homebush'] },
  { en: 'North Strathfield', ko: ['노스스트라', '노스 스트라', '노스스트라스필드', 'north strathfield'] },
  { en: 'Strathfield', ko: ['스트라스필드', '스트라필드', '스트라쓰필드', 'strathfield'] }, { en: 'Strathfield', ko: ['스트라'], t: 1, not: '타이' },   // '스트라타(관리비)' · '스트라이크'는 아니다
  { en: 'Burwood', ko: ['버우드', 'burwood'] }, { en: 'Croydon', ko: ['크로이든', '크로이던', 'croydon'] }, { en: 'Ashfield', ko: ['애쉬필드', '애시필드', 'ashfield'] },
  { en: 'Summer Hill', ko: ['써머힐', '섬머힐', 'summer hill'] }, { en: 'Five Dock', ko: ['파이브독', '파이브 독', 'five dock'] },
  { en: 'Lidcombe', ko: ['리드컴', '리드콤', '리컴', 'lidcombe'] }, { en: 'Berala', ko: ['베랄라', 'berala'] }, { en: 'Auburn', ko: ['어번', '오번', 'auburn'], t: 1 },
  { en: 'Granville', ko: ['그랜빌', 'granville'] }, { en: 'Parramatta', ko: ['파라마타', '파라마따', 'parramatta'] }, { en: 'Westmead', ko: ['웨스트미드', 'westmead'] },
  { en: 'Blacktown', ko: ['블랙타운', 'blacktown'] }, { en: 'Castle Hill', ko: ['캐슬힐', '캐슬 힐', 'castle hill'] }, { en: 'Baulkham Hills', ko: ['보컴힐', '볼컴힐', 'baulkham hills'] },
  { en: 'Campsie', ko: ['캠시', '캠프시', '캠씨', 'campsie'] }, { en: 'Belmore', ko: ['벨모어', 'belmore'] }, { en: 'Lakemba', ko: ['라켐바', 'lakemba'] },
  { en: 'Canterbury', ko: ['캔터베리', 'canterbury'] }, { en: 'Bankstown', ko: ['뱅크스타운', 'bankstown'] },
  { en: 'Hurstville', ko: ['허스트빌', 'hurstville'] }, { en: 'Kogarah', ko: ['코가라', 'kogarah'] }, { en: 'Rockdale', ko: ['락데일', '록데일', 'rockdale'] },
  { en: 'Arncliffe', ko: ['안클리프', '아른클리프', 'arncliffe'] }, { en: 'Liverpool', ko: ['리버풀', 'liverpool'] },
];
const VIC = [
  { en: 'Melbourne', ko: ['멜번시티', '멜번 시티', '멜버른시티', '멜번cbd', '시티', 'melbourne cbd'], t: 1 },
  { en: 'Southbank', ko: ['사우스뱅크', '싸우스뱅크', 'southbank'] }, { en: 'Docklands', ko: ['도클랜드', '독랜드', 'docklands'] },
  { en: 'Carlton', ko: ['칼튼', 'carlton'] }, { en: 'North Melbourne', ko: ['노스멜번', '노스 멜번', 'north melbourne'] }, { en: 'West Melbourne', ko: ['웨스트멜번', 'west melbourne'] },
  { en: 'South Melbourne', ko: ['사우스멜번', 'south melbourne'] }, { en: 'South Yarra', ko: ['사우스야라', '사우스 야라', 'south yarra'] },
  { en: 'Richmond', ko: ['리치몬드', 'richmond'] }, { en: 'Hawthorn', ko: ['호손', '호쏜', 'hawthorn'] }, { en: 'Kew', ko: ['kew'] },
  { en: 'Camberwell', ko: ['캠버웰', 'camberwell'] }, { en: 'Box Hill', ko: ['박스힐', '박스 힐', 'box hill'] }, { en: 'Blackburn', ko: ['블랙번', 'blackburn'] },
  { en: 'Doncaster', ko: ['돈카스터', '동카스터', 'doncaster'] }, { en: 'Burwood', ko: ['버우드', 'burwood'] }, { en: 'Mount Waverley', ko: ['마운트웨이버리', '마운트 웨이버리', 'mount waverley'] },
  { en: 'Glen Waverley', ko: ['글렌웨이버리', '글렌 웨이버리', '글렌웨이블리', 'glen waverley'] }, { en: 'Clayton', ko: ['클레이튼', '클레이턴', 'clayton'] },
  { en: 'Oakleigh', ko: ['오클리', 'oakleigh'] }, { en: 'Carnegie', ko: ['카네기', 'carnegie'] }, { en: 'Caulfield', ko: ['콜필드', '코필드', 'caulfield'] },
  { en: 'Malvern', ko: ['말번', '몰번', 'malvern'] }, { en: 'St Kilda', ko: ['세인트킬다', '세인트 킬다', 'st kilda'] }, { en: 'Brunswick', ko: ['브런즈윅', '브런스윅', 'brunswick'] },
  { en: 'Footscray', ko: ['풋스크레이', 'footscray'] }, { en: 'Sunshine', ko: ['선샤인', 'sunshine'], t: 1 }, { en: 'Preston', ko: ['프레스톤', '프레스턴', 'preston'] },
  { en: 'Bundoora', ko: ['번두라', 'bundoora'] }, { en: 'Springvale', ko: ['스프링베일', 'springvale'] }, { en: 'Dandenong', ko: ['단데농', '댄디농', 'dandenong'] },
  { en: 'Ringwood', ko: ['링우드', 'ringwood'] }, { en: 'Point Cook', ko: ['포인트쿡', '포인트 쿡', 'point cook'] }, { en: 'Werribee', ko: ['웨리비', 'werribee'] },
];
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const build = list => { const out = []; for (const s of list) for (const k of s.ko) { const key = k.toLowerCase(); out.push({ en: s.en, t: !!s.t, not: s.not || '', key, len: key.length, ascii: /^[a-z0-9 ]+$/.test(key) }); } return out.sort((a, b) => b.len - a.len); };
const TABLE = { nsw: build(NSW), vic: build(VIC) };
const AWAY = /^\s?(까지|에서\s?\d|방면|방향|행\b|쪽으로|근처까지)/;   // 이름 바로 뒤가 거리 설명이면 그 집의 동네가 아니다

// 글자에서 동네 하나 찾기 → { en } 또는 null.  inBody: 본문(제목 전용 이름 · 거리 설명은 건너뛴다)
function scan(text, entries, inBody) {
  const t = String(text || '').toLowerCase(); if (!t) return null;
  const taken = [];   // 이미 긴 이름이 차지한 자리(짧은 이름이 그 안에서 다시 맞지 않게)
  let best = null;
  for (const e of entries) {
    let from = 0;
    while (true) {
      const i = t.indexOf(e.key, from); if (i < 0) break; from = i + 1;
      const j = i + e.key.length;
      if (e.ascii && ((i > 0 && /[a-z]/.test(t[i - 1])) || (j < t.length && /[a-z]/.test(t[j])))) continue;   // 영문은 단어 경계
      if (taken.some(([a, b]) => i < b && j > a)) continue;
      if (e.t && i > 0 && /[\p{L}\p{N}]/u.test(t[i - 1])) continue;   // 짧은 이름은 낱말의 처음일 때만('멜로즈'의 '로즈'는 아니다)
      if (e.not && j < t.length && e.not.includes(t[j])) continue;
      taken.push([i, j]);
      if (e.t && inBody) continue;
      if (inBody && AWAY.test(t.slice(j, j + 8))) continue;
      if (!best || i < best.i) best = { i, en: e.en };
    }
  }
  return best ? { en: best.en } : null;
}
// 제목 → 본문 앞 400자 순서로 찾는다. state: 'nsw' | 'vic' (그 밖의 주는 null)
function locate(title, body, state) {
  const entries = TABLE[String(state || '').toLowerCase()]; if (!entries) return null;
  return scan(title, entries, false) || scan(String(body || '').slice(0, 400), entries, true);
}
module.exports = { locate, NSW, VIC };
