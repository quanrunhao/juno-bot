// 현재 규칙(1H 숏만 + 반대 장세 청산 + OI 크기 조절 + 펀딩)의 신뢰도 점검: ① 파동(묶음) 단위 부트스트랩 ② 슬리피지 스트레스
// 사용: node tools/robustness.js [GAP시간=48] [반복=10000]
var bt = require('./backtest.js'), run = require('./backtest2.js'), pb = require('./pullback_stats.js');
var GAP = +(process.argv[2] || 48) * 3600, N = +(process.argv[3] || 10000), SPLIT = Date.UTC(2026, 5, 13) / 1000;
var SYMS = ['BTC-USDT-SWAP', 'ETH-USDT-SWAP'], DATA = {};
SYMS.forEach(function (s) { DATA[s] = pb.resample(bt.load(s, '15m'), 60); });
function trades(extra) {
  var A = [];
  SYMS.forEach(function (s) {
    var R = Object.assign({}, run.R2, { funding: true, onlySide: -1, dsize: { qOi: [0, 0], shortOi: [0.5, 0.5, 1.5] } }, extra || {});
    run.run2(DATA[s], s, R).trades.forEach(function (t) { A.push({ s: s.slice(0, 3), t0: t.t0, t1: t.t1, g: t.g, why: t.why }); });
  });
  return A.sort(function (a, b) { return a.t0 - b.t0; });
}
function clusters(A) {   // 앞 거래의 청산(BTC·ETH 통틀어)에서 GAP 넘게 지나 새 진입이 나오면 새 묶음
  var C = [], cur = null, end = 0;
  A.forEach(function (t) { if (!cur || t.t0 > end + GAP) { cur = { g: 0, n: 0, t0: t.t0 }; C.push(cur); end = 0; } cur.g += t.g; cur.n++; end = Math.max(end, t.t1); });
  return C;
}
function pf(A) { var w = 0, l = 0; A.forEach(function (t) { if (t.g > 0) w += t.g; else l -= t.g; }); return l ? w / l : 99; }
function boot(C) {   // 묶음을 복원 추출(같은 개수)해 합계 분포
  var res = [], n = C.length, i, k, s;
  for (i = 0; i < N; i++) { s = 0; for (k = 0; k < n; k++) s += C[Math.floor(Math.random() * n)].g; res.push(s); }
  res.sort(function (a, b) { return a - b; });
  return { p5: res[Math.floor(N * 0.05)], p50: res[Math.floor(N * 0.5)], p95: res[Math.floor(N * 0.95)], neg: res.filter(function (x) { return x <= 0; }).length / N };
}
function report(name, A) {
  var C = clusters(A), tot = A.reduce(function (s, t) { return s + t.g; }, 0), b = boot(C), gs = C.map(function (c) { return c.g; }).sort(function (x, y) { return y - x; });
  var top1 = tot - gs[0], top2 = tot - gs[0] - gs[1];
  console.log(name.padEnd(26), '거래', String(A.length).padStart(3), '묶음', String(C.length).padStart(3), '합계', tot.toFixed(0).padStart(5), 'PF', pf(A).toFixed(2), '| 묶음부트스트랩 5%', b.p5.toFixed(0).padStart(5), '중앙', b.p50.toFixed(0).padStart(5), '95%', b.p95.toFixed(0).padStart(5), '손익≤0 확률', (b.neg * 100).toFixed(0) + '%', '| 최고 1·2묶음 빼면', top1.toFixed(0), top2.toFixed(0));
}
var scen = [['기준(슬리피지 없음)', {}], ['손절 +0.03%', { slipStop: 0.0003 }], ['손절 +0.05%', { slipStop: 0.0005 }], ['전체 체결 편도 0.03%', { slipAll: 0.0003 }], ['전체 0.05%', { slipAll: 0.0005 }], ['전체 0.05% + 손절 0.05%', { slipAll: 0.0005, slipStop: 0.0005 }],
  ['거래량필터1.3', { dry: { side: -1, h: 6, base: 48, max: 1.3 } }], ['거래량필터1.3+전체0.05%+손절0.05%', { dry: { side: -1, h: 6, base: 48, max: 1.3 }, slipAll: 0.0005, slipStop: 0.0005 }]];
console.log('묶음 기준: 앞 거래 청산 뒤 ' + GAP / 3600 + '시간 넘게 쉬다 새로 진입하면 새 묶음 / 반복 ' + N);
scen.forEach(function (sc) {
  var A = trades(sc[1]);
  report(sc[0] + ' [2년]', A);
  if (sc[0].indexOf('기준') === 0 || sc[0].indexOf('거래량') === 0 && sc[0].length < 9 || sc[0].indexOf('전체 0.05% + 손절') === 0) { report('   앞 1.5년', A.filter(function (t) { return t.t0 < SPLIT; })); report('   최근 6개월', A.filter(function (t) { return t.t0 >= SPLIT; })); }
});
