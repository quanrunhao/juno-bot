// v2.0 후보 2: 200 EMA + 볼린저 이탈 후 복귀 눌림목 (후보 1의 반대 가설, v1.0과 독립). BTC·ETH 1시간봉, 롱·숏, 1회 진입.
// 롱: 종가>EMA200 · 직전 종가<하단 · 현재 종가>=하단 / 숏: 종가<EMA200 · 직전 종가>상단 · 현재 종가<=상단. 판별은 마감 봉, 체결은 다음 봉 시가.
// 청산: 손절 = 진입가 ∓ ATR14×2(봉 안에서 닿으면 즉시), 익절 = 종가가 BB 중심선 도달 → 다음 봉 시가. 비용·증거금은 후보 1과 같음. 사용: node tools/v2_bb_pullback.js
var bt = require('./backtest.js'), pb = require('./pullback_stats.js'), B = require('../mix.js'), DV = require('./derivs.js'), R2 = require('./backtest2.js').R2, V = require('./v2_bb_squeeze.js');
var P = { ema: 200, bb: 20, k: 2.0, atr: 14, stopAtr: 2.0, base: 25, fee: R2.fee }, OPP = { 1: ['down', 'downOne'], '-1': ['up', 'upOne'] };
function run(d, inst, O) {
  O = O || {}; var N = d.c.length, lev = R2.lev[inst] || 2, mid = V.sma(d.c, P.bb), sd = V.std(d.c, mid, P.bb), up = [], lo = [], e200 = V.ema(d.c, P.ema), atr = B.atr(d, P.atr), i;
  for (i = 0; i < N; i++) { up.push(mid[i] == null ? null : mid[i] + P.k * sd[i]); lo.push(mid[i] == null ? null : mid[i] - P.k * sd[i]); }
  var lab = O.regimeExit ? B.analyse(d, B.defaults()).labels : null, FL = DV.fundingList(inst), T = [], pos = null, pend = null;
  function close(k, px, why, tEx) {
    var not = P.base * lev, fund = 0, q; for (q = 0; q < FL.length; q++) if (FL[q][0] > d.t[pos.i0] && FL[q][0] <= tEx) fund += FL[q][1];
    var g = pos.side * (px / pos.e - 1) * not - not * P.fee - fund * pos.side * not;
    T.push({ side: pos.side, i0: pos.i0, i1: k, t0: d.t[pos.i0], t1: d.t[k], e: pos.e, x: px, g: g, m: P.base, why: why, lab: pos.lab, fee: P.fee }); pos = null; pend = null;
  }
  for (i = P.ema + 5; i < N - 1; i++) {
    if (pos) {
      if (pend) close(i, d.o[i], pend, d.t[i]);   // 지난 봉 마감에서 정해진 청산 → 이 봉 시가
      else {
        var hit = pos.side > 0 ? d.l[i] <= pos.stop : d.h[i] >= pos.stop;
        if (hit) { var gap = pos.side > 0 ? d.o[i] <= pos.stop : d.o[i] >= pos.stop; close(i, gap ? d.o[i] : pos.stop, '손절', d.t[i] + 1); }
        else if (pos.side > 0 ? d.c[i] >= mid[i] : d.c[i] <= mid[i]) pend = '익절';
        else if (lab && OPP[pos.side].indexOf(lab[i]) >= 0) pend = '장세반대';
      }
    }
    if (pos) continue;
    if (lo[i] == null || lo[i - 1] == null || e200[i] == null || atr[i] == null) continue;
    var side = (d.c[i] > e200[i] && d.c[i - 1] < lo[i - 1] && d.c[i] >= lo[i]) ? 1 : (d.c[i] < e200[i] && d.c[i - 1] > up[i - 1] && d.c[i] <= up[i]) ? -1 : 0;
    if (!side) continue;
    var e = d.o[i + 1]; pos = { side: side, i0: i + 1, e: e, stop: e - side * P.stopAtr * atr[i], lab: lab ? lab[i] : null };
  }
  return T;
}
module.exports = { run: run, P: P };
if (require.main === module) V.report('v2 후보 2', run);
