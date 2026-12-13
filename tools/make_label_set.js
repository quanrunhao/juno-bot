// 후보 B 표시용 자리 40개 뽑기: 기계 기준(선 2개 이상이 0.5% 안)으로 걸린 자리 중 시간에 고루 퍼지게 롱 20·숏 20.
// 사용자는 날짜·결과를 안 보고(blind) label.html 에서 "할 자리/안 할 자리"를 표시. 정답(날짜·종목)은 candidates/setups_truth.json 에 따로 저장.
var fs = require('fs'), bt = require('./backtest.js'), pb = require('./pullback_stats.js'), T = require('./tier_backtest.js');
var NEACH = +(process.env.N || 20), SHOW = 130, SEED = 20261213, rnd = (function (s) { return function () { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; })(SEED);
function sma(a, n) { var o = new Array(a.length).fill(null), s = 0; for (var i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
function vwma(c, v, n) { var o = new Array(c.length).fill(null), sp = 0, sv = 0; for (var i = 0; i < c.length; i++) { sp += c[i] * v[i]; sv += v[i]; if (i >= n) { sp -= c[i - n] * v[i - n]; sv -= v[i - n]; } if (i >= n - 1 && sv > 0) o[i] = sp / sv; } return o; }
var all = [], D = {};
['BTC-USDT-SWAP', 'ETH-USDT-SWAP'].forEach(function (s) {
  var d = D[s] = pb.resample(bt.load(s, '15m'), 30), last = { '-1': -1e9, '1': -1e9 };
  T.run(d, s, { dir: 'free', onSignal: function (e) { if (e.i - last[e.side] < 24) return; last[e.side] = e.i; e.inst = s; e.t = d.t[e.i]; all.push(e); } });   // 같은 방향 12시간 안 중복은 뺌
});
console.log('후보 자리', all.length, '(숏 ' + all.filter(function (e) { return e.side < 0; }).length + ' / 롱 ' + all.filter(function (e) { return e.side > 0; }).length + ')');
var pick = [];
[-1, 1].forEach(function (sd) {   // 시간순으로 NEACH개 구간으로 나눠 구간마다 하나씩 무작위
  var A = all.filter(function (e) { return e.side === sd; }).sort(function (a, b) { return a.t - b.t; }), n = A.length, k;
  for (k = 0; k < NEACH; k++) { var lo = Math.floor(k * n / NEACH), hi = Math.floor((k + 1) * n / NEACH); if (hi > lo) pick.push(A[lo + Math.floor(rnd() * (hi - lo))]); }
});
for (var q = pick.length - 1; q > 0; q--) { var r = Math.floor(rnd() * (q + 1)), tmp = pick[q]; pick[q] = pick[r]; pick[r] = tmp; }   // 순서 섞기(롱·숏·시기가 티 안 나게)
function r1(x) { return x == null ? null : Math.round(x * 10) / 10; }
var out = { n: pick.length, items: [] }, truth = [];
pick.forEach(function (e, idx) {
  var d = D[e.inst], L = { s20: sma(d.c, 20), s50: sma(d.c, 50), s200: sma(d.c, 200), vw: vwma(d.c, d.v, 100) }, a = e.i - SHOW + 1, it = { id: idx + 1, sym: e.inst.slice(0, 3), side: e.side, zlo: r1(e.zlo), zhi: r1(e.zhi), bars: [], s20: [], s50: [], s200: [], vw: [] }, j;
  for (j = a; j <= e.i; j++) { it.bars.push([r1(d.o[j]), r1(d.h[j]), r1(d.l[j]), r1(d.c[j]), Math.round(d.v[j])]); it.s20.push(r1(L.s20[j])); it.s50.push(r1(L.s50[j])); it.s200.push(r1(L.s200[j])); it.vw.push(r1(L.vw[j])); }
  out.items.push(it); truth.push({ id: idx + 1, inst: e.inst, t: e.t, i: e.i, side: e.side, zlo: e.zlo, zhi: e.zhi, sc: e.sc, tiers: e.tiers, lab: e.lab, v: e.v });
});
fs.writeFileSync(__dirname + '/../setups_data.js', 'window.JUNO_SETUPS = ' + JSON.stringify(out) + ';\n');
fs.writeFileSync(__dirname + '/../candidates/setups_truth.json', JSON.stringify(truth));
console.log('표시용', out.items.length, '개 저장 (롱 ' + truth.filter(function (x) { return x.side > 0; }).length + ' / 숏 ' + truth.filter(function (x) { return x.side < 0; }).length + ')', fs.statSync(__dirname + '/../setups_data.js').size + ' bytes');
