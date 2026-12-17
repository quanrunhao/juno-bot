// v2.0 후보 1: 200 EMA + 볼린저 스퀴즈 돌파 (v1.0과 독립). BTC·ETH 1시간봉, 롱·숏 양방향, 1회 진입(추가 매수 없음).
// 판별은 마감된 봉 i 기준, 체결은 다음 봉(i+1) 시가. 증거금 $25 × 레버리지(BTC 3·ETH 2, v1.0과 같음), 왕복 수수료 R2.fee(0.07%), 펀딩 반영(data/derivs, 2026-11-30까지).
// 사용: node tools/v2_bb_squeeze.js
var bt = require('./backtest.js'), pb = require('./pullback_stats.js'), B = require('../mix.js'), DV = require('./derivs.js'), R2 = require('./backtest2.js').R2;
var SPLIT = Date.UTC(2026, 5, 13) / 1000, OPP = { 1: ['down', 'downOne'], '-1': ['up', 'upOne'] };   // 장세반대: 롱은 하락(하락장·하락 원웨이), 숏은 상승(상승장·상승 원웨이) — v1.0 allow 표와 같은 기준
var P = { ema: 200, bb: 20, k: 2.0, sq: 120, sqPct: 0.20, sqBars: 3, vol: 20, volX: 1.5, atr: 14, stopAtr: 2.0, base: 25, fee: R2.fee };
function ema(c, n) { var o = new Array(c.length).fill(null), a = 2 / (n + 1), e = c[0], i; for (i = 0; i < c.length; i++) { e = i ? a * c[i] + (1 - a) * e : c[0]; if (i >= n - 1) o[i] = e; } return o; }
function sma(a, n) { var o = new Array(a.length).fill(null), s = 0, i; for (i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; if (i >= n - 1) o[i] = s / n; } return o; }
function std(c, m, n) { var o = new Array(c.length).fill(null), i, j, s; for (i = n - 1; i < c.length; i++) { s = 0; for (j = i - n + 1; j <= i; j++) s += (c[j] - m[i]) * (c[j] - m[i]); o[i] = Math.sqrt(s / n); } return o; }   // 모표준편차(트레이딩뷰 방식)
function run(d, inst, O) {
  O = O || {}; var N = d.c.length, lev = R2.lev[inst] || 2, mid = sma(d.c, P.bb), sd = std(d.c, mid, P.bb), up = [], lo = [], bw = [], e200 = ema(d.c, P.ema), vm = sma(d.v, P.vol), atr = B.atr(d, P.atr), i, j;
  for (i = 0; i < N; i++) { up.push(mid[i] == null ? null : mid[i] + P.k * sd[i]); lo.push(mid[i] == null ? null : mid[i] - P.k * sd[i]); bw.push(mid[i] == null ? null : (up[i] - lo[i]) / mid[i]); }
  var lab = O.regimeExit ? B.analyse(d, B.defaults()).labels : null, FL = DV.fundingList(inst), T = [], pos = null, pend = null, start = P.ema + P.sq + 5;
  function squeezed(k) { if (bw[k] == null || k < P.bb + P.sq) return false; var n = 0, lw = 0; for (var q = k - P.sq + 1; q <= k; q++) { n++; if (bw[q] <= bw[k]) lw++; } return lw / n <= P.sqPct; }   // 최근 120봉(자기 포함) 중 Bandwidth 순위가 하위 20% 이하
  function close(k, px, why, tEx) {
    var not = P.base * lev, fund = 0, q; for (q = 0; q < FL.length; q++) if (FL[q][0] > d.t[pos.i0] && FL[q][0] <= tEx) fund += FL[q][1];
    var g = pos.side * (px / pos.e - 1) * not - not * P.fee - fund * pos.side * not;   // 롱은 +펀딩비를 내고 숏은 받는다
    T.push({ side: pos.side, i0: pos.i0, i1: k, t0: d.t[pos.i0], t1: d.t[k], e: pos.e, x: px, g: g, m: P.base, why: why, lab: pos.lab, fee: P.fee }); pos = null; pend = null;
  }
  for (i = start; i < N - 1; i++) {
    if (pos) {
      if (pend) { close(i, d.o[i], pend, d.t[i]); }   // 지난 봉 마감에서 정해진 청산 → 이 봉 시가
      else {
        var hit = pos.side > 0 ? d.l[i] <= pos.stop : d.h[i] >= pos.stop;
        if (hit) { var gap = pos.side > 0 ? d.o[i] <= pos.stop : d.o[i] >= pos.stop; close(i, gap ? d.o[i] : pos.stop, '손절', d.t[i] + 1); }
        else if (pos.side > 0 ? d.c[i] < mid[i] : d.c[i] > mid[i]) pend = '추세';
        else if (lab && OPP[pos.side].indexOf(lab[i]) >= 0) pend = '장세반대';
      }
    }
    if (pos) continue;   // 보유 중이면 신규 진입 금지 (이 봉 시가에 청산됐다면 이 봉 마감 판별로 다음 진입 가능)
    if (bw[i] == null || e200[i] == null || vm[i] == null || atr[i] == null || bw[i - 1] == null) continue;
    var sq = squeezed(i - 1) || squeezed(i - 2) || squeezed(i - 3);
    if (!sq || !(d.v[i] >= P.volX * vm[i])) continue;
    var side = (d.c[i] > e200[i] && d.c[i - 1] <= up[i - 1] && d.c[i] > up[i]) ? 1 : (d.c[i] < e200[i] && d.c[i - 1] >= lo[i - 1] && d.c[i] < lo[i]) ? -1 : 0;
    if (!side || (O.only && O.only !== side)) continue;
    var e = d.o[i + 1]; pos = { side: side, i0: i + 1, e: e, stop: e - side * P.stopAtr * atr[i], lab: lab ? lab[i] : null };
  }
  return T;
}
function report(title, runFn, bar, variants) {   // bar = 분봉(기본 60), variants 로 출력할 변형만 고를 수 있음 (기본 장세반대 끔/켬 둘 다)   // 같은 잣대(2년/앞 1.5년/최근 6개월, 롱·숏 분리, 상위 N 제외, 장세반대 청산 끔/켬)로 출력

  var SYMS = ['BTC-USDT-SWAP', 'ETH-USDT-SWAP'], D = {}; SYMS.forEach(function (s) { D[s] = pb.resample(bt.load(s, '15m'), bar || 60); });
  function all(O) { var T = []; SYMS.forEach(function (s) { runFn(D[s], s, O).forEach(function (t) { t.sym = s.slice(0, 3); T.push(t); }); }); return T; }
  var sum = function (a) { return a.reduce(function (x, t) { return x + t.g; }, 0); };
  var pf = function (a) { var w = 0, l = 0; a.forEach(function (t) { if (t.g > 0) w += t.g; else l -= t.g; }); return l ? w / l : Infinity; };
  var mdd = function (a) { var s = a.slice().sort(function (x, y) { return x.t1 - y.t1; }), e = 0, pk = 0, w = 0; s.forEach(function (t) { e += t.g; if (e > pk) pk = e; if (pk - e > w) w = pk - e; }); return w; };
  var f = function (a) { var n = a.length, w = a.filter(function (t) { return t.g > 0; }).length; return String(n).padStart(4) + '건 ' + ('$' + sum(a).toFixed(0)).padStart(5) + ' 평균 $' + (n ? sum(a) / n : 0).toFixed(2).padStart(5) + ' PF ' + (pf(a) === Infinity ? 'inf ' : pf(a).toFixed(2)) + ' MDD $' + String(mdd(a).toFixed(0)).padStart(3) + ' 승 ' + String(n ? Math.round(w / n * 100) : 0).padStart(2) + '%'; };
  var PER = [['전체 2년', function () { return true; }], ['앞 1.5년', function (t) { return t.t0 < SPLIT; }], ['최근 6개월', function (t) { return t.t0 >= SPLIT; }]];
  (variants || [['A. 장세반대 청산 끔', {}], ['B. 장세반대 청산 켬', { regimeExit: true }]]).forEach(function (v) {
    var T = all(v[1]), L = T.filter(function (t) { return t.side > 0; }), S = T.filter(function (t) { return t.side < 0; });
    console.log('\n################ ' + title + ' · ' + v[0] + ' ################ (롱 ' + L.length + ' / 숏 ' + S.length + ', 청산 사유 ' + JSON.stringify(T.reduce(function (m, t) { m[t.why] = (m[t.why] || 0) + 1; return m; }, {})) + ')');
    PER.forEach(function (p) {
      console.log('== ' + p[0]); console.log('  전체  ' + f(T.filter(p[1])));
      if (T.length && T[0].grossUsd != null) { var Z = T.filter(p[1]); console.log('  비용 전 총손익 $' + Z.reduce(function (x, t) { return x + t.grossUsd; }, 0).toFixed(1) + ' → 수수료 −$' + Z.reduce(function (x, t) { return x + t.feeUsd; }, 0).toFixed(1) + (T[0].slipUsd != null ? ' · 슬리피지 −$' + Z.reduce(function (x, t) { return x + t.slipUsd; }, 0).toFixed(1) : '') + ' · 펀딩 ' + (Z.reduce(function (x, t) { return x + t.fundUsd; }, 0) >= 0 ? '−$' : '+$') + Math.abs(Z.reduce(function (x, t) { return x + t.fundUsd; }, 0)).toFixed(1) + ' = 실제 $' + sum(Z).toFixed(1)); } console.log('  롱    ' + f(L.filter(p[1]))); console.log('  숏    ' + f(S.filter(p[1])));
      var why = {}; T.filter(p[1]).forEach(function (t) { why[t.why] = (why[t.why] || 0) + 1; }); console.log('  청산 사유 ' + JSON.stringify(why));
      var X = T.filter(p[1]).sort(function (a, b) { return b.g - a.g; }); console.log('  상위 N 제외: ' + [1, 2, 3].map(function (k) { return k + '개 → $' + sum(X.slice(k)).toFixed(0) + ' PF ' + pf(X.slice(k)).toFixed(2); }).join(' · '));
    });
  });
}
module.exports = { run: run, P: P, report: report, ema: ema, sma: sma, std: std };
if (require.main === module) report('v2 후보 1', run);
