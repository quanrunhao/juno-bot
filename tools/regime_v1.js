// v1.0(1시간봉 숏만 + 장세반대 청산, tools/rule_v1.js)을 장세별 성적표로 점검: 앞 1.5년/최근 6개월 분리 + 큰 거래·큰 파동 제외 시 손익.
// 사용: node tools/regime_v1.js [MODE=3|7 환경변수]   (거래 손익 $ = 백테스트 실제 증거금 기준: 기본 25달러 × OI 크기 0.5/1/1.5, 추가 매수 포함, 수수료·펀딩 반영)
var bt = require('./backtest.js'), pb = require('./pullback_stats.js'), run = require('./backtest2.js'), V = require('./rule_v1.js'), B = require('../mix.js'), RE = require('../regime_eval.js');
var SPLIT = Date.UTC(2026, 5, 13) / 1000, MODE = +(process.env.MODE || 3), R = V.rule(), per = [], all = [];
['BTC-USDT-SWAP', 'ETH-USDT-SWAP'].forEach(function (s, k) {
  var d = pb.resample(bt.load(s, '15m'), V.BAR_MIN), LB = B.analyse(d, B.defaults()).labels, r = run.run2(d, s, R), lev = R.lev[s] || 2;
  per.push({ t: d.t, c: d.c, lab: LB });
  r.trades.forEach(function (t) { all.push({ side: t.side, e: t.e0, x: t.px, fee: R.fee, lab: t.lab || LB[t.i0 - 1], t0: t.t0, t1: t.t1, why: t.why, rt: t.g / (t.m * (t.lev || lev)), s: k, g: t.g, m: t.m, sym: s.slice(0, 3) }); });
});
function sum(a) { return a.reduce(function (x, t) { return x + t.g; }, 0); }
function pf(a) { var w = 0, l = 0; a.forEach(function (t) { if (t.g > 0) w += t.g; else l -= t.g; }); return l ? (w / l).toFixed(2) : 'inf'; }
function D(t) { return new Date((t + 9 * 3600) * 1000).toISOString().slice(5, 13).replace('T', ' '); }
function clusters(X, gapH) { var s = X.slice().sort(function (a, b) { return a.t0 - b.t0; }), cl = [], cur = null; s.forEach(function (t) { if (!cur || t.t0 - cur.end > gapH * 3600) { cur = { n: 0, g: 0, end: 0, t0: t.t0 }; cl.push(cur); } cur.n++; cur.g += t.g; cur.end = Math.max(cur.end, t.t1); }); return cl.sort(function (a, b) { return b.g - a.g; }); }
var G3 = RE.G3;
[['전체 2년', 0, Infinity], ['앞 1.5년', 0, SPLIT], ['최근 6개월', SPLIT, Infinity]].forEach(function (P) {
  var X = all.filter(function (t) { return t.t0 >= P[1] && t.t0 < P[2]; }), tot = sum(X);
  console.log('\n################ ' + P[0] + ' · v1.0 · 1시간봉 · BTC+ETH · 수수료 ' + (R.fee * 100).toFixed(2) + '%(설정값) ################');
  var res = RE.evaluate({ trades: X, series: per, mode: MODE, win: 12, from: P[1], to: P[2] }); console.log(RE.text(res));
  console.log('\n실제 손익($): 전체 ' + X.length + '건 합계 $' + tot.toFixed(1) + ' · PF ' + pf(X) + ' · 승률 ' + Math.round(X.filter(function (t) { return t.g > 0; }).length / X.length * 100) + '% · 평균 증거금 $' + (X.reduce(function (a, t) { return a + t.m; }, 0) / X.length).toFixed(0));
  (MODE === 3 ? ['하락', '횡보', '상승'] : RE.KEYS).forEach(function (g) { var Y = X.filter(function (t) { return (MODE === 3 ? G3[t.lab] : t.lab) === g; }); if (Y.length) console.log('  ' + g + ': ' + Y.length + '건 $' + sum(Y).toFixed(1) + ' PF ' + pf(Y) + ' 승률 ' + Math.round(Y.filter(function (t) { return t.g > 0; }).length / Y.length * 100) + '%'); });
  var S = X.slice().sort(function (a, b) { return b.g - a.g; }), pos = S.filter(function (t) { return t.g > 0; });
  console.log('상위 거래: ' + S.slice(0, 3).map(function (t) { return t.sym + ' ' + D(t.t0) + ' $' + t.g.toFixed(1); }).join(' / '));
  console.log('상위 N개 거래 제외: ' + [1, 2, 3].map(function (k) { var r = S.slice(k); return k + '개 → $' + sum(r).toFixed(1) + '(PF ' + pf(r) + ')'; }).join(' · ') + ' | 이익 합 중 상위3 비중 ' + Math.round(sum(pos.slice(0, 3)) / sum(pos) * 100) + '%');
  var cl = clusters(X, 48); console.log('파동(묶음, 48h 넘게 쉬면 새 묶음) ' + cl.length + '개, 상위: ' + cl.slice(0, 3).map(function (c) { return D(c.t0) + ' ' + c.n + '건 $' + c.g.toFixed(1); }).join(' / ') + ' | 상위1 제외 $' + (tot - cl[0].g).toFixed(1) + ', 상위2 제외 $' + (tot - cl[0].g - cl[1].g).toFixed(1));
});
