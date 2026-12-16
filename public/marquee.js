// ════════════════════════════════════════════════════════════════════
//  KoAus · 전광판(Marquee) 공지사항 롤링 배너
//  - 각 페이지 기존 <section class="notice-section">을 hydrate (새 DOM 생성 )
//  - 데이터 출처: Firestore notices (admin.html ① 공지사항 등록)
//  - 필드 매핑: text → 본문, link → 클릭 시 이동 URL (있으면 새 탭, 없으면 클릭 비활성)
//  - 우 → 좌 끊임없는 흐름 (CSS @keyframes koaus-marquee)
//  - 호버 시 일시정지(CSS :hover) · ‹/› 버튼: 즉시 다음/이전 항목으로 우측 재등장
// ════════════════════════════════════════════════════════════════════
import './koaus-appcheck-init.js';   // App Check 공용 init — 자체 init 없는 페이지의 Enforce 차단 방지 (전 페이지 커버)
import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-app.js';
import { getFirestore, collection, query, orderBy, limit, onSnapshot, doc, getDoc } from 'https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCamqnt0bNUD9uz1N5BbCuQjSkWLSpPqlU',
  authDomain: 'koaus-f564c.firebaseapp.com',
  projectId: 'koaus-f564c',
  storageBucket: 'koaus-f564c.firebasestorage.app',
  messagingSenderId: '663988594088',
  appId: '1:663988594088:web:ef30c2fd557407b00b299d',
  measurementId: 'G-DERZ9MTKPL',
};

// 옛 24h 숨기기(X 버튼) localStorage 잔재 정리 — 닫기 기능 자체가 폐지됨 (2026-06)
try { localStorage.removeItem('koaus-dismissed-ads'); } catch (_) {}

// ── 주(state) 타겟팅 — hero-banner.js 와 동일 로직 (성향 주 → ?state= → 없으면 전역) ──
//   · koaus_state_scores(21일마다 절반 · 정수 · 기준 1 — hero-banner.js 와 같다) 읽기 전용, koaus_state_override 강제, ?state= 폴백.
function currentState() {
  try { return (new URLSearchParams(location.search).get('state') || '').toLowerCase(); }
  catch (_) { return ''; }
}
const TARGET_STATES = ['nsw', 'vic', 'qld', 'wa', 'sa', 'tas', 'act', 'nt'];
const SCORE_HALF_LIFE_MS = 21 * 86400000;
const SCORE_MIN = 1;   // 12-16c(사용자 "공지도 기준을 1로 … 히어로배너를 기준으로"): hero-banner.js 와 같은 값
function dominantState() {
  try {
    const ov = JSON.parse(localStorage.getItem('koaus_state_override') || 'null');
    if (TARGET_STATES.indexOf(ov) !== -1) return ov;
  } catch (_) {}
  try {
    const raw = JSON.parse(localStorage.getItem('koaus_state_scores') || '{}') || {};
    const now = Date.now();
    let best = null, bestVal = 0, bestLast = 0;
    TARGET_STATES.forEach(s => {
      const e = raw[s];
      if (!e) return;
      // 12-16c(사용자 12-16 "왜 0.99로 줄어 안줄고 그냥 그대로 1점으로" · "지금처럼 그대로 가되 점수는 소수점 안나오게"): 정수 점수 — 21일 동안 그대로, 21일마다 절반(소수점 버림). local-analytics.js 의 적립과 같은 셈
      const v = Math.floor((Number(e.score) || 0) * (e.last ? Math.pow(0.5, Math.floor(Math.max(0, now - e.last) / SCORE_HALF_LIFE_MS)) : 1));
      if (v > bestVal || (v > 0 && v === bestVal && (e.last || 0) > bestLast)) { bestVal = v; best = s; bestLast = e.last || 0; }   // 12-16c: 정수라 같은 점수가 생긴다 — 그때는 더 최근에 적힌 주(전에는 덜 줄어든 쪽이 이겼으니 결과가 같다)
    });
    if (best && bestVal >= SCORE_MIN) return best;
  } catch (_) {}
  return null;
}
let _targetState;
function targetState() {
  if (_targetState === undefined) {
    const cs = currentState();
    _targetState = dominantState() || (TARGET_STATES.indexOf(cs) !== -1 ? cs : '') || '';
  }
  return _targetState;
}

