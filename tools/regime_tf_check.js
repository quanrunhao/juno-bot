// 장세 엔진이 봉 크기(5분→1시간)에 따라 같은 시장을 같게 읽는지 점검. 엔진 값은 5분봉으로 맞춘 것이라 1시간봉에서는 '봉 개수' 단위 값이 시간으로는 12배 길어진다.
// 사용: node tools/regime_tf_check.js [종목=BTC-USDT-SWAP]
var B = require('../mix.js'), bt = require('./backtest.js'), pb = require('./pullback_stats.js'), sym = process.argv[2] || 'BTC-USDT-SWAP';
var G3 = require('../regime_eval.js').G3, d5 = bt.load(sym, '5m'), d15 = bt.load(sym, '15m'), T0 = d5.t[0];
function cutFrom(d, t0) { var k = d.t.findIndex(function (x) { return x >= t0; }), o = {}; ['t', 'o', 'h', 'l', 'c', 'v'].forEach(function (c) { o[c] = d[c].slice(Math.max(0, k - 400)); }); return o; }   // 5분봉 기간(앞 400봉은 예열)에 맞춤
var SETS = { '5분': d5, '15분': cutFrom(d15, T0), '30분': pb.resample(cutFrom(d15, T0), 30), '60분': pb.resample(cutFrom(d15, T0), 60), '4시간': pb.resample(cutFrom(d15, T0), 240) }, L = {}, D = {}, cm = B.defaults().common;
Object.keys(SETS).forEach(function (k) {
  var d = SETS[k], lab = B.analyse(d, B.defaults()).labels, mins = (d.t[1] - d.t[0]) / 60, i0 = d.t.findIndex(function (x) { return x >= T0 + 86400 * 5; }), n = lab.length - i0, tr = 0, runs = [], s = i0, sh = {}, i;   // 5분봉 시작 5일은 예열로 제외
  for (i = i0; i < lab.length; i++) { sh[lab[i]] = (sh[lab[i]] || 0) + 1; if (i > i0 && lab[i] !== lab[i - 1]) { tr++; runs.push((i - s) * mins / 60); s = i; } }
  runs.sort(function (a, b) { return a - b; }); L[k] = lab; D[k] = d;
  console.log(k.padEnd(4) + ' 봉 ' + String(n).padStart(6) + ' · 장세 전환 하루 ' + (tr / (n * mins / 1440)).toFixed(1) + '번 · 한 장세 유지 중앙값 ' + runs[runs.length >> 1].toFixed(1) + '시간 · 점유율 ' + Object.keys(sh).map(function (x) { return x + ' ' + Math.round(sh[x] / n * 100) + '%'; }).join(' '));
});
console.log('\n봉 개수로 정한 값(common): smooth ' + cm.smooth + ' · smUp ' + cm.smUp + ' · smDn ' + cm.smDn + ' (비율을 부드럽게 하는 EMA 봉 수). 실제 시간 → ' + Object.keys(SETS).map(function (k) { var m = (SETS[k].t[1] - SETS[k].t[0]) / 60; return k + ' smUp ' + cm.smUp * m + '분·smDn ' + cm.smDn * m + '분'; }).join(' / '));
// 1시간봉 마감 시각마다, 같은 시각에 마감한 5분봉(그 시간의 마지막 5분봉)의 라벨과 비교
var i5 = {}; D['5분'].t.forEach(function (t, i) { i5[t] = i; });
function agree(k) {
  var d = D[k], step = (d.t[1] - d.t[0]), n = 0, same = 0, s3 = 0, dn = 0, dn3 = 0, i, j;
  for (i = 0; i < d.t.length; i++) { j = i5[d.t[i] + step - 300]; if (j == null || d.t[i] < T0 + 86400 * 5) continue; var a = L[k][i], b = L['5분'][j]; n++; if (a === b) same++; if (G3[a] === G3[b]) s3++; if (G3[a] === '하락' || G3[b] === '하락') { dn++; if (G3[a] === G3[b]) dn3++; } }
  return k + ' vs 5분: 7개 장세 일치 ' + Math.round(same / n * 100) + '% · 하락/횡보/상승 일치 ' + Math.round(s3 / n * 100) + '% · 둘 중 하나가 하락일 때 둘 다 하락 ' + Math.round(dn3 / dn * 100) + '% (표본 ' + n + ')';
}
['15분', '30분', '60분', '4시간'].forEach(function (k) { console.log(agree(k)); });
