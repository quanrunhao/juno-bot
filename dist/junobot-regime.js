/* Juno Bot 장세 판별기 (단독 번들) — core.js + mix.js + JunoRegime. 브라우저: <script src="junobot-regime.js">, node: require().
   거래량 가중 밴드(vwb)는 Uptrick "Volume Weighted Bands"(CC BY-SA 4.0, © Uptrick)에서 옮겨 온 것이다. 출처 표시를 지우지 말 것. */
(function (G) {
  "use strict";
  var __core, __mix;
  (function () { var module = { exports: {} }, exports = module.exports; var window = undefined;
/* Juno Bot 핵심 계산: 엘리게이터 + 원웨이 장세 판별. 화면과 서버(node)에서 똑같이 쓴다. */
(function (root) {
  'use strict';
  // 엘리게이터 기본값은 Juno Chart와 같다: 턱 13/8, 이빨 8/5, 입술 5/3 (RMA, 중간가 기준)
  function rma(v, p) {
    var o = new Array(v.length).fill(null), prev = null, sum = 0;
    for (var i = 0; i < v.length; i++) {
      if (i < p - 1) { sum += v[i]; continue; }
      if (i === p - 1) { sum += v[i]; prev = sum / p; }
      else prev = (prev * (p - 1) + v[i]) / p;
      o[i] = prev;
    }
    return o;
  }
  function shift(a, n) { var o = new Array(a.length).fill(null); for (var i = n; i < a.length; i++) o[i] = a[i - n]; return o; }
  function sma(v, p) {
    var o = new Array(v.length).fill(null), s = 0;
    for (var i = 0; i < v.length; i++) { s += v[i]; if (i >= p) s -= v[i - p]; if (i >= p - 1) o[i] = s / p; }
    return o;
  }
  function vwma(c, v, p) {   // 거래량 가중 이동평균
    var o = new Array(c.length).fill(null), sv = 0, scv = 0;
    for (var i = 0; i < c.length; i++) {
      sv += v[i]; scv += c[i] * v[i];
      if (i >= p) { sv -= v[i - p]; scv -= c[i - p] * v[i - p]; }
      if (i >= p - 1) o[i] = sv > 0 ? scv / sv : null;
    }
    return o;
  }
  function rsi(c, p) {            // 와일더 RSI: 상승폭·하락폭의 평활 평균(rma)으로 계산
    var n = c.length, up = new Array(n).fill(0), dn = new Array(n).fill(0), i, o = new Array(n).fill(null);
    for (i = 1; i < n; i++) { var df = c[i] - c[i - 1]; up[i] = df > 0 ? df : 0; dn[i] = df < 0 ? -df : 0; }
    var ru = rma(up.slice(1), p), rd = rma(dn.slice(1), p);
    for (i = 0; i < ru.length; i++) if (ru[i] != null) o[i + 1] = rd[i] === 0 ? 100 : 100 - 100 / (1 + ru[i] / rd[i]);
    return o;
  }
  function alligator(d, P) {
    P = Object.assign({ jl: 13, jo: 8, tl: 8, to: 5, ll: 5, lo: 3 }, P || {});
    var m = d.h.map(function (h, i) { return (h + d.l[i]) / 2; });
    return { jaw: shift(rma(m, P.jl), P.jo), teeth: shift(rma(m, P.tl), P.to), lips: shift(rma(m, P.ll), P.lo) };
  }
  /* 장세 판별. 봉마다 { s: 'down'|'up'|'none' , ev: 'start'|'end'|null } 를 돌려준다.
     시작: 최근 n봉 중 m봉 이상이 세 선 전부의 아래(위)에서 마감하고, 지금 봉도 그렇다.
     기울기(sk)·입 벌림(gk)·거래량(vk)은 0이면 끔. 해제 후 cool봉은 새 시작 금지. minMin분 이하로 끝난 원웨이는 시작·해제 모두 삭제(0이면 끔). only='down'|'up' 이면 그 방향만 본다.
     order=true 면 선 순서도 정렬돼야 시작(하락: 입술<이빨<턱, 상승: 반대) — 선이 엉킨 구간의 헛시작을 줄인다.
     해제: 턱(Jaw)을 반대로 뚫으면 끝. brk: 'close'(종가 마감) | 'touch'(꼬리만 닿아도), hold: 연속 몇 봉 */
  function regime(d, A, P) {
    P = Object.assign({ n: 12, m: 10, brk: 'close', hold: 1, order: true, minMin: 30, sk: 1.5, gk: 1, vk: 1.2, cool: 12 }, P || {});
    var N = d.c.length, out = [], st = 'none', run = 0, i, k, endAt = -1e9;
    var a = atr(d, 14), vs = sma(d.v, P.n), vl = sma(d.v, 100), SW = 12;
    for (i = 0; i < N; i++) {
      var o = { s: st, ev: null }, jw = A.jaw[i];
      if (jw == null || A.teeth[i] == null || A.lips[i] == null) { out.push(o); continue; }
      if (st === 'none') {
        if (i >= P.n && i - endAt > P.cool) {
          var dn = 0, up = 0;
          for (k = i - P.n + 1; k <= i; k++) {
            if (A.jaw[k] == null) continue;
            var hi = Math.max(A.jaw[k], A.teeth[k], A.lips[k]), lo = Math.min(A.jaw[k], A.teeth[k], A.lips[k]);
            if (d.c[k] < lo) dn++; if (d.c[k] > hi) up++;
          }
          var hi0 = Math.max(jw, A.teeth[i], A.lips[i]), lo0 = Math.min(jw, A.teeth[i], A.lips[i]);
          var steep = 0, wide = 0, vol = 1;   // 기울기·입 벌림·거래량 (0이면 그 조건은 끔)
          if (a[i] != null && A.jaw[i - SW] != null) { steep = (A.jaw[i - SW] - jw) / a[i]; wide = (A.lips[i] - jw) / a[i]; }
          else if (P.sk > 0 || P.gk > 0) { steep = NaN; wide = NaN; }
          if (P.vk > 0) vol = (vs[i] != null && vl[i] > 0) ? vs[i] / vl[i] : NaN;
          var gOkDn = (P.sk <= 0 || steep >= P.sk) && (P.gk <= 0 || -wide >= P.gk) && (P.vk <= 0 || vol >= P.vk),
              gOkUp = (P.sk <= 0 || -steep >= P.sk) && (P.gk <= 0 || wide >= P.gk) && (P.vk <= 0 || vol >= P.vk);
          var ordDn = !P.order || (A.lips[i] < A.teeth[i] && A.teeth[i] < jw), ordUp = !P.order || (A.lips[i] > A.teeth[i] && A.teeth[i] > jw);
          if (dn >= P.m && d.c[i] < lo0 && ordDn && gOkDn && P.only !== 'up') { st = 'down'; o.ev = 'start'; run = 0; }
          else if (up >= P.m && d.c[i] > hi0 && ordUp && gOkUp && P.only !== 'down') { st = 'up'; o.ev = 'start'; run = 0; }
        }
      } else {
        var x = st === 'down' ? (P.brk === 'touch' ? d.h[i] : d.c[i]) > jw : (P.brk === 'touch' ? d.l[i] : d.c[i]) < jw;
        run = x ? run + 1 : 0;
        if (run >= P.hold) { st = 'none'; o.ev = 'end'; run = 0; endAt = i; }
      }
      o.s = st; out.push(o);
    }
    // 너무 짧게 끝난 원웨이(시작~해제가 minMin분 이하)는 시작과 해제를 함께 지운다. 아직 안 끝난 것은 그대로 둔다.
    if (P.minMin > 0) {
      var sIdx = -1;
      for (i = 0; i < out.length; i++) {
        if (out[i].ev === 'start') sIdx = i;
        else if (out[i].ev === 'end' && sIdx >= 0) {
          var mins = d.t ? (d.t[i] - d.t[sIdx]) / 60 : (i - sIdx) * 5;
          if (mins <= P.minMin) { for (k = sIdx; k <= i; k++) { out[k].s = 'none'; out[k].ev = null; } }
          sIdx = -1;
        }
      }
    }
    return out;
  }

  /* ---------- 거래량 가중 밴드: Juno Chart(indicators.js)의 계산을 그대로 옮김 ----------
     원작: Uptrick "Volume Weighted Bands" (CC BY-SA 4.0, © Uptrick) 의 Pine 스크립트.
     추세선 = EMA(( VWMA + EMA ) / 2, smooth). 상·하단 = 추세선 ± ATR×mult 이고, 종가가 상단 위로 나가면 상승(1), 하단 아래로 나가면 하락(-1), 그 사이는 직전 상태 유지.
     여기서는 밴드 선은 그리지 않고 상태(st) 판정에만 쓴다. 결과: { tl: 중앙선, st: 봉별 상태(1/0/-1) } */
  function emaS(v, p, useRma) {      // Juno Chart의 ema: 처음 p개의 평균으로 시작
    var n = v.length, o = new Array(n).fill(null), k = 2 / (p + 1), s = 0, prev = 0;
    for (var i = 0; i < n; i++) {
      if (i < p) { s += v[i]; if (i === p - 1) { prev = s / p; o[i] = prev; } }
      else { prev = useRma ? (prev * (p - 1) + v[i]) / p : v[i] * k + prev * (1 - k); o[i] = prev; }
    }
    return o;
  }
  function onValid(arr, fn) {        // 앞이 비어 있는 배열은 값이 시작되는 곳부터 계산
    var n = arr.length, s = -1, i;
    for (i = 0; i < n; i++) if (arr[i] != null) { s = i; break; }
    var o = new Array(n).fill(null); if (s < 0) return o;
    var r = fn(arr.slice(s)); for (i = 0; i < r.length; i++) o[s + i] = r[i];
    return o;
  }
  function vwb(d, P) {
    P = Object.assign({ len: 24, smooth: 14, mult: 1, atrLen: 14 }, P || {});
    var n = d.c.length, i, vw = vwma(d.c, d.v, P.len), em = emaS(d.c, P.len), raw = new Array(n).fill(null);
    for (i = 0; i < n; i++) if (vw[i] != null && em[i] != null) raw[i] = (vw[i] + em[i]) / 2;
    var tl = onValid(raw, function (x) { return emaS(x, P.smooth); });
    var tr = d.c.map(function (c, k) { return k ? Math.max(d.h[k] - d.l[k], Math.abs(d.h[k] - d.c[k - 1]), Math.abs(d.l[k] - d.c[k - 1])) : d.h[k] - d.l[k]; });
    var a = emaS(tr, P.atrLen, true), st = new Array(n), cur = 0;
    for (i = 0; i < n; i++) {
      if (tl[i] != null && a[i] != null) { var up = tl[i] + a[i] * P.mult, lo = tl[i] - a[i] * P.mult; if (d.c[i] > up) cur = 1; else if (d.c[i] < lo) cur = -1; }
      st[i] = cur;
    }
    return { tl: tl, st: st };
  }

  /* 200선 유지 시간과 이탈 등급.
     선 위(아래)에서 종가가 연속으로 마감하는 시간을 센다. 반대편 마감이 tol봉을 넘어 이어지면 이탈로 확정(그 사이 tol봉 이내의 찌름은 무시).
     hold[i] = 방향(+1 선 위 / -1 선 아래) × 지금까지 유지한 시간(시간 단위). ev = 이탈 확정 사건 {i, from(+1/-1), hours(직전 유지 시간), tier(1·2·3, 0은 해당 없음)}
     등급: h1시간 이상 1티어, h2시간 이상 2티어, h3시간 이상 3티어. (처음 선이 계산되는 봉부터 세므로 그 앞은 알 수 없다) */
  function holdTiers(d, ma, P) {
    P = Object.assign({ tol: 2, h1: 72, h2: 24, h3: 12 }, P || {});
    var n = d.c.length, hold = new Array(n).fill(null), ev = [], side = 0, start = 0, opp = 0, i;
    var sec = n > 1 && d.t ? d.t[1] - d.t[0] : 300;
    function tier(h) { return h >= P.h1 ? 1 : h >= P.h2 ? 2 : h >= P.h3 ? 3 : 0; }
    for (i = 0; i < n; i++) {
      if (ma[i] == null) continue;
      var sd = d.c[i] > ma[i] ? 1 : d.c[i] < ma[i] ? -1 : side;
      if (side === 0) { side = sd || 1; start = i; opp = 0; }
      else if (sd === side) opp = 0;
      else {
        opp++;
        if (opp > P.tol) {
          var first = i - opp + 1, hrs = (first - start) * sec / 3600;
          ev.push({ i: i, from: side, hours: hrs, tier: tier(hrs) });
          side = sd; start = first; opp = 0;
        }
      }
      hold[i] = side * ((i - start + 1) * sec / 3600);
    }
    return { hold: hold, ev: ev };
  }

  /* 7단계 장세: panicSell / downOne / down / range / up / upOne / panicBuy
     패닉: 최근 pw봉 동안 종가가 ATR의 pk배 이상 움직이고 그 사이 거래량이 평균(20봉)의 pv배 이상 터짐. 조건이 끝나도 pcool봉은 유지.
     하락장/상승장: 원웨이가 아니고, 20이평과 50이평이 ATR의 flat배 이상 벌어졌고 가격이 50이평 반대편에 있음. 나머지는 횡보. */
  var LABELS = {
    panicSell: { name: '패닉셀', color: '#ff1744', guide: '급락 중 · 쫓아 팔지도, 받아 사지도 않고 지켜보는 구간 (임시 기준)' },
    downOne:   { name: '하락 원웨이', color: '#ef5350', guide: '숏만 허용 · 롱 차단' },
    down:      { name: '하락장', color: '#ff8a65', guide: '이평 저항 자리 숏 위주 (임시 기준)' },
    range:     { name: '횡보장', color: '#8a90a0', guide: '이평 지지·저항 양방향 (임시 기준)' },
    up:        { name: '상승장', color: '#4db6ac', guide: '이평 지지 자리 롱 위주 (임시 기준)' },
    upOne:     { name: '상승 원웨이', color: '#26a69a', guide: '롱만 허용 · 숏 차단' },
    panicBuy:  { name: '패닉바이', color: '#00e676', guide: '급등 중 · 쫓아 사지도, 숏 치지도 않고 지켜보는 구간 (임시 기준)' }
  };
  function atr(d, p) {
    var tr = d.c.map(function (c, i) { var pc = i ? d.c[i - 1] : d.o[i]; return Math.max(d.h[i] - d.l[i], Math.abs(d.h[i] - pc), Math.abs(d.l[i] - pc)); });
    return rma(tr, p || 14);
  }
  function classify(d, A, R, P) {
    P = Object.assign({ pw: 6, pk: 5, pv: 3, pcool: 6, flat: 1 }, P || {});
    var N = d.c.length, a = atr(d, 14), s20 = sma(d.c, 20), s50 = sma(d.c, 50), va = sma(d.v, 20), out = [], last = -1e9, dir = 0, i, j;
    out.info = [];
    for (i = 0; i < N; i++) {
      var cond = 0, chg = 0, vm = 0;
      if (i >= P.pw && a[i] != null && va[i] != null) {
        chg = (d.c[i] - d.c[i - P.pw]) / a[i]; var big = false;
        for (j = i - P.pw + 1; j <= i; j++) if (va[i] > 0) { vm = Math.max(vm, d.v[j] / va[i]); if (d.v[j] / va[i] >= P.pv) big = true; }
        if (big && chg <= -P.pk) cond = -1; else if (big && chg >= P.pk) cond = 1;
      }
      if (cond) { last = i; dir = cond; }
      var k;
      if (i - last <= P.pcool) k = dir < 0 ? 'panicSell' : 'panicBuy';
      else if (R[i].s === 'down') k = 'downOne';
      else if (R[i].s === 'up') k = 'upOne';
      else if (s50[i] == null || a[i] == null) k = 'range';
      else {
        var gap = (s20[i] - s50[i]) / a[i];
        k = gap <= -P.flat && d.c[i] < s50[i] ? 'down' : gap >= P.flat && d.c[i] > s50[i] ? 'up' : 'range';
      }
      out.push(k); out.info.push({ chg: chg, vm: vm });
    }
    return out;
  }
  var api = { rma: rma, sma: sma, vwma: vwma, rsi: rsi, atr: atr, alligator: alligator, regime: regime, classify: classify, vwb: vwb, holdTiers: holdTiers, LABELS: LABELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JunoBot = api;
})(typeof window !== 'undefined' ? window : globalThis);

  __core = module.exports; })();
  (function () { var module = { exports: {} }, require = function () { return __core; };
/* Juno Bot 장세 비율(원 그래프): 7개 상태가 각각 0~1 점수를 내고, 켜져 있는 상태끼리 합이 1이 되게 비율로 바꾼다.
   점수는 "확률"이 아니라 기준에 얼마나 가까운가를 나타낸다. 가장 큰 조각이 지금 장세. 옛 브라우저용 문법. */
(function (root) {
  'use strict';
  var B = (typeof module !== 'undefined' && module.exports) ? require('./core.js') : root.JunoBot;
  var KEYS = ['panicSell', 'downOne', 'down', 'range', 'up', 'upOne', 'panicBuy'];   // 화면에 보이는 순서
  var PRI = ['panicSell', 'panicBuy', 'downOne', 'upOne', 'down', 'up', 'range'];     // 점수가 같을 때의 우선순위
  var ONE = { n: 12, m: 10, order: true, sk: 3.25, gk: 2, vk: 2.2, cool: 12, minMin: 30, brk: 'close', hold: 1, rn: 168, rk: 0,
    short: false, multi: true, rh: 48, rx: 3, dx: 1.8, bf: 0.4, vh: 1.2, th: 0.7, eh: 1, em: 0 };
  var DEFAULTS = {
    panicSell: { on: true, open: false, pw: 6, pk: 5, pv: 3, cool: 6, rp: 14, rk: 25 },
    downOne: Object.assign({ on: true, open: false }, ONE),
    down: { on: true, open: false, flat: 1 },
    range: { on: true, open: false },
    up: { on: true, open: false, flat: 1 },
    upOne: Object.assign({ on: true, open: false }, ONE),
    panicBuy: { on: true, open: false, pw: 6, pk: 5, pv: 3, cool: 6, rp: 14, rk: 25 },
    // 200선 이탈 기간: 가격이 200선 한쪽에 머문 시간으로 등급(1·2·3티어)을 매기고, 그 세기(s1·s2·s3, %)만큼 7개 장세의 점수에 곱한다.
    // b_* = 200선 "아래"일 때 각 장세 점수에 더할 %. 200선 "위"일 때는 좌우 대칭(하락↔상승)으로 적용.
    dur: { on: true, open: false, basis: 'stay', h1: 72, h2: 24, h3: 12, tol: 2, s1: 100, s2: 60, s3: 30,
      dist: true, dmin: 0.3, dmax: 2.5, rec: true, rh: 2, ra: 40, rr: 25,
      b_panicSell: 20, b_downOne: 40, b_down: 40, b_range: 0, b_up: -30, b_upOne: -40, b_panicBuy: 0 },
    // 거래량 가중 밴드 중앙선: 선 색(민트=상승·보라=하락)과 가격-선 거리(%)를 각 장세 점수에 곱한다. b_* = 보라(하락)일 때·가격이 선 아래일 때 더할 %, 민트·위쪽은 좌우 대칭
    vwb: { on: true, open: false, len: 24, smooth: 14, mult: 1, ss: 100, dist: true, dmin: 0.15, dmax: 1.2,
      b_panicSell: 5, b_downOne: 12, b_down: 15, b_range: 0, b_up: -12, b_upOne: -15, b_panicBuy: 0 },
    // V자 반등: 최근 lh시간 고점→저점 하락(변동성 mn배 이상)을 가격이 rt% 이상 되돌리고 hh시간 넘게 그 위에서 버티면, 하락 원웨이·패닉셀 점수를 cut% 낮춘다(위로 급등했다가 되돌리는 쪽은 반대로)
    vrb: { on: true, open: false, lh: 24, mn: 1, t1: 30, t3: 65, fh: 6, vv: 2, wk: 0.5, cf: 0, hh: 0.5, cut: 20, cutd: 25, lift: 15 },
    // 횡보 박스: 최근 lh시간 고저폭이 변동성의 bw배 이하면 그 고점~저점을 박스로 잡고, 종가가 박스 밖 mg배 이상 나가면 끝낸다. 박스가 이어진 시간으로 티어(1·2·3)를 매기고(거래량이 낮으면 한 칸 위, 아니면 한 칸 아래),
    // 그 세기만큼 횡보장 점수를 br% 키우고 원웨이·패닉 점수를 bo% 낮춘다. 큰 하락(하락 원웨이 때 고점→저점 하락이 변동성의 pdm배 이상이었고, 그 뒤 pdh시간 이내이며 가격이 그 하락폭의 rc%까지 못 돌아옴) 뒤의 횡보는 '간보기'라서 하락 쪽은 bp%만 낮춘다(상승 뒤는 반대).
    box: { on: true, open: false, lh: 24, bw: 0.5, mg: 0.25, vol: true, vh: 12, vd: 30, vlow: 0.7, h1: 48, h2: 24, h3: 12, s1: 100, s2: 60, s3: 30, br: 30, bo: 20, pd: true, pdh: 504, rc: 60, pdm: 3, bp: 50 },
    // 200선 갈아탐: 가격이 200선 한쪽에 오래 있다가(h0시간 이상) 반대쪽으로 넘어가면, 유지한 시간(hf시간이면 최대)에 비례해 fade시간 동안 새 쪽 점수 +a%, 옛 쪽 −a% (a=아래로 넘어갈 때, au=위로 넘어갈 때)
    slp: { on: true, tol: 0.15, h0: 12, hf: 72, fade: 48, a: 25, au: 0 },
    // 내 선: 직접 그은 저항선/지지선(items). 종가가 선을 tol배 넘어 벗어나면 돌파/이탈 → 그 방향 점수 brk%↑ 반대 방향 brk%↓(돌파한 뒤 hold시간에 걸쳐 사라짐).
    // 아직 못 넘고 선에 nd배 안으로 붙으면 저항 앞에선 상승 원웨이·패닉바이를, 지지 위에선 하락 원웨이·패닉셀을 near%까지 낮춘다
    // 롱·숏 추천(표시용, 주문 아님): 장세 비율에 방향값(st: 롱+1 ~ 숏−1)과 진입 의욕(act)을 곱해 합친다. 한쪽 원웨이 비율이 ow 이상이면 반대 방향은 0%(역추세 금지)
    pos: { on: true, ow: 0.35, gap: 0.5, st: { panicSell: 0, downOne: -1, down: -0.6, range: 0, up: 0.6, upOne: 1, panicBuy: 0 }, act: { panicSell: 0, downOne: 1, down: 0.6, range: 0.25, up: 0.6, upOne: 1, panicBuy: 0 } },
    // 이평선 안착·리테스트: 20선·50선·200선(1시간 200선 근사)을 내 선과 같은 단계 판단(가까워짐·돌파·안착·리테스트·가짜 돌파)으로 본다. 영향은 내 선보다 약하게
    ma: { on: true, s20: true, s50: true, s200: true, brk: 8, near: 0, rt: 8, nd: 0.5, tol: 0.15, hold: 48, settle: 2 },
    lines: { on: true, items: [], brk: 30, near: 15, rt: 15, nd: 0.5, tol: 0.15, hold: 72 },
    common: { smooth: 3, stick: 0.1, asym: true, smUp: 6, smDn: 2, stUp: 0.2, stDn: 0.05, wh: 6, wr: 8, vw: 30, vfix: 0, mx: 50 }
  };
  var MIRROR = { panicSell: 'panicBuy', panicBuy: 'panicSell', downOne: 'upOne', upOne: 'downOne', down: 'up', up: 'down', range: 'range' };
  B.KEYS = KEYS;
  B.LABELS.none = { name: '판정 없음', color: '#555b6b', guide: '켜져 있는 칸이 없어요' };
  function defaults() { return JSON.parse(JSON.stringify(DEFAULTS)); }
  function merge(cfg) {          // 저장된 설정에 빠진 칸이 있어도 기본값으로 채운다
    var o = defaults(), k, f;
    if (!cfg) return o;
    for (k in o) if (cfg[k]) for (f in o[k]) if (cfg[k][f] != null && typeof cfg[k][f] === typeof o[k][f]) o[k][f] = cfg[k][f];
    return o;
  }
  function cl(x) { return x < 0 || x !== x ? 0 : x > 1 ? 1 : x; }

  // ---- 변동성: 하루(24시간) 고저폭(%)을 최근 vw일 평균낸 값. 며칠 단위 기준(수익률·낙폭·200선 거리 등)은 이 값의 몇 배인지로 잰다.
  //      vfix > 0이면 측정 대신 그 값(%)을 고정으로 쓴다. 측정할 봉이 모자라는 앞부분은 3.4%(BTC 평균)로 대신한다.
  function volPct(d, cm) {
    var N = d.c.length, bph = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12, n24 = Math.max(2, Math.round(24 * bph)), W = Math.max(n24, Math.round(cm.vw * n24)), out = new Array(N), rr = new Array(N), i, k, sum = 0, cnt = 0,
        qh = [], ql = [];
    for (i = 0; i < N; i++) {
      if (cm.vfix > 0) { out[i] = cm.vfix; continue; }
      while (qh.length && d.h[qh[qh.length - 1]] <= d.h[i]) qh.pop(); qh.push(i); while (qh[0] <= i - n24) qh.shift();
      while (ql.length && d.l[ql[ql.length - 1]] >= d.l[i]) ql.pop(); ql.push(i); while (ql[0] <= i - n24) ql.shift();
      rr[i] = i >= n24 - 1 ? (d.h[qh[0]] - d.l[ql[0]]) / d.c[i] * 100 : null;
      if (rr[i] != null) { sum += rr[i]; cnt++; }
      k = i - W; if (k >= 0 && rr[k] != null) { sum -= rr[k]; cnt--; }
      out[i] = cnt >= n24 ? sum / cnt : 3.4;
    }
    return out;
  }
  // ---- V자 반등 감지: 방향별(down=급락 뒤 반등, up=급등 뒤 되돌림) 되돌림 비율과 버틴 시간
  // ---- V자 반등(개선): 급락 뒤 반등의 "세기" s(0~1)를 봉마다 계산한다. 되돌림이 t1%에서 0, t3%에서 1로 부드럽게 커지고(그 위에서 버티지 못하고 다시 내려가면 바로 줄어든다),
  //      저점에서 빨리 올라왔거나(fh시간 안) 저점에 거래량이 터졌거나 긴 아래꼬리가 있으면 cf% 더 키운다. 저점 뒤 hh시간에 걸쳐 서서히 반영한다
  //      영향: 하락 원웨이·패닉셀 −cut%·s, 하락장 −cutd%·s, 상승장·패닉바이 +lift%·s (급등 뒤 되돌림은 반대로)
  function vrebound(d, P, base) {
    var N = d.c.length, bph = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12, nl = Math.max(2, Math.round(P.lh * bph)), hb = Math.max(0.01, P.hh * bph), fb = Math.round(P.fh * bph), i, k,
        out = { dn: new Array(N), up: new Array(N), rdn: new Array(N), rup: new Array(N), hdn: new Array(N), hup: new Array(N), sdn: new Array(N), sup: new Array(N), cdn: new Array(N), cup: new Array(N),
                mdn: new Array(N), mup: new Array(N), ddn: new Array(N), dup: new Array(N), ldn: new Array(N), lup: new Array(N) }, t1 = P.t1 / 100, t3 = Math.max(P.t3 / 100, t1 + 0.01);
    function conf(lk, up) {         // 저점(고점) 확인: 거래량이 터졌는지, 꼬리가 긴지
      var vv = 0, wk = 0, kk, rg, m;
      for (kk = Math.max(0, lk - 1); kk <= Math.min(N - 1, lk + 1); kk++) { if (base.vl[kk] > 0) vv = Math.max(vv, d.v[kk] / base.vl[kk]); rg = d.h[kk] - d.l[kk]; if (rg > 0) wk = Math.max(wk, up ? (d.h[kk] - Math.max(d.o[kk], d.c[kk])) / rg : (Math.min(d.o[kk], d.c[kk]) - d.l[kk]) / rg); }
      return vv >= P.vv || wk >= P.wk;
    }
    for (i = 0; i < N; i++) {
      var hi = -1e18, hk = i, lo = 1e18, lk = i, rd = 0, ru = 0, vp = base.vol[i], sd = 0, su = 0, cd = false, cu = false;
      for (k = Math.max(0, i - nl + 1); k <= i; k++) { if (d.h[k] >= hi) { hi = d.h[k]; hk = k; } if (d.l[k] <= lo) { lo = d.l[k]; lk = k; } }
      if (lk > hk && (hi - lo) / d.c[i] * 100 / vp >= P.mn) {        // 급락 뒤 반등
        rd = (d.c[i] - lo) / (hi - lo);
        if (rd > t1) {
          sd = Math.min(1, (rd - t1) / (t3 - t1));
          if (i - lk <= fb) sd = Math.min(1, sd * 1.25);                       // 저점에서 빨리 올라옴
          cd = conf(lk, false); if (cd) sd = Math.min(1, sd * (1 + P.cf / 100));
          sd *= Math.min(1, (i - lk) / hb);
        }
      }
      if (hk > lk && (hi - lo) / d.c[i] * 100 / vp >= P.mn) {        // 급등 뒤 되돌림
        ru = (hi - d.c[i]) / (hi - lo);
        if (ru > t1) {
          su = Math.min(1, (ru - t1) / (t3 - t1));
          if (i - hk <= fb) su = Math.min(1, su * 1.25);
          cu = conf(hk, true); if (cu) su = Math.min(1, su * (1 + P.cf / 100));
          su *= Math.min(1, (i - hk) / hb);
        }
      }
      out.rdn[i] = rd; out.rup[i] = ru; out.sdn[i] = sd; out.sup[i] = su; out.cdn[i] = cd; out.cup[i] = cu;
      out.hdn[i] = sd > 0 ? (i - lk) / bph : 0; out.hup[i] = su > 0 ? (i - hk) / bph : 0;
      out.mdn[i] = 1 - P.cut / 100 * sd; out.mup[i] = 1 - P.cut / 100 * su;           // 하락 원웨이·패닉셀 / 상승 원웨이·패닉바이
      out.ddn[i] = 1 - P.cutd / 100 * sd; out.dup[i] = 1 - P.cutd / 100 * su;         // 하락장 / 상승장
      out.ldn[i] = 1 + P.lift / 100 * sd; out.lup[i] = 1 + P.lift / 100 * su;         // 반등 쪽(상승장·패닉바이 / 하락장·패닉셀)을 키움
    }
    return out;
  }
  // ---- 횡보 박스: 봉마다 박스 여부·상단/하단·지속 시간·티어·세기·거래량 낮음·큰 하락(상승) 뒤인지
  function boxState(d, P, base, du, dnInfo, upInfo, durP) {
    var N = d.c.length, bph = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12, nw = Math.max(2, Math.round(P.lh * bph)), nh = function (h) { return Math.max(1, Math.round(h * bph)); },
        vS = B.sma(d.v, nh(P.vh)), vL = B.sma(d.v, nh(24 * P.vd)), o = { postAll: new Array(N), on: new Array(N), hi: new Array(N), lo: new Array(N), hours: new Array(N), tier: new Array(N), str: new Array(N), low: new Array(N), post: new Array(N), exit: new Array(N), vr: new Array(N) },
        i, j, box = null, lastEx = -1e9, exDir = 0, lastDn = -1e9, lastUp = -1e9, dnE = null, upE = null, ST = { 0: 0, 1: P.s1 / 100, 2: P.s2 / 100, 3: P.s3 / 100 };
    var qh = [], ql = [];
    for (i = 0; i < N; i++) {
      var v = base.vol[i] / 100 * d.c[i];
      while (qh.length && d.h[qh[qh.length - 1]] <= d.h[i]) qh.pop(); qh.push(i); while (qh[0] <= i - nw) qh.shift();
      while (ql.length && d.l[ql[ql.length - 1]] >= d.l[i]) ql.pop(); ql.push(i); while (ql[0] <= i - nw) ql.shift();
      if (dnInfo[i] && dnInfo[i].active) {      // 하락 원웨이 에피소드: 시작 직전 24시간 고점(peak)과 지금까지의 최저(trough)를 기억
        if (!dnE || i - lastDn > nh(48)) { var pk = -1e18; for (j = Math.max(0, i - nh(24)); j <= i; j++) if (d.h[j] > pk) pk = d.h[j]; dnE = { peak: pk, trough: d.l[i] }; } else if (d.l[i] < dnE.trough) dnE.trough = d.l[i];
        lastDn = i;
      }
      if (upInfo[i] && upInfo[i].active) {
        if (!upE || i - lastUp > nh(48)) { var tr = 1e18; for (j = Math.max(0, i - nh(24)); j <= i; j++) if (d.l[j] < tr) tr = d.l[j]; upE = { trough: tr, peak: d.h[i] }; } else if (d.h[i] > upE.peak) upE.peak = d.h[i];
        lastUp = i;
      }
      var dnCtx = P.pd && dnE && (dnE.peak - dnE.trough) / dnE.peak * 100 >= P.pdm * base.vol[i] && i - lastDn <= P.pdh * bph && d.c[i] <= dnE.trough + P.rc / 100 * (dnE.peak - dnE.trough),
          upCtx = P.pd && upE && (upE.peak - upE.trough) / upE.trough * 100 >= P.pdm * base.vol[i] && i - lastUp <= P.pdh * bph && d.c[i] >= upE.peak - P.rc / 100 * (upE.peak - upE.trough);
      o.postAll[i] = dnCtx && upCtx ? (lastDn >= lastUp ? -1 : 1) : dnCtx ? -1 : upCtx ? 1 : 0;      // 둘 다 해당하면 더 최근 에피소드를 따른다
      if (!box) {
        if (i >= nw - 1 && v > 0 && (d.h[qh[0]] - d.l[ql[0]]) / v <= P.bw && i - lastEx > 0) box = { s: i - nw + 1, hi: d.h[qh[0]], lo: d.l[ql[0]] };
      } else if (d.c[i] > box.hi + P.mg * v || d.c[i] < box.lo - P.mg * v) { exDir = d.c[i] > box.hi ? 1 : -1; lastEx = i; box = null; }
      o.exit[i] = !box && i - lastEx <= Math.max(1, nh(1)) ? exDir : 0;
      if (!box) { o.on[i] = false; o.hi[i] = o.lo[i] = null; o.hours[i] = 0; o.tier[i] = 0; o.str[i] = 0; o.low[i] = false; o.post[i] = 0; o.vr[i] = null; continue; }
      var hrs = (i - box.s + 1) / bph, vr = vS[i] != null && vL[i] > 0 ? vS[i] / vL[i] : null, low = P.vol && vr != null && vr <= P.vlow, hi2 = P.vol && vr != null && vr > P.vlow;
      var t = hrs >= P.h1 ? 1 : hrs >= P.h2 ? 2 : hrs >= P.h3 ? 3 : 0;
      if (t > 0 || low) { if (low && t !== 1) t = t === 0 ? 3 : t - 1; else if (hi2 && t > 0) t = t === 3 ? 0 : t + 1; }
      o.on[i] = true; o.hi[i] = box.hi; o.lo[i] = box.lo; o.hours[i] = hrs; o.tier[i] = t; o.str[i] = ST[t]; o.low[i] = low; o.vr[i] = vr;
      o.post[i] = o.postAll[i];
    }
    return o;
  }
  // ---- 롱·숏 추천: 지금 장세 비율(내 선·200선·밴드·박스 등이 이미 반영된 것)로 어느 쪽을 얼마나 적극적으로 볼지 계산한다. 표시용이며 주문은 하지 않는다
  // ---- 자리 후보: 추세와 따로, 가격이 받침·저항(20/50/200선, 내 선)에 닿아 있는 자리를 찾아 손절(그 선 바로 반대쪽)과 목표(최근 48시간 반대 끝)로 손익비를 계산한다.
  //      가격이 선 아래에서 닿으면 숏 후보(저항 시험), 선 위에서 닿으면 롱 후보(지지 시험). 장세와 맞는지도 같이 알려준다(역추세는 작게)
  B.setups = function (res, i) {
    var d = res.dd, p = d.c[i], v = (res.base.vol[i] != null ? res.base.vol[i] : 3.4) * p / 100, bph = res.bph || 12, nb = Math.max(1, Math.round(1 * bph)), n48 = Math.round(48 * bph), t = d.t[i], lv = [], out = [], k, W = res.W,
        dnS = W.down[i] + W.downOne[i] + W.panicSell[i], upS = W.up[i] + W.upOne[i] + W.panicBuy[i], ow = res.cfg.pos.ow;
    (res.mas || []).forEach(function (m) { if (m.arr[i] != null) lv.push({ p: m.arr[i], n: m.name }); });
    ((res.cfg.lines && res.cfg.lines.items) || []).forEach(function (x) { if (x.on !== false && x.t2 > x.t1 && t >= x.t2) lv.push({ p: x.p1 + (x.p2 - x.p1) * (t - x.t1) / (x.t2 - x.t1), n: '내 선' }); });
    var hi1 = -1e18, lo1 = 1e18, hiB = -1e18, loB = 1e18, hi6 = -1e18, lo6 = 1e18, n6 = Math.max(2, Math.round(6 * bph));
    for (k = Math.max(0, i - nb + 1); k <= i; k++) { if (d.h[k] > hi1) hi1 = d.h[k]; if (d.l[k] < lo1) lo1 = d.l[k]; }
    for (k = Math.max(0, i - n6 + 1); k <= i; k++) { if (d.h[k] > hi6) hi6 = d.h[k]; if (d.l[k] < lo6) lo6 = d.l[k]; }
    for (k = Math.max(0, i - n48 + 1); k <= i; k++) { if (d.h[k] > hiB) hiB = d.h[k]; if (d.l[k] < loB) loB = d.l[k]; }
    lv.forEach(function (L) {
      var dist = (p - L.p) / v, side = 0, stop, tgt, far;
      if (dist < 0 && -dist <= 0.3 && L.p - lo6 >= 0.5 * v) {      // 선 아래에서 닿음(최근 6시간 동안 선까지 0.5배 이상 올라옴) → 숏 후보
        side = -1; stop = Math.max(L.p, hi1) + 0.3 * v; far = p - loB; tgt = far >= 0.8 * v ? loB : p - 2 * v;
      } else if (dist >= 0 && dist <= 0.3 && hi6 - L.p >= 0.5 * v) {   // 선 위에서 닿음(최근 6시간 동안 선보다 0.5배 이상 위에 있었음) → 롱 후보
        side = 1; stop = Math.min(L.p, lo1) - 0.3 * v; far = hiB - p; tgt = far >= 0.8 * v ? hiB : p + 2 * v;
      }
      if (!side) return;
      var risk = Math.max(0.3 * v, side > 0 ? p - stop : stop - p), rew = side > 0 ? tgt - p : p - tgt, match = side < 0 ? dnS : upS, one = side < 0 ? W.upOne[i] >= ow : W.downOne[i] >= ow;
      out.push({ side: side, level: L.n, lp: L.p, gap: Math.abs(dist), stop: stop, target: tgt, tref: far >= 0.8 * v ? '최근 48시간 ' + (side > 0 ? '고점' : '저점') : '변동폭 2배', rr: rew / risk, match: match, blocked: one });
    });
    out.sort(function (a, b) { return b.rr - a.rr; });
    return out.slice(0, 2);
  };
  B.riskReward = function (res, i, side) {
    var d = res.dd, p = d.c[i], v = (res.base.vol[i] != null ? res.base.vol[i] : 3.4) * p / 100, nb = Math.max(1, Math.round(24 * (res.bph || 12))), n48 = nb * 2, c = [], k, lo = 1e18, hi = -1e18, it, val, t = d.t[i];
    (res.mas || []).forEach(function (m) { if (m.arr[i] != null) c.push({ p: m.arr[i], n: m.name }); });
    ((res.cfg.lines && res.cfg.lines.items) || []).forEach(function (x) { if (x.on !== false && x.t2 > x.t1 && t >= x.t2) c.push({ p: x.p1 + (x.p2 - x.p1) * (t - x.t1) / (x.t2 - x.t1), n: '내 선' }); });
    for (k = Math.max(0, i - nb + 1); k <= i; k++) { if (d.l[k] < lo) lo = d.l[k]; if (d.h[k] > hi) hi = d.h[k]; }
    c.push({ p: side > 0 ? lo : hi, n: '24시간 ' + (side > 0 ? '저점' : '고점') });
    var ref = null;
    c.forEach(function (x) { var g = side > 0 ? p - x.p : x.p - p; if (g >= 0.15 * v && (!ref || g < (side > 0 ? p - ref.p : ref.p - p))) ref = x; });
    var stop = ref ? (side > 0 ? ref.p - 0.3 * v : ref.p + 0.3 * v) : (side > 0 ? p - 1.5 * v : p + 1.5 * v), risk = Math.max(0.3 * v, side > 0 ? p - stop : stop - p);
    var ext = side > 0 ? -1e18 : 1e18; for (k = Math.max(0, i - n48 + 1); k <= i; k++) { if (side > 0 ? d.h[k] > ext : d.l[k] < ext) ext = side > 0 ? d.h[k] : d.l[k]; }
    var far = side > 0 ? ext - p : p - ext, tgt = far >= 0.5 * v ? ext : (side > 0 ? p + 2 * v : p - 2 * v), rew = side > 0 ? tgt - p : p - tgt;
    return { side: side, entry: p, stop: stop, target: tgt, rr: rew / risk, ref: ref ? ref.n : '변동폭', tref: far >= 0.5 * v ? '최근 48시간 ' + (side > 0 ? '고점' : '저점') : '변동폭 2배' };
  };
  B.position = function (res, i) {
    var P = res.cfg.pos, W = res.W, rows = KEYS.filter(function (k) { return res.cfg[k].on; }).sort(function (a, b) { return W[b][i] - W[a][i]; }), s = 0, act = 0, k, why = [], long, short, lock = 0;
    for (k = 0; k < KEYS.length; k++) { s += W[KEYS[k]][i] * P.st[KEYS[k]]; act += W[KEYS[k]][i] * P.act[KEYS[k]]; }
    var gp = rows.length > 1 ? W[rows[0]][i] - W[rows[1]][i] : 1, conf = 1 - P.gap * (1 - Math.min(1, gp / 0.3));   // 1·2등 차이가 작으면 확신 낮음
    long = Math.round(50 + 50 * s);
    if (W.downOne[i] >= P.ow && res.cfg.downOne.on) { lock = -1; long = 0; why.push('하락 원웨이 ' + Math.round(W.downOne[i] * 100) + '% → 롱 금지'); }
    else if (W.upOne[i] >= P.ow && res.cfg.upOne.on) { lock = 1; long = 100; why.push('상승 원웨이 ' + Math.round(W.upOne[i] * 100) + '% → 숏 금지'); }
    short = 100 - long;
    // 손익비: 롱이면 바로 아래 받침(이평선·내 선·24시간 저점)을 손절 기준으로, 최근 48시간 고점을 목표로 잡는다(숏은 반대). 손익비가 나쁘면 진입 의욕을 깎는다
    var rr = B.riskReward(res, i, long >= 50 ? 1 : -1);
    var rf = !rr ? 1 : rr.rr >= 2 ? 1 : rr.rr >= 1.2 ? 0.8 : 0.5;
    if (rr && rr.rr < 1.2) why.push('손익비 ' + rr.rr.toFixed(1) + ' 불리 → 진입 의욕 낮춤');
    var str = Math.round(Math.max(0, Math.min(1, act * conf * rf)) * 100), top = rows[0] ? B.LABELS[rows[0]].name + ' ' + Math.round(W[rows[0]][i] * 100) + '%' : '';
    if (rows[0] === 'panicSell' || rows[0] === 'panicBuy') why.push('급락·급등 직후라 쫓아 들어가지 않는 구간');
    if (!why.length && top) why.push('대표 장세 ' + top);
    var verdict = str < 20 ? '관망' : long >= 65 ? '롱 위주' : long <= 35 ? '숏 위주' : '방향 불분명 (작게)';
    return { long: long, short: short, strength: str, verdict: verdict, why: why, lock: lock, conf: conf, rr: rr };
  };
  // 롱·숏 추천 막대(HTML). 화면 두 곳(index, bot)에서 같이 쓴다
  B.positionHTML = function (res, i) {
    if (!res.cfg.pos.on) return '';
    var p = B.position(res, i), col = p.verdict === '롱 위주' ? '#26a69a' : p.verdict === '숏 위주' ? '#ef5350' : '#9aa3b8';
    return '<div style="margin:8px 0 2px;clear:both"><div style="display:flex;justify-content:space-between;font-size:12px;color:#8a90a0"><span>롱 ' + p.long + '%</span><b style="color:' + col + ';font-size:14px">컴퓨터 추천: ' + p.verdict + ' · 진입 의욕 ' + p.strength + '%</b><span>숏 ' + p.short + '%</span></div>' +
      '<div style="display:flex;height:10px;border-radius:5px;overflow:hidden;background:#2a2f3c;margin-top:3px"><i style="width:' + p.long + '%;background:#26a69a"></i><i style="width:' + p.short + '%;background:#ef5350"></i></div>' +
      (function () { var S = B.setups(res, i); if (!S.length) return ''; return '<div style="font-size:12px;color:#b0b6c8;margin-top:3px">자리 후보 ▸ ' + S.map(function (x) {
        var note = x.blocked ? '반대쪽 원웨이라 금지' : x.match >= 0.4 ? '장세와 일치' : '장세와 불일치(' + (x.side < 0 ? '하락' : '상승') + ' 계열 ' + Math.round(x.match * 100) + '%) → 작게·참고만';
        return '<b style="color:' + (x.side > 0 ? '#26a69a' : '#ef5350') + '">' + (x.side > 0 ? '롱' : '숏') + '</b> ' + x.level + (x.side > 0 ? ' 지지' : ' 저항') + ' 시험 (' + x.gap.toFixed(1) + '배) · 손절 ' + Math.round(x.stop) + ' · 목표 ' + Math.round(x.target) + ' [' + x.tref + '] · 손익비 <b>' + x.rr.toFixed(1) + '</b> · ' + note; }).join('<br>&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;') + '</div>'; })() +
      '<div style="font-size:12px;color:#8a90a0;margin-top:3px">' + (p.rr ? '예상 손익비 <b style="color:' + (p.rr.rr >= 2 ? '#26a69a' : p.rr.rr >= 1.2 ? '#ffb74d' : '#ef5350') + '">' + p.rr.rr.toFixed(1) + '</b> (' + (p.rr.side > 0 ? '롱' : '숏') + ' 기준 · 손절 ' + Math.round(p.rr.stop) + ' [' + p.rr.ref + ' ' + (p.rr.side > 0 ? '아래' : '위') + '] · 목표 ' + Math.round(p.rr.target) + ' [' + p.rr.tref + ']) · ' : '') + p.why.join(' · ') + ' <span style="opacity:.7">(참고용 · 주문 아님)</span></div></div>';
  };
  // ---- 내 선: items[{t1,p1,t2,p2, on}] (시간·가격으로 저장, 봉 종류와 무관). 선은 t2 이후 봉부터 평가한다. 저항선/지지선을 따로 정하지 않는다:
  //      가격이 선 위에 있으면 선이 지지, 아래에 있으면 저항으로 본다. 단계: ① 선에 가까워짐(위=지지 시험, 아래=저항 시험) ② 종가가 선을 tol배 넘으면 돌파/이탈
  //      ③ 돌파 뒤 선으로 되돌아오면 리테스트(뚫린 저항은 지지로, 깨진 지지는 저항으로 바뀌어 받는지 확인) ④ 선을 도로 넘으면 가짜 돌파(→ 반대쪽 돌파로 처리)
  function lineCalc(d, L, base) {
    var N = d.c.length, items = (L.items || []).filter(function (x) { return x.on !== false && (x.arr || x.t2 > x.t1); }), mu = new Array(N), txt = new Array(N), bph = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12, i, q, m, S = [];
    if (!items.length) return null;
    for (q = 0; q < items.length; q++) S.push({ pside: 0, dir: 0, bi: -1, exc: 0 });
    var UPK = ['up', 'upOne', 'panicBuy'], DNK = ['down', 'downOne', 'panicSell'];
    function mulK(o, keys, f) { var n; for (n = 0; n < keys.length; n++) o[keys[n]] *= Math.max(0.05, f); }
    for (i = 0; i < N; i++) {
      var v = (base.vol[i] != null ? base.vol[i] : 3.4) * d.c[i] / 100, o = {}, tx = [];
      KEYS.forEach(function (x) { o[x] = 1; });
      for (q = 0; q < items.length; q++) {
        var it = items[q], st = S[q];
        if (!it.arr && d.t[i] < it.t2) continue;
        var ln = it.arr ? it.arr[i] : it.p1 + (it.p2 - it.p1) * (d.t[i] - it.t1) / (it.t2 - it.t1), nm0 = it.name || '선';
        if (ln == null) continue;
        var dist = (d.c[i] - ln) / v, side = dist > L.tol ? 1 : dist < -L.tol ? -1 : 0;
        if (side !== 0 && st.pside !== 0 && side !== st.pside) { st.dir = side; st.bi = i; st.exc = 0; }       // 새 돌파/이탈 (가짜 돌파 뒤 반대쪽도 여기로 들어옴)
        if (side !== 0) st.pside = side;
        var cur = st.pside, hrs = st.dir !== 0 ? (i - st.bi) / bph : 1e9;
        if (st.dir !== 0) st.exc = Math.max(st.exc, st.dir * dist);
        if (st.dir !== 0 && hrs <= L.hold) {
          var up = st.dir > 0 ? UPK : DNK, dn = st.dir > 0 ? DNK : UPK, nm = nm0 + (st.dir > 0 ? ' 위로 돌파' : ' 아래로 이탈');
          if (side === st.dir) {         // ② 돌파 유지 중
            var s = cl(st.dir * dist / 1) * cl(1 - hrs / Math.max(1, L.hold)), g = L.brk / 100 * s;
            mulK(o, up, 1 + g); mulK(o, dn, 1 - g);
            if (s > 0.05) tx.push(nm + ' ' + Math.round(hrs * 10) / 10 + '시간째' + (L.settle && hrs >= L.settle ? ' · 안착' : ''));
          }
          if (st.exc >= 0.8 && Math.abs(dist) <= L.nd && st.dir * dist > -L.tol) {   // ③ 돌파한 뒤 선 근처로 되돌아옴 = 리테스트
            var rf = L.rt / 100 * (1 - Math.abs(dist) / L.nd);
            mulK(o, up, 1 + rf); mulK(o, dn, 1 - rf);
            tx.push(nm0 + ' 돌파 뒤 리테스트 중 · ' + (st.dir > 0 ? '뚫린 선이 지지로 바뀌는지 확인 (버티면 상승 쪽)' : '깨진 선이 저항으로 바뀌는지 확인 (밀리면 하락 쪽)'));
            continue;
          }
          if (side === st.dir) continue;
        }
        if (L.near > 0 && Math.abs(dist) <= L.nd) {      // ① 선에 가까워짐: 위에선 지지, 아래에선 저항으로 본다
          var f = L.near / 100 * (1 - Math.abs(dist) / L.nd);
          if (cur > 0) { mulK(o, ['downOne', 'panicSell'], 1 - f); tx.push(nm0 + ' 위에서 지지 시험 ' + Math.abs(Math.round(dist * 10) / 10) + '배 거리'); }
          else if (cur < 0) { mulK(o, ['upOne', 'panicBuy'], 1 - f); tx.push(nm0 + ' 아래에서 저항 시험 ' + Math.abs(Math.round(dist * 10) / 10) + '배 거리'); }
        }
      }
      mu[i] = o; txt[i] = tx;
    }
    return { mu: mu, txt: txt };
  }
  function boxMult(cb, bx, j) {
    var mu = {}, s = bx.on[j] ? bx.str[j] : 0, p = bx.post[j], x;
    KEYS.forEach(function (k) { mu[k] = 1; });
    if (s <= 0) return mu;
    mu.range = 1 + cb.br / 100 * s;
    ['panicSell', 'downOne', 'upOne', 'panicBuy'].forEach(function (k) { var dnSide = k === 'panicSell' || k === 'downOne', keep = (p < 0 && dnSide) || (p > 0 && !dnSide) ? cb.bp / 100 : 1; mu[k] = Math.max(0, 1 - cb.bo / 100 * s * keep); });
    return mu;
  }
  // ---- 며칠 단위 원웨이 점수: 48시간 수익률·24시간 낙폭·24시간 아래마감 비율·24시간 거래량(7일 평균 대비) 4개의 기하평균.
  //      th 이상이면 시작, 20이평 위 마감이 eh시간 이어지면 끝(em = ATR 배수만큼 위여야 인정)
  function multiScore(d, A, P, dir, base) {
    var N = d.c.length, out = new Array(N), info = new Array(N), dn = dir === 'down', bph = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12,
        nh = function (h) { return Math.max(1, Math.round(h * bph)); }, n24 = nh(24), nr = nh(P.rh), eb = Math.max(1, nh(P.eh)),
        vS = B.sma(d.v, n24), vL = B.sma(d.v, nh(168)), rs = P.rk > 0 ? B.rsi(d.c, P.rn) : null, pre = [0], cv = [0], i, k, on = false, run = 0, prevBad = false;
    // 불러온 기간이 7일보다 짧으면 있는 만큼(최소 24시간)의 평균 거래량을 기준으로 쓴다(그전에는 판정이 통째로 0이 되었다)
    for (i = 0; i < N; i++) cv.push(cv[i] + d.v[i]);
    for (i = 0; i < N; i++) if (vL[i] == null && i >= n24) vL[i] = cv[i + 1] / (i + 1);
    for (i = 0; i < N; i++) {
      var lo = A.jaw[i] == null ? null : Math.min(A.jaw[i], A.teeth[i], A.lips[i]), hi2 = A.jaw[i] == null ? null : Math.max(A.jaw[i], A.teeth[i], A.lips[i]);
      pre.push(pre[i] + (lo != null && (dn ? d.c[i] < lo : d.c[i] > hi2) ? 1 : 0));
    }
    for (i = 0; i < N; i++) {
      if (i < n24 || vL[i] == null || A.jaw[i] == null || base.a[i] == null || base.s20[i] == null) { out[i] = 0; info[i] = null; continue; }
      var ext = dn ? -1e18 : 1e18;
      for (k = i - n24 + 1; k <= i; k++) { if (dn ? d.h[k] > ext : d.l[k] < ext) ext = dn ? d.h[k] : d.l[k]; }
      var ret = (d.c[i] / d.c[Math.max(0, i - nr)] - 1) * 100 * (dn ? -1 : 1), dd = (d.c[i] / ext - 1) * 100 * (dn ? -1 : 1), fr = (pre[i + 1] - pre[i + 1 - n24]) / n24, vr = vS[i] / vL[i];
      var vp = base.vol[i], comp = [cl(ret / vp / P.rx), cl(dd / vp / P.dx), cl(fr / P.bf), cl(vr / P.vh)], g = 1, rv = rs ? rs[i] : null;
      if (rs && rv != null) comp.push(cl(dn ? (50 - rv) / (50 - P.rk) : (rv - 50) / (50 - P.rk)));
      for (k = 0; k < comp.length; k++) g *= Math.max(0.02, comp[k]);
      var soft = Math.pow(g, 1 / comp.length);
      if (!on && soft >= P.th) { on = true; run = 0; }
      else if (on) {
        if (dn ? d.c[i] > base.s20[i] + P.em * base.a[i] : d.c[i] < base.s20[i] - P.em * base.a[i]) run++; else run = 0;
        if (run >= eb) on = false;
      }
      out[i] = on ? Math.max(soft, 0.85) : soft * 0.9;
      info[i] = { ret: ret, dd: dd, vp: vp, fr: fr, vr: vr, rsi: rv, soft: soft, active: on };
    }
    return { s: out, info: info };
  }
  // ---- 원웨이 점수(한 방향): 기준 5개가 각각 얼마나 가까운지의 기하평균. 이미 시작된 원웨이는 0.85 이상으로 유지(해제 규칙이 끝낼 때까지)
  function onewayScore(d, A, P, dir, R, base) {
    var rs = P.rk > 0 ? B.rsi(d.c, P.rn) : null;
    var N = d.c.length, out = new Array(N), info = new Array(N), vs = B.sma(d.v, P.n), i, k, SW = 12, dn = dir === 'down';
    for (i = 0; i < N; i++) {
      var jw = A.jaw[i];
      if (jw == null || A.teeth[i] == null || A.lips[i] == null || base.a[i] == null) { out[i] = 0; info[i] = null; continue; }
      var cnt = 0;
      for (k = Math.max(0, i - P.n + 1); k <= i; k++) {
        if (A.jaw[k] == null) continue;
        var hi = Math.max(A.jaw[k], A.teeth[k], A.lips[k]), lo = Math.min(A.jaw[k], A.teeth[k], A.lips[k]);
        if (dn ? d.c[k] < lo : d.c[k] > hi) cnt++;
      }
      var steep = A.jaw[i - SW] != null ? (dn ? A.jaw[i - SW] - jw : jw - A.jaw[i - SW]) / base.a[i] : 0,
          wide = (dn ? jw - A.lips[i] : A.lips[i] - jw) / base.a[i],
          vol = vs[i] != null && base.vl[i] > 0 ? vs[i] / base.vl[i] : 0,
          ord = dn ? (A.lips[i] < A.teeth[i] && A.teeth[i] < jw) : (A.lips[i] > A.teeth[i] && A.teeth[i] > jw);
      var comp = [cl(cnt / P.m), P.sk > 0 ? cl(steep / P.sk) : 1, P.gk > 0 ? cl(wide / P.gk) : 1, P.vk > 0 ? cl(vol / P.vk) : 1, P.order ? (ord ? 1 : 0.3) : 1], g = 1, rv = rs ? rs[i] : null;
      if (rs) comp.push(rv == null ? 1 : cl((dn ? (50 - rv) / (50 - P.rk) : (rv - 50) / (50 - P.rk))));
      for (k = 0; k < comp.length; k++) g *= Math.max(0.02, comp[k]);
      var soft = Math.pow(g, 1 / comp.length);
      out[i] = R[i].s === dir ? Math.max(soft, 0.85) : soft * 0.9;
      info[i] = { cnt: cnt, steep: steep, wide: wide, vol: vol, ord: ord, rsi: rv, active: R[i].s === dir };
    }
    return { s: out, info: info };
  }
  // 짧은 기준(12봉)과 며칠 단위 기준을 켠 것만 계산해서 큰 쪽을 쓴다
  function oneway(d, A, P, dir, R, base) {
    var a = P.short ? onewayScore(d, A, P, dir, R, base) : null, b = P.multi ? multiScore(d, A, P, dir, base) : null, N = d.c.length, s = new Array(N), info = new Array(N), i;
    for (i = 0; i < N; i++) {
      var x = a ? a.s[i] : 0, y = b ? b.s[i] : 0; s[i] = Math.max(x, y);
      var ia = a ? a.info[i] : null, ib = b ? b.info[i] : null;
      info[i] = ia || ib ? { s: ia, m: ib, active: !!((ia && ia.active) || (ib && ib.active)) } : null;
    }
    return { s: s, info: info };
  }
  // ---- 패닉 점수: 가격 변동(ATR 배수)과 거래량 배수를 같이 본다. 조건이 끝나도 cool봉 동안 서서히 줄어든다
  function panicScore(d, P, dir, base) {
    var N = d.c.length, out = new Array(N), info = new Array(N), last = -1e9, i, j, rs = P.rk > 0 ? B.rsi(d.c, P.rp) : null;
    for (i = 0; i < N; i++) {
      var chg = 0, vm = 0, raw = 0;
      if (i >= P.pw && base.a[i] != null && base.va[i] != null && base.va[i] > 0) {
        chg = (d.c[i] - d.c[i - P.pw]) / base.a[i];
        for (j = i - P.pw + 1; j <= i; j++) vm = Math.max(vm, d.v[j] / base.va[i]);
        raw = Math.sqrt(cl((dir === 'down' ? -chg : chg) / P.pk) * cl(vm / P.pv));
        if (rs && rs[i] != null) { var rc = dir === 'down' ? (50 - rs[i]) / (50 - P.rk) : (rs[i] - 50) / (50 - P.rk); raw = Math.pow(raw * raw * Math.max(0.02, cl(rc)), 1 / 3); }
      }
      if (raw >= 0.999) last = i;
      out[i] = Math.max(raw, P.cool > 0 ? cl(1 - (i - last) / (P.cool + 1)) : 0);
      info[i] = { chg: chg, vm: vm, rsi: rs ? rs[i] : null };
    }
    return { s: out, info: info };
  }

  // ---- 200선 이탈 기간: 봉마다 방향(+1 위 / -1 아래), 머문 시간, 등급, 세기(0~1)
  function durEffect(d, P, A, vol) {
    var N = d.c.length, s200 = B.sma(d.c, 200), ht = B.holdTiers(d, s200, { tol: P.tol, h1: P.h1, h2: P.h2, h3: P.h3 }), ev = ht.ev, j = 0, lastTier = null, i;
    var out = { side: new Array(N), hours: new Array(N), tier: new Array(N), str: new Array(N), dist: new Array(N), distX: new Array(N), vol: vol, dstr: new Array(N), dside: new Array(N) }, ST = { 0: 0, 1: P.s1 / 100, 2: P.s2 / 100, 3: P.s3 / 100 };
    function tierOf(h) { return h >= P.h1 ? 1 : h >= P.h2 ? 2 : h >= P.h3 ? 3 : 0; }
    for (i = 0; i < N; i++) {      // 200선과의 거리(%): 멀수록 세기가 커진다 (dmin% 이하는 0, dmax% 이상은 100%)
      var dp = s200[i] == null ? 0 : (d.c[i] / s200[i] - 1) * 100, ad = Math.abs(dp) / vol[i];
      out.dist[i] = dp; out.distX[i] = dp / vol[i]; out.dside[i] = dp < 0 ? -1 : dp > 0 ? 1 : 0; out.dstr[i] = P.dist && s200[i] != null && P.dmax > P.dmin ? cl((ad - P.dmin) / (P.dmax - P.dmin)) : 0;
    }
    for (i = 0; i < N; i++) {
      if (ht.hold[i] == null) { out.side[i] = 0; out.hours[i] = 0; out.tier[i] = 0; out.str[i] = 0; continue; }
      while (j < ev.length && ev[j].i <= i) { lastTier = ev[j].tier; j++; }
      out.side[i] = ht.hold[i] > 0 ? 1 : -1; out.hours[i] = Math.abs(ht.hold[i]);
      out.tier[i] = P.basis === 'before' && lastTier !== null ? lastTier : tierOf(out.hours[i]);
      out.str[i] = ST[out.tier[i]];
    }
    // 회복 신호: 200선 아래(위)로 1티어 이상 머문 뒤, 가격이 엘리게이터 2번째 선(이빨) 위(아래)에서 연속 마감한 시간
    var sec = N > 1 ? d.t[1] - d.t[0] : 300, run = 0; out.rdir = new Array(N); out.rhold = new Array(N);
    for (i = 0; i < N; i++) {
      var armed = out.side[i] !== 0 && out.hours[i] >= P.h1, tt = A && A.teeth[i];
      if (!armed || tt == null) { run = 0; out.rdir[i] = 0; out.rhold[i] = 0; continue; }
      if (out.side[i] < 0 ? d.c[i] > tt : d.c[i] < tt) run++; else run = 0;
      out.rdir[i] = out.side[i]; out.rhold[i] = run * sec / 3600;
    }
    return out;
  }
  // 거래량 가중 밴드 중앙선의 영향
  function vwbMult(cv, vb, d, j, vol) {
    var mu = {}, col = {}, dst = {}, st = vb.st[j], tl = vb.tl[j], dp = tl ? (d.c[j] / tl - 1) * 100 : 0, ad = Math.abs(dp) / vol[j],
        ds = cv.dist && tl && cv.dmax > cv.dmin ? cl((ad - cv.dmin) / (cv.dmax - cv.dmin)) : 0, ss = cv.ss / 100;
    KEYS.forEach(function (x) {
      col[x] = st ? Math.max(0, 1 + cv['b_' + (st < 0 ? x : MIRROR[x])] / 100 * ss) : 1;
      dst[x] = ds > 0 ? Math.max(0, 1 + cv['b_' + (dp < 0 ? x : MIRROR[x])] / 100 * ds) : 1;
      mu[x] = col[x] * dst[x];
    });
    return { mult: mu, color: col, distM: dst, st: st, dist: dp, dstr: ds };
  }
  // 봉 j의 점수에 곱할 값: (1 + b×이탈 기간 세기) × (1 + b×200선 거리 세기). b는 200선 아래 기준값이고 위일 때는 좌우 대칭
  function durParts(cd, du, j) {
    var P = { dur: {}, dist: {}, rec: {} };
    KEYS.forEach(function (x) {
      P.dur[x] = du.side[j] && du.str[j] > 0 ? Math.max(0, 1 + cd['b_' + (du.side[j] < 0 ? x : MIRROR[x])] / 100 * du.str[j]) : 1;
      P.dist[x] = du.dside[j] && du.dstr[j] > 0 ? Math.max(0, 1 + cd['b_' + (du.dside[j] < 0 ? x : MIRROR[x])] / 100 * du.dstr[j]) : 1;
      P.rec[x] = 1;
    });
    if (cd.rec && du.rdir[j] && du.rhold[j] >= cd.rh) {      // 회복 신호: 같은 방향 원웨이를 한 번 깎고, 그 뒤 1시간마다 같은 방향 비율을 계속 깎는다
      var dn = du.rdir[j] < 0, one = dn ? 'downOne' : 'upOne', side = dn ? ['panicSell', 'downOne', 'down'] : ['panicBuy', 'upOne', 'up'], extra = Math.floor(du.rhold[j] - cd.rh + 1e-9);
      P.rec[one] *= Math.max(0, 1 - cd.ra / 100);
      side.forEach(function (x) { P.rec[x] *= Math.pow(Math.max(0, 1 - cd.rr / 100), extra); });
    }
    return P;
  }
  function durMult(cd, du, j) {
    var P = durParts(cd, du, j), mu = {};
    KEYS.forEach(function (x) { mu[x] = P.dur[x] * P.dist[x] * P.rec[x]; });
    return mu;
  }
  // 봉 j 시점의 200선 이탈 기간 요약
  function durAt(res, j) {
    var du = res.du, cd = res.cfg.dur;
    return { vol: du.vol[j], on: cd.on, side: du.side[j], hours: du.hours[j], tier: du.tier[j], str: du.str[j], dist: du.dist[j], dstr: du.dstr[j], distOn: cd.dist, rdir: du.rdir[j], rhold: du.rhold[j], mult: durMult(cd, du, j) };
  }
  // 200선 갈아탐: 가격(캔들)이 1시간 200선의 위/아래 어느 쪽에 얼마나 오래 있었는지. 위→아래→위(X시간 유지)→방금 아래로 바뀜 이면 X시간으로 세기를 정한다.
  // 선에서 tol×변동폭 넘게 반대쪽으로 마감해야 바뀐 것으로 친다(잔 흔들림 무시). 직전 쪽을 h0시간 이상 지켰을 때만, hf시간이면 최대, fade시간에 걸쳐 사라진다.
  function sideTurn(d, P, base, arr, bph) {
    var N = d.c.length, side = new Array(N), run = new Array(N), prev = new Array(N), str = new Array(N), mu = new Array(N), cur = 0, st = 0, lastRun = 0, turn = -1, i;
    for (i = 0; i < N; i++) {
      var dist = arr[i] != null ? (d.c[i] - arr[i]) / arr[i] * 100 / base.vol[i] : null, nx = cur;
      if (dist !== null && Math.abs(dist) > P.tol) nx = dist > 0 ? 1 : -1;
      if (nx !== cur) { if (cur !== 0) { lastRun = (i - st) / bph; turn = i; } cur = nx; st = i; }
      side[i] = cur; run[i] = cur ? (i - st) / bph : 0; prev[i] = turn >= 0 ? lastRun : 0;
      var age = turn >= 0 ? (i - turn) / bph : 1e9, s = turn >= 0 && lastRun >= P.h0 && st === turn ? cl(lastRun / P.hf) * cl(1 - age / P.fade) : 0, m = {}, up = cur > 0;
      KEYS.forEach(function (x) { m[x] = 1; });
      if (s > 0) {
        var A = up ? ['up', 'upOne', 'panicBuy'] : ['down', 'downOne', 'panicSell'], O = up ? ['down', 'downOne', 'panicSell'] : ['up', 'upOne', 'panicBuy'];
        var am = up ? P.au : P.a;
        A.forEach(function (x) { m[x] = 1 + am / 100 * s; }); O.forEach(function (x) { m[x] = Math.max(0, 1 - am / 100 * s); });
      }
      str[i] = s; mu[i] = m;
    }
    return { side: side, run: run, prev: prev, str: str, mu: mu };
  }
  // 영향 표: 봉 j 시점에 각 영향이 7개 장세 점수에 곱해지는 값 (꺼진 칸은 모두 1)
  function impact(res, j) {
    var c = res.cfg, one = {}, rows = [], tot = {}, P = durParts(c.dur, res.du, j), V = vwbAt(res, j), R = vrbAt(res, j), x;
    KEYS.forEach(function (k) { one[k] = 1; tot[k] = 1; });
    function row(name, on, mu) { var r = {}; KEYS.forEach(function (k) { r[k] = on ? mu[k] : 1; tot[k] *= r[k]; }); rows.push({ name: name, on: on, mu: r }); }
    row('200선 이탈 기간', c.dur.on, P.dur);
    row('200선과의 거리', c.dur.on && c.dur.dist, P.dist);
    row('회복 신호 (이빨선)', c.dur.on && c.dur.rec, P.rec);
    row('밴드 중앙선 색', c.vwb.on, V.color);
    row('밴드 중앙선 거리', c.vwb.on && c.vwb.dist, V.distM);
    row('횡보 박스', c.box.on, boxAt(res, j).mult);
    if (res.ln) row('내 선', c.lines.on, res.ln.mu[j]);
    if (res.mal) row('이평선 안착·리테스트', c.ma.on, res.mal.mu[j]);
    if (res.sp) row('200선 갈아탐', c.slp.on, res.sp.mu[j]);
    var vm = {}; KEYS.forEach(function (k) { vm[k] = 1; }); if (R.on) { vm.panicSell = R.mdn * R.lup; vm.downOne = R.mdn; vm.down = R.ddn * R.lup; vm.up = R.dup * R.ldn; vm.panicBuy = R.mup * R.ldn; vm.upOne = R.mup; }
    row('V자 반등', R.on, vm);
    return { rows: rows, total: tot };
  }
  function boxAt(res, j) {
    var b = res.bx, cb = res.cfg.box;
    return { postAll: b.postAll[j], on: cb.on, act: b.on[j], hi: b.hi[j], lo: b.lo[j], hours: b.hours[j], tier: b.tier[j], str: b.str[j], low: b.low[j], vr: b.vr[j], post: b.post[j], exit: b.exit[j], mult: boxMult(cb, b, j) };
  }
  function vrbAt(res, j) {
    var v = res.vr, P = res.cfg.vrb; if (!v) return { on: false };
    return { on: true, rdn: v.rdn[j], rup: v.rup[j], hdn: v.hdn[j], hup: v.hup[j], mdn: v.mdn[j], mup: v.mup[j], ddn: v.ddn[j], dup: v.dup[j], ldn: v.ldn[j], lup: v.lup[j], sdn: v.sdn[j], sup: v.sup[j], cdn: v.cdn[j], cup: v.cup[j], P: P };
  }
  function vwbAt(res, j) { var r = vwbMult(res.cfg.vwb, res.vb, res.dd, j, res.base.vol); r.distX = r.dist / res.base.vol[j]; r.on = res.cfg.vwb.on; return r; }
  function analyse(d, cfgIn) {
    var cfg = merge(cfgIn), N = d.c.length, A = B.alligator(d), i, k, key;
    var base = { a: B.atr(d, 14), s20: B.sma(d.c, 20), s50: B.sma(d.c, 50), va: B.sma(d.v, 20), vl: B.sma(d.v, 100), vol: volPct(d, cfg.common) };
    var NONE = []; for (i = 0; i < N; i++) NONE.push({ s: 'none', ev: null });
    var Rdn = cfg.downOne.on && cfg.downOne.short ? B.regime(d, A, Object.assign({}, cfg.downOne, { only: 'down' })) : NONE,
        Rup = cfg.upOne.on && cfg.upOne.short ? B.regime(d, A, Object.assign({}, cfg.upOne, { only: 'up' })) : NONE;
    var S = {}, info = {};
    var o1 = oneway(d, A, cfg.downOne, 'down', Rdn, base), o2 = oneway(d, A, cfg.upOne, 'up', Rup, base);
    S.downOne = o1.s; info.downOne = o1.info; S.upOne = o2.s; info.upOne = o2.info;
    var p1 = panicScore(d, cfg.panicSell, 'down', base), p2 = panicScore(d, cfg.panicBuy, 'up', base);
    S.panicSell = p1.s; info.panicSell = p1.info; S.panicBuy = p2.s; info.panicBuy = p2.info;
    S.down = []; S.up = []; S.range = []; info.trend = [];
    var fAvg = (cfg.down.flat + cfg.up.flat) / 2;
    for (i = 0; i < N; i++) {
      if (base.s50[i] == null || base.a[i] == null) { S.down.push(0); S.up.push(0); S.range.push(0.5); info.trend.push(null); continue; }
      var gap = (base.s20[i] - base.s50[i]) / base.a[i];
      S.down.push(cl(-gap / cfg.down.flat) * (d.c[i] < base.s50[i] ? 1 : 0.5));
      S.up.push(cl(gap / cfg.up.flat) * (d.c[i] > base.s50[i] ? 1 : 0.5));
      S.range.push(cl(1 - Math.abs(gap) / fAvg));
      info.trend.push({ gap: gap, below: d.c[i] < base.s50[i] });
    }
    // 원웨이는 하락장(상승장)의 극단이라서, 원웨이 점수가 높으면 같은 방향 일반 장세 점수를 깎아 둘이 겹쳐 이기지 못하는 일을 막는다
    for (i = 0; i < N; i++) { S.down[i] *= 1 - 0.7 * S.downOne[i]; S.up[i] *= 1 - 0.7 * S.upOne[i]; S.range[i] *= 1 - 0.5 * Math.max(S.downOne[i], S.upOne[i]); }
    // 200선 이탈 기간의 영향: 등급 세기만큼 각 장세 점수에 (1 + b×세기)를 곱한다. 점수가 0이면 그대로 0(없는 근거를 만들지는 않는다)
    var du = durEffect(d, cfg.dur, A, base.vol), vb = B.vwb(d, { len: cfg.vwb.len, smooth: cfg.vwb.smooth, mult: cfg.vwb.mult });
    if (cfg.dur.on) {
      for (i = 0; i < N; i++) {
        var mu = durMult(cfg.dur, du, i);
        KEYS.forEach(function (x) { S[x][i] *= mu[x]; });
      }
    }
    if (cfg.vwb.on) {
      for (i = 0; i < N; i++) {
        var vm = vwbMult(cfg.vwb, vb, d, i, base.vol).mult;
        KEYS.forEach(function (x) { S[x][i] *= vm[x]; });
      }
    }
    var bx = boxState(d, cfg.box, base, du, o1.info, o2.info, { side: du.side, hours: du.hours, h1: cfg.dur.h1 });
    if (cfg.box.on) for (i = 0; i < N; i++) { var bm = boxMult(cfg.box, bx, i); KEYS.forEach(function (x) { S[x][i] *= bm[x]; }); }
    var ln = cfg.lines.on ? lineCalc(d, cfg.lines, base) : null;
    if (ln) for (i = 0; i < N; i++) KEYS.forEach(function (x) { S[x][i] *= ln.mu[i][x]; });
    var mas = null, mal = null;
    if (cfg.ma.on) {
      var bphA = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12, mit = [];
      if (cfg.ma.s20) mit.push({ name: '20선', arr: base.s20 }); if (cfg.ma.s50) mit.push({ name: '50선', arr: base.s50 });
      if (cfg.ma.s200) mit.push({ name: '200선', arr: B.sma(d.c, Math.round(200 * bphA)) });
      mas = mit; mal = mit.length ? lineCalc(d, { items: mit, brk: cfg.ma.brk, near: cfg.ma.near, rt: cfg.ma.rt, nd: cfg.ma.nd, tol: cfg.ma.tol, hold: cfg.ma.hold, settle: cfg.ma.settle }, base) : null;
      if (mal) for (i = 0; i < N; i++) KEYS.forEach(function (x) { S[x][i] *= mal.mu[i][x]; });
    }
    var sp = null;
    if (cfg.slp.on) {
      var bphS = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12;
      sp = sideTurn(d, cfg.slp, base, B.sma(d.c, Math.round(200 * bphS)), bphS);
      for (i = 0; i < N; i++) KEYS.forEach(function (x) { S[x][i] *= sp.mu[i][x]; });
    }
    var vr = cfg.vrb.on ? vrebound(d, cfg.vrb, base) : null;
    if (vr) for (i = 0; i < N; i++) {
      S.panicSell[i] *= vr.mdn[i] * vr.lup[i]; S.downOne[i] *= vr.mdn[i]; S.down[i] *= vr.ddn[i] * vr.lup[i];                   // 급락 뒤 반등(dn): 하락 쪽 −, 반등 쪽 +  / 급등 뒤 되돌림(up): 반대
      S.panicBuy[i] *= vr.mup[i] * vr.ldn[i]; S.upOne[i] *= vr.mup[i]; S.up[i] *= vr.dup[i] * vr.ldn[i];
    }
    // 비율로 바꾸기: 켜진 칸만, 점수+0.03 을 합 1로. 그다음 EMA로 부드럽게
    var W = {}, prev = null, cm = cfg.common, UPF = { up: 1, upOne: 1 }, DNF = { down: 1, downOne: 1, panicSell: 1 },
        al = function (n) { return n > 1 ? 2 / (n + 1) : 1; }, alpha = {};
    // 상승 계열은 천천히(길게 부드럽게), 하락 계열은 빠르게 바뀌게 한다. asym을 끄면 전부 smooth 하나로 같다.
    KEYS.forEach(function (x) { alpha[x] = al(cm.asym ? (UPF[x] ? cm.smUp : DNF[x] ? cm.smDn : cm.smooth) : cm.smooth); });
    KEYS.forEach(function (x) { W[x] = new Array(N); });
    var labels = new Array(N), prevLab = null;
    for (i = 0; i < N; i++) {
      var sum = 0, cur = {};
      KEYS.forEach(function (x) { cur[x] = cfg[x].on ? S[x][i] + 0.03 : 0; sum += cur[x]; });
      KEYS.forEach(function (x) { cur[x] = sum > 0 ? cur[x] / sum : 0; if (prev) cur[x] = alpha[x] * cur[x] + (1 - alpha[x]) * prev[x]; W[x][i] = cur[x]; });
      prev = cur;
      if (sum === 0) { labels[i] = 'none'; prevLab = null; continue; }
      var best = null;
      PRI.forEach(function (x) { if (cfg[x].on && (best === null || cur[x] > cur[best] + 1e-12)) best = x; });
      if (prevLab && cfg[prevLab].on && cur[prevLab] + (cm.asym ? (UPF[prevLab] ? cm.stUp : DNF[prevLab] ? cm.stDn : cm.stick) : cm.stick) >= cur[best]) best = prevLab;   // 박빙이면 직전 장세 유지(깜빡임 방지)
      labels[i] = prevLab = best;
    }
    var ev = [];
    for (i = 1; i < N; i++) if (labels[i] !== labels[i - 1]) ev.push({ i: i, from: labels[i - 1], to: labels[i] });
    return { bph: N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12, cfg: cfg, A: A, base: base, S: S, W: W, labels: labels, ev: ev, info: info, du: du, vb: vb, vr: vr, bx: bx, ln: ln, sp: sp, mal: mal, mas: mas, dd: d, dur: durAt({ cfg: cfg, du: du }, N - 1), R: { down: Rdn, up: Rup } };
  }

  // 대표 장세 옆에 붙일 주의 문구: 최근 wh시간 사이 비율이 wr%p 이상 오르고 지금 12% 이상인 장세를 알려 준다. 대표 장세가 빠르게 줄고 있으면 그것도 알려 준다
  function watch(res, i) {
    var c = res.cfg.common, nb = Math.max(1, Math.round(c.wh * (res.bph || 12))), j = Math.max(0, i - nb), cur = res.labels[i], out = [], L = B.LABELS, rise = c.wr / 100;
    if (res.ln && res.cfg.lines.on && res.ln.txt[i]) res.ln.txt[i].forEach(function (t) { out.push({ key: 'line', d: 10, t: '내 선: ' + t }); });
    if (res.mal && res.cfg.ma.on && res.mal.txt[i]) res.mal.txt[i].forEach(function (t) { out.push({ key: 'ma', d: 9, t: t }); });
    var bxa = boxAt(res, i);
    if (bxa.on && bxa.act && bxa.tier > 0) out.push({ key: 'range', d: 9, t: (bxa.post < 0 ? '큰 하락 뒤 ' + (Math.round(bxa.hours * 10) / 10) + '시간째 횡보 (간보기) · 박스 하단 이탈 시 재하락 주의' : bxa.post > 0 ? '큰 상승 뒤 ' + (Math.round(bxa.hours * 10) / 10) + '시간째 횡보 (간보기) · 박스 상단 이탈 시 되돌림 주의' : '같은 가격대 ' + (Math.round(bxa.hours * 10) / 10) + '시간째 (' + Math.round(bxa.lo) + ' ~ ' + Math.round(bxa.hi) + ') · ' + bxa.tier + '티어') });
    else if (bxa.on && bxa.exit) out.push({ key: 'range', d: 9, t: '박스 ' + (bxa.exit > 0 ? '상단 위로 이탈했어요 · 상승 쪽 주의' : '하단 아래로 이탈했어요 · 하락 쪽 주의') });
    if (c.wh <= 0 || i - j < 1) return out;
    function pc(x) { return Math.round(x * 100); }
    KEYS.forEach(function (k) {
      if (!res.cfg[k].on || k === cur) return;
      var a = res.W[k][j], b = res.W[k][i];
      if (b - a >= rise && b >= 0.12) out.push({ key: k, d: b - a, t: L[k].name + ' 비율이 ' + c.wh + '시간 전 ' + pc(a) + '% → 지금 ' + pc(b) + '%로 높아지고 있어요 · ' + L[k].guide.replace(' (임시 기준)', '') });
    });
    out.sort(function (a, b) { return b.d - a.d; });
    out = out.slice(0, 2);
    if (cur !== 'none' && res.cfg[cur].on && res.W[cur][j] - res.W[cur][i] >= rise * 1.5) out.push({ key: cur, d: 0, t: L[cur].name + ' 비율이 ' + c.wh + '시간 전 ' + pc(res.W[cur][j]) + '% → 지금 ' + pc(res.W[cur][i]) + '%로 줄고 있어요 · 장세가 바뀔 수 있어요' });
    return out;
  }
  // 복합 장세: 횡보장과 하락장(상승장)이 1·2위이고 2위 비율이 1위의 mx% 이상이면 '횡보 하락장'(횡보 상승장)으로 부른다. 대표 장세(label)는 그대로 두고 이름만 덧붙인다.
  function mixAt(res, i) {
    var pa = res.bx && res.cfg.box.on ? res.bx.postAll[i] : 0;      // 큰 하락(상승) 뒤의 횡보 = 간보기
    if (pa && res.labels[i] === 'range') return pa < 0 ? { key: 'rangePostDn', name: '하락 후 횡보 (간보기)', color: '#ff9f43', guide: '큰 하락 뒤 방향을 가늠하는 횡보 · 저점 이탈 시 재하락 주의, 반등은 속도·거래량 확인 (임시 기준)' } : { key: 'rangePostUp', name: '상승 후 횡보 (간보기)', color: '#4db6ac', guide: '큰 상승 뒤 방향을 가늠하는 횡보 · 고점 이탈 시 추가 상승, 이탈 실패 시 되돌림 주의 (임시 기준)' };
    var c = res.cfg, mx = c.common.mx, L = B.LABELS, rows = KEYS.filter(function (k) { return c[k].on; }).sort(function (a, b) { return res.W[b][i] - res.W[a][i]; }), a = rows[0], b = rows[1];
    if (!(mx > 0) || !a || !b || res.labels[i] === 'none' || res.W[a][i] <= 0 || res.W[b][i] < res.W[a][i] * mx / 100) return null;
    var p = [a, b].sort().join('|');
    if (p === 'down|range') return { key: 'rangeDown', name: '횡보 하락장', color: L.down.color, guide: '박스 안에서 흔들리며 아래로 기운 장 · 저항 자리 숏 위주, 박스 하단 이탈 주의 (임시 기준)', a: a, b: b };
    if (p === 'range|up') return { key: 'rangeUp', name: '횡보 상승장', color: L.up.color, guide: '박스 안에서 흔들리며 위로 기운 장 · 지지 자리 롱 위주, 박스 상단 이탈 주의 (임시 기준)', a: a, b: b };
    return null;
  }
  // 마지막 봉 기준으로, 각 칸의 기준에 지금 값이 얼마인지 글로 풀어 준다 (칸을 펼쳤을 때 보여줌)
  function explain(res, idx) {
    var i = idx == null ? res.labels.length - 1 : idx, c = res.cfg, o = {}, f1 = function (x) { return (Math.round(x * 10) / 10).toFixed(1); };
    ['panicSell', 'panicBuy'].forEach(function (k) {
      var x = res.info[k][i], P = c[k], sg = k === 'panicSell' ? -1 : 1;
      o[k] = x ? [{ t: '최근 ' + P.pw + '봉 가격 변동 ' + f1(x.chg) + ' ATR (기준 ' + (sg * P.pk) + ')', ok: sg * x.chg >= P.pk }, { t: '거래량 최대 ' + f1(x.vm) + '배 (기준 ' + P.pv + '배)', ok: x.vm >= P.pv }].concat(P.rk > 0 && x.rsi != null ? [{ t: 'RSI(' + P.rp + ') ' + f1(x.rsi) + ' (기준 ' + (sg < 0 ? P.rk + ' 이하' : (100 - P.rk) + ' 이상') + ')', ok: sg < 0 ? x.rsi <= P.rk : x.rsi >= 100 - P.rk }] : []) : [];
    });
    ['downOne', 'upOne'].forEach(function (k) {
      var X = res.info[k][i], P = c[k], dn = k === 'downOne', L = [], x;
      if (!X) { o[k] = P.short || P.multi ? [] : [{ t: '기준이 모두 꺼져 있어요 (며칠 단위 또는 12봉 기준을 켜세요)', ok: false }]; return; }
      if (X.m) {
        x = X.m; var sg = dn ? -1 : 1;
        L.push({ t: P.rh + '시간 수익률 ' + f1(x.ret * sg) + '% = 변동성의 ' + f1(x.ret * sg / x.vp) + '배 (기준 ' + (sg * P.rx) + '배 ≈ ' + f1(sg * P.rx * x.vp) + '%)', ok: x.ret / x.vp >= P.rx });
        L.push({ t: '24시간 고점 대비 ' + (dn ? '낙폭 ' : '상승 ') + f1(x.dd * sg) + '% = 변동성의 ' + f1(x.dd * sg / x.vp) + '배 (기준 ' + (sg * P.dx) + '배 ≈ ' + f1(sg * P.dx * x.vp) + '%)', ok: x.dd / x.vp >= P.dx });
        L.push({ t: '24시간 중 세 선 ' + (dn ? '아래' : '위') + ' 마감 ' + Math.round(x.fr * 100) + '% (기준 ' + Math.round(P.bf * 100) + '%)', ok: x.fr >= P.bf });
        L.push({ t: '24시간 거래량 7일 평균의 ' + f1(x.vr) + '배 (기준 ' + P.vh + '배)', ok: x.vr >= P.vh });
        if (P.rk > 0 && x.rsi != null) L.push({ t: '느린 RSI(' + P.rn + ') ' + f1(x.rsi) + ' (기준 ' + (dn ? P.rk + ' 이하' : (100 - P.rk) + ' 이상') + ')', ok: dn ? x.rsi <= P.rk : x.rsi >= 100 - P.rk });
        L.push({ t: x.active ? '며칠 단위 원웨이 진행 중 (20이평 ' + (dn ? '위' : '아래') + ' 마감 ' + P.eh + '시간이면 해제)' : '며칠 단위 점수 ' + Math.round(x.soft * 100) + '% (' + Math.round(P.th * 100) + '% 이상이면 시작)', ok: x.active });
      }
      if (X.s) {
        x = X.s;
        L.push({ t: '[12봉] 최근 ' + P.n + '봉 중 세 선 ' + (dn ? '아래' : '위') + '에서 마감 ' + x.cnt + '봉 (기준 ' + P.m + '봉)', ok: x.cnt >= P.m });
        if (P.sk > 0) L.push({ t: '[12봉] 턱 기울기 ' + f1(x.steep) + ' ATR/12봉 (기준 ' + P.sk + ')', ok: x.steep >= P.sk });
        if (P.gk > 0) L.push({ t: '[12봉] 입 벌림 ' + f1(x.wide) + ' ATR (기준 ' + P.gk + ')', ok: x.wide >= P.gk });
        if (P.vk > 0) L.push({ t: '[12봉] 거래량 평소의 ' + f1(x.vol) + '배 (기준 ' + P.vk + '배)', ok: x.vol >= P.vk });
        if (P.order) L.push({ t: '[12봉] 선 순서 ' + (x.ord ? '정렬됨' : '정렬 안 됨'), ok: x.ord });
        L.push({ t: x.active ? '[12봉] 원웨이 진행 중 (턱 돌파 시 해제)' : '[12봉] 지금 원웨이 아님', ok: x.active });
      }
      o[k] = L;
    });
    var tr = res.info.trend[i];
    o.down = tr ? [{ t: '20·50이평 간격 ' + f1(tr.gap) + ' ATR (기준 -' + c.down.flat + ')', ok: tr.gap <= -c.down.flat }, { t: '가격이 50이평 ' + (tr.below ? '아래' : '위'), ok: tr.below }] : [];
    o.up = tr ? [{ t: '20·50이평 간격 ' + f1(tr.gap) + ' ATR (기준 +' + c.up.flat + ')', ok: tr.gap >= c.up.flat }, { t: '가격이 50이평 ' + (tr.below ? '아래' : '위'), ok: !tr.below }] : [];
    o.range = tr ? [{ t: '20·50이평 간격 ' + f1(Math.abs(tr.gap)) + ' ATR (작을수록 횡보)', ok: Math.abs(tr.gap) < (c.down.flat + c.up.flat) / 2 }] : [];
    var D = durAt(res, i), nm = B.LABELS;
    if (!D || !D.side) o.dur = [{ t: '200선 계산에는 200봉이 필요해요 (과거를 더 불러오세요)', ok: false }];
    else {
      var hh = D.hours >= 48 ? f1(D.hours / 24) + '일' : f1(D.hours) + '시간';
      o.dur = [{ t: '가격이 200선 ' + (D.side > 0 ? '위' : '아래') + '에 ' + hh + '째 (' + (D.tier ? D.tier + '티어, 세기 ' + Math.round(D.str * 100) + '%' : '12시간 미만이라 영향 없음') + ')', ok: D.tier > 0 }];
      if (D.distOn) o.dur.push({ t: '200선과의 거리 ' + (D.dist >= 0 ? '+' : '') + f1(D.dist) + '% = 변동성(하루 고저폭 ' + f1(D.vol) + '%)의 ' + f1(Math.abs(D.dist) / D.vol) + '배 (' + c.dur.dmin + '배 이하 영향 없음, ' + c.dur.dmax + '배 이상 최대) → 세기 ' + Math.round(D.dstr * 100) + '%', ok: D.dstr > 0 });
      if (c.dur.rec) o.dur.push(D.rdir ? { t: '1티어 이상 뒤 이빨선 ' + (D.rdir < 0 ? '위' : '아래') + ' 연속 마감 ' + f1(D.rhold) + '시간째 (' + c.dur.rh + '시간 이상이면 ' + (D.rdir < 0 ? '하락' : '상승') + ' 원웨이 −' + c.dur.ra + '%, 이후 1시간마다 같은 방향 −' + c.dur.rr + '%)', ok: D.rhold >= c.dur.rh } : { t: '회복 신호 대기 중 (200선 1티어 이상 뒤에 이빨선을 되찾으면 시작)', ok: false });
      if (D.on && (D.str > 0 || D.dstr > 0 || D.rdir)) o.dur.push({ t: '지금 곱해지는 값: ' + B.KEYS.map(function (k) { return nm[k].name + ' ×' + (Math.round(D.mult[k] * 100) / 100); }).join(' · '), ok: true });
      if (!D.on) o.dur.push({ t: '꺼져 있어서 점수에 반영되지 않아요', ok: false });
    }
    var V = vwbAt(res, i), cv = c.vwb, nmv = B.LABELS;
    o.vwb = [{ t: '중앙선 색: ' + (V.st > 0 ? '민트(상승)' : V.st < 0 ? '보라(하락)' : '미정(회색)'), ok: V.st !== 0 }];
    if (cv.dist) o.vwb.push({ t: '가격과 중앙선의 거리 ' + (V.dist >= 0 ? '+' : '') + f1(V.dist) + '% = 변동성의 ' + f1(Math.abs(V.distX)) + '배 (' + cv.dmin + '배 이하 영향 없음, ' + cv.dmax + '배 이상 최대) → 세기 ' + Math.round(V.dstr * 100) + '%', ok: V.dstr > 0 });
    o.vwb.push(cv.on ? { t: '지금 곱해지는 값: ' + B.KEYS.map(function (k) { return nmv[k].name + ' ×' + (Math.round(V.mult[k] * 100) / 100); }).join(' · '), ok: true } : { t: '꺼져 있어서 점수에 반영되지 않아요', ok: false });
    var BX = boxAt(res, i), cbx = c.box, pr = function (x) { return x >= 1000 ? Math.round(x).toLocaleString('en-US') : (Math.round(x * 100) / 100).toString(); };
    if (!BX.on) o.box = [{ t: '꺼져 있어서 점수에 반영되지 않아요', ok: false }];
    else if (!BX.act) o.box = [{ t: '지금은 박스가 없어요 (최근 ' + cbx.lh + '시간 고저폭이 변동성의 ' + cbx.bw + '배 이하가 되면 시작)', ok: false }].concat(BX.exit ? [{ t: '방금 박스 ' + (BX.exit > 0 ? '상단' : '하단') + ' 이탈', ok: true }] : []);
    else {
      o.box = [{ t: '가격대 박스 ' + pr(BX.lo) + ' ~ ' + pr(BX.hi) + ' · ' + f1(BX.hours) + '시간째', ok: true },
        { t: BX.tier ? BX.tier + '티어 (세기 ' + Math.round(BX.str * 100) + '%)' + (cbx.vol && BX.vr != null ? ' · 거래량 12h/30일 ' + f1(BX.vr) + '배 ' + (BX.low ? '낮음 → 한 칸 위' : '보통 이상 → 한 칸 아래') : '') : '아직 ' + cbx.h3 + '시간 미만이라 영향 없음', ok: BX.tier > 0 }];
      if (BX.post) o.box.push({ t: BX.post < 0 ? '큰 하락 뒤의 횡보(간보기): 하락 쪽은 ' + cbx.bp + '%만 낮춰요 · 박스 하단 이탈 시 재하락 주의' : '큰 상승 뒤의 횡보(간보기): 상승 쪽은 ' + cbx.bp + '%만 낮춰요 · 박스 상단 이탈 시 되돌림 주의', ok: true });
    }
    var R = vrbAt(res, i), cr = c.vrb;
    if (!R.on) o.vrb = [{ t: '꺼져 있어서 점수에 반영되지 않아요', ok: false }];
    else {
      o.vrb = [{ t: '급락 뒤 반등: ' + cr.lh + '시간 고점→저점을 ' + Math.round(R.rdn * 100) + '% 되돌림 (' + cr.t1 + '%부터 반영, ' + cr.t3 + '%에서 최대) → 세기 ' + Math.round(R.sdn * 100) + '%' + (R.sdn > 0 ? ' · 저점 뒤 ' + f1(R.hdn) + '시간' + (R.cdn ? ' · 저점에 거래량/긴 꼬리 확인(+' + cr.cf + '%)' : '') : ''), ok: R.sdn > 0 },
        { t: '급등 뒤 되돌림: ' + Math.round(R.rup * 100) + '% 되돌림 → 세기 ' + Math.round(R.sup * 100) + '%', ok: R.sup > 0 }];
      if (R.sdn > 0) o.vrb.push({ t: '→ 하락 원웨이·패닉셀 ×' + (Math.round(R.mdn * 100) / 100) + ' · 하락장 ×' + (Math.round(R.ddn * 100) / 100) + ' · 상승장·패닉바이 ×' + (Math.round(R.ldn * 100) / 100), ok: true });
      if (R.sup > 0) o.vrb.push({ t: '→ 상승 원웨이·패닉바이 ×' + (Math.round(R.mup * 100) / 100) + ' · 상승장 ×' + (Math.round(R.dup * 100) / 100) + ' · 하락장·패닉셀 ×' + (Math.round(R.lup * 100) / 100), ok: true });
      o.vrb.push({ t: '(하락 폭이 변동성의 ' + cr.mn + '배 이상일 때만 판단)', ok: false });
    }
    return o;
  }
  B.DEFAULTS = DEFAULTS; B.defaults = defaults; B.merge = merge; B.analyse = analyse; B.explain = explain; B.durAt = durAt; B.watch = watch; B.vwbAt = vwbAt; B.boxAt = boxAt; B.mixAt = mixAt; B.impact = impact; B.vrbAt = vrbAt;
  // ---- 자동 추세선: 스윙 고점/저점(좌우 lh시간 중 최고/최저)을 찾아, 시점 i까지 확정된 것만으로 선을 긋는다
  // 하락 추세선(저항) = 고점이 낮아지는 최근 두 고점을 이은 선, 상승 추세선(지지) = 저점이 높아지는 최근 두 저점을 이은 선
  B.trendDefaults = function () { return { lh: 4, maxh: 168, minh: 8, mind: 0.3, tol: 0.15, maxPiv: 12 }; };
  B.trendPivots = function (d, T) {
    var N = d.c.length, bph = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12, L = Math.max(2, Math.round(T.lh * bph)), hi = [], lo = [], i, k;
    for (i = L; i < N - L; i++) {
      var mh = true, ml = true;
      for (k = i - L; k <= i + L && (mh || ml); k++) { if (k === i) continue; if (d.h[k] > d.h[i]) mh = false; if (d.l[k] < d.l[i]) ml = false; }
      if (mh) hi.push({ i: i, c: i + L, p: d.h[i] });      // c = 확정되는 봉(오른쪽 L봉이 지난 뒤)
      if (ml) lo.push({ i: i, c: i + L, p: d.l[i] });
    }
    return { hi: hi, lo: lo, L: L, bph: bph };
  };
  // 시점 i에서 보이는 추세선 {res, sup}. 각 선: i1,p1,i2,p2,slope(봉당),터치,broken(깨진 봉 또는 null),now(현재 선값),dist(현재가와 선의 차이, 변동폭 배수)
  B.trendAt = function (d, PV, base, i, T) {
    function pick(list, sup) {
      var ps = [], k, a, b, j, best = null, v, fallback = null;
      for (k = 0; k < list.length; k++) if (list[k].c <= i && list[k].i >= i - T.maxh * PV.bph) ps.push(list[k]);
      if (ps.length > T.maxPiv) ps = ps.slice(ps.length - T.maxPiv);
      v = (base.vol[i] != null ? base.vol[i] : 3.4) * d.c[i] / 100;
      for (b = ps.length - 1; b >= 1 && !best; b--) for (a = b - 1; a >= 0; a--) {
        var P1 = ps[a], P2 = ps[b];
        if ((P2.i - P1.i) < T.minh * PV.bph) continue;
        if (sup ? P2.p - P1.p < T.mind * v : P1.p - P2.p < T.mind * v) continue;      // 저점이 오르고/고점이 내려야 한다
        var sl = (P2.p - P1.p) / (P2.i - P1.i), brk = null, x, ln;
        for (x = P2.i + 1; x <= i; x++) { ln = P2.p + sl * (x - P2.i); if (sup ? d.c[x] < ln - T.tol * v : d.c[x] > ln + T.tol * v) { brk = x; break; } }
        var tc = 2, y, m;
        for (m = 0; m < ps.length; m++) { y = ps[m]; if (y === P1 || y === P2 || y.i < P1.i) continue; ln = P1.p + sl * (y.i - P1.i); if (Math.abs(y.p - ln) <= T.tol * v) tc++; }
        var o = { sup: sup, i1: P1.i, p1: P1.p, i2: P2.i, p2: P2.p, slope: sl, touches: tc, broken: brk, now: P2.p + sl * (i - P2.i), v: v };
        o.dist = (d.c[i] - o.now) / v;
        if (brk === null) { best = o; break; }
        if (!fallback) fallback = o;
      }
      return best || fallback;
    }
    return { res: pick(PV.hi, false), sup: pick(PV.lo, true) };
  };
  // 안내 문구
  B.trendText = function (ln) {
    if (!ln) return '';
    var nm = ln.sup ? '상승 추세선' : '하락 추세선', st;
    if (ln.broken !== null) st = ln.sup ? '이탈됨' : '돌파됨'; else st = ln.sup ? '위에서 지지 중' : '아래에서 저항 중';
    return nm + ' · 터치 ' + ln.touches + '번 · ' + st + ' (선과 ' + (Math.abs(ln.dist)).toFixed(1) + '배 떨어짐)';
  };

  // ---- 엘리엇 파동: 지그재그 스윙(변동폭 K배 이상 되돌려야 방향 전환)을 뽑고, 규칙을 통과하는 최근 임펄스(1~5파)를 찾는다
  B.zigzag = function (d, base, K) {
    var N = d.c.length, out = [], dir = 0, hi = d.h[0], hiI = 0, lo = d.l[0], loI = 0, i, thr;
    for (i = 1; i < N; i++) {
      thr = K * (base.vol[i] != null ? base.vol[i] : 3.4) * d.c[i] / 100;
      if (dir === 0) {
        if (d.h[i] > hi) { hi = d.h[i]; hiI = i; } if (d.l[i] < lo) { lo = d.l[i]; loI = i; }
        if (hi - lo >= thr) { if (loI < hiI) { out.push({ i: loI, p: lo, c: i, up: false }); dir = 1; } else { out.push({ i: hiI, p: hi, c: i, up: true }); dir = -1; } }
      } else if (dir === 1) {
        if (d.h[i] > hi) { hi = d.h[i]; hiI = i; }
        else if (hi - d.l[i] >= thr) { out.push({ i: hiI, p: hi, c: i, up: true }); dir = -1; lo = d.l[i]; loI = i; }
      } else {
        if (d.l[i] < lo) { lo = d.l[i]; loI = i; }
        else if (d.h[i] - lo >= thr) { out.push({ i: loI, p: lo, c: i, up: false }); dir = 1; hi = d.h[i]; hiI = i; }
      }
    }
    return out;
  };
  // 시점 i까지 확정된 스윙 + 아직 진행 중인 마지막 극값(잠정)
  B.swingsAt = function (d, ZZ, i) {
    var pv = [], k, last, x, e, ei;
    for (k = 0; k < ZZ.length && ZZ[k].c <= i; k++) pv.push(ZZ[k]);
    last = pv.length ? pv[pv.length - 1] : null;
    if (last) {
      e = last.up ? 1e18 : -1e18; ei = -1;
      for (x = last.i + 1; x <= i; x++) { if (last.up ? d.l[x] < e : d.h[x] > e) { e = last.up ? d.l[x] : d.h[x]; ei = x; } }
      if (ei >= 0) pv = pv.concat([{ i: ei, p: e, c: i, up: !last.up, prov: true }]);
    }
    return pv;
  };
  // 임펄스 규칙: 2파는 1파 시작점을 넘지 않고, 4파는 1파 끝을 침범하지 않으며, 3파는 1·3·5파 중 가장 짧지 않다
  function impulseOk(P, up) {
    var s = up ? 1 : -1, n = P.length, w1, w3, w5;
    if (n >= 3 && s * (P[2].p - P[0].p) <= 0) return false;
    if (n >= 4 && s * (P[3].p - P[1].p) <= 0) return false;
    if (n >= 5 && s * (P[4].p - P[1].p) <= 0) return false;
    if (n >= 6) { w1 = s * (P[1].p - P[0].p); w3 = s * (P[3].p - P[2].p); w5 = s * (P[5].p - P[4].p); if (w3 < w1 && w3 < w5) return false; if (w5 <= 0) return false; }
    return true;
  }
  // 가장 최근 임펄스 후보: 끝점이 마지막/그 직전, 길이 6(완성)·5(4파까지)·4(3파까지) 순으로 찾는다. 반환 {up, pts:[{i,p,n}], waves, prov}
  B.impulseAt = function (d, ZZ, i) {
    var pv = B.swingsAt(d, ZZ, i), e, len, j, P, up, res = [];
    for (e = 0; e <= 1; e++) for (len = 6; len >= 4; len--) {
      var end = pv.length - e; if (end - len < 0) continue;
      P = pv.slice(end - len, end); up = !P[0].up;
      if (P[len - 1].i - P[0].i > 168 * (3600 / (d.t[1] - d.t[0]))) continue;      // 7일을 넘게 걸친 후보는 버린다(너무 느려서 한 파동으로 보기 어렵다)        // 첫 점이 저점이면 상승 임펄스
      if (!impulseOk(P, up)) continue;
      var pts = P.map(function (q, n) { return { i: q.i, p: q.p, n: n, up: q.up, prov: !!q.prov }; });
      return { up: up, pts: pts, waves: len - 1, prov: !!P[len - 1].prov, late: e === 1 };
    }
    return null;
  };
  // 임펄스의 추세선: 2-4파 꼭짓점을 이은 선(상승이면 아래 지지선, 하락이면 위 저항선)과 1-3파 꼭짓점을 이은 선. 시점 i까지 이어 그린다
  // 2-4선을 종가로 깨면 5파 종료 후보, 3파 이후 1-3선이 보조 채널
  B.impulseLines = function (d, im, i) {
    var out = [], P, s;
    if (!im) return out;
    P = im.pts; s = im.up ? 1 : -1;
    function mk(a, b, kind) {
      var sl = (b.p - a.p) / (b.i - a.i), brk = null, x, ln;
      for (x = b.i + 1; x <= i; x++) { ln = a.p + sl * (x - a.i); if (kind === '24' ? (s * (d.c[x] - ln) < 0) : false) { brk = x; break; } }
      return { kind: kind, i1: a.i, p1: a.p, i2: b.i, p2: b.p, slope: sl, broken: brk, now: a.p + sl * (i - a.i) };
    }
    if (P.length >= 4) out.push(mk(P[1], P[3], '13'));
    if (P.length >= 5) out.push(mk(P[2], P[4], '24'));
    return out;
  };
  B.impulseText = function (im) {
    if (!im) return '엘리엇: 규칙을 통과하는 최근 임펄스 없음';
    var w = im.waves; return '엘리엇: ' + (im.up ? '상승' : '하락') + ' 임펄스 ' + w + '파까지' + (w === 5 ? ' (완성)' : w === 4 ? ' (5파 진행 대기)' : ' (4파 진행 대기)') + (im.prov ? ' · 마지막 점은 잠정' : '') + (im.late ? ' · 이후 반대 스윙 진행' : '');
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = B;
})(typeof window !== 'undefined' ? window : globalThis);

  __mix = module.exports; })();
  // ---- JunoRegime: 봉 배열을 넣으면 장세를 돌려주는 겉껍질 ----
  // 입력: 오래된 봉 → 최신 봉 순. 봉은 {t,o,h,l,c,v}(t = 초 또는 밀리초) 배열이거나, 열 묶음 {t:[],o:[],h:[],l:[],c:[],v:[]}.
  // 같은 간격의 봉(5m·15m·1H·4H)이어야 하고, 마감된 봉만 넣을 것(진행 중 봉 금지). 200선 계산에 최소 200봉, 변동성에 30일치가 있으면 안정적.
  function toCols(x) {
    var d = { t: [], o: [], h: [], l: [], c: [], v: [] }, i, r;
    if (x && x.c && !Array.isArray(x[0])) { for (i = 0; i < x.c.length; i++) { d.t.push(x.t[i]); d.o.push(x.o[i]); d.h.push(x.h[i]); d.l.push(x.l[i]); d.c.push(x.c[i]); d.v.push(x.v ? x.v[i] : 0); } }
    else for (i = 0; i < x.length; i++) { r = x[i]; if (Array.isArray(r)) { d.t.push(+r[0]); d.o.push(+r[1]); d.h.push(+r[2]); d.l.push(+r[3]); d.c.push(+r[4]); d.v.push(+(r[5] || 0)); } else { d.t.push(+r.t); d.o.push(+r.o); d.h.push(+r.h); d.l.push(+r.l); d.c.push(+r.c); d.v.push(+(r.v || 0)); } }
    if (d.t.length && d.t[d.t.length - 1] > 1e11) d.t = d.t.map(function (t) { return Math.floor(t / 1000); });   // 밀리초 → 초
    return d;
  }
  function analyze(candles, opts) {
    opts = opts || {};
    var d = toCols(candles), N = d.c.length;
    if (N < 60) throw new Error('봉이 너무 적어요(' + N + '개). 최소 200개, 가능하면 30일치 이상.');
    for (var k = 1; k < N; k++) if (!(d.t[k] > d.t[k - 1])) throw new Error('봉 시각이 오름차순이 아니에요(' + k + '번째).');
    var cfg = opts.config || __mix.defaults(), res = __mix.analyse(d, cfg), i = N - 1, names = __mix.KEYS, L = __mix.LABELS;
    function at(j) {
      var ratios = {}, m = __mix.mixAt(res, j);
      names.forEach(function (key) { ratios[key] = res.W[key][j]; });
      var lab = res.labels[j];
      return { index: j, t: d.t[j], label: lab, name: L[lab].name, color: L[lab].color, guide: L[lab].guide, ratios: ratios, mixed: m ? { key: m.key, name: m.name } : null };
    }
    var out = at(i);
    out.bars = N; out.warmupOk = N >= 200;
    out.history = function (n) { var o = [], s = Math.max(0, N - (n || N)); for (var j = s; j < N; j++) o.push(at(j)); return o; };
    out.labels = res.labels.slice();
    out.at = at; out.raw = res; out.explain = function () { return __mix.explain(res); };
    return out;
  }
  var api = { analyze: analyze, defaults: function () { return __mix.defaults(); }, LABELS: __core.LABELS, KEYS: __mix.KEYS, engine: __mix, core: __core, version: '1.0' };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else G.JunoRegime = api;

})(typeof window !== "undefined" ? window : globalThis);
