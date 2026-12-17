// v2.0 후보 6: 거래량 급증 + OI 급감 = 강제 청산 감지 후 역추세 (v1.0과 독립). BTC·ETH 1시간봉, 롱·숏, 1회 진입.
// 조건: 거래량 ≥ VolMA20×2.5 AND (OI 1봉 변화 ≤ −1.5% OR 3봉 변화 ≤ −3.0%). 마감 봉이 음봉이면 롱, 양봉이면 숏. 체결은 다음 봉 시가.
// 청산: 손절 ATR14×1.5·익절 ATR14×2.5(같은 봉에서 둘 다 닿으면 손절 우선), 24봉 경과 시 다음 봉 시가. 비용·OI 시점 규칙은 후보 4와 같음(OI = 봉 안 +45분 표본, 이상 표본 제거).
// 거래가 2년 30건 미만이면 손익을 보지 않고 OI 기준을 완화했을 때의 거래 수만 알려 주고 멈춘다. 사용: node tools/v2_liquidation_fade.js
var bt = require('./backtest.js'), pb = require('./pullback_stats.js'), B = require('../mix.js'), DV = require('./derivs.js'), R2 = require('./backtest2.js').R2, V = require('./v2_bb_squeeze.js'), F4 = require('./v2_oi_funding_fade.js');
var P = { volN: 20, volX: 2.5, oi1: -1.5, oi3: -3.0, atr: 14, stopAtr: 1.5, tpAtr: 2.5, maxBars: 24, slip: 0.0005, base: 25, fee: R2.fee };
function run(d, inst, O) {
  O = O || {}; var N = d.c.length, lev = R2.lev[inst] || 2, atr = B.atr(d, P.atr), vm = V.sma(d.v, P.volN), oi = F4.cleanOiSeries(F4.oiSeries(inst, d)).oi, FL = DV.fundingList(inst), T = [], pos = null, pend = null, i, q;
  var o1 = O.oi1 != null ? O.oi1 : P.oi1, o3 = O.oi3 != null ? O.oi3 : P.oi3;
  function close(k, px, why, tEx) {
    var not = P.base * lev, fund = 0, ex = px * (1 - pos.side * P.slip), en = pos.e * (1 + pos.side * P.slip);
    for (q = 0; q < FL.length; q++) if (FL[q][0] > d.t[pos.i0] && FL[q][0] <= tEx) fund += FL[q][1];
    var gu = pos.side * (px / pos.e - 1) * not, fu = not * P.fee, fd = fund * pos.side * not, gn = pos.side * (ex / en - 1) * not;
    T.push({ side: pos.side, i0: pos.i0, i1: k, t0: d.t[pos.i0], t1: d.t[k], e: pos.e, x: px, g: gn - fu - fd, grossUsd: gu, feeUsd: fu, slipUsd: gu - gn, fundUsd: fd, m: P.base, why: why, fee: P.fee }); pos = null; pend = null;
  }
  for (i = P.volN + 5; i < N - 1; i++) {
    if (pos) {
      if (pend) close(i, d.o[i], pend, d.t[i]);   // 지난 봉 마감에서 정해진 청산 → 이 봉 시가
      else {
        var sh = pos.side > 0 ? d.l[i] <= pos.stop : d.h[i] >= pos.stop, tp = pos.side > 0 ? d.h[i] >= pos.tp : d.l[i] <= pos.tp;
        if (sh) { var gap = pos.side > 0 ? d.o[i] <= pos.stop : d.o[i] >= pos.stop; close(i, gap ? d.o[i] : pos.stop, '손절', d.t[i] + 1); }   // 손절·익절이 같은 봉이면 손절 우선
        else if (tp) { var gp = pos.side > 0 ? d.o[i] >= pos.tp : d.o[i] <= pos.tp; close(i, gp ? d.o[i] : pos.tp, '익절', d.t[i] + 1); }
        else if (i - pos.i0 + 1 >= P.maxBars) pend = '시간';
      }
    }
    if (pos || atr[i] == null || vm[i] == null || oi[i] == null || oi[i - 1] == null || oi[i - 3] == null) continue;
    if (!(d.v[i] >= P.volX * vm[i])) continue;
    var c1 = (oi[i] / oi[i - 1] - 1) * 100, c3 = (oi[i] / oi[i - 3] - 1) * 100;
    if (!(c1 <= o1 || c3 <= o3)) continue;
    var side = d.c[i] < d.o[i] ? 1 : d.c[i] > d.o[i] ? -1 : 0; if (!side) continue;
    var e = d.o[i + 1]; pos = { side: side, i0: i + 1, e: e, stop: e - side * P.stopAtr * atr[i], tp: e + side * P.tpAtr * atr[i] };
  }
  return T;
}
module.exports = { run: run, P: P };
if (require.main === module) {
  var SYMS = ['BTC-USDT-SWAP', 'ETH-USDT-SWAP'], D = {}; SYMS.forEach(function (s) { D[s] = pb.resample(bt.load(s, '15m'), 60); });
  function count(O) { var L = 0, S = 0; SYMS.forEach(function (s) { run(D[s], s, O).forEach(function (t) { t.side > 0 ? L++ : S++; }); }); return [L, S]; }
  var c = count({}), n = c[0] + c[1];
  console.log('명세 그대로: 2년 거래 ' + n + '건 (롱 ' + c[0] + ' / 숏 ' + c[1] + ')');
  if (n < 30) {
    console.log('→ 30건 미만이라 손익은 보지 않고 여기서 멈춘다. OI 기준만 완화했을 때의 거래 수(거래량 ≥ 2.5배·나머지 조건은 그대로):');
    [[-1.0, -2.0], [-0.5, -1.0], [-0.3, -0.6], [0, 0]].forEach(function (r) { var k = count({ oi1: r[0], oi3: r[1] }); console.log('  1봉 ≤ ' + r[0] + '% 또는 3봉 ≤ ' + r[1] + '% → ' + (k[0] + k[1]) + '건 (롱 ' + k[0] + ' / 숏 ' + k[1] + ')'); });
  } else V.report('v2 후보 6 (강제 청산 역추세)', run, 60, [['명세 그대로', {}]]);
}
