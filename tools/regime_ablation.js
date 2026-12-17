// 장세 필터 기여도(ablation): v1.0(1시간봉 숏만) 에서 ① 원본 ② 장세반대 청산만 끔 ③ 장세 필터 완전 끔(모든 장세에서 숏 진입 + 장세반대 청산 없음).
// 진입 자리·추가 매수·OI 크기 조절·펀딩·손절/목표/시간 청산은 전부 동일. 사용: node tools/regime_ablation.js
var bt = require('./backtest.js'), pb = require('./pullback_stats.js'), run = require('./backtest2.js'), V = require('./rule_v1.js'), RE = require('../regime_eval.js');
var SPLIT = Date.UTC(2026, 5, 13) / 1000, SEED = run.R2.seed, ALLSHORT = {}, SYMS = ['BTC-USDT-SWAP', 'ETH-USDT-SWAP'];
['panicSell', 'downOne', 'down', 'range', 'up', 'upOne', 'panicBuy', 'none'].forEach(function (k) { ALLSHORT[k] = -1; });   // 어느 장세든 숏 진입 허용
var VARS = [
  ['① v1.0 원본(장세 필터 전부)', {}],
  ['② 장세반대 청산만 끔', { regimeExit: false }],
  ['③ 장세 필터 완전 끔(전 장세 숏·반대 청산 없음)', { regimeExit: false, allow: ALLSHORT }]
];
function sum(a) { return a.reduce(function (x, t) { return x + t.g; }, 0); }
function pf(a) { var w = 0, l = 0; a.forEach(function (t) { if (t.g > 0) w += t.g; else l -= t.g; }); return l ? w / l : Infinity; }
function mdd(a) { var s = a.slice().sort(function (x, y) { return x.t1 - y.t1; }), e = 0, pk = 0, w = 0; s.forEach(function (t) { e += t.g; if (e > pk) pk = e; if (pk - e > w) w = pk - e; }); return w; }   // 청산 순서대로 쌓은 누적 손익($)의 최대 낙폭
function row(a) { return { n: a.length, g: sum(a), pf: pf(a), mdd: mdd(a), win: a.length ? a.filter(function (t) { return t.g > 0; }).length / a.length : 0 }; }
function fmt(r) { return String(r.n).padStart(4) + '건 ' + ('$' + r.g.toFixed(0)).padStart(5) + ' PF ' + (r.pf === Infinity ? 'inf' : r.pf.toFixed(2)) + ' MDD $' + String(r.mdd.toFixed(0)).padStart(3) + ' 승 ' + Math.round(r.win * 100) + '%'; }
var out = VARS.map(function (v) {
  var T = []; SYMS.forEach(function (s) { var d = pb.resample(bt.load(s, '15m'), V.BAR_MIN); run.run2(d, s, V.rule(v[1])).trades.forEach(function (t) { t.sym = s.slice(0, 3); T.push(t); }); });
  return { name: v[0], T: T };
});
var P = [['전체 2년', function () { return true; }], ['앞 1.5년', function (t) { return t.t0 < SPLIT; }], ['최근 6개월', function (t) { return t.t0 >= SPLIT; }]];
P.forEach(function (p) { console.log('\n== ' + p[0] + ' (손익 $ = 증거금 기본 $25·OI 0.5/1/1.5·펀딩·수수료 0.07% 반영, MDD = 청산 순서 누적 손익의 최대 낙폭) =='); out.forEach(function (o) { console.log('  ' + o.name.padEnd(40) + fmt(row(o.T.filter(p[1])))); }); });
console.log('\n== 진입 장세별(③ 장세 필터 끔) · 3그룹 · 앞/뒤 ==');
var C = out[2].T, G = RE.G3;
['하락', '횡보', '상승'].forEach(function (g) { var X = C.filter(function (t) { return G[t.lab] === g; }); console.log('  ' + g + '  전체 ' + fmt(row(X)) + '\n      앞 1.5년 ' + fmt(row(X.filter(P[1][1]))) + '\n      최근 6개월 ' + fmt(row(X.filter(P[2][1])))); });
var R0 = {}; out[0].T.forEach(function (t) { R0[t.t0 + t.sym] = 1; });
var added = C.filter(function (t) { return !R0[t.t0 + t.sym]; }), kept = C.filter(function (t) { return R0[t.t0 + t.sym]; });
console.log('\n== ③ 에서 ①과 같은 진입(같은 시각·종목) ' + kept.length + '건 vs 새로 생긴 진입 ' + added.length + '건 ==\n  같은 진입(청산 방식만 다름): ' + fmt(row(kept)) + '\n  새로 생긴 진입(필터가 막던 것): ' + fmt(row(added)) + '\n    앞 1.5년 ' + fmt(row(added.filter(P[1][1]))) + '\n    최근 6개월 ' + fmt(row(added.filter(P[2][1]))));
console.log('\n== 상위 3개 거래 제외 시 합계($) ==');
out.forEach(function (o) { var S = o.T.slice().sort(function (a, b) { return b.g - a.g; }); console.log('  ' + o.name.padEnd(40) + '전체 ' + sum(S.slice(3)).toFixed(0) + ' · 앞 ' + sum(S.filter(P[1][1]).slice(3)).toFixed(0) + ' · 뒤 ' + sum(S.filter(P[2][1]).slice(3)).toFixed(0)); });
var why = {}; out.forEach(function (o) { var w = {}; o.T.forEach(function (t) { w[t.why] = (w[t.why] || 0) + 1; }); why[o.name] = w; }); console.log('\n청산 사유: ' + JSON.stringify(why));
