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
