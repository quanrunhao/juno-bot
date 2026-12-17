// v2.0 후보 3: 4시간봉 돈치안 채널 돌파 추세 추종 (v1.0과 독립). BTC·ETH, 롱·숏, 1회 진입(추가 매수 없음).
// 진입: 마감 봉 종가 > 직전 20봉 최고가(현재 봉 제외) → 롱, < 직전 20봉 최저가 → 숏. 청산: 손절 ATR14×2(봉 안에서 닿으면 즉시), 추세 청산 = 종가가 직전 10봉 저가/고가를 반대로 넘으면 다음 봉 시가. 고정 익절 없음.
// 판별은 마감 봉, 체결은 다음 봉 시가. 증거금 $25×레버리지(BTC 3·ETH 2), 수수료 R2.fee(0.07%), 펀딩 반영. 사용: node tools/v2_donchian_4h.js
var bt = require('./backtest.js'), pb = require('./pullback_stats.js'), B = require('../mix.js'), DV = require('./derivs.js'), R2 = require('./backtest2.js').R2, V = require('./v2_bb_squeeze.js');
var OPP = { 1: ['down', 'downOne'], '-1': ['up', 'upOne'] }, P = { entry: 20, exit: 10, atr: 14, stopAtr: 2.0, base: 25, fee: R2.fee, bar: 240 };
function run(d, inst, O) {
  O = O || {}; var lab = O.regimeExit ? B.analyse(d, B.defaults()).labels : null;   // regimeExit: v1.0 의 장세반대 청산(롱=하락·하락 원웨이, 숏=상승·상승 원웨이 라벨이면 다음 봉 시가 청산)
  var N = d.c.length, lev = R2.lev[inst] || 2, atr = B.atr(d, P.atr), FL = DV.fundingList(inst), T = [], pos = null, pend = null, i, j;
  function close(k, px, why, tEx) {
    var not = P.base * lev, fund = 0, q; for (q = 0; q < FL.length; q++) if (FL[q][0] > d.t[pos.i0] && FL[q][0] <= tEx) fund += FL[q][1];
    var gu = pos.side * (px / pos.e - 1) * not, fu = not * P.fee, fd = fund * pos.side * not;   // 비용 전 손익·수수료·펀딩($)
    T.push({ side: pos.side, i0: pos.i0, i1: k, t0: d.t[pos.i0], t1: d.t[k], e: pos.e, x: px, g: gu - fu - fd, grossUsd: gu, feeUsd: fu, fundUsd: fd, m: P.base, why: why, fee: P.fee }); pos = null; pend = null;
  }
  for (i = P.entry + P.atr; i < N - 1; i++) {
    var hi20 = -Infinity, lo20 = Infinity, hi10 = -Infinity, lo10 = Infinity;
    for (j = i - P.entry; j < i; j++) { if (d.h[j] > hi20) hi20 = d.h[j]; if (d.l[j] < lo20) lo20 = d.l[j]; }
    for (j = i - P.exit; j < i; j++) { if (d.h[j] > hi10) hi10 = d.h[j]; if (d.l[j] < lo10) lo10 = d.l[j]; }
    if (pos) {
      if (pend) close(i, d.o[i], pend, d.t[i]);   // 지난 봉 마감에서 정해진 청산 → 이 봉 시가
      else {
        var hit = pos.side > 0 ? d.l[i] <= pos.stop : d.h[i] >= pos.stop;
        if (hit) { var gap = pos.side > 0 ? d.o[i] <= pos.stop : d.o[i] >= pos.stop; close(i, gap ? d.o[i] : pos.stop, '손절', d.t[i] + 1); }
        else if (pos.side > 0 ? d.c[i] < lo10 : d.c[i] > hi10) pend = '추세';
        else if (lab && OPP[pos.side].indexOf(lab[i]) >= 0) pend = '장세반대';
      }
    }
    if (pos || atr[i] == null) continue;
    var side = d.c[i] > hi20 ? 1 : d.c[i] < lo20 ? -1 : 0;
    if (!side) continue;
    var e = d.o[i + 1]; pos = { side: side, i0: i + 1, e: e, stop: e - side * P.stopAtr * atr[i] };
  }
  return T;
}
module.exports = { run: run, P: P };
if (require.main === module) V.report('v2 후보 3 (4시간봉)', run, P.bar, [['A. 장세반대 청산 끔(명세 그대로)', {}], ['B. 장세반대 청산 켬', { regimeExit: true }]]);
