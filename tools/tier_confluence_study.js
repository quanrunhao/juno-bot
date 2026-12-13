// 후보 B 예비 확인(분석 전용, v1.0 규칙을 바꾸지 않음): v1.0 1H 숏 거래에서 ① 닿은 선에 다른 선이 겹쳐 있었나 ② 손절 거리(변동폭 배수)별로 성과가 달랐나.
var B = require('../mix.js'), bt = require('./backtest.js'), run = require('./backtest2.js'), pb = require('./pullback_stats.js'), V1 = require('./rule_v1.js');
var A = [];
['BTC-USDT-SWAP', 'ETH-USDT-SWAP'].forEach(function (s) {
  var d = pb.resample(bt.load(s, '15m'), 60), r = run.run2(d, s, V1.rule()), res = B.analyse(d, B.defaults()), vw = B.vwma(d.c, d.v, 100), M = {};
  res.mas.forEach(function (m) { M[m.name] = m.arr; }); M['VWMA100'] = vw;
  r.trades.forEach(function (t) {
    var j = t.i0 - 1, v = res.base.vol[j] / 100, L = M[t.lv][j]; if (!L || !(v > 0)) return;
    var n = 0, names = []; ['20선', '50선', 'VWMA100', '200선'].forEach(function (nm) { if (nm !== t.lv && M[nm][j] && Math.abs(M[nm][j] - L) / L <= 0.3 * v) { n++; names.push(nm); } });
    A.push({ t0: t.t0, y: t.g / t.m, g: t.g, n: n, sd: Math.abs(t.e0 - t.s0) / t.e0 / v, sdp: Math.abs(t.e0 - t.s0) / t.e0 * 100 });
  });
});
A.sort(function (a, b) { return a.t0 - b.t0; });
var half = Math.floor(A.length / 2);
function line(name, f) { var o = A.filter(f), w = o.filter(function (x) { return x.g > 0; }).length; return name.padEnd(26) + String(o.length).padStart(4) + '회 승률 ' + (o.length ? Math.round(w / o.length * 100) : 0) + '% 증거금대비 ' + (o.length ? (o.reduce(function (s, x) { return s + x.y; }, 0) / o.length * 100).toFixed(1) : '-') + '% 합계 $' + o.reduce(function (s, x) { return s + x.g; }, 0).toFixed(0); }
console.log('v1.0 1H 숏 거래', A.length, '회 (BTC+ETH 2년)');
[['전체', function () { return true; }], ['앞 절반', function (x, i) { return A.indexOf(x) < half; }], ['뒤 절반', function (x) { return A.indexOf(x) >= half; }]].forEach(function (p) {
  console.log('\n[' + p[0] + '] 닿은 선에 겹친 다른 선 수 (0.3×변동폭 안)');
  [0, 1, 2].forEach(function (k) { console.log(line('  겹침 ' + k + (k === 2 ? '개 이상' : '개'), function (x) { return p[1](x) && (k === 2 ? x.n >= 2 : x.n === k); })); });
});
var sd = A.map(function (x) { return x.sd; }).sort(function (a, b) { return a - b; }), q1 = sd[Math.floor(sd.length / 3)], q2 = sd[Math.floor(sd.length * 2 / 3)];
console.log('\n손절 거리(변동폭 배수) 3분위 경계', q1.toFixed(2), q2.toFixed(2), '/ 가격 %: 중앙값', A.map(function (x) { return x.sdp; }).sort(function (a, b) { return a - b; })[Math.floor(A.length / 2)].toFixed(2) + '%');
[['전체', function () { return true; }], ['앞 절반', function (x) { return A.indexOf(x) < half; }], ['뒤 절반', function (x) { return A.indexOf(x) >= half; }]].forEach(function (p) {
  console.log('[' + p[0] + ']'); console.log(line('  좁음', function (x) { return p[1](x) && x.sd < q1; })); console.log(line('  중간', function (x) { return p[1](x) && x.sd >= q1 && x.sd < q2; })); console.log(line('  넓음', function (x) { return p[1](x) && x.sd >= q2; }));
});
