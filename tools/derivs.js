// 파생 데이터(펀딩비·미결제약정·롱숏) 를 봉에 맞춰 붙인다. data/derivs/ 에 받아 둔 CSV 필요 (Actions "펀딩비·미결제약정 받기").
var fs = require('fs'), DIR = process.env.DERIVS_DIR || __dirname + '/../data/derivs';
function csv(p) { return fs.readFileSync(p, 'utf8').trim().split('\n').slice(1).map(function (l) { return l.split(',').map(function (x) { return x === '' ? null : +x; }); }); }
var MAP = { 'BTC-USDT-SWAP': 'BTCUSDT', 'ETH-USDT-SWAP': 'ETHUSDT' };
function terc(a) { var s = a.filter(function (x) { return x != null; }).sort(function (x, y) { return x - y; }); return [s[Math.floor(s.length / 3)], s[Math.floor(s.length * 2 / 3)]]; }
// d: 봉 데이터. 반환: fund(현재 펀딩비), oiChg(미결제약정 24h 변화 %), pr24(가격 24h 변화 %), lsr, top(상위 트레이더 롱숏), tk(테이커 비), q(각 항목의 3분위 경계)
function features(inst, d) {
  var P = MAP[inst], N = d.c.length, bph = 3600 / (d.t[1] - d.t[0]), h24 = Math.round(24 * bph), F = csv(DIR + '/' + P + '_funding.csv'), M = csv(DIR + '/' + P + '_metrics15m.csv'), mi = new Map(), i, fi = 0;
  M.forEach(function (x) { mi.set(Math.round(x[0] / 1000), x); });
  var fund = new Array(N).fill(null), oi = new Array(N).fill(null), lsr = new Array(N).fill(null), top = new Array(N).fill(null), tk = new Array(N).fill(null);
  for (i = 0; i < N; i++) {
    while (fi + 1 < F.length && F[fi + 1][0] / 1000 <= d.t[i]) fi++;
    if (F.length && F[fi][0] / 1000 <= d.t[i] && d.t[i] - F[fi][0] / 1000 <= 9 * 3600) fund[i] = F[fi][1];
    var m = mi.get(d.t[i]); if (m) { oi[i] = m[1]; lsr[i] = m[5]; top[i] = m[4]; tk[i] = m[6]; }
  }
  [oi, lsr, top, tk].forEach(function (a) { var last = null; for (var k = 0; k < N; k++) { if (a[k] == null) a[k] = last; else last = a[k]; } });
  var oiChg = oi.map(function (x, k) { return k >= h24 && x != null && oi[k - h24] ? (x / oi[k - h24] - 1) * 100 : null; }), pr24 = d.c.map(function (x, k) { return k >= h24 ? (x / d.c[k - h24] - 1) * 100 : null; });
  return { oi: oi, h24: h24, bph: bph, fund: fund, oiChg: oiChg, pr24: pr24, lsr: lsr, top: top, tk: tk, q: { fund: terc(fund), oiChg: terc(oiChg), lsr: terc(lsr), top: terc(top), tk: terc(tk) } };
}
// 정산 시각별 펀딩비 [[초,비율],...]
function fundingList(inst) { return csv(DIR + '/' + MAP[inst] + '_funding.csv').map(function (x) { return [Math.round(x[0] / 1000), x[1]]; }); }
module.exports = { features: features, fundingList: fundingList };
