// 1H 숏만 진입 거래마다 진입 직전 상태(특징)를 붙여 어떤 특징이 이기는/지는 거래를 가르는지 본다.
var B = require('../mix.js'), bt = require('./backtest.js'), run = require('./backtest2.js'), pb = require('./pullback_stats.js');
function rows(inst, bar) {
  var d = pb.resample(bt.load(inst, '15m'), bar), R = Object.assign({}, run.R2, { funding: true, onlySide: -1 }), r = run.run2(d, inst, R), res = B.analyse(d, B.defaults()), bph = 3600 / (d.t[1] - d.t[0]), out = [];
  var m200 = res.mas.filter(function (a) { return a.name === '200선'; })[0].arr;
  r.trades.forEach(function (t) {
    var j = t.i0 - 1; if (j < 120) return;
    var v = res.base.vol[j] / 100, lo = 1e12, loI = j, k, hi = 0, vs = 0, vp = 0;
    for (k = j - Math.round(24 * bph); k <= j; k++) if (d.l[k] < lo) { lo = d.l[k]; loI = k; }
    for (k = j - Math.round(6 * bph) + 1; k <= j; k++) vs += d.v[k]; vs /= Math.round(6 * bph);
    for (k = j - Math.round(54 * bph) + 1; k <= j - Math.round(6 * bph); k++) vp += d.v[k]; vp /= Math.round(48 * bph);
    var dt = new Date(d.t[t.i0] * 1000);
    out.push({ s: inst.slice(0, 3), t0: d.t[t.i0], y: t.g / t.m, g: t.g, why: t.why,
      lv: t.lv, lab: t.lab, gr: t.gr, rr: t.rr, v: v * 100,
      bounce: (d.c[j] / lo - 1) / v, since: (j - loI) / bph, vr: vp > 0 ? vs / vp : null,
      r24: (d.c[j] / d.c[j - Math.round(24 * bph)] - 1) / v, r72: (d.c[j] / d.c[j - Math.round(72 * bph)] - 1) / v,
      d200: m200[j] ? (m200[j] - d.c[j]) / d.c[j] / v : null, conf: res.W[t.lab] ? res.W[t.lab][j] : null,
      hr: dt.getUTCHours(), wk: (dt.getUTCDay() === 0 || dt.getUTCDay() === 6) ? 1 : 0 });
  });
  return out;
}
module.exports = { rows: rows };
if (require.main === module) {
  var A = rows('BTC-USDT-SWAP', 60).concat(rows('ETH-USDT-SWAP', 60)).sort(function (a, b) { return a.t0 - b.t0; });
  console.log('거래', A.length, '평균 증거금 대비 수익 ' + (A.reduce(function (s, o) { return s + o.y; }, 0) / A.length * 100).toFixed(1) + '%', '승률 ' + Math.round(A.filter(function (o) { return o.g > 0; }).length / A.length * 100) + '%');
  function bucket(name, f, cuts) {
    var o = A.filter(function (x) { return f(x) != null; }), s = o.slice().sort(function (a, b) { return f(a) - f(b); }), q = cuts || [f(s[Math.floor(s.length / 3)]), f(s[Math.floor(s.length * 2 / 3)])], half = Math.floor(A.length / 2), line = name.padEnd(12) + ' 경계 ' + q.map(function (x) { return (+x).toFixed(2); }).join('/') + ' |';
    [['전체', function () { return true; }], ['앞 절반', function (x) { return x.t0 < A[half].t0; }], ['뒤 절반', function (x) { return x.t0 >= A[half].t0; }]].forEach(function (pp) {
      var B3 = [[], [], []]; o.filter(pp[1]).forEach(function (x) { var v = f(x); B3[v < q[0] ? 0 : v < q[1] ? 1 : 2].push(x); });
      line += ' ' + pp[0] + ' ' + B3.map(function (b) { return b.length ? (b.reduce(function (s, x) { return s + x.y; }, 0) / b.length * 100).toFixed(0) + '%(' + b.length + ')' : '-'; }).join('/') + ' |';
    });
    console.log(line);
  }
  console.log('각 칸: 작은쪽/중간/큰쪽 3분위의 증거금 대비 평균 수익(거래 수)');
  bucket('되돌림 크기', function (x) { return x.bounce; }); bucket('저점 뒤 시간', function (x) { return x.since; }); bucket('거래량 비(6h/48h)', function (x) { return x.vr; });
  bucket('24h 수익', function (x) { return x.r24; }); bucket('72h 수익', function (x) { return x.r72; }); bucket('200선까지 거리', function (x) { return x.d200; });
  bucket('장세 확신', function (x) { return x.conf; }); bucket('손익비', function (x) { return x.rr; }); bucket('변동폭', function (x) { return x.v; }); bucket('자리 등급', function (x) { return x.gr; }, [1, 2]);
  bucket('시각(UTC)', function (x) { return x.hr; }, [8, 16]); bucket('주말', function (x) { return x.wk; }, [0.5, 0.5]);
  ['20선', '50선', 'VWMA100'].forEach(function (L) { var b = A.filter(function (x) { return x.lv === L; }); console.log('닿은 선 ' + L.padEnd(8), b.length + '번', (b.reduce(function (s, x) { return s + x.y; }, 0) / Math.max(1, b.length) * 100).toFixed(0) + '%'); });
  ['down', 'downOne'].forEach(function (L) { var b = A.filter(function (x) { return x.lab === L; }); console.log('장세 ' + L.padEnd(8), b.length + '번', (b.reduce(function (s, x) { return s + x.y; }, 0) / Math.max(1, b.length) * 100).toFixed(0) + '%'); });
  ['BTC', 'ETH'].forEach(function (L) { var b = A.filter(function (x) { return x.s === L; }); console.log('종목 ' + L, b.length + '번', (b.reduce(function (s, x) { return s + x.y; }, 0) / b.length * 100).toFixed(0) + '%'); });
}
