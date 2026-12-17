// v2.0 후보 4: 펀딩비·미결제약정(OI) 과열 후 꺾임 역추세 (v1.0과 독립). BTC·ETH 1시간봉, 롱·숏, 1회 진입(추가 매수 없음).
// 숏: 펀딩 > +0.01% · 직전 3봉 안에 OI 24h 변화 ≥ +10% · 마감 봉 OI가 직전 봉보다 감소 · 종가 < 직전 봉 저가. 롱은 펀딩 < −0.01%·종가 > 직전 봉 고가(나머지 같음).
// 청산: 손절 ATR14×2, 익절 ATR14×3(같은 봉에서 둘 다 닿으면 손절 우선), 48봉 경과 시 다음 봉 시가 강제 청산. 체결은 다음 봉 시가.
// 비용: 수수료 R2.fee(0.07% 왕복) + 슬리피지 편도 0.05%×(진입·청산 각각, 왕복 0.1%, 익절 포함 모든 체결에 보수적으로) + 펀딩 반영.
// 시점 규칙(미래 참조 방지): 봉 i 의 OI = 그 봉 안 마지막 15분 표본(봉 시작+45분, 마감 전에 확정). 펀딩 = 봉 마감 시각 이전 가장 최근 정산값(9시간 안). 펀딩 자료는 2026-11-30까지라 그 뒤엔 신호가 없다.
// 사용: node tools/v2_oi_funding_fade.js [4b]   (4b = 숏 전용·펀딩 ≥0.01%·OI ≥+3%·이상 표본 제거)
var fs = require('fs'), bt = require('./backtest.js'), pb = require('./pullback_stats.js'), B = require('../mix.js'), DV = require('./derivs.js'), R2 = require('./backtest2.js').R2, V = require('./v2_bb_squeeze.js');
var P = { fund: 0.0001, oiX: 10, oiBars: 3, h24: 24, atr: 14, stopAtr: 2.0, tpAtr: 3.0, maxBars: 48, slip: 0.0005, base: 25, fee: R2.fee }, MAP = { 'BTC-USDT-SWAP': 'BTCUSDT', 'ETH-USDT-SWAP': 'ETHUSDT' }, STAT = {};
function oiSeries(inst, d) {   // 봉마다 OI(코인 수량): 봉 시작 ~ +45분 사이 가장 늦은 15분 표본
  var L = fs.readFileSync(__dirname + '/../data/derivs/' + MAP[inst] + '_metrics15m.csv', 'utf8').trim().split('\n').slice(1).map(function (l) { var a = l.split(','); return [Math.round(+a[0] / 1000), a[1] === '' ? null : +a[1]]; }).filter(function (x) { return x[1] != null; }).sort(function (a, b) { return a[0] - b[0]; });
  var out = new Array(d.t.length).fill(null), k = 0, i;
  for (i = 0; i < d.t.length; i++) { while (k + 1 < L.length && L[k + 1][0] <= d.t[i] + 2700) k++; if (L[k][0] <= d.t[i] + 2700 && L[k][0] >= d.t[i]) out[i] = L[k][1]; }
  return out;
}
function cleanOiSeries(oi) {   // 이상 표본 제거: 직전 24봉 OI 중앙값의 절반 미만이거나 2배 초과인 값(1시간에 OI가 절반이 되거나 2배가 되는 일은 자료 오류)을 없앤다
  var clean = oi.slice(), removed = 0, i, q, w, med, x2;
  for (i = 0; i < oi.length; i++) { if (oi[i] == null) continue; w = []; for (q = Math.max(0, i - 24); q < i; q++) if (clean[q] != null) w.push(clean[q]); if (w.length < 6) continue; w.sort(function (a, b) { return a - b; }); med = w[w.length >> 1]; x2 = oi[i] / med; if (x2 < 0.5 || x2 > 2) { clean[i] = null; removed++; } }
  return { oi: clean, removed: removed };
}
function run(d, inst, O) {
  O = O || {};   // O: { shortOnly, fundGe(펀딩 ≥ 기준, 기본은 > 기준), oiX(OI 변화 기준 %), cleanOi(OI 이상 표본 제거) } — 후보 4b 용, 없으면 후보 4 명세 그대로
  var N = d.c.length, lev = R2.lev[inst] || 2, atr = B.atr(d, P.atr), oi = oiSeries(inst, d), oiX = O.oiX != null ? O.oiX : P.oiX, fundEps = O.fundGe ? 1e-9 : 0, removed = 0, FL = DV.fundingList(inst), T = [], pos = null, pend = null, fk = 0, i, q, S = STAT[inst] = { bars: 0, fund: 0, oi10: 0, oiDown: 0, brk: 0, sig: 0 };
  if (O.cleanOi) { var cl = cleanOiSeries(oi); oi = cl.oi; removed = cl.removed; }   // 이상 표본 제거
  S.removed = removed;
  var chg = oi.map(function (x, k) { return k >= P.h24 && x != null && oi[k - P.h24] ? (x / oi[k - P.h24] - 1) * 100 : null; });
  function close(k, px, why, tEx) {
    var not = P.base * lev, fund = 0, ex = px * (1 - pos.side * P.slip), en = pos.e * (1 + pos.side * P.slip);
    for (q = 0; q < FL.length; q++) if (FL[q][0] > d.t[pos.i0] && FL[q][0] <= tEx) fund += FL[q][1];
    var gu = pos.side * (px / pos.e - 1) * not, sl = not * P.slip * 2, fu = not * P.fee, fd = fund * pos.side * not, gn = pos.side * (ex / en - 1) * not;
    T.push({ side: pos.side, i0: pos.i0, i1: k, t0: d.t[pos.i0], t1: d.t[k], e: pos.e, x: px, g: gn - fu - fd, grossUsd: gu, feeUsd: fu, slipUsd: gu - gn, fundUsd: fd, m: P.base, why: why, fee: P.fee }); pos = null; pend = null;
  }
  for (i = P.h24 + 5; i < N - 1; i++) {
    if (pos) {
      if (pend) close(i, d.o[i], pend, d.t[i]);   // 지난 봉 마감에서 정해진 청산 → 이 봉 시가
      else {
        var sh = pos.side > 0 ? d.l[i] <= pos.stop : d.h[i] >= pos.stop, tp = pos.side > 0 ? d.h[i] >= pos.tp : d.l[i] <= pos.tp;
        if (sh) { var gap = pos.side > 0 ? d.o[i] <= pos.stop : d.o[i] >= pos.stop; close(i, gap ? d.o[i] : pos.stop, '손절', d.t[i] + 1); }   // 손절·익절이 같은 봉이면 손절 우선
        else if (tp) { var gp = pos.side > 0 ? d.o[i] >= pos.tp : d.o[i] <= pos.tp; close(i, gp ? d.o[i] : pos.tp, '익절', d.t[i] + 1); }
        else if (i - pos.i0 + 1 >= P.maxBars) pend = '시간';
      }
    }
    if (pos || atr[i] == null || oi[i] == null || oi[i - 1] == null) continue;
    while (fk + 1 < FL.length && FL[fk + 1][0] <= d.t[i] + 3600) fk++;
    var fr = FL.length && FL[fk][0] <= d.t[i] + 3600 && d.t[i] + 3600 - FL[fk][0] <= 9 * 3600 ? FL[fk][1] : null; if (fr == null) continue;
    var hot = false; for (q = i - P.oiBars; q < i; q++) if (chg[q] != null && chg[q] >= oiX) hot = true;
    S.bars++; if (Math.abs(fr) > P.fund - fundEps) S.fund++; if (hot) S.oi10++; if (hot && oi[i] < oi[i - 1]) S.oiDown++;
    if (!hot || !(oi[i] < oi[i - 1])) continue;
    var side = (fr > P.fund - fundEps && d.c[i] < d.l[i - 1]) ? -1 : (!O.shortOnly && fr < -P.fund + fundEps && d.c[i] > d.h[i - 1]) ? 1 : 0;
    if (!side) continue; S.sig++;
    var e = d.o[i + 1]; pos = { side: side, i0: i + 1, e: e, stop: e - side * P.stopAtr * atr[i], tp: e + side * P.tpAtr * atr[i] };
  }
  return T;
}
module.exports = { run: run, P: P, STAT: STAT, oiSeries: oiSeries, cleanOiSeries: cleanOiSeries };
if (require.main === module) {
  var mode = process.argv[2];
  if (mode === '4b') V.report('v2 후보 4b (숏 전용, 펀딩 ≥0.01%·OI ≥+3%, 이상 표본 제거)', run, 60, [['4b 명세', { shortOnly: true, fundGe: true, oiX: 3, cleanOi: true }]]);
  else V.report('v2 후보 4 (펀딩·OI 역추세)', run, 60, [['명세 그대로(슬리피지 반영)', {}]]);
  console.log('\n신호 깔때기(펀딩 자료가 있는 봉 기준): ' + Object.keys(STAT).map(function (k) { var s = STAT[k]; return k.slice(0, 3) + ' 봉 ' + s.bars + ' → |펀딩|>0.01% ' + s.fund + ' · OI 급증 이력 ' + s.oi10 + ' · +OI 감소 ' + s.oiDown + ' → 최종 신호(포지션 없을 때만) ' + s.sig + (s.removed ? ' (이상 OI 표본 제거 ' + s.removed + '개)' : ''); }).join(' | '));
}
