'use strict';
// 배포 전 확인용(네트워크 · 키 없음):  node test-yt.js  → 끝줄 "12-14b yt OK — <n>"
const assert = require('assert');
const YT = require('./yt');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
const UC = 'UC' + 'a'.repeat(22);
// 관리자가 넣은 글자
ok(YT.parseChannelInput(UC).id === UC, 'UC id');
ok(YT.parseChannelInput(' https://www.youtube.com/channel/' + UC + '/videos ').id === UC, 'channel 주소');
ok(YT.parseChannelInput('https://www.youtube.com/@koaus').handle === '@koaus', '@ 주소');
ok(YT.parseChannelInput('youtube.com/@koaus/shorts').handle === '@koaus', 'https 없이');
ok(YT.parseChannelInput('https://m.youtube.com/@koaus?si=x').handle === '@koaus', '모바일 주소');
ok(YT.parseChannelInput('@호주살이').handle === '@호주살이', '한글 @이름');
ok(YT.parseChannelInput('https://www.youtube.com/%40%ED%98%B8%EC%A3%BC%EC%82%B4%EC%9D%B4').handle === '@호주살이', '주소에 든 한글');
for (const bad of ['', '   ', 'koaus', 'https://example.com/@koaus', 'https://www.youtube.com/watch?v=abcdefghijk', 'https://www.youtube.com/channel/UCshort', '@a', 'https://youtu.be/abcdefghijk'])
  ok(YT.parseChannelInput(bad) === null, '받지 않는 글자: ' + bad);
// 길이
ok(YT.isoDurSec('PT45S') === 45 && YT.isoDurSec('PT1M') === 60 && YT.isoDurSec('PT1M5S') === 65 && YT.isoDurSec('PT1H2M3S') === 3723 && YT.isoDurSec('P1DT1S') === 86401, '길이 읽기');
ok(YT.isoDurSec('P0D') === 0 && YT.isoDurSec('') === 0 && YT.isoDurSec('x') === 0 && YT.isoDurSec(null) === 0, '읽지 못하는 길이는 0');
// 채널
const chJson = { items: [{ id: UC, snippet: { title: '  견본\n채널  ' }, contentDetails: { relatedPlaylists: { uploads: 'UU' + 'a'.repeat(22) } } }] };
ok(JSON.stringify(YT.pickChannel(chJson)) === JSON.stringify({ id: UC, title: '견본 채널', uploads: 'UU' + 'a'.repeat(22) }), '채널 읽기');
ok(YT.pickChannel({ items: [] }) === null && YT.pickChannel(null) === null && YT.pickChannel({ items: [{ id: 'x' }] }) === null && YT.pickChannel({ items: [{ id: UC, contentDetails: {} }] }) === null, '채널이 없거나 모양이 다르면 null');
// 올린 영상
const up = YT.pickUploads({ items: [
  { snippet: { title: '영상 하나', publishedAt: '2026-12-01T00:00:00Z', resourceId: { videoId: 'vidAAAAAAA1' } }, contentDetails: { videoId: 'vidAAAAAAA1', videoPublishedAt: '2026-12-10T01:02:03Z' } },
  { snippet: { title: '영상 둘', publishedAt: '2026-12-09T00:00:00Z', resourceId: { videoId: 'vidAAAAAAA2' } } },
  { snippet: { title: '같은 영상', resourceId: { videoId: 'vidAAAAAAA1' } } },
  { snippet: { title: '이상한 id', resourceId: { videoId: 'bad id!' } } }, {}] });
ok(up.length === 2 && up[0].videoId === 'vidAAAAAAA1' && up[0].publishedMs === Date.parse('2026-12-10T01:02:03Z') && up[1].publishedMs === Date.parse('2026-12-09T00:00:00Z') && up[1].title === '영상 둘', '올린 영상 읽기(겹치는 것 · 이상한 id 는 뺀다)');
ok(YT.pickUploads(null).length === 0 && YT.pickUploads({}).length === 0, '빈 답');
// 영상 정보
const info = YT.pickVideos({ items: [
  { id: 'vidAAAAAAA1', snippet: { title: '짧은 영상', liveBroadcastContent: 'none' }, contentDetails: { duration: 'PT45S' }, status: { privacyStatus: 'public', embeddable: true } },
  { id: 'vidAAAAAAA2', snippet: { title: '긴 영상' }, contentDetails: { duration: 'PT12M' }, status: { privacyStatus: 'public', embeddable: true } },
  { id: 'vidAAAAAAA3', snippet: { title: '막힌 영상' }, contentDetails: { duration: 'PT30S' }, status: { privacyStatus: 'public', embeddable: false } },
  { id: 'vidAAAAAAA4', snippet: { title: '비공개' }, contentDetails: { duration: 'PT30S' }, status: { privacyStatus: 'unlisted', embeddable: true } },
  { id: 'vidAAAAAAA5', snippet: { title: '생방송', liveBroadcastContent: 'live' }, contentDetails: { duration: 'P0D' }, status: { privacyStatus: 'public', embeddable: true } },
  { id: 'vidAAAAAAA6', snippet: { title: '딱 60초' }, contentDetails: { duration: 'PT1M' }, status: { privacyStatus: 'public' } }] });
const show = (id, kind) => YT.okToShow(info.get(id), kind, 60);
ok(show('vidAAAAAAA1', 'shorts') && show('vidAAAAAAA1', 'all'), '짧은 공개 영상은 올린다');
ok(!show('vidAAAAAAA2', 'shorts') && show('vidAAAAAAA2', 'all'), "긴 영상은 '모든 영상'일 때만");
ok(!show('vidAAAAAAA3', 'all') && !show('vidAAAAAAA4', 'all') && !show('vidAAAAAAA5', 'all'), '넣을 수 없는 영상 · 공개가 아닌 영상 · 생방송은 올리지 않는다');
ok(show('vidAAAAAAA6', 'shorts') && info.get('vidAAAAAAA6').embeddable === true, '60초는 올린다(넣을 수 있는지 적혀 있지 않으면 된다고 본다)');
ok(!YT.okToShow(undefined, 'all', 60), '정보가 없는 영상은 올리지 않는다');
console.log('12-14b yt OK — ' + n);
