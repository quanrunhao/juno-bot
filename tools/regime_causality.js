// 장세 라벨이 미래를 참조하지 않는지 확인: 앞쪽 봉만 잘라 다시 계산한 라벨이 전체 계산의 같은 봉 라벨과 같아야 한다.
// 사용: node tools/regime_causality.js [봉=5m] [종목=BTC-USDT-SWAP] [창(봉)=14000]   불일치가 0이면 통과, 아니면 종료 코드 1
var B = require('../mix.js'), bt = require('./backtest.js'), bar = process.argv[2] || '5m', sym = process.argv[3] || 'BTC-USDT-SWAP', W = +(process.argv[4] || 14000);
var full = bt.load(sym, bar), A = Math.max(0, full.t.length - W);
function cut(a, b) { var o = {}; ['t', 'o', 'h', 'l', 'c', 'v'].forEach(function (k) { o[k] = full[k].slice(a, b); }); return o; }
var F = B.analyse(cut(A, full.t.length), B.defaults()).labels, N = F.length, bad = 0;
[0.4, 0.65, 0.85, 0.97].forEach(function (r) {
  var n = Math.round(N * r), P = B.analyse(cut(A, A + n), B.defaults()).labels, m = 0, i;
  for (i = 0; i < n; i++) if (P[i] !== F[i]) m++;
  bad += m; console.log(sym + ' ' + bar + ' 앞 ' + n + '봉만 계산 → 전체 계산과 라벨 불일치 ' + m + '개');
});
console.log(bad === 0 ? '통과: 라벨은 완성 봉까지의 정보만 쓴다' : '실패: 미래 참조 의심'); process.exit(bad ? 1 : 0);
