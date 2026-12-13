// 펀딩비·미결제약정·롱숏비율이 원웨이 안의 이후 수익과 관련 있는지 본다. node tools/derivs_study.js [봉분=15]  (데이터: data/derivs/*, 없으면 안내만)
var fs = require('fs'), B = require('../mix.js'), bt = require('./backtest.js'), rs = require('./pullback_stats.js');
var DIR = process.env.DERIVS_DIR || __dirname + '/../data/derivs', MIN = +(process.argv[2] || 15), SPLIT = Date.parse('2026-06-13T00:00:00Z') / 1000;
function csv(p) { var L = fs.readFileSync(p, 'utf8').trim().split('\n'); return L.slice(1).map(function (l) { return l.split(',').map(function (x) { return x === '' ? null : +x; }); }); }
function pairs(sym) { return { 'BTC-USDT-SWAP': 'BTCUSDT', 'ETH-USDT-SWAP': 'ETHUSDT' }[sym]; }
var KEYS = ['panicSell', 'downOne', 'down', 'range', 'up', 'upOne', 'panicBuy'];
function study(inst) {
  var P = pairs(inst), fF = DIR + '/' + P + '_funding.csv', fM = DIR + '/' + P + '_metrics15m.csv';
  if (!fs.existsSync(fF) || !fs.existsSync(fM)) { console.log(inst, '데이터 없음 — Actions "펀딩비·미결제약정 받기"를 먼저 실행'); return; }
  var d = rs.resample(bt.load(inst, '15m'), MIN), r = B.analyse(d, B.defaults()), N = d.c.length, bph = 3600 / (d.t[1] - d.t[0]);
  var F = csv(fF), M = csv(fM), fi = 0, mi = new Map();
  M.forEach(function (x) { mi.set(Math.round(x[0] / 1000), x); });
  var fund = new Array(N).fill(null), oi = new Array(N).fill(null), lsr = new Array(N).fill(null), tk = new Array(N).fill(null), top = new Array(N).fill(null), i, j;
  for (i = 0; i < N; i++) {
    while (fi + 1 < F.length && F[fi + 1][0] / 1000 <= d.t[i]) fi++;
    if (F.length && F[fi][0] / 1000 <= d.t[i] && d.t[i] - F[fi][0] / 1000 <= 9 * 3600) fund[i] = F[fi][1];   // 9시간 넘게 지난 값은 안 씀(월별 파일 끝 이후 공백)
    var m = mi.get(d.t[i]); if (m) { oi[i] = m[1]; lsr[i] = m[5]; top[i] = m[4]; tk[i] = m[6]; }
  }
  function fill(a) { var last = null; for (var k = 0; k < N; k++) { if (a[k] == null) a[k] = last; else last = a[k]; } }
  [oi, lsr, top, tk].forEach(fill);
  var h24 = Math.round(24 * bph), feat = {};
  feat['펀딩비(현재)'] = fund;
  feat['미결제약정 24h 변화%'] = oi.map(function (x, k) { return k >= h24 && x != null && oi[k - h24] ? (x / oi[k - h24] - 1) * 100 : null; });
  feat['롱숏 계정비'] = lsr; feat['상위 트레이더 롱숏(금액)'] = top; feat['테이커 매수/매도 비'] = tk;
  var pr = d.c.map(function (x, k) { return k >= h24 ? (x / d.c[k - h24] - 1) * 100 : null; });
  feat['(가격 24h↓ 이면서 OI↑) = 1'] = feat['미결제약정 24h 변화%'].map(function (x, k) { return x == null || pr[k] == null ? null : (pr[k] < 0 && x > 0 ? 1 : 0); });
  function terc(a) { var s = a.filter(function (x) { return x != null; }).sort(function (x, y) { return x - y; }); return [s[Math.floor(s.length / 3)], s[Math.floor(s.length * 2 / 3)]]; }
  console.log('\n=====', inst.slice(0, 3), MIN + '분봉 =====');
  [['하락 원웨이 중 → 숏 방향 수익', ['downOne'], -1], ['상승 원웨이 중 → 롱 방향 수익', ['upOne'], 1]].forEach(function (cfg) {
    console.log('\n[' + cfg[0] + '] 24h 평균(%) · 승률 · 봉수, 앞 1.5년 / 최근 6개월');
    Object.keys(feat).forEach(function (name) {
      var a = feat[name], t = terc(a), bins = name.charAt(0) === '(' ? [[0, 0.5, '아니오'], [0.5, 2, '예']] : [[-1e18, t[0], '낮음'], [t[0], t[1], '중간'], [t[1], 1e18, '높음']], line = name.padEnd(26);
      bins.forEach(function (b) {
        var res = [[0, 0, 0], [0, 0, 0]];
        for (i = Math.round(225 * bph); i < N - h24 - 1; i++) {
          if (cfg[1].indexOf(r.labels[i]) < 0 || a[i] == null || !(a[i] >= b[0] && (a[i] < b[1] || (b[1] >= 1e17 && a[i] >= b[0])))) continue;
          var q = d.t[i] < SPLIT ? 0 : 1, x = cfg[2] * (d.c[i + h24] / d.c[i] - 1) * 100; res[q][0]++; res[q][1] += x; if (x > 0) res[q][2]++;
        }
        line += ' | ' + b[2] + ' ' + res.map(function (z) { return z[0] ? (z[1] / z[0]).toFixed(2) + '%(' + Math.round(z[2] / z[0] * 100) + '%,' + z[0] + ')' : '-'; }).join(' / ');
      });
      console.log(line);
    });
  });
}
['BTC-USDT-SWAP', 'ETH-USDT-SWAP'].forEach(study);
