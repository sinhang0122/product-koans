'use strict';
// ═══════════════════════════════════════════════════════════════════
//  KoAus · 유튜브 채널의 새 영상 가져오기 — 셈만 하는 부분(12-14b). 네트워크 · Firestore 는 index.js 가 한다.
//  - YouTube 가 제공하는 공식 연결(YouTube Data API v3)만 쓴다. 채널의 RSS 주소(/feeds/videos.xml)는 쓰지 않는다 —
//    YouTube 의 robots.txt 가 그 주소를 로봇에게 막아 두었다(12-14 에 읽기 도구가 그 이유로 거절당했다).
//  - 쓰는 호출(각 1 단위, 하루 기본 한도 10,000 단위):
//      channels.list      part=snippet,contentDetails  id=UC… | forHandle=@…   → 채널 이름 · '올린 영상' 재생목록(uploads)
//      playlistItems.list part=snippet,contentDetails  playlistId=<uploads>    → 최근에 올린 영상(새 것부터)
//      videos.list        part=snippet,contentDetails,status  id=a,b,c         → 길이 · 공개 여부 · 다른 사이트에 넣을 수 있는지
//  - 키는 서버에만 있다(Secret Manager 의 YT_API_KEY). 이 파일은 키를 모른다.
// ═══════════════════════════════════════════════════════════════════
const UC_RE = /^UC[A-Za-z0-9_-]{22}$/;
const VID_RE = /^[A-Za-z0-9_-]{6,20}$/;

// 관리자가 넣은 글자 → { id: 'UC…' } | { handle: '@…' } | null
//   받는 모양: UC… / https://www.youtube.com/channel/UC… / https://www.youtube.com/@핸들 / @핸들
function parseChannelInput(q) {
  let s = String(q == null ? '' : q).trim().slice(0, 300);
  if (!s) return null;
  if (UC_RE.test(s)) return { id: s };
  if (/^@/.test(s)) { const h = s.split(/[\s/?#]/)[0]; return /^@[^\s/?#]{3,60}$/.test(h) ? { handle: h } : null; }
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch (_) { return null; }
  if (!/^(www\.|m\.)?youtube\.com$/i.test(u.hostname)) return null;
  let p = u.pathname;
  try { p = decodeURIComponent(p); } catch (_) { /* 그대로 */ }
  const seg = p.split('/').filter(Boolean);
  if (seg[0] === 'channel' && UC_RE.test(seg[1] || '')) return { id: seg[1] };
  if (seg[0] && /^@[^\s/?#]{3,60}$/.test(seg[0])) return { handle: seg[0] };
  return null;
}

// ISO 8601 길이(PT1M5S · PT45S · PT1H2M · P1DT2H · P0D) → 초. 읽지 못하면 0
function isoDurSec(d) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(d || ''));
  if (!m) return 0;
  return (Number(m[1]) || 0) * 86400 + (Number(m[2]) || 0) * 3600 + (Number(m[3]) || 0) * 60 + (Number(m[4]) || 0);
}

const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

// channels.list 의 답 → { id, title, uploads } | null
function pickChannel(json) {
  const it = json && Array.isArray(json.items) ? json.items[0] : null;
  if (!it || !UC_RE.test(String(it.id || ''))) return null;
  const uploads = String((((it.contentDetails || {}).relatedPlaylists || {}).uploads) || '');
  if (!/^[A-Za-z0-9_-]{10,60}$/.test(uploads)) return null;
  return { id: it.id, title: str((it.snippet || {}).title, 100), uploads };
}

// playlistItems.list 의 답 → [{ videoId, title, publishedMs }] (받은 순서 그대로 — 새 것부터)
function pickUploads(json) {
  const out = [], seen = new Set();
  for (const it of (json && Array.isArray(json.items) ? json.items : [])) {
    const cd = it.contentDetails || {}, sn = it.snippet || {};
    const id = String(cd.videoId || ((sn.resourceId || {}).videoId) || '');
    if (!VID_RE.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ videoId: id, title: str(sn.title, 200), publishedMs: Date.parse(cd.videoPublishedAt || sn.publishedAt || '') || 0 });
  }
  return out;
}

// videos.list 의 답 → Map(videoId → { sec, isPublic, embeddable, live, title })
function pickVideos(json) {
  const out = new Map();
  for (const it of (json && Array.isArray(json.items) ? json.items : [])) {
    const id = String(it.id || '');
    if (!VID_RE.test(id)) continue;
    const st = it.status || {}, sn = it.snippet || {};
    const lb = String(sn.liveBroadcastContent || 'none');
    out.set(id, { sec: isoDurSec((it.contentDetails || {}).duration), isPublic: st.privacyStatus === 'public', embeddable: st.embeddable !== false, live: lb === 'live' || lb === 'upcoming', title: str(sn.title, 200) });
  }
  return out;
}

// 홈 영상 칸에 올릴 수 있는가 — 공개 · 다른 사이트에 넣을 수 있음 · 생방송 아님 · 길이를 앎. kind 'shorts' 면 maxSec 초 이하만
function okToShow(info, kind, maxSec) {
  if (!info || !info.isPublic || !info.embeddable || info.live || !(info.sec > 0)) return false;
  return kind === 'all' || info.sec <= maxSec;
}

module.exports = { UC_RE, VID_RE, parseChannelInput, isoDurSec, pickChannel, pickUploads, pickVideos, okToShow };