function start() {
  // 2026-10 홈 임베드(iframe ?embed=1): 전광판은 부모 페이지가 담당 — fetch·애니메이션 생략
  if (document.documentElement.classList.contains('koaus-embed')) return;
  const $row     = document.getElementById('tickerRow');
  const $track   = document.getElementById('tickerTrack');
  const $item    = document.getElementById('tickerItem');
  const $sponsor = document.getElementById('tickerSponsor');
  const $content = document.getElementById('tickerContent');
  const $arrow   = document.getElementById('tickerArrow');
  const $prev    = document.getElementById('tickerPrev');
  const $next    = document.getElementById('tickerNext');
  if (!$row || !$track || !$item) return;  // notice-section 없는 페이지면 조용히 종료

  // ── X 닫기 버튼 — 전면 제거 (지시 2/3 · CLAUDE.md 상단 컴포넌트 배치 규격) ──
  //   · 옛 동적 inject 패턴 폐기 — 유저가 공지를 닫지 못하도록 원천 차단.
  //   · ‹/› 이전·다음 슬라이드 내비게이션만 유지.
  //   · 옛 .ticker-dismiss 마크업이 잔존하더라도 안전하게 제거 (사이드이펙트 0).
  const $navGroup = $row.querySelector('.ticker-nav-group');
  if ($navGroup) {
    $navGroup.querySelectorAll('.ticker-dismiss').forEach(b => b.remove());
  }
  const items = [];
  let idx = 0;

  function render() {
    const t = items[idx];
    if (!t) return;
    // sponsor 라벨 — admin 등록 시 입력한 광고주/게시자명, 비어있으면 '공지' 폴백
    if ($sponsor) $sponsor.textContent = t.sponsor || '공지';
    if ($content) $content.textContent = t.content || '';
    if ($arrow && $item) {
      if (t.linkUrl) {
        $item.setAttribute('href', t.linkUrl);
        $item.setAttribute('target', '_blank');
        $item.setAttribute('rel', 'noopener noreferrer');
        $arrow.textContent = '↗';
      } else {
        $item.removeAttribute('href');
        $item.removeAttribute('target');
        $item.removeAttribute('rel');
        $arrow.textContent = '';
      }
    }
  }
  // 현재 흐르는 배너를 즉시 화면 밖으로 치우고 우측 끝에서 다시 등장시킴
  function restart() {
    $track.style.animation = 'none';
    void $track.offsetWidth;  // reflow 강제
    $track.style.animation = '';
  }
  function jump(delta) {
    if (!items.length) return;
    idx = (idx + delta + items.length) % items.length;
    render();
    restart();
  }

  // 한 사이클(우→좌 한 번)이 끝날 때마다 다음 항목으로 자동 전환
  $track.addEventListener('animationiteration', () => {
    if (items.length <= 1) return;
    idx = (idx + 1) % items.length;
    render();
  });
  if ($prev) $prev.addEventListener('click', () => jump(-1));
  if ($next) $next.addEventListener('click', () => jump(+1));

  // ── 깜빡임 방지: 기본 문구 저장 + 직전 방문 공지(cache) 즉시 렌더 ──
  const MARQUEE_CACHE = 'koaus_marquee_cache_v1';
  const DEFAULT_SPONSOR = $sponsor ? $sponsor.textContent : '';
  const DEFAULT_CONTENT = $content ? $content.textContent : '';
  function restoreDefault() {
    if ($sponsor) $sponsor.textContent = DEFAULT_SPONSOR;
    if ($content) $content.textContent = DEFAULT_CONTENT;
    if ($item)  { $item.removeAttribute('href'); $item.removeAttribute('target'); $item.removeAttribute('rel'); }
    if ($arrow)   $arrow.textContent = '';
  }
  try {
    const cachedNotices = JSON.parse(localStorage.getItem(MARQUEE_CACHE) || '[]');
    if (Array.isArray(cachedNotices) && cachedNotices.length) {
      cachedNotices.forEach(t => items.push(t));
      idx = 0; render();
    }
  } catch (_) {}

  // Firestore notices 구독 — text → content, link → linkUrl 매핑
  //   · 데이터 0건이면 페이지에 박힌 기본 문구 유지
  //   · limit 20 — firestore.rules limitedList() 와 일치
  try {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    const db  = getFirestore(app);
    // 마퀴 흐름 시간 — admin (지시 7/7) 이 app_settings/timings 에서 설정. 기본 10s.
    //   · best-effort fetch — 실패 시 CSS 기본 (animation: 10s) 유지
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'app_settings', 'timings'));
        if (snap.exists()) {
          const v = snap.data();
          const sec = Number(v && v.marqueeDurationSec);
          if (Number.isFinite(sec) && sec >= 5 && sec <= 300) {
            $track.style.animationDuration = sec + 's';
          }
        }
      } catch (_) {}
    })();
    onSnapshot(
      query(collection(db, 'notices'), orderBy('createdAt', 'desc'), limit(20)),
      snap => {
        // 닫기(X)/dismiss 기능 없음 — 텍스트 있는 공지는 무조건 노출 (정책)
        // 정렬: priority asc(낮을수록 앞 — admin 카드 2 ▲/▼ 순서) → 동률 시 createdAt desc(최신 우선)
        //   · priority 없는 옛 공지는 100(폼 기본값)으로 간주 — 마이그레이션 불필요
        const _pri = d => (typeof d.priority === 'number' ? d.priority : 100);
        const _ts  = d => (d.createdAt && typeof d.createdAt.toMillis === 'function') ? d.createdAt.toMillis() : 0;
        const ts = targetState();   // 현재 유저의 타겟 주 (성향→?state→전역)
        const next = snap.docs
          .map(d => ({ id: d.id, data: d.data() }))
          .filter(({ data }) => {
            if (!data || !(data.text || '').trim()) return false;
            const ns = (data.state || '').toLowerCase();
            return !ns || ns === 'all' || ns === ts;   // state 없음/all=전역(하위호환), 특정 주는 일치 시만
          })
          .sort((a, b) => (_pri(a.data) - _pri(b.data)) || (_ts(b.data) - _ts(a.data)))
          .map(({ id, data }) => ({
            id,
            sponsor: (data.sponsor || '').trim() || '공지',
            content: data.text,
            linkUrl: (data.link || '').trim() || '',
          }));
        try {
          if (next.length) localStorage.setItem(MARQUEE_CACHE, JSON.stringify(next));
          else localStorage.removeItem(MARQUEE_CACHE);
        } catch (_) {}
        items.length = 0;
        next.forEach(t => items.push(t));
        if (!items.length) {
          // ─── A-1 재진단 (배치) ─ '메인 OK / 섹션 X' 원인 수정 ──────────
          //   옛: items 0 일 때 notice-section 자체를 display:none 처리
          //       → 섹션 페이지 App Check race condition 또는 빈 결과 도착 시
          //         기본 마크업 안내 텍스트("숙소·구인구직·차량 ...")까지 함께 사라짐.
          //       → 메인은 App Check 없어 데이터 즉시 도착 → render 정상,
          //         섹션은 빈 결과 가능성으로 hide 발동 → 영구 안 보임.
          //   해결: hide 호출 제거. items 0 이면 기본 마크업(line 445 ticker-content) 그대로 유지.
          //         사용자 진입 시 항상 최소한의 안내 텍스트 노출 보장.
          restoreDefault();   // 캐시로 그려졌던 옛 공지 잔상 제거 → 기본 문구 복원
          return;
        }
        if (idx >= items.length) idx = 0;
        render();
      },
      err => console.warn('[marquee] notices 구독 실패 — 기본 문구 유지', err)
    );
  } catch (e) {
    console.warn('[marquee] Firestore 초기화 실패', e);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', start, { once: true });
} else {
  start();
}
