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
  function alligator(d, P) {
    P = Object.assign({ jl: 13, jo: 8, tl: 8, to: 5, ll: 5, lo: 3 }, P || {});
    var m = d.h.map(function (h, i) { return (h + d.l[i]) / 2; });
    return { jaw: shift(rma(m, P.jl), P.jo), teeth: shift(rma(m, P.tl), P.to), lips: shift(rma(m, P.ll), P.lo) };
  }
  /* 장세 판별. 봉마다 { s: 'down'|'up'|'none' , ev: 'start'|'end'|null } 를 돌려준다.
     시작: 최근 n봉 중 m봉 이상이 세 선 전부의 아래(위)에서 마감하고, 지금 봉도 그렇다.
     order=true 면 선 순서도 정렬돼야 시작(하락: 입술<이빨<턱, 상승: 반대) — 선이 엉킨 구간의 헛시작을 줄인다.
     해제: 턱(Jaw)을 반대로 뚫으면 끝. brk: 'close'(종가 마감) | 'touch'(꼬리만 닿아도), hold: 연속 몇 봉 */
  function regime(d, A, P) {
    P = Object.assign({ n: 12, m: 10, brk: 'close', hold: 1, order: true }, P || {});
    var N = d.c.length, out = [], st = 'none', run = 0, i, k;
    for (i = 0; i < N; i++) {
      var o = { s: st, ev: null }, jw = A.jaw[i];
      if (jw == null || A.teeth[i] == null || A.lips[i] == null) { out.push(o); continue; }
      if (st === 'none') {
        if (i >= P.n) {
          var dn = 0, up = 0;
          for (k = i - P.n + 1; k <= i; k++) {
            if (A.jaw[k] == null) continue;
            var hi = Math.max(A.jaw[k], A.teeth[k], A.lips[k]), lo = Math.min(A.jaw[k], A.teeth[k], A.lips[k]);
            if (d.c[k] < lo) dn++; if (d.c[k] > hi) up++;
          }
          var hi0 = Math.max(jw, A.teeth[i], A.lips[i]), lo0 = Math.min(jw, A.teeth[i], A.lips[i]);
          var ordDn = !P.order || (A.lips[i] < A.teeth[i] && A.teeth[i] < jw), ordUp = !P.order || (A.lips[i] > A.teeth[i] && A.teeth[i] > jw);
          if (dn >= P.m && d.c[i] < lo0 && ordDn) { st = 'down'; o.ev = 'start'; run = 0; }
          else if (up >= P.m && d.c[i] > hi0 && ordUp) { st = 'up'; o.ev = 'start'; run = 0; }
        }
      } else {
        var x = st === 'down' ? (P.brk === 'touch' ? d.h[i] : d.c[i]) > jw : (P.brk === 'touch' ? d.l[i] : d.c[i]) < jw;
        run = x ? run + 1 : 0;
        if (run >= P.hold) { st = 'none'; o.ev = 'end'; run = 0; }
      }
      o.s = st; out.push(o);
    }
    return out;
  }
  var api = { rma: rma, sma: sma, alligator: alligator, regime: regime };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JunoBot = api;
})(typeof window !== 'undefined' ? window : globalThis);
