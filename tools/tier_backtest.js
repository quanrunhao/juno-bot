// 후보 B (사용자 방식: 이평선 티어 매매) 백테스트 — v1.0(backtest2.js)과 코드를 공유하지 않는 별도 구현. 설명: candidates/tier_method.md
// 티어: 1=SMA200, 2=VWMA100, 3=SMA50, 4=SMA20 (그 봉 개수 기준, 차트에서 보는 선과 같음). 자리 = 선 2개 이상이 가격 cl(0.5%) 안에 모인 곳. 장세 라벨·변동폭만 mix.js 에서 가져옴.
// 사용: node tools/tier_backtest.js [봉(분)=30]
var B = require('../mix.js'), bt = require('./backtest.js'), pb = require('./pullback_stats.js');
var SPLIT = Date.UTC(2026, 5, 13) / 1000, WT = { 1: 4, 2: 3, 3: 2, 4: 1 }, DOWN = ['panicSell', 'downOne', 'down'], UP = ['up', 'upOne', 'panicBuy'];
var DEF = { base: 25, fee: 0.0007, lev: { BTC: 3, ETH: 2 }, stopM: 0.10, cl: 0.005, tc: 0.15, ap: 0.5, k: 6, pad: 0.3, minStopV: 0, tgt: 'bot', tgtH: 48, minTgtV: 0.5, minRR: 1.2, maxH: 120,
  exit20: false, regimeExit: false, dir: 'free' /* free | sym | crash */, needTier: 0 /* 2면 1·2티어 선이 자리에 포함돼야 함 */, minScore: 0, crashH: 72 };
