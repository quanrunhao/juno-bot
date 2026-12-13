// 주식형(QQQ·SOXX) 전용: 평균회귀 실험. 20선에서 크게 벌어지면 반대로 진입, 20선(또는 절반)까지 되돌림을 노림.
var B = require('../mix.js'), bt = require('./backtest.js'), pb = require('./pullback_stats.js');
var LEV = { QQQUSDT: 2.5, SOXXUSDT: 3 }, FEE = 0.0007, M = 25;
function sma(c, n) { var o = [], s = 0, i; for (i = 0; i < c.length; i++) { s += c[i]; if (i >= n) s -= c[i - n]; o.push(i >= n - 1 ? s / n : null); } return o; }
// R: {k: 벌어짐(일 변동폭 배수), sm: 손절(일 변동폭 배수, 벌어진 쪽으로 더), tgt: 'ma'|'half', side: 0|1|-1, maxH, flat: 장세 횡보일 때만}
function run(d, inst, R) {
  var res = B.analyse(d, B.defaults()), N = d.c.length, bph = 3600 / (d.t[1] - d.t[0]), lev = LEV[inst], ma = sma(d.c, R.n || 20), pos = null, tr = [], rest = 0, i;
  for (i = Math.round(200 * bph) + 10; i < N - 1; i++) {
    var v = res.base.vol[i] / 100, lab = res.labels[i];
    if (pos) {
      var hitS = pos.side > 0 ? d.l[i] <= pos.stop : d.h[i] >= pos.stop, px = null, why = null;
      if (hitS) { px = pos.stop; why = '손절'; }
      else if (pos.side > 0 ? d.h[i] >= pos.tgt : d.l[i] <= pos.tgt) { px = pos.tgt; why = '목표'; }
      else if ((i - pos.i0) / bph >= R.maxH) { px = d.c[i]; why = '시간'; }
      if (px !== null) { var not = M * lev, g = pos.side * (px / pos.e - 1) * not - not * FEE; tr.push({ g: g, t0: d.t[pos.i0], why: why, side: pos.side }); pos = null; rest = i + (why === '손절' ? (R.restStop || 0) * bph : 0); }
      continue;
    }
    if (i < rest || ma[i] == null) continue;
    if (R.flat && lab !== 'range') continue;
    if (R.sess) { var hh = new Date(d.t[i] * 1000).getUTCHours(), dw = new Date(d.t[i] * 1000).getUTCDay(); if (dw === 0 || dw === 6 || hh < R.sess[0] || hh >= R.sess[1]) continue; }   // 미국 정규장(UTC 시간대, 주말 제외)에만 진입
    var dev = d.c[i] / ma[i] - 1, side = 0;
    if (dev <= -R.k * v && R.side >= 0) side = 1; else if (dev >= R.k * v && R.side <= 0) side = -1;
    if (!side) continue;
    var e = d.o[i + 1], tgt = R.tgt === 'half' ? e + (ma[i] - e) * 0.5 : ma[i], stop = e * (1 - side * R.sm * v);
    if (side * (tgt - e) <= 4 * FEE * e) continue;
    pos = { side: side, e: e, stop: stop, tgt: tgt, i0: i + 1 };
  }
  return tr;
}
module.exports = { run: run };
if (require.main === module) {
  var SPLIT = Date.parse('2026-09-13T00:00:00Z') / 1000;
  [60, 30].forEach(function (m) {
    ['QQQUSDT', 'SOXXUSDT'].forEach(function (s) {
      var d = pb.resample(bt.load(s, '15m'), m);
      [0.5, 0.75, 1, 1.5].forEach(function (k) { [0.5, 1].forEach(function (sm) { ['ma', 'half'].forEach(function (tg) {
        var tr = run(d, s, { k: k, sm: sm, tgt: tg, side: 0, maxH: 48 }), a = 0, z = 0, w = 0;
        tr.forEach(function (t) { if (t.t0 < SPLIT) a += t.g; else z += t.g; if (t.g > 0) w++; });
        console.log(m + '분', s.slice(0, 4), '벌어짐', k, '손절', sm, tg, '|', tr.length + '번', '승률', Math.round(w / Math.max(1, tr.length) * 100) + '%', '앞 ' + a.toFixed(0) + ' / 뒤 ' + z.toFixed(0));
      }); }); });
    });
  });
}
