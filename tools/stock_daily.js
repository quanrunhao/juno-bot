// 실제 주식 일봉(수십 년)으로 평균회귀 규칙 점검: RSI(2) 과매도 매수(200일선 위), 과매수 공매도(200일선 아래) 등.
var sl = require('./stock_load.js'), B = require('../mix.js');
var FEE = 0.0007;
function sma(c, n) { var o = [], s = 0; for (var i = 0; i < c.length; i++) { s += c[i]; if (i >= n) s -= c[i - n]; o.push(i >= n - 1 ? s / n : null); } return o; }
// R: {lo: RSI(2) 매수 기준, hi: 매도 기준(0=끔), exitMa: 청산 이평(5), maxD: 최대 보유일, stopPct: 손절(0=없음), trendOnly: 200일선 필터}
function run(d, R) {
  var c = d.c, n = c.length, r2 = B.rsi(c, R.p || 2), m200 = sma(c, 200), mx = sma(c, R.exitMa || 5), pos = null, tr = [], i;
  for (i = 200; i < n - 1; i++) {
    if (pos) {
      var px = null, why = null, hold = i - pos.i0;
      if (R.stopPct && (pos.side > 0 ? d.l[i] <= pos.e * (1 - R.stopPct) : d.h[i] >= pos.e * (1 + R.stopPct))) { px = pos.e * (1 - pos.side * R.stopPct); why = '손절'; }
      else if (pos.side > 0 ? c[i] > mx[i] : c[i] < mx[i]) { px = c[i]; why = '목표'; }
      else if (hold >= R.maxD) { px = c[i]; why = '시간'; }
      if (px !== null) { tr.push({ g: pos.side * (px / pos.e - 1) - FEE, y: new Date(d.t[pos.i0] * 1000).getUTCFullYear(), side: pos.side, hold: hold, why: why }); pos = null; }
      continue;
    }
    if (r2[i] == null) continue;
    if (R.lo && r2[i] < R.lo && (!R.trendOnly || c[i] > m200[i])) pos = { side: 1, e: d.o[i + 1], i0: i + 1 };
    else if (R.hi && r2[i] > R.hi && (!R.trendOnly || c[i] < m200[i])) pos = { side: -1, e: d.o[i + 1], i0: i + 1 };
  }
  return tr;
}
function summ(tr) { var n = tr.length, w = tr.filter(function (t) { return t.g > 0; }).length, s = 0, gw = 0, gl = 0, worst = 0; tr.forEach(function (t) { s += t.g; if (t.g > 0) gw += t.g; else gl -= t.g; worst = Math.min(worst, t.g); }); return { n: n, win: n ? w / n : 0, avg: n ? s / n : 0, sum: s, pf: gl ? gw / gl : 0, worst: worst, hold: n ? tr.reduce(function (a, t) { return a + t.hold; }, 0) / n : 0 }; }
module.exports = { run: run, summ: summ };
if (require.main === module) {
  var V = { 'RSI2<10 롱(200일선 위)': { lo: 10, trendOnly: true, maxD: 10 }, 'RSI2<5 롱(200일선 위)': { lo: 5, trendOnly: true, maxD: 10 }, 'RSI2<10 롱(필터 없음)': { lo: 10, maxD: 10 }, 'RSI2>90 숏(200일선 아래)': { hi: 90, trendOnly: true, maxD: 10 }, 'RSI2>90 숏(필터 없음)': { hi: 90, maxD: 10 }, 'RSI2>95 숏(필터 없음)': { hi: 95, maxD: 10 }, 'RSI2<10 롱 + 손절 5%': { lo: 10, trendOnly: true, maxD: 10, stopPct: 0.05 } };
  ['QQQ', 'SOXX', 'NDX', 'SOX'].forEach(function (s) {
    var d = sl.load(s, '1D'); console.log('[' + s + ' 일봉 ' + d.c.length + '개 ' + new Date(d.t[0] * 1000).getUTCFullYear() + '~]');
    Object.keys(V).forEach(function (k) {
      var tr = run(d, V[k]), a = summ(tr), h1 = summ(tr.filter(function (t) { return t.y < 2012; })), h2 = summ(tr.filter(function (t) { return t.y >= 2012 && t.y < 2020; })), h3 = summ(tr.filter(function (t) { return t.y >= 2020; }));
      console.log(k.padEnd(22), a.n + '번 승률 ' + Math.round(a.win * 100) + '% 평균 ' + (a.avg * 100).toFixed(2) + '% PF ' + a.pf.toFixed(2) + ' 최악 ' + (a.worst * 100).toFixed(1) + '% 보유 ' + a.hold.toFixed(1) + '일', '| 구간별 평균%(~2011/2012~19/2020~):', [h1, h2, h3].map(function (x) { return x.n ? (x.avg * 100).toFixed(2) + '(' + x.n + ')' : '-'; }).join(' / '));
    });
  });
}