function sma(a, n) { var o = new Array(a.length).fill(null), s = 0, i; for (i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
function vwma(c, v, n) { var o = new Array(c.length).fill(null), sp = 0, sv = 0, i; for (i = 0; i < c.length; i++) { sp += c[i] * v[i]; sv += v[i]; if (i >= n) { sp -= c[i - n] * v[i - n]; sv -= v[i - n]; } if (i >= n - 1 && sv > 0) o[i] = sp / sv; } return o; }
function run(d, inst, R) {
  R = Object.assign({}, DEF, R || {}); var key = inst.slice(0, 3), lev = R.lev[key], N = d.c.length, bph = 3600 / (d.t[1] - d.t[0]), res = B.analyse(d, B.defaults()), lab = res.labels, vol = res.base.vol;
  var L = { 1: sma(d.c, 200), 2: vwma(d.c, d.v, 100), 3: sma(d.c, 50), 4: sma(d.c, 20) }, kb = Math.max(2, Math.round(R.k * bph)), kt = Math.round(R.tgtH * bph), ch = Math.round(R.crashH * bph);
  var trades = [], pos = null, rest = 0, loss2 = 0, i, j, lastPanic = -1e9;
  function close(i, px, why) {
    var not = R.base * lev, g = pos.side * (px / pos.e - 1) * not - not * R.fee; trades.push({ t0: d.t[pos.i0], t1: d.t[i], side: pos.side, e: pos.e, stop: pos.stop, tgt: pos.tgt, x: px, g: g, why: why, sc: pos.sc, tiers: pos.tiers, rr: pos.rr, lab: pos.lab });
    if (g < 0) { loss2++; if (loss2 >= 2) { rest = i + 24 * bph; loss2 = 0; } } else loss2 = 0; pos = null;
  }
  for (i = Math.round(210); i < N - 1; i++) {
    if (lab[i] === 'panicSell') lastPanic = i;
    if (pos) {
      var sd = pos.side;
      if (sd < 0 ? d.h[i] >= pos.stop : d.l[i] <= pos.stop) { close(i, sd < 0 ? Math.max(pos.stop, d.o[i]) : Math.min(pos.stop, d.o[i]), '손절'); continue; }
      if (sd < 0 ? d.l[i] <= pos.tgt : d.h[i] >= pos.tgt) { close(i, sd < 0 ? Math.min(pos.tgt, d.o[i]) : Math.max(pos.tgt, d.o[i]), '목표'); continue; }
      if (R.exit20 && L[4][i] != null) { if (sd < 0 ? d.c[i] < L[4][i] : d.c[i] > L[4][i]) pos.armed = true; else if (pos.armed) { close(i, d.c[i], '20선'); continue; } }
      if (R.regimeExit && (sd < 0 ? UP : DOWN).indexOf(lab[i]) >= 0) { close(i, d.c[i], '장세반대'); continue; }
      if ((i - pos.i0) / bph >= R.maxH) { close(i, d.c[i], '시간'); continue; }
      continue;
    }
    if (i < rest) continue;
    var v = vol[i] / 100; if (!(v > 0)) continue;
    var ls = []; for (var tr = 1; tr <= 4; tr++) if (L[tr][i] != null) ls.push({ tr: tr, x: L[tr][i] }); ls.sort(function (a, b) { return a.x - b.x; });
    var best = null, a, b2, grp, sc;   // 가격 cl 안에 모인 선 묶음 중 점수(티어 가중 합)가 가장 큰 것
    for (a = 0; a < ls.length; a++) { grp = [ls[a]]; for (b2 = a + 1; b2 < ls.length && ls[b2].x <= ls[a].x * (1 + R.cl); b2++) grp.push(ls[b2]); if (grp.length < 2) continue; sc = grp.reduce(function (s, g) { return s + WT[g.tr]; }, 0); if (!best || sc > best.sc) best = { g: grp, sc: sc }; }
    if (!best || best.sc < R.minScore) continue;
    if (R.needTier && !best.g.some(function (g) { return g.tr <= R.needTier; })) continue;
    var zlo = best.g[0].x, zhi = best.g[best.g.length - 1].x, hiP = -Infinity, loP = Infinity;
    for (j = i - kb; j < i; j++) { hiP = Math.max(hiP, d.h[j]); loP = Math.min(loP, d.l[j]); }
    var dist = d.c[i] < zlo ? (zlo - d.c[i]) / zlo : d.c[i] > zhi ? (d.c[i] - zhi) / zhi : 0, near = dist <= R.tc * v, side = 0;
    if (near && d.h[i] >= zlo * (1 - R.tc * v) && hiP < zhi * (1 + R.tc * v) && loP <= zlo * (1 - R.ap * v)) side = -1;        // 아래에서 올라와 자리에 닿음 → 숏
    else if (near && d.l[i] <= zhi * (1 + R.tc * v) && loP > zlo * (1 - R.tc * v) && hiP >= zhi * (1 + R.ap * v)) side = 1;   // 위에서 내려와 자리에 닿음 → 롱
    if (!side) continue;
    if (R.dir === 'sym' && (side < 0 ? DOWN : UP).indexOf(lab[i]) < 0) continue;
    if (R.dir === 'crash' && (side < 0 ? DOWN.indexOf(lab[i]) < 0 : !(i - lastPanic <= ch && lab[i] !== 'panicSell'))) continue;
    if (R.onSignal) { R.onSignal({ i: i, side: side, zlo: zlo, zhi: zhi, sc: best.sc, tiers: best.g.map(function (g) { return g.tr; }).join(''), lab: lab[i], v: v }); continue; }   // 표시용: 신호만 모으고 거래는 안 함
    var e = d.o[i + 1], st = side < 0 ? zhi * (1 + R.pad * v) : zlo * (1 - R.pad * v);
    if (R.minStopV) st = side < 0 ? Math.max(st, e * (1 + R.minStopV * v)) : Math.min(st, e * (1 - R.minStopV * v));
    var cap = e * (1 - side * R.stopM / lev); st = side < 0 ? Math.min(st, cap) : Math.max(st, cap);
    if (side < 0 ? st <= e : st >= e) continue;
    var ex = side < 0 ? Infinity : -Infinity; for (j = i - kt; j <= i; j++) ex = side < 0 ? Math.min(ex, d.l[j]) : Math.max(ex, d.h[j]);
    var botT = Math.abs(ex - e) / e >= 0.8 * v ? ex : e * (1 + side * 2 * v), tg = botT;
    if (R.tgt === 'swing') tg = Math.abs(ex - e) / e >= R.minTgtV * v ? ex : botT;
    if (R.tgt === 'next') {   // 이익 방향에서 가장 가까운 선(또는 직전 극값), 최소 minTgtV×변동폭 떨어진 것
      var cands = [ex]; for (tr = 1; tr <= 4; tr++) if (L[tr][i] != null) cands.push(L[tr][i]);
      cands = cands.filter(function (x) { return side < 0 ? x < e * (1 - R.minTgtV * v) : x > e * (1 + R.minTgtV * v); });
      if (cands.length) tg = side < 0 ? Math.max.apply(null, cands) : Math.min.apply(null, cands);
    }
    var rr = Math.abs(tg - e) / Math.abs(st - e); if (rr < R.minRR) continue;
    pos = { side: side, e: e, stop: st, tgt: tg, i0: i + 1, sc: best.sc, tiers: best.g.map(function (g) { return g.tr; }).join(''), rr: rr, lab: lab[i], armed: false };
  }
  return trades;
}
function sum(T) { var w = 0, l = 0, g = 0, n = T.length; T.forEach(function (t) { g += t.g; if (t.g > 0) w += t.g; else l -= t.g; }); return { n: n, g: g, pf: l ? w / l : 99, win: n ? T.filter(function (t) { return t.g > 0; }).length / n : 0 }; }
module.exports = { run: run, DEF: DEF, sum: sum };
if (require.main === module) {
  var MIN = +(process.argv[2] || 30), D = {}; ['BTC-USDT-SWAP', 'ETH-USDT-SWAP'].forEach(function (s) { D[s] = pb.resample(bt.load(s, '15m'), MIN); });
  var VAR = [['A0 양방향·기본목표', {}], ['A1 장세 맞춰(sym)', { dir: 'sym' }], ['A2 롱은 급락 뒤만(crash)', { dir: 'crash' }], ['B  A1+손절 최소 0.5배', { dir: 'sym', minStopV: 0.5 }], ['C  A1+목표=가까운 선', { dir: 'sym', tgt: 'next' }],
    ['D  A1+20선 되찾으면 청산', { dir: 'sym', exit20: true }], ['E  A1+가까운선+20선청산', { dir: 'sym', tgt: 'next', exit20: true }], ['F  A1+1·2티어 포함', { dir: 'sym', needTier: 2 }], ['G  A1+장세반대 청산', { dir: 'sym', regimeExit: true }]];
  console.log(MIN + '분봉 · BTC+ETH 2년 (합계 $, PF) · 앞 1.5년 / 최근 6개월 · 롱 / 숏');
  VAR.forEach(function (v) {
    var T = []; Object.keys(D).forEach(function (s) { run(D[s], s, v[1]).forEach(function (t) { T.push(t); }); });
    var a = sum(T), f = sum(T.filter(function (t) { return t.t0 < SPLIT; })), z = sum(T.filter(function (t) { return t.t0 >= SPLIT; })), lg = sum(T.filter(function (t) { return t.side > 0; })), sh = sum(T.filter(function (t) { return t.side < 0; })), by = {};
    T.forEach(function (t) { by[t.why] = (by[t.why] || 0) + 1; });
    console.log(v[0].padEnd(26), String(a.n).padStart(4) + '회', ('승률 ' + Math.round(a.win * 100) + '%').padEnd(7), ('$' + a.g.toFixed(0)).padStart(6), 'PF', a.pf.toFixed(2), '| 앞', f.g.toFixed(0).padStart(5), '뒤', z.g.toFixed(0).padStart(5), '| 롱', lg.n + '회 ' + lg.g.toFixed(0), '숏', sh.n + '회 ' + sh.g.toFixed(0), JSON.stringify(by));
  });
}
