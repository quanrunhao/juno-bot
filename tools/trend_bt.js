// 단순 추세 추종(돈치안 돌파) 백테스트 — v1.0·후보 B와 코드 공유 없음. BTC·ETH, 4시간봉·일봉(15분 데이터를 묶음).
// 진입: 마감 종가가 직전 N봉 최고가 돌파 → 롱, 최저가 이탈 → 숏 (다음 봉 시가 체결). 청산: ① 'don' 직전 M봉 반대 극값 종가 이탈 ② 'atr' 샹들리에(최고 종가 − k×ATR) 추적 손절.
// 모든 방식에 초기 손절(진입 ∓ min(k×ATR, 증거금 −10%)) 포함. 수수료 왕복 0.07%, 펀딩 미반영(숏이 받는 쪽이라 숏엔 약간 유리·롱엔 불리).
var bt = require('./backtest.js'), pb = require('./pullback_stats.js'), DV = require('./derivs.js');
var SPLIT = Date.UTC(2026, 5, 13) / 1000, LEV = { BTC: 3, ETH: 2 };
function atr(d, n) { var o = new Array(d.c.length).fill(null), s = 0, i, tr; for (i = 1; i < d.c.length; i++) { tr = Math.max(d.h[i] - d.l[i], Math.abs(d.h[i] - d.c[i - 1]), Math.abs(d.l[i] - d.c[i - 1])); if (i <= n) { s += tr; if (i === n) o[i] = s / n; } else o[i] = (o[i - 1] * (n - 1) + tr) / n; } return o; }
function run(d, inst, R) {
  var key = inst.slice(0, 3), lev = LEV[key], N = d.c.length, A = atr(d, 14), trades = [], pos = null, i, j, fee = 0.0007;
  var FL = R.funding ? DV.fundingList(inst) : null;
  function fcost(t0, t1, side) { var c = 0; if (FL) FL.forEach(function (f) { if (f[0] > t0 && f[0] <= t1) c += side * f[1]; }); return c; }   // 롱은 +펀딩비를 내고 숏은 받음(비율 합)
  function close(i, px, why) { var g = pos.side * (px / pos.e - 1) * pos.not - pos.not * fee - pos.not * fcost(d.t[pos.i0], d.t[i], pos.side); trades.push({ t0: d.t[pos.i0], t1: d.t[i], side: pos.side, e: pos.e, x: px, g: g, why: why, not: pos.not }); pos = null; }
  for (i = Math.max(R.N, R.M, 15) + 1; i < N - 1; i++) {
    var exited = false;
    if (pos) {
      var sd = pos.side;
      if (sd > 0 ? d.l[i] <= pos.stop : d.h[i] >= pos.stop) { close(i, sd > 0 ? Math.min(pos.stop, d.o[i]) : Math.max(pos.stop, d.o[i]), '손절'); continue; }
      if (R.exit === 'atr') { pos.ex = sd > 0 ? Math.max(pos.ex, d.c[i]) : Math.min(pos.ex, d.c[i]); var tr = pos.ex - sd * R.k * A[i]; pos.stop = sd > 0 ? Math.max(pos.stop, tr) : Math.min(pos.stop, tr); }   // 종가 기준으로 갱신 → 다음 봉부터 적용
      else { var ex = sd > 0 ? Infinity : -Infinity; for (j = i - R.M; j < i; j++) ex = sd > 0 ? Math.min(ex, d.l[j]) : Math.max(ex, d.h[j]); if (sd > 0 ? d.c[i] < ex : d.c[i] > ex) { close(i, d.c[i], '반대돌파'); exited = true; } }
      if (!exited) continue;
    }
    var hh = -Infinity, ll = Infinity; for (j = i - R.N; j < i; j++) { hh = Math.max(hh, d.h[j]); ll = Math.min(ll, d.l[j]); }
    var side = d.c[i] > hh ? 1 : d.c[i] < ll ? -1 : 0; if (!side || (R.dir && R.dir !== side) || !A[i]) continue;
    var e = d.o[i + 1], sdist = Math.min(R.k * A[i] / e, R.stopM / lev), st = e * (1 - side * sdist), not = R.size === 'vol' ? Math.min(R.risk / sdist, R.cap) : R.base * lev;
    pos = { side: side, e: e, stop: st, i0: i + 1, not: not, ex: e };
  }
  return trades;
}
function sum(T) { var w = 0, l = 0, g = 0; T.forEach(function (t) { g += t.g; if (t.g > 0) w += t.g; else l -= t.g; }); return { n: T.length, g: g, pf: l ? w / l : 99, win: T.length ? T.filter(function (t) { return t.g > 0; }).length / T.length : 0 }; }
module.exports = { run: run, sum: sum };
if (require.main === module) {
  var DS = {}, S = ['BTC-USDT-SWAP', 'ETH-USDT-SWAP'], base = { k: 3, stopM: 0.10, base: 25, risk: 5, cap: 1500, size: 'fixed' };
  [['4H', 240], ['1D', 1440]].forEach(function (b) { DS[b[0]] = {}; S.forEach(function (s) { DS[b[0]][s] = pb.resample(bt.load(s, '15m'), b[1]); }); });
  console.log('BTC+ETH 2년 · 합계 $ (PF) · 앞 1.5년/최근 6개월 · 롱/숏 · 코인별(BTC/ETH)');
  ['4H', '1D'].forEach(function (b) { [20, 55].forEach(function (N) { [['돈치안 반대 N/2', { exit: 'don', M: Math.round(N / 2) }], ['ATR 추적 3배', { exit: 'atr' }]].forEach(function (x) { [['양방향', 0], ['롱만', 1], ['숏만', -1]].forEach(function (dr) {
    var R = Object.assign({}, base, { N: N, dir: dr[1], M: N }, x[1]), T = [], per = {};
    S.forEach(function (s) { var t = run(DS[b][s], s, R); per[s.slice(0, 3)] = sum(t).g; t.forEach(function (q) { T.push(q); }); });
    var a = sum(T), f = sum(T.filter(function (t) { return t.t0 < SPLIT; })), z = sum(T.filter(function (t) { return t.t0 >= SPLIT; })), lg = sum(T.filter(function (t) { return t.side > 0; })), sh = sum(T.filter(function (t) { return t.side < 0; }));
    console.log((b + ' N' + N + ' ' + x[0] + ' ' + dr[0]).padEnd(34), String(a.n).padStart(3) + '회', ('승률 ' + Math.round(a.win * 100) + '%').padEnd(7), ('$' + a.g.toFixed(0)).padStart(5), 'PF', a.pf.toFixed(2), '| 앞', f.g.toFixed(0).padStart(4), '뒤', z.g.toFixed(0).padStart(4), '| 롱', lg.g.toFixed(0).padStart(4), '숏', sh.g.toFixed(0).padStart(4), '| BTC', per.BTC.toFixed(0).padStart(4), 'ETH', per.ETH.toFixed(0).padStart(4));
  }); }); }); });
}
