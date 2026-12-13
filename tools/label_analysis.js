// 사용자가 표시한 자리(candidates/labels_1.txt)와 기계 특징·이후 결과를 붙여 본다. 표본이 작아 가설 생성용.
var fs = require('fs'), B = require('../mix.js'), bt = require('./backtest.js'), pb = require('./pullback_stats.js'), T = require('./tier_backtest.js');
var truth = JSON.parse(fs.readFileSync(__dirname + '/../candidates/setups_truth.json', 'utf8')), lab = {};
fs.readFileSync(__dirname + '/../candidates/labels_1.txt', 'utf8').split('\n').forEach(function (l) { var m = /^#(\d+)\s*([OXRM-])?\s*(.*)$/.exec(l.trim()); if (m) lab[+m[1]] = { a: m[2] || '-', m: m[3] }; });
var D = {}, SM = {}; function sma(a, n) { var o = new Array(a.length).fill(null), s = 0; for (var i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
['BTC-USDT-SWAP', 'ETH-USDT-SWAP'].forEach(function (s) { D[s] = pb.resample(bt.load(s, '15m'), 30); SM[s] = { s20: sma(D[s].c, 20), s200: sma(D[s].c, 200) }; });
var rows = truth.map(function (e) {
  var d = D[e.inst], i = e.i, S = SM[e.inst], c = d.c[i], only = {}; only[i] = 1;
  var tr = T.run(d, e.inst, { dir: 'free', only: only, minRR: 0 })[0], tr2 = T.run(d, e.inst, { dir: 'free', only: only, minRR: 0, tgt: 'next' })[0], j, wrong = 0, up = 0, vsum = 0;
  for (j = i - 11; j <= i; j++) if (e.side < 0 ? d.c[j] > S.s20[j] : d.c[j] < S.s20[j]) wrong++;
  for (j = i - 48; j < i; j++) vsum += d.v[j]; var path = 0; for (j = i - 47; j <= i; j++) path += Math.abs(d.c[j] - d.c[j - 1]);
  var rng = d.h[i] - d.l[i], wick = e.side < 0 ? (d.h[i] - Math.max(d.o[i], c)) / rng : (Math.min(d.o[i], c) - d.l[i]) / rng;
  return { id: e.id, a: lab[e.id].a, side: e.side, tiers: e.tiers, lab: e.lab, inc200: e.tiers.indexOf('1') >= 0, d200: Math.abs(c - S.s200[i]) / c / e.v, wrong20: wrong, er: Math.abs(c - d.c[i - 48]) / path, vr: d.v[i] / (vsum / 48), wick: wick,
    g: tr ? tr.g : null, why: tr ? tr.why : '-', g2: tr2 ? tr2.g : null, t: e.t };
});
console.log('id 표시 방향 티어   장세        200포함 200거리(v) 20선반대(12봉중) 효율비 거래량비 꼬리 | 결과$(기본목표) 결과$(가까운선)');
rows.forEach(function (r) { console.log(String(r.id).padStart(2), r.a, r.side < 0 ? '숏' : '롱', r.tiers.padEnd(5), r.lab.padEnd(10), r.inc200 ? '예' : '아니오', r.d200.toFixed(2).padStart(6), String(r.wrong20).padStart(6), r.er.toFixed(2).padStart(7), r.vr.toFixed(1).padStart(6), r.wick.toFixed(2).padStart(6), '|', r.g == null ? '  (신호없음)' : (r.g.toFixed(1) + ' ' + r.why).padStart(12), r.g2 == null ? '' : r.g2.toFixed(1)); });
function grp(name, f) { var o = rows.filter(f), g = o.filter(function (r) { return r.g != null; }); console.log(name.padEnd(14), String(o.length).padStart(3) + '개', '평균 결과$', g.length ? (g.reduce(function (s, r) { return s + r.g; }, 0) / g.length).toFixed(2) : '-', '승 ' + g.filter(function (r) { return r.g > 0; }).length + '/' + g.length, '| 200포함 ' + o.filter(function (r) { return r.inc200; }).length + ' 평균 200거리 ' + (o.reduce(function (s, r) { return s + r.d200; }, 0) / (o.length || 1)).toFixed(2) + ' 20선반대 ' + (o.reduce(function (s, r) { return s + r.wrong20; }, 0) / (o.length || 1)).toFixed(1) + ' 효율비 ' + (o.reduce(function (s, r) { return s + r.er; }, 0) / (o.length || 1)).toFixed(2) + ' 횡보장세 ' + o.filter(function (r) { return r.lab === 'range'; }).length + ' 숏 ' + o.filter(function (r) { return r.side < 0; }).length); }
console.log(''); grp('O(할 자리)', function (r) { return r.a === 'O'; }); grp('X(안 함)', function (r) { return r.a === 'X'; }); grp('M(애매)', function (r) { return r.a === 'M'; }); grp('미표시(-)', function (r) { return r.a === '-'; });
