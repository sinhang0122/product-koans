// ════════════════════════════════════════════════════════════════════
//  KoAus · Local Analytics — 14일 가중치 기반 지역 활동 분석 + 4슬롯 배너 분배
//  - localStorage 'koaus-analytics-v1' = [{ ts, state }, ...]
//  - 자동 기록: 페이지 진입 시 ?state= 파라미터를 1회 push
//  - 14일 초과 데이터는 자동 만료 정리
//  - hero-banner 슬롯 4개 배분:
//      · 단일 지역 비중 ≥ 80% → 4개 모두 해당 지역
//      · 그 외 → 비율 그대로 4개 슬롯 분배 (largest remainder rounding)
//  - 모바일·데스크톱 동일 작동 (localStorage 기반, Firestore 의존 없음)
// ════════════════════════════════════════════════════════════════════
(function () {
  if (typeof window === 'undefined' || window.koausAnalytics) return;

  const KEY = 'koaus-analytics-v1';
  const WINDOW_MS = 14 * 24 * 60 * 60 * 1000;   // 14 일
  const MAX_RECORDS = 500;                       // 무한 누적 방지

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }
  function save(arr) {
    try { localStorage.setItem(KEY, JSON.stringify(arr)); } catch (_) {}
  }
  function trimWindow(arr) {
    const cutoff = Date.now() - WINDOW_MS;
    return arr.filter(r => r && typeof r.ts === 'number' && r.ts >= cutoff)
              .slice(-MAX_RECORDS);   // 최근 N 개만
  }

  function record(state) {
    const s = String(state || '').toLowerCase().trim();
    if (!s) return;
    const arr = trimWindow(load());
    arr.push({ ts: Date.now(), state: s });
    save(arr);
  }

  // 최근 14일 데이터의 지역별 빈도 → 비율
  function getDistribution() {
    const arr = trimWindow(load());
    save(arr);   // 만료 데이터 정리 (read 시 자동)
    const counts = {};
    arr.forEach(r => { counts[r.state] = (counts[r.state] || 0) + 1; });
    const total = arr.length;
    if (!total) return { total: 0, ratios: {}, sortedStates: [] };
    const ratios = {};
    Object.keys(counts).forEach(k => { ratios[k] = counts[k] / total; });
    const sortedStates = Object.keys(counts).sort((a, b) => counts[b] - counts[a]);
    return { total, ratios, counts, sortedStates };
  }

  // N 개 슬롯을 지역 비율로 분배 (largest remainder rounding)
  //  · 단일 지역 비중 >= 80% → 모두 해당 지역
  //  · 데이터 없음 → 빈 배열
  function allocateSlots(slotCount) {
    const N = Math.max(1, Math.min(8, slotCount | 0));
    const { total, ratios, sortedStates } = getDistribution();
    if (!total) return [];
    // 독점 80% 룰
    const top = sortedStates[0];
    if (ratios[top] >= 0.80) return Array(N).fill(top);
    // 비율 분배 — largest remainder
    const raw = sortedStates.map(s => ({ state: s, share: ratios[s] * N }));
    const floors = raw.map(r => ({ state: r.state, base: Math.floor(r.share), rem: r.share - Math.floor(r.share) }));
    let used = floors.reduce((a, r) => a + r.base, 0);
    floors.sort((a, b) => b.rem - a.rem);
    let i = 0;
    while (used < N && i < floors.length) { floors[i].base += 1; used += 1; i += 1; }
    // 결과 배열 — 비중 큰 지역 먼저 채우기
    const out = [];
    sortedStates.forEach(s => {
      const item = floors.find(f => f.state === s);
      for (let k = 0; k < item.base; k++) out.push(s);
    });
    return out.slice(0, N);
  }

  // ── 광고 타겟팅 점수 적립 (koaus_state_scores) ──
  //   · hero-banner.js(통합 배너 — 유저 성향 주 판정)가 읽는 단일 소스
  //     쓰기는 이 파일이 전 페이지에서 전담 (배너 모듈은 읽기 전용)
  //   · 21일 반감기 지수 감쇠 — 이사 등으로 주 이용 주가 바뀌면 자연 전환
  const SCORE_KEY = 'koaus_state_scores';
  const SCORE_STATES = ['nsw', 'vic', 'qld', 'wa', 'sa', 'tas', 'act', 'nt'];
  const SCORE_HALF_LIFE_MS = 21 * 24 * 60 * 60 * 1000;
  function recordAdScore(state) {
    if (SCORE_STATES.indexOf(state) === -1) return;
    try {
      const now = Date.now();
      const raw = localStorage.getItem(SCORE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      const scores = (parsed && typeof parsed === 'object') ? parsed : {};
      const cur = scores[state] || { score: 0, last: 0 };
      // 12-16c(사용자 12-16 "왜 0.99로 줄어 안줄고 그냥 그대로 1점으로" · "지금처럼 그대로 가되 점수는 소수점 안나오게"): 점수는 언제나 정수.
      //   전에는 시간이 흐르는 만큼 조금씩 줄어(21일에 절반) 1점이 적히자마자 0.99…가 되고, 기준 1점에 못 미쳐 다음 화면부터 빠졌다.
      //   이제 21일 동안은 그대로 두고, 21일이 지날 때마다 절반으로(소수점은 버린다: 1 → 0, 5 → 2 → 1 → 0). hero-banner.js · marquee.js 의 읽는 셈과 같아야 한다.
      const decayed = Math.floor((Number(cur.score) || 0) * (cur.last ? Math.pow(0.5, Math.floor(Math.max(0, now - cur.last) / SCORE_HALF_LIFE_MS)) : 1));
      scores[state] = { score: decayed + 1, last: now };
      localStorage.setItem(SCORE_KEY, JSON.stringify(scores));
    } catch (_) {}
  }

  // ── 자동 기록 — 페이지 진입 시 ?state= 파라미터 1회 push ──
  try {
    const params = new URLSearchParams(location.search);
    const state = (params.get('state') || params.get('id') || '').toLowerCase();
    if (state) { record(state); recordAdScore(state); }
  } catch (_) {}

  window.koausAnalytics = { record, getDistribution, allocateSlots, recordAdScore };
})();
