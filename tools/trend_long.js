// 추세 추종(돈치안 N + ATR 추적)을 야후 BTC-USD·ETH-USD 일봉 장기(2014~)에서 시기별로 확인. 데이터: Actions "실제 주식 봉 받기"에 syms=BTC-USD,ETH-USD 로 받은 data/stocks/BTC-USD_1D.csv·ETH-USD_1D.csv
var fs = require('fs'), SL = require('./stock_load.js'), T = require('./trend_bt.js');
var syms = ['BTC-USD', 'ETH-USD'].filter(function (s) { return fs.existsSync(__dirname + '/../data/stocks/' + s + '_1D.csv'); });
if (!syms.length) { console.log('data/stocks/BTC-USD_1D.csv 가 없어요. Actions "실제 주식 봉 받기"를 syms=BTC-USD,ETH-USD 로 먼저 실행하세요.'); process.exit(0); }
var D = {}; syms.forEach(function (s) { D[s] = SL.load(s, '1D'); console.log(s, D[s].t.length + '봉', new Date(D[s].t[0] * 1000).toISOString().slice(0, 10), '~', new Date(D[s].t[D[s].t.length - 1] * 1000).toISOString().slice(0, 10)); });
var ERAS = [['~2019', 0, Date.UTC(2020, 0, 1) / 1000], ['2020~21', Date.UTC(2020, 0, 1) / 1000, Date.UTC(2022, 0, 1) / 1000], ['2022~23', Date.UTC(2022, 0, 1) / 1000, Date.UTC(2024, 0, 1) / 1000], ['2024~', Date.UTC(2024, 0, 1) / 1000, 1e12]];
var base = { k: 3, stopM: 0.10, base: 25, risk: 5, cap: 1500, size: 'fixed', exit: 'atr', dir: 0 };
console.log('\n일봉 ATR 추적 · 합계 $ (PF) · 시기별 · 롱/숏 (코인별 합산, 증거금 $25×레버리지 고정)');
[[10, 3], [20, 3], [30, 3], [40, 3], [55, 3], [80, 3], [20, 2], [20, 4]].forEach(function (c) {
  var R = Object.assign({}, base, { N: c[0], M: c[0], k: c[1] }), A = []; syms.forEach(function (s) { T.run(D[s], s, R).forEach(function (t) { A.push(t); }); });
  var a = T.sum(A), line = ('N' + c[0] + ' k=' + c[1]).padEnd(10) + String(a.n).padStart(4) + '회 ' + ('$' + a.g.toFixed(0)).padStart(6) + ' PF ' + a.pf.toFixed(2) + ' |';
  ERAS.forEach(function (e) { var z = T.sum(A.filter(function (t) { return t.t0 >= e[1] && t.t0 < e[2]; })); line += ' ' + e[0] + ' ' + z.g.toFixed(0).padStart(5) + '(' + z.n + ')'; });
  var lg = T.sum(A.filter(function (t) { return t.side > 0; })), sh = T.sum(A.filter(function (t) { return t.side < 0; })); console.log(line + ' | 롱 ' + lg.g.toFixed(0) + ' 숏 ' + sh.g.toFixed(0));
});
