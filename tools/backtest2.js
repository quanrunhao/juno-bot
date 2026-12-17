// 내 방식 백테스트: 시드 1000달러, 기본 증거금 25달러(자리 등급에 따라 50/100), 다음 선에 닿을 때(롱은 패닉셀일 때도) 추가 매수(2차 +기본, 3차 +기본×4),
// 증거금 −10%면 손절하되 가까운 믿을 만한 선(다음 이평선 너머)이 더 가까우면 거기서 손절. 손절 뒤 첫 진입은 기본 25달러로 복귀.
// 사용: node tools/backtest2.js [봉=15m] [종목,..]. 주문 기능 없음. 신호는 봉 마감, 새 진입은 다음 봉 시가, 추가 매수·손절은 해당 가격에 체결된다고 본다.
var B = require('../mix.js'), bt = require('./backtest.js'), IND = require('./indicators.js'), DV = require('./derivs.js');
var R2 = {
  seed: 1000, base: 25, fee: 0.0007, cap: 300,           // 합계 증거금 상한(달러)
  lev: { 'BTC-USDT-SWAP': 3, 'ETH-USDT-SWAP': 2, QQQUSDT: 2.5, SOXXUSDT: 3 },
  stopM: 0.10,         // 증거금 손실 한도(−10%)
  adds: [1],           // 추가 매수 배수(기본×). 길이 = 추가 횟수 (지금은 2차까지만)
  levels: ['20선', '50선', 'VWMA100'], entryLevels: ['20선', '50선', 'VWMA100'], pvh: 3, pvmax: 72,
  touch: 0.15, from: 6, stopPad: 0.3, tgtH: 48, maxH: 120, minRR: 1.2,
  grade: true, resetAfterLoss: true, regimeExit: true,
  volMin: 0, volH: 3, volBase: 72, volSide: 0,   // 거래량 확인: 최근 volH시간 최대 거래량 ÷ 그 앞 volBase시간 평균 ≥ volMin 이어야 진입. volSide: 1=롱만, -1=숏만, 0=둘 다
  bounce: [], bounceVol: 2, bounceExit: ['downOne'],   // 반등 롱: 이 장세들에서 직전 저점에 닿고 거래량이 bounceVol배↑일 때만 롱. 장세 반대 청산은 bounceExit 장세에서만
  knn: null,           // 머신러닝 kNN 필터: null=끔, {N,K,addon,...}=신호 방향이 진입 방향과 같을 때만 진입(tools/indicators.js)
  hull: null,          // 헐 이동평균 밴드 필터: null=끔, {typ,len,shift}=방향이 진입 방향과 같을 때만 진입
  rsi: null,           // RSI 범위 필터: {p:14, sMin,sMax: 숏 진입 허용 RSI 범위, lMin,lMax: 롱 진입 허용 범위}. 예) 이미 과매도(<30)면 숏 금지 = {sMin:30}
  rsiExit: null,       // RSI 청산: {p:14, short:30, long:70, win:true, rest:청산 뒤 쉬는 시간, recover:RSI 복귀값(숏 청산 뒤엔 RSI≥recover가 될 때까지, 롱 청산 뒤엔 RSI≤100−recover까지 같은 방향 진입 금지), maxH:그 금지의 최대 시간, both:true면 양방향 금지} 숏은 RSI가 short 이하, 롱은 long 이상이 되면 종가에 청산(win=true면 이익 중일 때만)
  rsiAdd: null,        // RSI 추가 매수 제한: {p:14, short:30, long:70} 숏은 RSI<short, 롱은 RSI>long 이면 추가 매수 안 함
  bbLen: 20, bbK: 2, bbTarget: false,   // 볼린저: 진입 후보 이름 'BB상단'(숏용)·'BB하단'(롱용), bbTarget=true면 반대쪽 밴드가 목표
  rangeBB: null,       // 횡보장 볼린저 반전: {tgt:'mid'|'opp', pad:0.3, minRR:1, reject:false}
  deriv: null,         // 파생 데이터 필터(data/derivs 필요): {shortOiUp, shortPriceDown, shortFundNotLow, longTopNotHigh, longFundNotHigh} 해당 조건일 때만 그 방향 진입
  dsize: null,         // 파생 데이터로 크기 조절(3분위 낮음/중간/높음 배수): {shortOi:[..], shortFund:[..], longTop:[..]}
  oiExit: null,        // 미결제약정 급감 청산(data/derivs 필요): {h:몇 시간 동안, drop:몇 % 이상 줄면, win:true(이익 중일 때만), rest:청산 뒤 쉬는 시간, side:-1(숏만)|1(롱만)|0(둘 다)}
  restStop: 0,         // 손절로 끝났을 때만 이 시간 동안 새 진입 안 함
  restLoss: 0,         // 손실로 끝난 모든 청산(손절·장세반대 손실) 뒤 쉼
  funding: false,      // true면 보유 중 지나간 펀딩비 정산을 손익에 반영(data/derivs 필요, 2026-11-30까지만 있음)
  tgtCap: 0,           // 목표 거리 상한(진입가 대비 비율, 예 0.06)
  volClamp: 0,         // 목표 계산용 변동폭을 30일 중앙값의 몇 배로 자름(예 1.5)
  stopLevels: null,    // 손절 기준선으로 쓸 선 목록(기본은 levels). 예 ['20선','50선','VWMA100','200선']
  stopPct: 0,          // 손절 거리 상한(진입가 대비 비율, 예 0.02) — 증거금 −10%와 비교해 더 가까운 쪽
  half: null,          // 목표에서 일부 익절: {frac:0.5, ma:'20선'} 나머지는 본절 손절 + 해당 이평선 반대로 종가 돌파 시 청산(ma 없으면 본절만)
  onlySide: 0,         // -1이면 숏만 진입, 1이면 롱만 진입. allow는 그대로 두면 반대 장세 청산이 살아 있음
  sess: null,          // [시작시, 끝시] UTC. 예 [13,20] = 미국 정규장(평일)에만 진입
  slipAll: 0, slipStop: 0,   // 슬리피지(명목 대비 편도): slipAll=모든 체결(진입·청산) 불리하게, slipStop=손절 청산만 추가
  dry: null,           // {side:-1, h:6, base:48, max:1, mul?}: 그 방향 진입 때 최근 h시간 거래량/앞 base시간 평균이 max 넘으면 진입 금지(mul이 있으면 크기 mul배)
  restAny: 0,          // (대조용) 어떤 청산이든 청산 뒤 이 시간 동안 새 진입 안 함
  oppExit: null,       // 장세반대 청산을 일으키는 장세 이름 목록(예 ['up','upOne']). null이면 allow 가 반대 방향인 장세 = 진입 허용 장세와 연동(기존 동작)
  conf: 1,             // 장세가 반대로 나온 봉이 연속 conf개면 청산
  be: 0, trail: null,  // be: 최대이익이 이 % 넘으면 손절을 본전으로 / trail: [시작%, 돌려줄 비율]
  keepWin: 0,          // 최대이익이 이 % 넘은 거래는 장세 반대로 자르지 않음(손절·목표·추적으로만)

  allow: { down: -1, downOne: -1, up: 1, upOne: 1 }
};
function run2(d, inst, R) {
  var res = B.analyse(d, B.defaults()), N = d.c.length, bph = 3600 / (d.t[1] - d.t[0]), lev = R.lev[inst] || 2, mas = res.mas, trades = [], pos = null, pnl = 0, blk = null, peak = 0, dd = 0, lastLoss = false, restUntil = 0, loss = 0;
  var ext = {}, kp = Math.round(R.pvh * bph); ['직전고점', '직전저점'].forEach(function (nm) {   // 직전 고점/저점: 좌우 pvh시간 중 최고(최저)인 스윙, 오른쪽 확인이 끝난 뒤부터, pvmax시간 안의 것만
    var a = new Array(N), cur = null, at = -1, hi = nm === '직전고점', j, q;
    for (j = 0; j < N; j++) {
      q = j - kp; if (q >= kp) { var ok = true, z; for (z = q - kp; z <= j; z++) if (hi ? d.h[z] > d.h[q] : d.l[z] < d.l[q]) { ok = false; break; } if (ok) { cur = hi ? d.h[q] : d.l[q]; at = q; } }
      a[j] = cur !== null && (j - at) / bph <= R.pvmax ? cur : null;
    }
    ext[nm] = a;
  });
  var RX = R.rsiExit ? B.rsi(d.c, R.rsiExit.p || 14) : null, RA = R.rsiAdd ? B.rsi(d.c, R.rsiAdd.p || 14) : null;
  var RS = R.rsi ? B.rsi(d.c, R.rsi.p || 14) : null;
  var DF = R.deriv ? DV.features(inst, d) : null;
  var DS = R.dsize ? (DF || DV.features(inst, d)) : null;
  var OX = R.oiExit ? DV.features(inst, d) : null;
  var HB = R.hull ? IND.hullBand(d, R.hull) : null;
  var KN = R.knn ? IND.knn(d, R.knn) : null;
  (function () {   // 볼린저 밴드: 중심선 = SMA(bbLen)(=20선과 같음), 상·하단 = 중심선 ± bbK×표준편차
    var ln = R.bbLen || 20, kk = R.bbK || 2, up = new Array(N).fill(null), dn = new Array(N).fill(null), a, b, m, sd;
    for (a = ln - 1; a < N; a++) { m = 0; for (b = 0; b < ln; b++) m += d.c[a - b]; m /= ln; sd = 0; for (b = 0; b < ln; b++) sd += (d.c[a - b] - m) * (d.c[a - b] - m); sd = Math.sqrt(sd / ln); up[a] = m + kk * sd; dn[a] = m - kk * sd; }
    ext['BB상단'] = up; ext['BB하단'] = dn;
  })();
  ext['VWMA100'] = B.vwma(d.c, d.v, 100);   // 거래량 가중 이동평균 100선(그 봉 단위)
  function lvl(nm) { if (ext[nm]) return ext[nm]; for (var k = 0; k < mas.length; k++) if (mas[k].name === nm) return mas[k].arr; return null; }
  function fill(px, m) { var not = m * lev; pos.cost += not * R.fee / 2; var tot = pos.not + not; pos.avg = (pos.avg * pos.not + px * not) / tot; pos.not = tot; pos.m += m; }
  var FL = R.funding ? DV.fundingList(inst) : null;
  function fundCost(i0, i1) { var c = 0, t0 = d.t[i0], t1 = d.t[i1]; for (var q = 0; q < FL.length; q++) if (FL[q][0] > t0 && FL[q][0] <= t1) c += FL[q][1]; return c * pos.side * pos.not; }   // 롱은 +펀딩비를 내고 숏은 받는다
  function close(i, px, why) {
    var g = pos.side * (px / pos.avg - 1) * pos.not - pos.cost - pos.not * R.fee / 2 - (FL ? fundCost(pos.i0, i) : 0) - pos.not * ((R.slipAll || 0) * 2 + (why === '손절' ? (R.slipStop || 0) : 0)); pnl += g; trades.push({ lv: pos.lv, lab: pos.lab, rr: pos.rr, gr: pos.gr, e0: pos.e0, s0: pos.s0, stop: pos.stop, tgt: pos.tgt, px: px, t0: d.t[pos.i0], t1: d.t[i], lev: lev, mfe: pos.mfe, g: g, m: pos.m, nAdd: pos.n - 1, why: why, side: pos.side, i0: pos.i0, i1: i, base: pos.b });
    if (R.restStop && why === '손절') restUntil = Math.max(restUntil, i + R.restStop * bph);
    if (R.restLoss && g < 0) restUntil = Math.max(restUntil, i + R.restLoss * bph);
    if (R.restAny) restUntil = Math.max(restUntil, i + R.restAny * bph);
    lastLoss = g < 0; if (g < 0) { loss++; if (loss >= 2) { restUntil = i + 24 * bph; loss = 0; } } else loss = 0; pos = null; if (pnl > peak) peak = pnl; dd = Math.max(dd, peak - pnl);
  }
  function nextStop(i, side, from) {   // 다음 믿을 만한 선(from 너머 가장 가까운 이평선) 너머 stopPad×변동폭, 없으면 null
    var v = res.base.vol[i] / 100, best = null;
    (R.stopLevels || R.levels).forEach(function (nm) { var a = lvl(nm); if (!a || a[i] == null) return; var L = a[i]; if (side < 0 ? L > from : L < from) if (best === null || (side < 0 ? L < best : L > best)) best = L; });
    return best === null ? null : best * (1 + (side < 0 ? 1 : -1) * R.stopPad * v);
  }
  function closePart(i, px, why, fr) {   // 포지션 일부(fr 비율)만 청산하고 나머지는 계속 보유
    var nt = pos.not * fr, cs = pos.cost * fr + nt * R.fee / 2, g = pos.side * (px / pos.avg - 1) * nt - cs - (FL ? fundCost(pos.i0, i) * fr : 0); pnl += g;
    trades.push({ e0: pos.e0, s0: pos.s0, stop: pos.stop, tgt: pos.tgt, px: px, t0: d.t[pos.i0], t1: d.t[i], lev: lev, mfe: pos.mfe, g: g, m: pos.m * fr, nAdd: pos.n - 1, why: why, side: pos.side, i0: pos.i0, i1: i, base: pos.b });
    pos.not -= nt; pos.m -= pos.m * fr; pos.cost -= pos.cost * fr; if (pnl > peak) peak = pnl;
  }
  function setStop(i) {
    var cap = pos.avg * (1 - pos.side * Math.min(R.stopM / lev, R.stopPct || 9)), ref = nextStop(i, pos.side, pos.lastP);
    pos.stop = ref === null ? cap : (pos.side < 0 ? Math.min(cap, ref) : Math.max(cap, ref));
  }
  for (var i = Math.round(200 * bph) + 10; i < N - 1; i++) {
    var v = res.base.vol[i] / 100, lab = res.labels[i];
    if (pos) {
      pos.mfe = Math.max(pos.mfe, pos.side * ((pos.side > 0 ? d.h[i] : d.l[i]) / pos.avg - 1) * lev * 100);   // 최대 평가이익(증거금 %)
      if (R.be && pos.mfe >= R.be) pos.stop = pos.side > 0 ? Math.max(pos.stop, pos.avg * 1.0008) : Math.min(pos.stop, pos.avg * 0.9992);   // 본전 이동
      if (R.trail && pos.mfe >= R.trail[0]) { var tp = pos.avg * (1 + pos.side * pos.mfe * (1 - R.trail[1]) / 100 / lev); pos.stop = pos.side > 0 ? Math.max(pos.stop, tp) : Math.min(pos.stop, tp); }   // 최대 이익의 일부만 돌려주는 추적 손절
      if (pos.side > 0 ? d.l[i] <= pos.stop : d.h[i] >= pos.stop) { close(i, pos.stop, '손절'); continue; }
      if (OX && (R.oiExit.side === undefined || R.oiExit.side === 0 || R.oiExit.side === pos.side)) {
        var hb = Math.max(1, Math.round(R.oiExit.h * bph)), o0 = OX.oi[i - hb], o1 = OX.oi[i];
        if (o0 && o1 && (o1 / o0 - 1) * 100 <= -R.oiExit.drop && (!R.oiExit.win || pos.side * (d.c[i] / pos.avg - 1) > 0)) { close(i, d.c[i], 'OI급감'); if (R.oiExit.rest) restUntil = Math.max(restUntil, i + R.oiExit.rest * bph); continue; }
      }
      if (R.rsiExit && RX[i] != null && pos.side * (d.c[i] / pos.avg - 1) > (R.rsiExit.win ? 0 : -1) && (pos.side < 0 ? RX[i] <= R.rsiExit.short : RX[i] >= R.rsiExit.long)) { var pos0side = pos.side; close(i, d.c[i], 'RSI'); if (R.rsiExit.rest) restUntil = Math.max(restUntil, i + R.rsiExit.rest * bph); if (R.rsiExit.recover) blk = { side: pos0side, until: i + (R.rsiExit.maxH || 9999) * bph }; continue; }
      if (pos.n <= R.adds.length && !(R.rsiAdd && RA[i] != null && (pos.side < 0 ? RA[i] < R.rsiAdd.short : RA[i] > R.rsiAdd.long))) {                         // 추가 매수: 숏=위의 다음 이평선, 롱=아래의 다음 이평선 또는 패닉셀
        var trig = null;
        R.levels.forEach(function (nm) { var a = lvl(nm); if (!a || a[i] == null) return; var L = a[i]; if (pos.side < 0 ? (L > pos.lastP && d.h[i] >= L) : (L < pos.lastP && d.l[i] <= L)) if (trig === null || (pos.side < 0 ? L < trig : L > trig)) trig = L; });
        if (trig === null && pos.side > 0 && lab === 'panicSell' && d.c[i] < pos.lastP) trig = d.c[i];
        if (trig !== null) { var m = Math.min(pos.b * R.adds[pos.n - 1], R.cap - pos.m); if (m > 0) { fill(trig, m); pos.n++; pos.lastP = trig; setStop(i); if (pos.side < 0 ? d.h[i] >= pos.stop : d.l[i] <= pos.stop) { close(i, pos.stop, '손절'); continue; } } else pos.n = R.adds.length + 1; }
      }
      if (!pos.half && R.half && (pos.side > 0 ? d.h[i] >= pos.tgt : d.l[i] <= pos.tgt)) {   // 목표에서 반절 익절, 나머지는 본절 손절 + 20선 돌파 때까지
        closePart(i, pos.tgt, '목표(반절)', R.half.frac || 0.5); pos.half = true; pos.stop = pos.side > 0 ? pos.avg * 1.0008 : pos.avg * 0.9992; pos.tgt = pos.side > 0 ? Infinity : 0; continue;
      }
      if (pos.half && R.half.ma) { var hm = lvl(R.half.ma); if (hm && hm[i] != null && (pos.side < 0 ? d.c[i] > hm[i] : d.c[i] < hm[i])) { close(i, d.c[i], '20선돌파'); continue; } }
      if (pos.side > 0 ? d.h[i] >= pos.tgt : d.l[i] <= pos.tgt) { close(i, pos.tgt, '목표'); continue; }
      pos.opp = (pos.exitSet ? pos.exitSet.indexOf(lab) >= 0 : pos.bounce ? R.bounceExit.indexOf(lab) >= 0 : (R.oppExit ? R.oppExit.indexOf(lab) >= 0 : R.allow[lab] !== undefined && R.allow[lab] === -pos.side)) ? pos.opp + 1 : 0;
      if (R.regimeExit && pos.opp >= R.conf && !(R.keepWin && pos.mfe >= R.keepWin)) { close(i, d.c[i], '장세반대'); continue; }
      if ((i - pos.i0) / bph >= R.maxH) { close(i, d.c[i], '시간'); continue; }
      continue;
    }
    if (blk && i > blk.until) blk = null;
    if (blk && RX[i] != null && (blk.side < 0 ? RX[i] >= R.rsiExit.recover : RX[i] <= 100 - R.rsiExit.recover)) blk = null;
    if (i < restUntil || (blk && R.rsiExit.both)) continue;
    if (R.rangeBB && lab === 'range') {       // 횡보장 전용: 볼린저 상단 닿으면 숏, 하단 닿으면 롱, 목표 = 중심선(또는 반대 밴드), 손절 = 밴드 너머 pad×변동폭
      var rb = R.rangeBB, bu = ext['BB상단'][i], bd = ext['BB하단'][i], v2 = res.base.vol[i] / 100;
      if (bu != null && bd != null) {
        var s2 = d.h[i] >= bu && (!rb.reject || d.c[i] < bu) ? -1 : d.l[i] <= bd && (!rb.reject || d.c[i] > bd) ? 1 : 0;
        if (s2) {
          var e2 = d.o[i + 1], tg2 = rb.tgt === 'opp' ? (s2 < 0 ? bd : bu) : (bu + bd) / 2, st2 = s2 < 0 ? Math.max(d.h[i], bu) * (1 + rb.pad * v2) : Math.min(d.l[i], bd) * (1 - rb.pad * v2), rk = Math.abs(st2 - e2) / e2;
          if ((s2 < 0 ? tg2 < e2 : tg2 > e2) && rk >= 4 * R.fee && rk <= 0.1 && Math.abs(tg2 - e2) / Math.abs(st2 - e2) >= rb.minRR) {
            pos = { side: s2, avg: e2, not: 0, m: 0, n: 99, b: R.base, lastP: e2, cost: 0, tgt: tg2, i0: i + 1, mfe: 0, opp: 0, bounce: false, rng: true, exitSet: s2 > 0 ? ['downOne', 'panicSell'] : ['upOne', 'panicBuy'] };
            fill(e2, R.base); pos.stop = st2; continue;
          }
        }
      }
    }
    for (var md = 0; md < 2 && !pos; md++) {     // md 0: 추세 방향 진입, md 1: 반등 롱(직전 저점 + 거래량)
      var bnc = md === 1;
      if (blk && !R.rsiExit.both && (bnc ? 1 : R.allow[lab]) === blk.side) continue;
      if (bnc ? R.bounce.indexOf(lab) < 0 : R.allow[lab] === undefined) continue;
      var side = bnc ? 1 : R.allow[lab], k = Math.round(R.from * bph), best = null;
      if (R.onlySide && side !== R.onlySide) continue;
      if (R.sess) { var hh2 = new Date(d.t[i] * 1000).getUTCHours(), dw2 = new Date(d.t[i] * 1000).getUTCDay(); if (dw2 === 0 || dw2 === 6 || hh2 < R.sess[0] || hh2 >= R.sess[1]) continue; }   // 정규장 시간대(UTC)·평일에만 진입   // 한쪽 방향만 진입(반대 장세 청산 규칙은 allow 그대로 유지)
      (bnc ? ['직전저점'] : R.entryLevels).forEach(function (nm) {
        if (!bnc && (((nm === '직전고점' || nm === 'BB상단') && R.allow[lab] > 0) || ((nm === '직전저점' || nm === 'BB하단') && R.allow[lab] < 0))) return;
        var a = lvl(nm), L = a && a[i]; if (L == null) return;
        var lo = Infinity, hi = -Infinity, j; for (j = i - k; j < i; j++) { lo = Math.min(lo, d.l[j]); hi = Math.max(hi, d.h[j]); }
        var near = Math.abs(d.c[i] - L) / L <= R.touch * v;
        if (side < 0 && d.h[i] >= L * (1 - R.touch * v) && hi < L * (1 + R.touch * v) && near) best = best || { lv: nm, L: L };
        if (side > 0 && d.l[i] <= L * (1 + R.touch * v) && lo > L * (1 - R.touch * v) && near) best = best || { lv: nm, L: L };
      });
      if (!best) continue;
      if (KN && KN.sig[i] !== side) continue;
      if (HB && HB.dir[i] !== side) continue;
      if (DF) { var dv = R.deriv;      // 파생 데이터 조건
        if (side < 0) { if (dv.shortOiUp && !(DF.oiChg[i] > 0)) continue; if (dv.shortPriceDown && !(DF.pr24[i] < 0)) continue; if (dv.shortFundNotLow && !(DF.fund[i] != null && DF.fund[i] >= DF.q.fund[0])) continue; }
        else { if (dv.longTopNotHigh && !(DF.top[i] != null && DF.top[i] <= DF.q.top[1])) continue; if (dv.longFundNotHigh && !(DF.fund[i] != null && DF.fund[i] <= DF.q.fund[1])) continue; } }
      if (RS) { var rv = RS[i]; if (rv == null) continue; if (side < 0 ? (rv < (R.rsi.sMin == null ? -1 : R.rsi.sMin) || rv > (R.rsi.sMax == null ? 101 : R.rsi.sMax)) : (rv < (R.rsi.lMin == null ? -1 : R.rsi.lMin) || rv > (R.rsi.lMax == null ? 101 : R.rsi.lMax))) continue; }     // kNN 신호가 진입 방향과 같을 때만
      if (bnc ? true : (R.volMin && (!R.volSide || R.volSide === side))) {
        var VM = bnc ? R.bounceVol : R.volMin;     // 거래량이 확 나온 뒤에만 진입
        var kv = Math.max(1, Math.round(R.volH * bph)), kb = Math.round(R.volBase * bph), mx = 0, sm = 0, z;
        for (z = i - kv + 1; z <= i; z++) mx = Math.max(mx, d.v[z]); for (z = i - kv - kb + 1; z <= i - kv; z++) sm += d.v[z];
        if (!(sm > 0) || mx / (sm / kb) < VM) continue;
      }
      var dryMul = 1;
      if (R.dry && side === R.dry.side) {      // 되돌림 거래량: 최근 h시간 평균 / 그 앞 base시간 평균. max 이상이면 진입 금지(mul 없으면) 또는 크기 mul배
        var nh = Math.max(1, Math.round(R.dry.h * bph)), nb = Math.max(1, Math.round(R.dry.base * bph)), vs2 = 0, vp2 = 0, z3;
        for (z3 = i - nh + 1; z3 <= i; z3++) vs2 += d.v[z3]; vs2 /= nh; for (z3 = i - nh - nb + 1; z3 <= i - nh; z3++) vp2 += d.v[z3]; vp2 /= nb;
        if (vp2 > 0 && vs2 / vp2 > R.dry.max) { if (R.dry.mul) dryMul = R.dry.mul; else continue; }
      }
      var e = d.o[i + 1], kk = Math.round(R.tgtH * bph), ex = side < 0 ? Infinity : -Infinity, j2; for (j2 = i - kk; j2 <= i; j2++) ex = side < 0 ? Math.min(ex, d.l[j2]) : Math.max(ex, d.h[j2]);
      var bbT = R.bbTarget ? ext[side < 0 ? 'BB하단' : 'BB상단'][i] : null;     // 볼린저 반대쪽 밴드를 목표로(0.8×변동폭 이상 떨어져 있을 때)
    if (bbT != null && Math.abs(bbT - e) / e >= 0.8 * v && (side < 0 ? bbT < e : bbT > e)) ex = bbT;
    var vt = v; if (R.volClamp) { var sm2 = [], z2, st2 = Math.max(1, Math.round(bph * 6)); for (z2 = i; z2 > Math.max(0, i - Math.round(30 * 24 * bph)); z2 -= st2) sm2.push(res.base.vol[z2] / 100); sm2.sort(function (x, y) { return x - y; }); vt = Math.min(v, R.volClamp * sm2[Math.floor(sm2.length / 2)]); }   // 변동폭이 평소(30일 중앙값)의 몇 배 넘게 부풀면 거기서 자름
    var tgt = Math.abs(ex - e) / e >= 0.8 * vt ? ex : e * (1 + side * 2 * vt);
    if (R.tgtCap && Math.abs(tgt - e) / e > R.tgtCap) tgt = e * (1 + side * R.tgtCap);   // 목표 거리 상한
    var st0 = nextStop(i, side, e), cap0 = e * (1 - side * Math.min(R.stopM / lev, R.stopPct || 9)), stop0 = st0 === null ? cap0 : (side < 0 ? Math.min(cap0, st0) : Math.max(cap0, st0)), rr = Math.abs(tgt - e) / Math.abs(stop0 - e);
      if (rr < R.minRR) continue;
      var g = 0; if (R.grade) {       // 자리 등급: 다른 이평선이 0.3×변동폭 안에서 겹침 / 손익비 3 이상 / 장세 확신 50% 이상
        var conf = false; R.levels.forEach(function (nm) { var a = lvl(nm); if (nm !== best.lv && a && a[i] != null && Math.abs(a[i] - best.L) / best.L <= 0.3 * v) conf = true; });
        g = (conf ? 1 : 0) + (rr >= 3 ? 1 : 0) + (res.W[lab][i] >= 0.5 ? 1 : 0);
      }
      var b = lastLoss && R.resetAfterLoss ? R.base : (g >= 3 ? R.base * 4 : g >= 2 ? R.base * 2 : R.base);
      if (DS) {       // 크기 조절
      var f3 = function (x, q, arr) { return x == null || !arr ? 1 : x < q[0] ? arr[0] : x < q[1] ? arr[1] : arr[2]; }, ds = R.dsize, mul = 1;
      if (side < 0) { mul *= f3(DS.oiChg[i], ds.qOi || DS.q.oiChg, ds.shortOi); mul *= f3(DS.fund[i], DS.q.fund, ds.shortFund); } else { mul *= f3(DS.top[i], DS.q.top, ds.longTop); mul *= f3(DS.fund[i], DS.q.fund, ds.longFund); }
      b = b * mul;
    }
    b = b * dryMul;
    pos = { side: side, avg: e, not: 0, m: 0, n: 1, b: b, lastP: e, cost: 0, tgt: tgt, i0: i + 1, mfe: 0, opp: 0, bounce: bnc, lv: best.lv, lab: lab, rr: rr, gr: g }; fill(e, b); setStop(i); pos.e0 = e; pos.s0 = pos.stop;
    }
  }
  var n = trades.length, w = trades.filter(function (t) { return t.g > 0; }).length, ad = trades.filter(function (t) { return t.nAdd > 0; }).length;
  return { n: n, win: n ? w / n : 0, pnl: pnl, dd: dd, adds: ad, avgM: n ? trades.reduce(function (a, t) { return a + t.m; }, 0) / n : 0, trades: trades, open: pos ? { side: pos.side, e0: pos.e0, avg: pos.avg, stop: pos.stop, s0: pos.s0, tgt: pos.tgt, m: pos.m, nAdd: pos.n - 1, t0: d.t[pos.i0], lv: pos.lv, lab: pos.lab, lev: lev } : null };
}
module.exports = { run2: run2, R2: R2 };
if (require.main === module) {
  var bar = process.argv[2] || '15m', insts = (process.argv[3] || 'BTC-USDT-SWAP,ETH-USDT-SWAP,QQQUSDT,SOXXUSDT').split(',');
  insts.forEach(function (s) {
    var r = run2(bt.load(s, bar), s, R2), by = {}; r.trades.forEach(function (t) { by[t.why] = (by[t.why] || 0) + 1; });
    console.log(s.slice(0, 4).padEnd(5), bar, r.n + '회', '승률 ' + Math.round(r.win * 100) + '%', '손익 ' + (r.pnl >= 0 ? '+' : '') + r.pnl.toFixed(1) + '달러(시드의 ' + (r.pnl / R2.seed * 100).toFixed(1) + '%)', '최대낙폭 ' + r.dd.toFixed(1) + '달러', '추가매수 있던 거래 ' + r.adds + '회', '평균 증거금 ' + r.avgM.toFixed(0) + '달러', JSON.stringify(by));
  });
}
