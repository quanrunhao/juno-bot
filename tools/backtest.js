// 매매 규칙 백테스트 틀 (node tools/backtest.js [봉=15m] [종목,종목..]). 규칙은 RULES 한 곳에 모아서, 디테일이 늘면 여기만 고친다.
// 주문은 하지 않는다. 신호는 봉 마감에 판단하고 다음 봉 시가로 체결한다고 본다.
var fs = require('fs'), B = require('../mix.js');
var RULES = {
  fee: 0.0007,            // 왕복 수수료(비율)
  risk: 0.005,            // 거래당 위험(계좌 비율)
  maxLev: 5,              // 최대 레버리지
  dayLoss: 0.02,          // 하루 손실 한도 — 넘으면 그날은 쉼
  streak: 2, rest: 24,    // 연속 손절 streak번이면 rest시간 쉼
  levels: ['20선', '50선', '200선'],
  touch: 0.15,            // 선에 이 배수×변동폭 안으로 닿으면 '닿음'
  from: 6,                // 직전 from시간 동안 선 반대쪽에 있었어야 함(아래서 올라와 닿음/위에서 내려와 닿음)
  stop: 0.3,              // 손절 = 선 너머 stop×변동폭
  minRR: 1.5,             // 손익비가 이보다 낮으면 안 함
  tgtH: 48,               // 목표 = 최근 tgtH시간 극값(없으면 2×변동폭)
  maxH: 72,               // 이 시간 넘게 들고 있지 않음
  minStopFee: 4,          // 손절 폭이 왕복 수수료의 몇 배 이상이어야 함
  regimeExit: true,       // 장세가 반대쪽으로 바뀌면 청산
  allow: { down: -1, downOne: -1, up: 1, upOne: 1 }   // 장세 → 허용 방향 (횡보·패닉은 쉼)
};
function run(d, R) {
  var res = B.analyse(d, B.defaults()), N = d.c.length, bph = 3600 / (d.t[1] - d.t[0]), lv = res.mas.filter(function (m) { return R.levels.indexOf(m.name) >= 0; });
  var eq = 1, peak = 1, dd = 0, pos = null, trades = [], loss = 0, restUntil = 0, day = -1, dayStart = 1, off = false;
  function close(i, px, why) {
    var ret = pos.side * (px / pos.e - 1) - R.fee, pnl = ret * pos.size; eq += pnl; trades.push({ r: pnl / pos.risk, ret: pnl, why: why, side: pos.side, lv: pos.lv, i0: pos.i0, i1: i });
    loss = pnl < 0 ? loss + 1 : 0; if (loss >= R.streak) { restUntil = i + R.rest * bph; loss = 0; } pos = null; if (eq > peak) peak = eq; dd = Math.max(dd, 1 - eq / peak);
  }
  for (var i = Math.round(200 * bph) + 10; i < N - 1; i++) {
    var dk = Math.floor(d.t[i] / 86400); if (dk !== day) { day = dk; dayStart = eq; off = false; } if (eq < dayStart * (1 - R.dayLoss)) off = true;
    var v = res.base.vol[i] / 100, lab = res.labels[i];
    if (pos) {                                   // 청산 점검 (이번 봉 안에서 손절/목표 먼저 손절 우선)
      if (pos.side > 0 ? d.l[i] <= pos.stop : d.h[i] >= pos.stop) { close(i, pos.stop, '손절'); continue; }
      if (pos.side > 0 ? d.h[i] >= pos.tgt : d.l[i] <= pos.tgt) { close(i, pos.tgt, '목표'); continue; }
      if (R.regimeExit && R.allow[lab] !== undefined && R.allow[lab] === -pos.side) { close(i, d.c[i], '장세반대'); continue; }
      if ((i - pos.i0) / bph >= R.maxH) { close(i, d.c[i], '시간'); continue; }
      continue;
    }
    if (off || i < restUntil || R.allow[lab] === undefined) continue;
    var side = R.allow[lab], k = Math.round(R.from * bph), best = null;
    lv.forEach(function (m) {
      var L = m.arr[i]; if (L == null || m.arr[i - k] == null) return;
      var lo = Infinity, hi = -Infinity, j; for (j = i - k; j < i; j++) { lo = Math.min(lo, d.l[j]); hi = Math.max(hi, d.h[j]); }
      var near = Math.abs(d.c[i] - L) / L <= R.touch * v;
      if (side < 0 && d.c[i] <= L * (1 + R.touch * v) && d.h[i] >= L * (1 - R.touch * v) && hi < L * (1 + R.touch * v) && near) best = best || { lv: m.name, L: L };
      if (side > 0 && d.c[i] >= L * (1 - R.touch * v) && d.l[i] <= L * (1 + R.touch * v) && lo > L * (1 - R.touch * v) && near) best = best || { lv: m.name, L: L };
    });
    if (!best) continue;
    var e = d.o[i + 1], stop = side < 0 ? Math.max(best.L, d.h[i]) * (1 + R.stop * v) : Math.min(best.L, d.l[i]) * (1 - R.stop * v), sd = Math.abs(stop - e) / e;
    if (sd < R.minStopFee * R.fee || sd > 0.1) continue;
    var kk = Math.round(R.tgtH * bph), ex = side < 0 ? Infinity : -Infinity, j2; for (j2 = i - kk; j2 <= i; j2++) ex = side < 0 ? Math.min(ex, d.l[j2]) : Math.max(ex, d.h[j2]);
    var tgt = Math.abs(ex - e) / e >= 0.8 * v ? ex : e * (1 + side * 2 * v), rr = Math.abs(tgt - e) / Math.abs(stop - e);
    if (rr < R.minRR) continue;
    var size = Math.min(R.risk / sd, R.maxLev) * eq; pos = { side: side, e: e, stop: stop, tgt: tgt, size: size, risk: size * sd, lv: best.lv, i0: i + 1 };
  }
  var n = trades.length, w = trades.filter(function (t) { return t.ret > 0; }).length, sr = trades.reduce(function (a, t) { return a + t.r; }, 0);
  return { n: n, win: n ? w / n : 0, avgR: n ? sr / n : 0, ret: eq - 1, dd: dd, trades: trades };
}
function load(inst, bar) {
  var L = fs.readFileSync(__dirname + '/../data/' + inst + '_' + bar + '.csv', 'utf8').trim().split('\n').slice(1).map(function (l) { return l.split(','); }), d = { t: [], o: [], h: [], l: [], c: [], v: [] };
  L.forEach(function (r) { d.t.push(+r[0] > 1e11 ? +r[0] / 1000 : +r[0]); d.o.push(+r[1]); d.h.push(+r[2]); d.l.push(+r[3]); d.c.push(+r[4]); d.v.push(+r[5]); }); return d;
}
module.exports = { run: run, RULES: RULES, load: load };
if (require.main === module) {
  var bar = process.argv[2] || '15m', insts = (process.argv[3] || 'BTC-USDT-SWAP,ETH-USDT-SWAP,QQQUSDT,SOXXUSDT').split(',');
  insts.forEach(function (s) {
    var r = run(load(s, bar), RULES), by = {}; r.trades.forEach(function (t) { by[t.why] = (by[t.why] || 0) + 1; });
    console.log(s.slice(0, 4).padEnd(5), bar, r.n + '회', '승률 ' + Math.round(r.win * 100) + '%', '평균 ' + r.avgR.toFixed(2) + 'R', '수익 ' + (r.ret * 100).toFixed(1) + '%', '최대낙폭 ' + (r.dd * 100).toFixed(1) + '%', JSON.stringify(by));
  });
}
