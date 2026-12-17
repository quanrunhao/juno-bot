// v2.0 후보 5: BTC–ETH 상대 강도 페어 트레이딩 (시장 중립, v1.0과 독립). 1시간봉.
// spread = ln(ETH/BTC) 종가, z = (spread − 직전 168봉 평균) / 직전 168봉 표준편차(모표준편차, 현재 봉 제외). 진입: z ≥ +2 → ETH 숏·BTC 롱, z ≤ −2 → ETH 롱·BTC 숏.
// 청산(양쪽 동시, 전부 다음 봉 시가 체결): 익절 = z 가 0 을 통과해 마감, 손절 = |z| ≥ 3.5(진입 방향으로 확대) 마감, 시간 = 진입 후 168봉 경과. z 는 마감 값이라 같은 봉에서 익절·손절이 겹칠 수 없다(겹치면 손절 우선으로 코딩).
// 비용: 레그마다 명목 $50(증거금 $25×2배), 수수료 0.07%·슬리피지 0.1% 각 왕복 × 2레그, 펀딩 실제(ETH·BTC 각각, 2026-11-30까지). 사용: node tools/v2_btc_eth_pair.js
var bt = require('./backtest.js'), pb = require('./pullback_stats.js'), DV = require('./derivs.js'), R2 = require('./backtest2.js').R2;
var P = { n: 168, zIn: 2.0, zStop: 3.5, maxBars: 168, base: 25, lev: 2, fee: R2.fee, slip: 0.0005 }, STAT = {};
function load() {   // 두 종목의 1시간봉을 시각으로 맞춘다
  var b = pb.resample(bt.load('BTC-USDT-SWAP', '15m'), 60), e = pb.resample(bt.load('ETH-USDT-SWAP', '15m'), 60), em = new Map(), o = { t: [], bo: [], bc: [], eo: [], ec: [] }, i;
  for (i = 0; i < e.t.length; i++) em.set(e.t[i], i);
  for (i = 0; i < b.t.length; i++) { var j = em.get(b.t[i]); if (j != null) { o.t.push(b.t[i]); o.bo.push(b.o[i]); o.bc.push(b.c[i]); o.eo.push(e.o[j]); o.ec.push(e.c[j]); } }
  return o;
}
function run(D) {
  var N = D.t.length, sp = D.ec.map(function (x, i) { return Math.log(x / D.bc[i]); }), z = new Array(N).fill(null), i, j, T = [], pos = null, pend = null, FB = DV.fundingList('BTC-USDT-SWAP'), FE = DV.fundingList('ETH-USDT-SWAP');
  for (i = P.n; i < N; i++) { var m = 0, v = 0; for (j = i - P.n; j < i; j++) m += sp[j]; m /= P.n; for (j = i - P.n; j < i; j++) v += (sp[j] - m) * (sp[j] - m); var sd = Math.sqrt(v / P.n); z[i] = sd > 0 ? (sp[i] - m) / sd : null; }
  var not = P.base * P.lev; STAT.n = z.filter(function (x) { return x != null; }).length; STAT.hi = z.filter(function (x) { return x != null && x >= P.zIn; }).length; STAT.lo = z.filter(function (x) { return x != null && x <= -P.zIn; }).length;
  function fsum(F, t0, t1) { var c = 0, q; for (q = 0; q < F.length; q++) if (F[q][0] > t0 && F[q][0] <= t1) c += F[q][1]; return c; }
  function close(k, why) {
    var s = pos.side, eE = pos.eE, eB = pos.eB, xE = D.eo[k], xB = D.bo[k], tEx = D.t[k];   // ETH 방향 s, BTC 방향 −s
    var gu = s * (xE / eE - 1) * not + (-s) * (xB / eB - 1) * not, fu = 2 * not * P.fee, sl = 2 * not * P.slip * 2, fd = s * not * fsum(FE, D.t[pos.i0], tEx) + (-s) * not * fsum(FB, D.t[pos.i0], tEx);
    T.push({ side: s, i0: pos.i0, i1: k, t0: D.t[pos.i0], t1: tEx, g: gu - fu - sl - fd, grossUsd: gu, feeUsd: fu, slipUsd: sl, fundUsd: fd, why: why }); pos = null; pend = null;
  }
  for (i = P.n + 1; i < N - 1; i++) {
    if (pos) {
      if (pend) close(i, pend);   // 지난 봉 마감에서 정해진 청산 → 이 봉 시가
      else if (pos.side < 0 ? z[i] >= P.zStop : z[i] <= -P.zStop) pend = '손절';   // 손절 우선
      else if (pos.side < 0 ? z[i] <= 0 : z[i] >= 0) pend = '익절';
      else if (i - pos.i0 + 1 >= P.maxBars) pend = '시간';
    }
    if (pos || z[i] == null) continue;
    var side = z[i] >= P.zIn ? -1 : z[i] <= -P.zIn ? 1 : 0;   // side = ETH 쪽 방향 (−1: ETH 숏·BTC 롱, +1: ETH 롱·BTC 숏)
    if (!side) continue;
    pos = { side: side, i0: i + 1, eE: D.eo[i + 1], eB: D.bo[i + 1] };
  }
  return T;
}
module.exports = { run: run, load: load, P: P, STAT: STAT };
if (require.main === module) {
  var D = load(), T = run(D), SPLIT = Date.UTC(2026, 5, 13) / 1000;
  var sum = function (a, k) { return a.reduce(function (x, t) { return x + (k ? t[k] : t.g); }, 0); };
  var pf = function (a) { var w = 0, l = 0; a.forEach(function (t) { if (t.g > 0) w += t.g; else l -= t.g; }); return l ? w / l : Infinity; };
  var mdd = function (a) { var s = a.slice().sort(function (x, y) { return x.t1 - y.t1; }), e = 0, pk = 0, w = 0; s.forEach(function (t) { e += t.g; if (e > pk) pk = e; if (pk - e > w) w = pk - e; }); return w; };
  var f = function (a) { var n = a.length, w = a.filter(function (t) { return t.g > 0; }).length; return String(n).padStart(4) + '건 ' + ('$' + sum(a).toFixed(0)).padStart(5) + ' 평균 $' + (n ? sum(a) / n : 0).toFixed(2).padStart(5) + ' PF ' + (pf(a) === Infinity ? 'inf ' : pf(a).toFixed(2)) + ' MDD $' + String(mdd(a).toFixed(0)).padStart(3) + ' 승 ' + String(n ? Math.round(w / n * 100) : 0).padStart(2) + '%'; };
  console.log('공통 1시간봉 ' + D.t.length + '개 · z 계산 가능 ' + STAT.n + '봉 중 z≥+2 ' + STAT.hi + '봉, z≤−2 ' + STAT.lo + '봉 · 거래 ' + T.length + '건 · 레그당 명목 $' + P.base * P.lev);
  [['전체 2년', function () { return true; }], ['앞 1.5년', function (t) { return t.t0 < SPLIT; }], ['최근 6개월', function (t) { return t.t0 >= SPLIT; }]].forEach(function (p) {
    var Z = T.filter(p[1]), a = Z.filter(function (t) { return t.side < 0; }), b = Z.filter(function (t) { return t.side > 0; }), why = {}; Z.forEach(function (t) { why[t.why] = (why[t.why] || 0) + 1; });
    console.log('\n== ' + p[0]); console.log('  전체          ' + f(Z)); console.log('  ETH숏·BTC롱  ' + f(a)); console.log('  ETH롱·BTC숏  ' + f(b));
    console.log('  비용 전 총손익 $' + sum(Z, 'grossUsd').toFixed(1) + ' → 수수료 −$' + sum(Z, 'feeUsd').toFixed(1) + ' · 슬리피지 −$' + sum(Z, 'slipUsd').toFixed(1) + ' · 펀딩 ' + (sum(Z, 'fundUsd') >= 0 ? '−$' : '+$') + Math.abs(sum(Z, 'fundUsd')).toFixed(1) + ' = 실제 $' + sum(Z).toFixed(1));
    console.log('  청산 사유 ' + JSON.stringify(why) + ' · 평균 보유 ' + (Z.length ? Z.reduce(function (x, t) { return x + (t.t1 - t.t0); }, 0) / Z.length / 3600 : 0).toFixed(0) + '시간');
    var X = Z.slice().sort(function (x, y) { return y.g - x.g; }); console.log('  상위 N 제외: ' + [1, 2, 3].map(function (k) { return k + '개 → $' + sum(X.slice(k)).toFixed(1) + ' PF ' + pf(X.slice(k)).toFixed(2); }).join(' · '));
  });
}
