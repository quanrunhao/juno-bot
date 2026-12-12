/* Juno Bot 장세 비율(원 그래프): 7개 상태가 각각 0~1 점수를 내고, 켜져 있는 상태끼리 합이 1이 되게 비율로 바꾼다.
   점수는 "확률"이 아니라 기준에 얼마나 가까운가를 나타낸다. 가장 큰 조각이 지금 장세. 옛 브라우저용 문법. */
(function (root) {
  'use strict';
  var B = (typeof module !== 'undefined' && module.exports) ? require('./core.js') : root.JunoBot;
  var KEYS = ['panicSell', 'downOne', 'down', 'range', 'up', 'upOne', 'panicBuy'];   // 화면에 보이는 순서
  var PRI = ['panicSell', 'panicBuy', 'downOne', 'upOne', 'down', 'up', 'range'];     // 점수가 같을 때의 우선순위
  var ONE = { n: 12, m: 10, order: true, sk: 3.25, gk: 2, vk: 2.2, cool: 12, minMin: 30, brk: 'close', hold: 1, rn: 168, rk: 0,
    short: false, multi: true, rh: 48, rx: 3, dx: 1.8, bf: 0.4, vh: 1.2, th: 0.7, eh: 1, em: 0 };
  var DEFAULTS = {
    panicSell: { on: true, open: false, pw: 6, pk: 5, pv: 3, cool: 6, rp: 14, rk: 25 },
    downOne: Object.assign({ on: true, open: false }, ONE),
    down: { on: true, open: false, flat: 1 },
    range: { on: true, open: false },
    up: { on: true, open: false, flat: 1 },
    upOne: Object.assign({ on: true, open: false }, ONE),
    panicBuy: { on: true, open: false, pw: 6, pk: 5, pv: 3, cool: 6, rp: 14, rk: 25 },
    // 200선 이탈 기간: 가격이 200선 한쪽에 머문 시간으로 등급(1·2·3티어)을 매기고, 그 세기(s1·s2·s3, %)만큼 7개 장세의 점수에 곱한다.
    // b_* = 200선 "아래"일 때 각 장세 점수에 더할 %. 200선 "위"일 때는 좌우 대칭(하락↔상승)으로 적용.
    dur: { on: true, open: false, basis: 'stay', h1: 72, h2: 24, h3: 12, tol: 2, s1: 100, s2: 60, s3: 30,
      dist: true, dmin: 0.3, dmax: 2.5, rec: true, rh: 2, ra: 40, rr: 25,
      b_panicSell: 20, b_downOne: 40, b_down: 40, b_range: 0, b_up: -30, b_upOne: -40, b_panicBuy: 0 },
    // 거래량 가중 밴드 중앙선: 선 색(민트=상승·보라=하락)과 가격-선 거리(%)를 각 장세 점수에 곱한다. b_* = 보라(하락)일 때·가격이 선 아래일 때 더할 %, 민트·위쪽은 좌우 대칭
    vwb: { on: true, open: false, len: 24, smooth: 14, mult: 1, ss: 100, dist: true, dmin: 0.15, dmax: 1.2,
      b_panicSell: 5, b_downOne: 12, b_down: 15, b_range: 0, b_up: -12, b_upOne: -15, b_panicBuy: 0 },
    // V자 반등: 최근 lh시간 고점→저점 하락(변동성 mn배 이상)을 가격이 rt% 이상 되돌리고 hh시간 넘게 그 위에서 버티면, 하락 원웨이·패닉셀 점수를 cut% 낮춘다(위로 급등했다가 되돌리는 쪽은 반대로)
    vrb: { on: true, open: false, lh: 24, mn: 1, rt: 60, hh: 2, cut: 60 },
    common: { smooth: 3, stick: 0.1, asym: true, smUp: 6, smDn: 2, stUp: 0.2, stDn: 0.05, wh: 6, wr: 8, vw: 30, vfix: 0, mx: 50 }
  };
  var MIRROR = { panicSell: 'panicBuy', panicBuy: 'panicSell', downOne: 'upOne', upOne: 'downOne', down: 'up', up: 'down', range: 'range' };
  B.KEYS = KEYS;
  B.LABELS.none = { name: '판정 없음', color: '#555b6b', guide: '켜져 있는 칸이 없어요' };
  function defaults() { return JSON.parse(JSON.stringify(DEFAULTS)); }
  function merge(cfg) {          // 저장된 설정에 빠진 칸이 있어도 기본값으로 채운다
    var o = defaults(), k, f;
    if (!cfg) return o;
    for (k in o) if (cfg[k]) for (f in o[k]) if (cfg[k][f] != null && typeof cfg[k][f] === typeof o[k][f]) o[k][f] = cfg[k][f];
    return o;
  }
  function cl(x) { return x < 0 || x !== x ? 0 : x > 1 ? 1 : x; }

  // ---- 변동성: 하루(24시간) 고저폭(%)을 최근 vw일 평균낸 값. 며칠 단위 기준(수익률·낙폭·200선 거리 등)은 이 값의 몇 배인지로 잰다.
  //      vfix > 0이면 측정 대신 그 값(%)을 고정으로 쓴다. 측정할 봉이 모자라는 앞부분은 3.4%(BTC 평균)로 대신한다.
  function volPct(d, cm) {
    var N = d.c.length, bph = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12, n24 = Math.max(2, Math.round(24 * bph)), W = Math.max(n24, Math.round(cm.vw * n24)), out = new Array(N), rr = new Array(N), i, k, sum = 0, cnt = 0,
        qh = [], ql = [];
    for (i = 0; i < N; i++) {
      if (cm.vfix > 0) { out[i] = cm.vfix; continue; }
      while (qh.length && d.h[qh[qh.length - 1]] <= d.h[i]) qh.pop(); qh.push(i); while (qh[0] <= i - n24) qh.shift();
      while (ql.length && d.l[ql[ql.length - 1]] >= d.l[i]) ql.pop(); ql.push(i); while (ql[0] <= i - n24) ql.shift();
      rr[i] = i >= n24 - 1 ? (d.h[qh[0]] - d.l[ql[0]]) / d.c[i] * 100 : null;
      if (rr[i] != null) { sum += rr[i]; cnt++; }
      k = i - W; if (k >= 0 && rr[k] != null) { sum -= rr[k]; cnt--; }
      out[i] = cnt >= n24 ? sum / cnt : 3.4;
    }
    return out;
  }
  // ---- V자 반등 감지: 방향별(down=급락 뒤 반등, up=급등 뒤 되돌림) 되돌림 비율과 버틴 시간
  function vrebound(d, P, base) {
    var N = d.c.length, bph = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12, nl = Math.max(2, Math.round(P.lh * bph)), hb = Math.max(1, Math.round(P.hh * bph)), i, k,
        out = { dn: new Array(N), up: new Array(N), rdn: new Array(N), rup: new Array(N), hdn: new Array(N), hup: new Array(N), mdn: new Array(N), mup: new Array(N) }, cd = 0, cu = 0;
    for (i = 0; i < N; i++) {
      var hi = -1e18, hk = i, lo = 1e18, lk = i, rd = 0, ru = 0, vp = base.vol[i];
      for (k = Math.max(0, i - nl + 1); k <= i; k++) { if (d.h[k] >= hi) { hi = d.h[k]; hk = k; } if (d.l[k] <= lo) { lo = d.l[k]; lk = k; } }
      // 급락 뒤 반등: 고점 뒤에 저점이 나오고, 그 하락이 변동성의 mn배 이상
      if (lk > hk && (hi - lo) / d.c[i] * 100 / vp >= P.mn) rd = (d.c[i] - lo) / (hi - lo);
      // 급등 뒤 되돌림: 저점 뒤에 고점이 나오고, 그 상승이 변동성의 mn배 이상
      if (hk > lk && (hi - lo) / d.c[i] * 100 / vp >= P.mn) ru = (hi - d.c[i]) / (hi - lo);
      cd = rd >= P.rt / 100 ? cd + 1 : 0; cu = ru >= P.rt / 100 ? cu + 1 : 0;
      out.rdn[i] = rd; out.rup[i] = ru; out.hdn[i] = cd / bph; out.hup[i] = cu / bph;
      out.mdn[i] = cd >= hb ? Math.max(0, 1 - P.cut / 100) : 1; out.mup[i] = cu >= hb ? Math.max(0, 1 - P.cut / 100) : 1;
    }
    return out;
  }
  // ---- 며칠 단위 원웨이 점수: 48시간 수익률·24시간 낙폭·24시간 아래마감 비율·24시간 거래량(7일 평균 대비) 4개의 기하평균.
  //      th 이상이면 시작, 20이평 위 마감이 eh시간 이어지면 끝(em = ATR 배수만큼 위여야 인정)
  function multiScore(d, A, P, dir, base) {
    var N = d.c.length, out = new Array(N), info = new Array(N), dn = dir === 'down', bph = N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12,
        nh = function (h) { return Math.max(1, Math.round(h * bph)); }, n24 = nh(24), nr = nh(P.rh), eb = Math.max(1, nh(P.eh)),
        vS = B.sma(d.v, n24), vL = B.sma(d.v, nh(168)), rs = P.rk > 0 ? B.rsi(d.c, P.rn) : null, pre = [0], i, k, on = false, run = 0, prevBad = false;
    for (i = 0; i < N; i++) {
      var lo = A.jaw[i] == null ? null : Math.min(A.jaw[i], A.teeth[i], A.lips[i]), hi2 = A.jaw[i] == null ? null : Math.max(A.jaw[i], A.teeth[i], A.lips[i]);
      pre.push(pre[i] + (lo != null && (dn ? d.c[i] < lo : d.c[i] > hi2) ? 1 : 0));
    }
    for (i = 0; i < N; i++) {
      if (i < nh(168) || vL[i] == null || A.jaw[i] == null || base.a[i] == null || base.s20[i] == null) { out[i] = 0; info[i] = null; continue; }
      var ext = dn ? -1e18 : 1e18;
      for (k = i - n24 + 1; k <= i; k++) { if (dn ? d.h[k] > ext : d.l[k] < ext) ext = dn ? d.h[k] : d.l[k]; }
      var ret = (d.c[i] / d.c[i - nr] - 1) * 100 * (dn ? -1 : 1), dd = (d.c[i] / ext - 1) * 100 * (dn ? -1 : 1), fr = (pre[i + 1] - pre[i + 1 - n24]) / n24, vr = vS[i] / vL[i];
      var vp = base.vol[i], comp = [cl(ret / vp / P.rx), cl(dd / vp / P.dx), cl(fr / P.bf), cl(vr / P.vh)], g = 1, rv = rs ? rs[i] : null;
      if (rs && rv != null) comp.push(cl(dn ? (50 - rv) / (50 - P.rk) : (rv - 50) / (50 - P.rk)));
      for (k = 0; k < comp.length; k++) g *= Math.max(0.02, comp[k]);
      var soft = Math.pow(g, 1 / comp.length);
      if (!on && soft >= P.th) { on = true; run = 0; }
      else if (on) {
        if (dn ? d.c[i] > base.s20[i] + P.em * base.a[i] : d.c[i] < base.s20[i] - P.em * base.a[i]) run++; else run = 0;
        if (run >= eb) on = false;
      }
      out[i] = on ? Math.max(soft, 0.85) : soft * 0.9;
      info[i] = { ret: ret, dd: dd, vp: vp, fr: fr, vr: vr, rsi: rv, soft: soft, active: on };
    }
    return { s: out, info: info };
  }
  // ---- 원웨이 점수(한 방향): 기준 5개가 각각 얼마나 가까운지의 기하평균. 이미 시작된 원웨이는 0.85 이상으로 유지(해제 규칙이 끝낼 때까지)
  function onewayScore(d, A, P, dir, R, base) {
    var rs = P.rk > 0 ? B.rsi(d.c, P.rn) : null;
    var N = d.c.length, out = new Array(N), info = new Array(N), vs = B.sma(d.v, P.n), i, k, SW = 12, dn = dir === 'down';
    for (i = 0; i < N; i++) {
      var jw = A.jaw[i];
      if (jw == null || A.teeth[i] == null || A.lips[i] == null || base.a[i] == null) { out[i] = 0; info[i] = null; continue; }
      var cnt = 0;
      for (k = Math.max(0, i - P.n + 1); k <= i; k++) {
        if (A.jaw[k] == null) continue;
        var hi = Math.max(A.jaw[k], A.teeth[k], A.lips[k]), lo = Math.min(A.jaw[k], A.teeth[k], A.lips[k]);
        if (dn ? d.c[k] < lo : d.c[k] > hi) cnt++;
      }
      var steep = A.jaw[i - SW] != null ? (dn ? A.jaw[i - SW] - jw : jw - A.jaw[i - SW]) / base.a[i] : 0,
          wide = (dn ? jw - A.lips[i] : A.lips[i] - jw) / base.a[i],
          vol = vs[i] != null && base.vl[i] > 0 ? vs[i] / base.vl[i] : 0,
          ord = dn ? (A.lips[i] < A.teeth[i] && A.teeth[i] < jw) : (A.lips[i] > A.teeth[i] && A.teeth[i] > jw);
      var comp = [cl(cnt / P.m), P.sk > 0 ? cl(steep / P.sk) : 1, P.gk > 0 ? cl(wide / P.gk) : 1, P.vk > 0 ? cl(vol / P.vk) : 1, P.order ? (ord ? 1 : 0.3) : 1], g = 1, rv = rs ? rs[i] : null;
      if (rs) comp.push(rv == null ? 1 : cl((dn ? (50 - rv) / (50 - P.rk) : (rv - 50) / (50 - P.rk))));
      for (k = 0; k < comp.length; k++) g *= Math.max(0.02, comp[k]);
      var soft = Math.pow(g, 1 / comp.length);
      out[i] = R[i].s === dir ? Math.max(soft, 0.85) : soft * 0.9;
      info[i] = { cnt: cnt, steep: steep, wide: wide, vol: vol, ord: ord, rsi: rv, active: R[i].s === dir };
    }
    return { s: out, info: info };
  }
  // 짧은 기준(12봉)과 며칠 단위 기준을 켠 것만 계산해서 큰 쪽을 쓴다
  function oneway(d, A, P, dir, R, base) {
    var a = P.short ? onewayScore(d, A, P, dir, R, base) : null, b = P.multi ? multiScore(d, A, P, dir, base) : null, N = d.c.length, s = new Array(N), info = new Array(N), i;
    for (i = 0; i < N; i++) {
      var x = a ? a.s[i] : 0, y = b ? b.s[i] : 0; s[i] = Math.max(x, y);
      var ia = a ? a.info[i] : null, ib = b ? b.info[i] : null;
      info[i] = ia || ib ? { s: ia, m: ib, active: !!((ia && ia.active) || (ib && ib.active)) } : null;
    }
    return { s: s, info: info };
  }
  // ---- 패닉 점수: 가격 변동(ATR 배수)과 거래량 배수를 같이 본다. 조건이 끝나도 cool봉 동안 서서히 줄어든다
  function panicScore(d, P, dir, base) {
    var N = d.c.length, out = new Array(N), info = new Array(N), last = -1e9, i, j, rs = P.rk > 0 ? B.rsi(d.c, P.rp) : null;
    for (i = 0; i < N; i++) {
      var chg = 0, vm = 0, raw = 0;
      if (i >= P.pw && base.a[i] != null && base.va[i] != null && base.va[i] > 0) {
        chg = (d.c[i] - d.c[i - P.pw]) / base.a[i];
        for (j = i - P.pw + 1; j <= i; j++) vm = Math.max(vm, d.v[j] / base.va[i]);
        raw = Math.sqrt(cl((dir === 'down' ? -chg : chg) / P.pk) * cl(vm / P.pv));
        if (rs && rs[i] != null) { var rc = dir === 'down' ? (50 - rs[i]) / (50 - P.rk) : (rs[i] - 50) / (50 - P.rk); raw = Math.pow(raw * raw * Math.max(0.02, cl(rc)), 1 / 3); }
      }
      if (raw >= 0.999) last = i;
      out[i] = Math.max(raw, P.cool > 0 ? cl(1 - (i - last) / (P.cool + 1)) : 0);
      info[i] = { chg: chg, vm: vm, rsi: rs ? rs[i] : null };
    }
    return { s: out, info: info };
  }

  // ---- 200선 이탈 기간: 봉마다 방향(+1 위 / -1 아래), 머문 시간, 등급, 세기(0~1)
  function durEffect(d, P, A, vol) {
    var N = d.c.length, s200 = B.sma(d.c, 200), ht = B.holdTiers(d, s200, { tol: P.tol, h1: P.h1, h2: P.h2, h3: P.h3 }), ev = ht.ev, j = 0, lastTier = null, i;
    var out = { side: new Array(N), hours: new Array(N), tier: new Array(N), str: new Array(N), dist: new Array(N), distX: new Array(N), vol: vol, dstr: new Array(N), dside: new Array(N) }, ST = { 0: 0, 1: P.s1 / 100, 2: P.s2 / 100, 3: P.s3 / 100 };
    function tierOf(h) { return h >= P.h1 ? 1 : h >= P.h2 ? 2 : h >= P.h3 ? 3 : 0; }
    for (i = 0; i < N; i++) {      // 200선과의 거리(%): 멀수록 세기가 커진다 (dmin% 이하는 0, dmax% 이상은 100%)
      var dp = s200[i] == null ? 0 : (d.c[i] / s200[i] - 1) * 100, ad = Math.abs(dp) / vol[i];
      out.dist[i] = dp; out.distX[i] = dp / vol[i]; out.dside[i] = dp < 0 ? -1 : dp > 0 ? 1 : 0; out.dstr[i] = P.dist && s200[i] != null && P.dmax > P.dmin ? cl((ad - P.dmin) / (P.dmax - P.dmin)) : 0;
    }
    for (i = 0; i < N; i++) {
      if (ht.hold[i] == null) { out.side[i] = 0; out.hours[i] = 0; out.tier[i] = 0; out.str[i] = 0; continue; }
      while (j < ev.length && ev[j].i <= i) { lastTier = ev[j].tier; j++; }
      out.side[i] = ht.hold[i] > 0 ? 1 : -1; out.hours[i] = Math.abs(ht.hold[i]);
      out.tier[i] = P.basis === 'before' && lastTier !== null ? lastTier : tierOf(out.hours[i]);
      out.str[i] = ST[out.tier[i]];
    }
    // 회복 신호: 200선 아래(위)로 1티어 이상 머문 뒤, 가격이 엘리게이터 2번째 선(이빨) 위(아래)에서 연속 마감한 시간
    var sec = N > 1 ? d.t[1] - d.t[0] : 300, run = 0; out.rdir = new Array(N); out.rhold = new Array(N);
    for (i = 0; i < N; i++) {
      var armed = out.side[i] !== 0 && out.hours[i] >= P.h1, tt = A && A.teeth[i];
      if (!armed || tt == null) { run = 0; out.rdir[i] = 0; out.rhold[i] = 0; continue; }
      if (out.side[i] < 0 ? d.c[i] > tt : d.c[i] < tt) run++; else run = 0;
      out.rdir[i] = out.side[i]; out.rhold[i] = run * sec / 3600;
    }
    return out;
  }
  // 거래량 가중 밴드 중앙선의 영향
  function vwbMult(cv, vb, d, j, vol) {
    var mu = {}, col = {}, dst = {}, st = vb.st[j], tl = vb.tl[j], dp = tl ? (d.c[j] / tl - 1) * 100 : 0, ad = Math.abs(dp) / vol[j],
        ds = cv.dist && tl && cv.dmax > cv.dmin ? cl((ad - cv.dmin) / (cv.dmax - cv.dmin)) : 0, ss = cv.ss / 100;
    KEYS.forEach(function (x) {
      col[x] = st ? Math.max(0, 1 + cv['b_' + (st < 0 ? x : MIRROR[x])] / 100 * ss) : 1;
      dst[x] = ds > 0 ? Math.max(0, 1 + cv['b_' + (dp < 0 ? x : MIRROR[x])] / 100 * ds) : 1;
      mu[x] = col[x] * dst[x];
    });
    return { mult: mu, color: col, distM: dst, st: st, dist: dp, dstr: ds };
  }
  // 봉 j의 점수에 곱할 값: (1 + b×이탈 기간 세기) × (1 + b×200선 거리 세기). b는 200선 아래 기준값이고 위일 때는 좌우 대칭
  function durParts(cd, du, j) {
    var P = { dur: {}, dist: {}, rec: {} };
    KEYS.forEach(function (x) {
      P.dur[x] = du.side[j] && du.str[j] > 0 ? Math.max(0, 1 + cd['b_' + (du.side[j] < 0 ? x : MIRROR[x])] / 100 * du.str[j]) : 1;
      P.dist[x] = du.dside[j] && du.dstr[j] > 0 ? Math.max(0, 1 + cd['b_' + (du.dside[j] < 0 ? x : MIRROR[x])] / 100 * du.dstr[j]) : 1;
      P.rec[x] = 1;
    });
    if (cd.rec && du.rdir[j] && du.rhold[j] >= cd.rh) {      // 회복 신호: 같은 방향 원웨이를 한 번 깎고, 그 뒤 1시간마다 같은 방향 비율을 계속 깎는다
      var dn = du.rdir[j] < 0, one = dn ? 'downOne' : 'upOne', side = dn ? ['panicSell', 'downOne', 'down'] : ['panicBuy', 'upOne', 'up'], extra = Math.floor(du.rhold[j] - cd.rh + 1e-9);
      P.rec[one] *= Math.max(0, 1 - cd.ra / 100);
      side.forEach(function (x) { P.rec[x] *= Math.pow(Math.max(0, 1 - cd.rr / 100), extra); });
    }
    return P;
  }
  function durMult(cd, du, j) {
    var P = durParts(cd, du, j), mu = {};
    KEYS.forEach(function (x) { mu[x] = P.dur[x] * P.dist[x] * P.rec[x]; });
    return mu;
  }
  // 봉 j 시점의 200선 이탈 기간 요약
  function durAt(res, j) {
    var du = res.du, cd = res.cfg.dur;
    return { vol: du.vol[j], on: cd.on, side: du.side[j], hours: du.hours[j], tier: du.tier[j], str: du.str[j], dist: du.dist[j], dstr: du.dstr[j], distOn: cd.dist, rdir: du.rdir[j], rhold: du.rhold[j], mult: durMult(cd, du, j) };
  }
  // 영향 표: 봉 j 시점에 각 영향이 7개 장세 점수에 곱해지는 값 (꺼진 칸은 모두 1)
  function impact(res, j) {
    var c = res.cfg, one = {}, rows = [], tot = {}, P = durParts(c.dur, res.du, j), V = vwbAt(res, j), R = vrbAt(res, j), x;
    KEYS.forEach(function (k) { one[k] = 1; tot[k] = 1; });
    function row(name, on, mu) { var r = {}; KEYS.forEach(function (k) { r[k] = on ? mu[k] : 1; tot[k] *= r[k]; }); rows.push({ name: name, on: on, mu: r }); }
    row('200선 이탈 기간', c.dur.on, P.dur);
    row('200선과의 거리', c.dur.on && c.dur.dist, P.dist);
    row('회복 신호 (이빨선)', c.dur.on && c.dur.rec, P.rec);
    row('밴드 중앙선 색', c.vwb.on, V.color);
    row('밴드 중앙선 거리', c.vwb.on && c.vwb.dist, V.distM);
    var vm = {}; KEYS.forEach(function (k) { vm[k] = 1; }); if (R.on) { vm.panicSell = R.mdn; vm.downOne = R.mdn; vm.panicBuy = R.mup; vm.upOne = R.mup; }
    row('V자 반등', R.on, vm);
    return { rows: rows, total: tot };
  }
  function vrbAt(res, j) {
    var v = res.vr, P = res.cfg.vrb; if (!v) return { on: false };
    return { on: true, rdn: v.rdn[j], rup: v.rup[j], hdn: v.hdn[j], hup: v.hup[j], mdn: v.mdn[j], mup: v.mup[j], P: P };
  }
  function vwbAt(res, j) { var r = vwbMult(res.cfg.vwb, res.vb, res.dd, j, res.base.vol); r.distX = r.dist / res.base.vol[j]; r.on = res.cfg.vwb.on; return r; }
  function analyse(d, cfgIn) {
    var cfg = merge(cfgIn), N = d.c.length, A = B.alligator(d), i, k, key;
    var base = { a: B.atr(d, 14), s20: B.sma(d.c, 20), s50: B.sma(d.c, 50), va: B.sma(d.v, 20), vl: B.sma(d.v, 100), vol: volPct(d, cfg.common) };
    var NONE = []; for (i = 0; i < N; i++) NONE.push({ s: 'none', ev: null });
    var Rdn = cfg.downOne.on && cfg.downOne.short ? B.regime(d, A, Object.assign({}, cfg.downOne, { only: 'down' })) : NONE,
        Rup = cfg.upOne.on && cfg.upOne.short ? B.regime(d, A, Object.assign({}, cfg.upOne, { only: 'up' })) : NONE;
    var S = {}, info = {};
    var o1 = oneway(d, A, cfg.downOne, 'down', Rdn, base), o2 = oneway(d, A, cfg.upOne, 'up', Rup, base);
    S.downOne = o1.s; info.downOne = o1.info; S.upOne = o2.s; info.upOne = o2.info;
    var p1 = panicScore(d, cfg.panicSell, 'down', base), p2 = panicScore(d, cfg.panicBuy, 'up', base);
    S.panicSell = p1.s; info.panicSell = p1.info; S.panicBuy = p2.s; info.panicBuy = p2.info;
    S.down = []; S.up = []; S.range = []; info.trend = [];
    var fAvg = (cfg.down.flat + cfg.up.flat) / 2;
    for (i = 0; i < N; i++) {
      if (base.s50[i] == null || base.a[i] == null) { S.down.push(0); S.up.push(0); S.range.push(0.5); info.trend.push(null); continue; }
      var gap = (base.s20[i] - base.s50[i]) / base.a[i];
      S.down.push(cl(-gap / cfg.down.flat) * (d.c[i] < base.s50[i] ? 1 : 0.5));
      S.up.push(cl(gap / cfg.up.flat) * (d.c[i] > base.s50[i] ? 1 : 0.5));
      S.range.push(cl(1 - Math.abs(gap) / fAvg));
      info.trend.push({ gap: gap, below: d.c[i] < base.s50[i] });
    }
    // 원웨이는 하락장(상승장)의 극단이라서, 원웨이 점수가 높으면 같은 방향 일반 장세 점수를 깎아 둘이 겹쳐 이기지 못하는 일을 막는다
    for (i = 0; i < N; i++) { S.down[i] *= 1 - 0.7 * S.downOne[i]; S.up[i] *= 1 - 0.7 * S.upOne[i]; S.range[i] *= 1 - 0.5 * Math.max(S.downOne[i], S.upOne[i]); }
    // 200선 이탈 기간의 영향: 등급 세기만큼 각 장세 점수에 (1 + b×세기)를 곱한다. 점수가 0이면 그대로 0(없는 근거를 만들지는 않는다)
    var du = durEffect(d, cfg.dur, A, base.vol), vb = B.vwb(d, { len: cfg.vwb.len, smooth: cfg.vwb.smooth, mult: cfg.vwb.mult });
    if (cfg.dur.on) {
      for (i = 0; i < N; i++) {
        var mu = durMult(cfg.dur, du, i);
        KEYS.forEach(function (x) { S[x][i] *= mu[x]; });
      }
    }
    if (cfg.vwb.on) {
      for (i = 0; i < N; i++) {
        var vm = vwbMult(cfg.vwb, vb, d, i, base.vol).mult;
        KEYS.forEach(function (x) { S[x][i] *= vm[x]; });
      }
    }
    var vr = cfg.vrb.on ? vrebound(d, cfg.vrb, base) : null;
    if (vr) for (i = 0; i < N; i++) { S.panicSell[i] *= vr.mdn[i]; S.downOne[i] *= vr.mdn[i]; S.panicBuy[i] *= vr.mup[i]; S.upOne[i] *= vr.mup[i]; }
    // 비율로 바꾸기: 켜진 칸만, 점수+0.03 을 합 1로. 그다음 EMA로 부드럽게
    var W = {}, prev = null, cm = cfg.common, UPF = { up: 1, upOne: 1 }, DNF = { down: 1, downOne: 1, panicSell: 1 },
        al = function (n) { return n > 1 ? 2 / (n + 1) : 1; }, alpha = {};
    // 상승 계열은 천천히(길게 부드럽게), 하락 계열은 빠르게 바뀌게 한다. asym을 끄면 전부 smooth 하나로 같다.
    KEYS.forEach(function (x) { alpha[x] = al(cm.asym ? (UPF[x] ? cm.smUp : DNF[x] ? cm.smDn : cm.smooth) : cm.smooth); });
    KEYS.forEach(function (x) { W[x] = new Array(N); });
    var labels = new Array(N), prevLab = null;
    for (i = 0; i < N; i++) {
      var sum = 0, cur = {};
      KEYS.forEach(function (x) { cur[x] = cfg[x].on ? S[x][i] + 0.03 : 0; sum += cur[x]; });
      KEYS.forEach(function (x) { cur[x] = sum > 0 ? cur[x] / sum : 0; if (prev) cur[x] = alpha[x] * cur[x] + (1 - alpha[x]) * prev[x]; W[x][i] = cur[x]; });
      prev = cur;
      if (sum === 0) { labels[i] = 'none'; prevLab = null; continue; }
      var best = null;
      PRI.forEach(function (x) { if (cfg[x].on && (best === null || cur[x] > cur[best] + 1e-12)) best = x; });
      if (prevLab && cfg[prevLab].on && cur[prevLab] + (cm.asym ? (UPF[prevLab] ? cm.stUp : DNF[prevLab] ? cm.stDn : cm.stick) : cm.stick) >= cur[best]) best = prevLab;   // 박빙이면 직전 장세 유지(깜빡임 방지)
      labels[i] = prevLab = best;
    }
    var ev = [];
    for (i = 1; i < N; i++) if (labels[i] !== labels[i - 1]) ev.push({ i: i, from: labels[i - 1], to: labels[i] });
    return { bph: N > 1 ? 3600 / (d.t[1] - d.t[0]) : 12, cfg: cfg, A: A, base: base, S: S, W: W, labels: labels, ev: ev, info: info, du: du, vb: vb, vr: vr, dd: d, dur: durAt({ cfg: cfg, du: du }, N - 1), R: { down: Rdn, up: Rup } };
  }

  // 대표 장세 옆에 붙일 주의 문구: 최근 wh시간 사이 비율이 wr%p 이상 오르고 지금 12% 이상인 장세를 알려 준다. 대표 장세가 빠르게 줄고 있으면 그것도 알려 준다
  function watch(res, i) {
    var c = res.cfg.common, nb = Math.max(1, Math.round(c.wh * (res.bph || 12))), j = Math.max(0, i - nb), cur = res.labels[i], out = [], L = B.LABELS, rise = c.wr / 100;
    if (c.wh <= 0 || i - j < 1) return out;
    function pc(x) { return Math.round(x * 100); }
    KEYS.forEach(function (k) {
      if (!res.cfg[k].on || k === cur) return;
      var a = res.W[k][j], b = res.W[k][i];
      if (b - a >= rise && b >= 0.12) out.push({ key: k, d: b - a, t: L[k].name + ' 비율이 ' + c.wh + '시간 전 ' + pc(a) + '% → 지금 ' + pc(b) + '%로 높아지고 있어요 · ' + L[k].guide.replace(' (임시 기준)', '') });
    });
    out.sort(function (a, b) { return b.d - a.d; });
    out = out.slice(0, 2);
    if (cur !== 'none' && res.cfg[cur].on && res.W[cur][j] - res.W[cur][i] >= rise * 1.5) out.push({ key: cur, d: 0, t: L[cur].name + ' 비율이 ' + c.wh + '시간 전 ' + pc(res.W[cur][j]) + '% → 지금 ' + pc(res.W[cur][i]) + '%로 줄고 있어요 · 장세가 바뀔 수 있어요' });
    return out;
  }
  // 복합 장세: 횡보장과 하락장(상승장)이 1·2위이고 2위 비율이 1위의 mx% 이상이면 '횡보 하락장'(횡보 상승장)으로 부른다. 대표 장세(label)는 그대로 두고 이름만 덧붙인다.
  function mixAt(res, i) {
    var c = res.cfg, mx = c.common.mx, L = B.LABELS, rows = KEYS.filter(function (k) { return c[k].on; }).sort(function (a, b) { return res.W[b][i] - res.W[a][i]; }), a = rows[0], b = rows[1];
    if (!(mx > 0) || !a || !b || res.labels[i] === 'none' || res.W[a][i] <= 0 || res.W[b][i] < res.W[a][i] * mx / 100) return null;
    var p = [a, b].sort().join('|');
    if (p === 'down|range') return { key: 'rangeDown', name: '횡보 하락장', color: L.down.color, guide: '박스 안에서 흔들리며 아래로 기운 장 · 저항 자리 숏 위주, 박스 하단 이탈 주의 (임시 기준)', a: a, b: b };
    if (p === 'range|up') return { key: 'rangeUp', name: '횡보 상승장', color: L.up.color, guide: '박스 안에서 흔들리며 위로 기운 장 · 지지 자리 롱 위주, 박스 상단 이탈 주의 (임시 기준)', a: a, b: b };
    return null;
  }
  // 마지막 봉 기준으로, 각 칸의 기준에 지금 값이 얼마인지 글로 풀어 준다 (칸을 펼쳤을 때 보여줌)
  function explain(res, idx) {
    var i = idx == null ? res.labels.length - 1 : idx, c = res.cfg, o = {}, f1 = function (x) { return (Math.round(x * 10) / 10).toFixed(1); };
    ['panicSell', 'panicBuy'].forEach(function (k) {
      var x = res.info[k][i], P = c[k], sg = k === 'panicSell' ? -1 : 1;
      o[k] = x ? [{ t: '최근 ' + P.pw + '봉 가격 변동 ' + f1(x.chg) + ' ATR (기준 ' + (sg * P.pk) + ')', ok: sg * x.chg >= P.pk }, { t: '거래량 최대 ' + f1(x.vm) + '배 (기준 ' + P.pv + '배)', ok: x.vm >= P.pv }].concat(P.rk > 0 && x.rsi != null ? [{ t: 'RSI(' + P.rp + ') ' + f1(x.rsi) + ' (기준 ' + (sg < 0 ? P.rk + ' 이하' : (100 - P.rk) + ' 이상') + ')', ok: sg < 0 ? x.rsi <= P.rk : x.rsi >= 100 - P.rk }] : []) : [];
    });
    ['downOne', 'upOne'].forEach(function (k) {
      var X = res.info[k][i], P = c[k], dn = k === 'downOne', L = [], x;
      if (!X) { o[k] = P.short || P.multi ? [] : [{ t: '기준이 모두 꺼져 있어요 (며칠 단위 또는 12봉 기준을 켜세요)', ok: false }]; return; }
      if (X.m) {
        x = X.m; var sg = dn ? -1 : 1;
        L.push({ t: P.rh + '시간 수익률 ' + f1(x.ret * sg) + '% = 변동성의 ' + f1(x.ret * sg / x.vp) + '배 (기준 ' + (sg * P.rx) + '배 ≈ ' + f1(sg * P.rx * x.vp) + '%)', ok: x.ret / x.vp >= P.rx });
        L.push({ t: '24시간 고점 대비 ' + (dn ? '낙폭 ' : '상승 ') + f1(x.dd * sg) + '% = 변동성의 ' + f1(x.dd * sg / x.vp) + '배 (기준 ' + (sg * P.dx) + '배 ≈ ' + f1(sg * P.dx * x.vp) + '%)', ok: x.dd / x.vp >= P.dx });
        L.push({ t: '24시간 중 세 선 ' + (dn ? '아래' : '위') + ' 마감 ' + Math.round(x.fr * 100) + '% (기준 ' + Math.round(P.bf * 100) + '%)', ok: x.fr >= P.bf });
        L.push({ t: '24시간 거래량 7일 평균의 ' + f1(x.vr) + '배 (기준 ' + P.vh + '배)', ok: x.vr >= P.vh });
        if (P.rk > 0 && x.rsi != null) L.push({ t: '느린 RSI(' + P.rn + ') ' + f1(x.rsi) + ' (기준 ' + (dn ? P.rk + ' 이하' : (100 - P.rk) + ' 이상') + ')', ok: dn ? x.rsi <= P.rk : x.rsi >= 100 - P.rk });
        L.push({ t: x.active ? '며칠 단위 원웨이 진행 중 (20이평 ' + (dn ? '위' : '아래') + ' 마감 ' + P.eh + '시간이면 해제)' : '며칠 단위 점수 ' + Math.round(x.soft * 100) + '% (' + Math.round(P.th * 100) + '% 이상이면 시작)', ok: x.active });
      }
      if (X.s) {
        x = X.s;
        L.push({ t: '[12봉] 최근 ' + P.n + '봉 중 세 선 ' + (dn ? '아래' : '위') + '에서 마감 ' + x.cnt + '봉 (기준 ' + P.m + '봉)', ok: x.cnt >= P.m });
        if (P.sk > 0) L.push({ t: '[12봉] 턱 기울기 ' + f1(x.steep) + ' ATR/12봉 (기준 ' + P.sk + ')', ok: x.steep >= P.sk });
        if (P.gk > 0) L.push({ t: '[12봉] 입 벌림 ' + f1(x.wide) + ' ATR (기준 ' + P.gk + ')', ok: x.wide >= P.gk });
        if (P.vk > 0) L.push({ t: '[12봉] 거래량 평소의 ' + f1(x.vol) + '배 (기준 ' + P.vk + '배)', ok: x.vol >= P.vk });
        if (P.order) L.push({ t: '[12봉] 선 순서 ' + (x.ord ? '정렬됨' : '정렬 안 됨'), ok: x.ord });
        L.push({ t: x.active ? '[12봉] 원웨이 진행 중 (턱 돌파 시 해제)' : '[12봉] 지금 원웨이 아님', ok: x.active });
      }
      o[k] = L;
    });
    var tr = res.info.trend[i];
    o.down = tr ? [{ t: '20·50이평 간격 ' + f1(tr.gap) + ' ATR (기준 -' + c.down.flat + ')', ok: tr.gap <= -c.down.flat }, { t: '가격이 50이평 ' + (tr.below ? '아래' : '위'), ok: tr.below }] : [];
    o.up = tr ? [{ t: '20·50이평 간격 ' + f1(tr.gap) + ' ATR (기준 +' + c.up.flat + ')', ok: tr.gap >= c.up.flat }, { t: '가격이 50이평 ' + (tr.below ? '아래' : '위'), ok: !tr.below }] : [];
    o.range = tr ? [{ t: '20·50이평 간격 ' + f1(Math.abs(tr.gap)) + ' ATR (작을수록 횡보)', ok: Math.abs(tr.gap) < (c.down.flat + c.up.flat) / 2 }] : [];
    var D = durAt(res, i), nm = B.LABELS;
    if (!D || !D.side) o.dur = [{ t: '200선 계산에는 200봉이 필요해요 (과거를 더 불러오세요)', ok: false }];
    else {
      var hh = D.hours >= 48 ? f1(D.hours / 24) + '일' : f1(D.hours) + '시간';
      o.dur = [{ t: '가격이 200선 ' + (D.side > 0 ? '위' : '아래') + '에 ' + hh + '째 (' + (D.tier ? D.tier + '티어, 세기 ' + Math.round(D.str * 100) + '%' : '12시간 미만이라 영향 없음') + ')', ok: D.tier > 0 }];
      if (D.distOn) o.dur.push({ t: '200선과의 거리 ' + (D.dist >= 0 ? '+' : '') + f1(D.dist) + '% = 변동성(하루 고저폭 ' + f1(D.vol) + '%)의 ' + f1(Math.abs(D.dist) / D.vol) + '배 (' + c.dur.dmin + '배 이하 영향 없음, ' + c.dur.dmax + '배 이상 최대) → 세기 ' + Math.round(D.dstr * 100) + '%', ok: D.dstr > 0 });
      if (c.dur.rec) o.dur.push(D.rdir ? { t: '1티어 이상 뒤 이빨선 ' + (D.rdir < 0 ? '위' : '아래') + ' 연속 마감 ' + f1(D.rhold) + '시간째 (' + c.dur.rh + '시간 이상이면 ' + (D.rdir < 0 ? '하락' : '상승') + ' 원웨이 −' + c.dur.ra + '%, 이후 1시간마다 같은 방향 −' + c.dur.rr + '%)', ok: D.rhold >= c.dur.rh } : { t: '회복 신호 대기 중 (200선 1티어 이상 뒤에 이빨선을 되찾으면 시작)', ok: false });
      if (D.on && (D.str > 0 || D.dstr > 0 || D.rdir)) o.dur.push({ t: '지금 곱해지는 값: ' + B.KEYS.map(function (k) { return nm[k].name + ' ×' + (Math.round(D.mult[k] * 100) / 100); }).join(' · '), ok: true });
      if (!D.on) o.dur.push({ t: '꺼져 있어서 점수에 반영되지 않아요', ok: false });
    }
    var V = vwbAt(res, i), cv = c.vwb, nmv = B.LABELS;
    o.vwb = [{ t: '중앙선 색: ' + (V.st > 0 ? '민트(상승)' : V.st < 0 ? '보라(하락)' : '미정(회색)'), ok: V.st !== 0 }];
    if (cv.dist) o.vwb.push({ t: '가격과 중앙선의 거리 ' + (V.dist >= 0 ? '+' : '') + f1(V.dist) + '% = 변동성의 ' + f1(Math.abs(V.distX)) + '배 (' + cv.dmin + '배 이하 영향 없음, ' + cv.dmax + '배 이상 최대) → 세기 ' + Math.round(V.dstr * 100) + '%', ok: V.dstr > 0 });
    o.vwb.push(cv.on ? { t: '지금 곱해지는 값: ' + B.KEYS.map(function (k) { return nmv[k].name + ' ×' + (Math.round(V.mult[k] * 100) / 100); }).join(' · '), ok: true } : { t: '꺼져 있어서 점수에 반영되지 않아요', ok: false });
    var R = vrbAt(res, i), cr = c.vrb;
    if (!R.on) o.vrb = [{ t: '꺼져 있어서 점수에 반영되지 않아요', ok: false }];
    else {
      o.vrb = [{ t: '급락 뒤 반등: ' + cr.lh + '시간 고점→저점을 ' + Math.round(R.rdn * 100) + '% 되돌림 (기준 ' + cr.rt + '%), 그 위에서 ' + f1(R.hdn) + '시간 (기준 ' + cr.hh + '시간)', ok: R.mdn < 1 },
        { t: '급등 뒤 되돌림: ' + Math.round(R.rup * 100) + '% 되돌림, ' + f1(R.hup) + '시간 버팀', ok: R.mup < 1 }];
      if (R.mdn < 1) o.vrb.push({ t: '→ 하락 원웨이·패닉셀 ×' + (Math.round(R.mdn * 100) / 100), ok: true });
      if (R.mup < 1) o.vrb.push({ t: '→ 상승 원웨이·패닉바이 ×' + (Math.round(R.mup * 100) / 100), ok: true });
      o.vrb.push({ t: '(하락 폭이 변동성의 ' + cr.mn + '배 이상일 때만 판단)', ok: false });
    }
    return o;
  }
  B.DEFAULTS = DEFAULTS; B.defaults = defaults; B.merge = merge; B.analyse = analyse; B.explain = explain; B.durAt = durAt; B.watch = watch; B.vwbAt = vwbAt; B.mixAt = mixAt; B.impact = impact; B.vrbAt = vrbAt;
  if (typeof module !== 'undefined' && module.exports) module.exports = B;
})(typeof window !== 'undefined' ? window : globalThis);
