// 규칙 v1.0 동결본 (2026-12-13). 코인(BTC·ETH) 1시간봉. 이후 백테스트·내보내기·실행기는 여기서 가져다 쓴다. 값을 바꾸면 v1.1로 올린다.
// 거래량 필터(dry)는 v1.0에 넣지 않음 — 모의투자에서 '넣었다면' 신호만 같이 기록해 비교(그림자 기록) 후 결정.
var run = require('./backtest2.js');
var V1 = { onlySide: -1, funding: true, dsize: { qOi: [0, 0], shortOi: [0.5, 0.5, 1.5] } };   // 숏만 진입(반대 장세 청산 유지)·펀딩 반영·OI 24h 감소 ×0.5/증가 ×1.5
var V1_SHADOW = Object.assign({}, V1, { dry: { side: -1, h: 6, base: 48, max: 1.3 } });      // 후보 v1.1 (그림자)
function rule(extra, shadow) { return Object.assign({}, run.R2, shadow ? V1_SHADOW : V1, extra || {}); }
module.exports = { V1: V1, V1_SHADOW: V1_SHADOW, rule: rule, BAR_MIN: 60 };
if (require.main === module) {   // 재현 확인: BTC+ETH 2년 합계 +319 가 나와야 함
  var bt = require('./backtest.js'), pb = require('./pullback_stats.js'), tot = 0, n = 0;
  ['BTC-USDT-SWAP', 'ETH-USDT-SWAP'].forEach(function (s) { var r = run.run2(pb.resample(bt.load(s, '15m'), 60), s, rule()); r.trades.forEach(function (t) { tot += t.g; n++; }); });
  console.log('v1.0 재현: 거래', n, '합계', tot.toFixed(0));
}
