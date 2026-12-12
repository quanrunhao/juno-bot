/* Juno Bot 장세 비율(원 그래프): 7개 상태가 각각 0~1 점수를 내고, 켜져 있는 상태끼리 합이 1이 되게 비율로 바꾼다.
   점수는 "확률"이 아니라 기준에 얼마나 가까운가를 나타낸다. 가장 큰 조각이 지금 장세. 옛 브라우저용 문법. */
(function (root) {
  'use strict';
  var B = (typeof module !== 'undefined' && module.exports) ? require('./core.js') : root.JunoBot;
  var KEYS = ['panicSell', 'downOne', 'down', 'range', 'up', 'upOne', 'panicBuy'];   // 화면에 보이는 순서
  var PRI = ['panicSell', 'panicBuy', 'downOne', 'upOne', 'down', 'up', 'range'];     // 점수가 같을 때의 우선순위
  var ONE = { n: 12, m: 10, order: true, sk: 3.25, gk: 2, vk: 2.2, cool: 12, minMin: 30, brk: 'close', hold: 1 };
  var DEFAULTS = {
    panicSell: { on: true, open: false, pw: 6, pk: 5, pv: 3, cool: 6 },
    downOne: Object.assign({ on: true, open: false }, ONE),
    down: { on: true, open: false, flat: 1 },
    range: { on: true, open: false },
    up: { on: true, open: false, flat: 1 },
    upOne: Object.assign({ on: true, open: false }, ONE),
    panicBuy: { on: true, open: false, pw: 6, pk: 5, pv: 3, cool: 6 },
    common: { smooth: 3, stick: 0.1 }
  };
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

  // ---- 원웨이 점수(한 방향): 기준 5개가 각각 얼마나 가까운지의 기하평균. 이미 시작된 원웨이는 0.85 이상으로 유지(해제 규칙이 끝낼 때까지)
  function onewayScore(d, A, P, dir, R, base) {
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
      var comp = [cl(cnt / P.m), P.sk > 0 ? cl(steep / P.sk) : 1, P.gk > 0 ? cl(wide / P.gk) : 1, P.vk > 0 ? cl(vol / P.vk) : 1, P.order ? (ord ? 1 : 0.3) : 1], g = 1;
      for (k = 0; k < comp.length; k++) g *= Math.max(0.02, comp[k]);
      var soft = Math.pow(g, 1 / comp.length);
      out[i] = R[i].s === dir ? Math.max(soft, 0.85) : soft * 0.9;
      info[i] = { cnt: cnt, steep: steep, wide: wide, vol: vol, ord: ord, active: R[i].s === dir };
    }
    return { s: out, info: info };
  }
  // ---- 패닉 점수: 가격 변동(ATR 배수)과 거래량 배수를 같이 본다. 조건이 끝나도 cool봉 동안 서서히 줄어든다
  function panicScore(d, P, dir, base) {
    var N = d.c.length, out = new Array(N), info = new Array(N), last = -1e9, i, j;
    for (i = 0; i < N; i++) {
      var chg = 0, vm = 0, raw = 0;
      if (i >= P.pw && base.a[i] != null && base.va[i] != null && base.va[i] > 0) {
        chg = (d.c[i] - d.c[i - P.pw]) / base.a[i];
        for (j = i - P.pw + 1; j <= i; j++) vm = Math.max(vm, d.v[j] / base.va[i]);
        raw = Math.sqrt(cl((dir === 'down' ? -chg : chg) / P.pk) * cl(vm / P.pv));
      }
      if (raw >= 0.999) last = i;
      out[i] = Math.max(raw, P.cool > 0 ? cl(1 - (i - last) / (P.cool + 1)) : 0);
      info[i] = { chg: chg, vm: vm };
    }
    return { s: out, info: info };
  }

  function analyse(d, cfgIn) {
    var cfg = merge(cfgIn), N = d.c.length, A = B.alligator(d), i, k, key;
    var base = { a: B.atr(d, 14), s20: B.sma(d.c, 20), s50: B.sma(d.c, 50), va: B.sma(d.v, 20), vl: B.sma(d.v, 100) };
    var NONE = []; for (i = 0; i < N; i++) NONE.push({ s: 'none', ev: null });
    var Rdn = cfg.downOne.on ? B.regime(d, A, Object.assign({}, cfg.downOne, { only: 'down' })) : NONE,
        Rup = cfg.upOne.on ? B.regime(d, A, Object.assign({}, cfg.upOne, { only: 'up' })) : NONE;
    var S = {}, info = {};
    var o1 = onewayScore(d, A, cfg.downOne, 'down', Rdn, base), o2 = onewayScore(d, A, cfg.upOne, 'up', Rup, base);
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
    // 비율로 바꾸기: 켜진 칸만, 점수+0.03 을 합 1로. 그다음 EMA로 부드럽게
    var W = {}, alpha = cfg.common.smooth > 1 ? 2 / (cfg.common.smooth + 1) : 1, prev = null;
    KEYS.forEach(function (x) { W[x] = new Array(N); });
    var labels = new Array(N), prevLab = null;
    for (i = 0; i < N; i++) {
      var sum = 0, cur = {};
      KEYS.forEach(function (x) { cur[x] = cfg[x].on ? S[x][i] + 0.03 : 0; sum += cur[x]; });
      KEYS.forEach(function (x) { cur[x] = sum > 0 ? cur[x] / sum : 0; if (prev) cur[x] = alpha * cur[x] + (1 - alpha) * prev[x]; W[x][i] = cur[x]; });
      prev = cur;
      if (sum === 0) { labels[i] = 'none'; prevLab = null; continue; }
      var best = null;
      PRI.forEach(function (x) { if (cfg[x].on && (best === null || cur[x] > cur[best] + 1e-12)) best = x; });
      if (prevLab && cfg[prevLab].on && cur[prevLab] + cfg.common.stick >= cur[best]) best = prevLab;   // 박빙이면 직전 장세 유지(깜빡임 방지)
      labels[i] = prevLab = best;
    }
    var ev = [];
    for (i = 1; i < N; i++) if (labels[i] !== labels[i - 1]) ev.push({ i: i, from: labels[i - 1], to: labels[i] });
    return { cfg: cfg, A: A, base: base, S: S, W: W, labels: labels, ev: ev, info: info, R: { down: Rdn, up: Rup } };
  }

  // 마지막 봉 기준으로, 각 칸의 기준에 지금 값이 얼마인지 글로 풀어 준다 (칸을 펼쳤을 때 보여줌)
  function explain(res) {
    var i = res.labels.length - 1, c = res.cfg, o = {}, f1 = function (x) { return (Math.round(x * 10) / 10).toFixed(1); };
    ['panicSell', 'panicBuy'].forEach(function (k) {
      var x = res.info[k][i], P = c[k], sg = k === 'panicSell' ? -1 : 1;
      o[k] = x ? [{ t: '최근 ' + P.pw + '봉 가격 변동 ' + f1(x.chg) + ' ATR (기준 ' + (sg * P.pk) + ')', ok: sg * x.chg >= P.pk }, { t: '거래량 최대 ' + f1(x.vm) + '배 (기준 ' + P.pv + '배)', ok: x.vm >= P.pv }] : [];
    });
    ['downOne', 'upOne'].forEach(function (k) {
      var x = res.info[k][i], P = c[k], dn = k === 'downOne';
      if (!x) { o[k] = []; return; }
      var L = [{ t: '최근 ' + P.n + '봉 중 세 선 ' + (dn ? '아래' : '위') + '에서 마감 ' + x.cnt + '봉 (기준 ' + P.m + '봉)', ok: x.cnt >= P.m }];
      if (P.sk > 0) L.push({ t: '턱 기울기 ' + f1(x.steep) + ' ATR/12봉 (기준 ' + P.sk + ')', ok: x.steep >= P.sk });
      if (P.gk > 0) L.push({ t: '입 벌림 ' + f1(x.wide) + ' ATR (기준 ' + P.gk + ')', ok: x.wide >= P.gk });
      if (P.vk > 0) L.push({ t: '거래량 평소의 ' + f1(x.vol) + '배 (기준 ' + P.vk + '배)', ok: x.vol >= P.vk });
      if (P.order) L.push({ t: '선 순서 ' + (x.ord ? '정렬됨' : '정렬 안 됨'), ok: x.ord });
      L.push({ t: x.active ? '지금 원웨이 진행 중 (턱 돌파 시 해제)' : '지금 원웨이 아님', ok: x.active });
      o[k] = L;
    });
    var tr = res.info.trend[i];
    o.down = tr ? [{ t: '20·50이평 간격 ' + f1(tr.gap) + ' ATR (기준 -' + c.down.flat + ')', ok: tr.gap <= -c.down.flat }, { t: '가격이 50이평 ' + (tr.below ? '아래' : '위'), ok: tr.below }] : [];
    o.up = tr ? [{ t: '20·50이평 간격 ' + f1(tr.gap) + ' ATR (기준 +' + c.up.flat + ')', ok: tr.gap >= c.up.flat }, { t: '가격이 50이평 ' + (tr.below ? '아래' : '위'), ok: !tr.below }] : [];
    o.range = tr ? [{ t: '20·50이평 간격 ' + f1(Math.abs(tr.gap)) + ' ATR (작을수록 횡보)', ok: Math.abs(tr.gap) < (c.down.flat + c.up.flat) / 2 }] : [];
    return o;
  }
  B.DEFAULTS = DEFAULTS; B.defaults = defaults; B.merge = merge; B.analyse = analyse; B.explain = explain;
  if (typeof module !== 'undefined' && module.exports) module.exports = B;
})(typeof window !== 'undefined' ? window : globalThis);
