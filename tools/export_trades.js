// 선택한 규칙(1시간봉·숏만·OI 증가 때 크기 키움·펀딩 반영)으로 최근 N일 거래를 뽑아 trades_data.js 로 저장 → trades.html 에서 표시
var fs = require('fs'), bt = require('./backtest.js'), run = require('./backtest2.js'), pb = require('./pullback_stats.js');
var B = require('../mix.js'), RE = require('../regime_eval.js');   // 장세별 성적표용(진입 장세·봉별 장세 라벨)
var DAYS = +(process.env.DAYS || 90), BAR = +(process.env.MIN || 60), out = { rule: BAR + '분봉 · 숏만(반대 장세 되면 청산) · (BTC·ETH) OI 증가 시 크기 1.5배(감소 0.5배)·펀딩비 반영 / (QQQ·SOXX) 크기 조절·펀딩 없음', days: DAYS, syms: {} }, endT = 0;
['BTC-USDT-SWAP', 'ETH-USDT-SWAP', 'QQQUSDT', 'SOXXUSDT'].forEach(function (s) {
  var crypto = s.indexOf('SWAP') > 0;   // 펀딩·OI 데이터는 BTC/ETH만 있음 → 주식형은 크기 조절·펀딩 없이
  var d = pb.resample(bt.load(s, '15m'), BAR), R = Object.assign({}, run.R2, { funding: crypto, onlySide: -1, dsize: crypto ? { qOi: [0, 0], shortOi: [0.5, 0.5, 1.5] } : null });
  var r = run.run2(d, s, R), LB = B.analyse(d, B.defaults()).labels, t1 = d.t[d.t.length - 1], from = t1 - DAYS * 86400; endT = Math.max(endT, t1);
  var b0 = Math.max(0, d.t.findIndex(function (x) { return x >= from; }) - 120), bars = [];   // 캔들(앞쪽 120봉은 이평선 계산용)
  for (var q = b0; q < d.t.length; q++) bars.push([d.t[q], +d.o[q].toFixed(2), +d.h[q].toFixed(2), +d.l[q].toFixed(2), +d.c[q].toFixed(2), Math.round(d.v[q])]);
  var labs = bars.map(function (_, q) { return RE.KEYS.indexOf(LB[b0 + q]); });   // 봉별 장세(마감된 봉 기준) 번호, 장세 없음 = -1
  out.syms[s] = { lev: R.lev[s] || 2, bars: bars, labs: labs, trades: r.trades.filter(function (t) { return t.t0 >= from; }).map(function (t) {
    return { t0: t.t0, t1: t.t1, e: +t.e0.toFixed(2), s: +t.s0.toFixed(2), tg: +t.tgt.toFixed(2), x: +t.px.toFixed(2), m: +t.m.toFixed(1), g: +t.g.toFixed(2), why: t.why, add: t.nAdd, lab: LB[t.i0 - 1], rt: +(t.g / (t.m * (t.lev || R.lev[s] || 2))).toFixed(5), fee: R.fee, sd: t.side };   // 장세별 성적표용 추가 필드: lab = 진입 신호 봉(마감)의 장세, rt = 명목금액 대비 순수익률(수수료·펀딩 반영), fee = 설정값(R.fee)
  }) };
});
out.endT = endT; out.from = endT - DAYS * 86400;
fs.writeFileSync(__dirname + '/../trades_data.js', 'window.JUNO_TRADES = ' + JSON.stringify(out) + ';\n');
fs.writeFileSync(__dirname + '/../trades_data.json', JSON.stringify(out));   // 차트 사이트(juno-chart)가 불러가는 파일
Object.keys(out.syms).forEach(function (k) { var a = out.syms[k].trades; console.log(k, a.length + '회', '합계', a.reduce(function (x, t) { return x + t.g; }, 0).toFixed(1)); });
// 브라우저가 옛 데이터 파일을 붙들고 있지 않도록 trades.html 의 파일 주소에 새 번호를 붙인다
var hp = __dirname + '/../trades.html', hs = fs.readFileSync(hp, 'utf8').replace(/trades_data\.js(\?v=\d+)?"/, 'trades_data.js?v=' + Date.now() + '"'); fs.writeFileSync(hp, hs);
