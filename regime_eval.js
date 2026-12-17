// 장세별 성적표 (RegimeEval) — 전체 합산 대신 '진입 당시 장세'별로 나눠 평가한다. ES5 · 브라우저(trades.html)·node(tools) 공용.
// 입력
//   trades : [{ side:1|-1, e:진입가, x:청산가, fee:왕복 수수료율, lab:진입 당시 장세, t0, t1, why:청산 사유('손절' 등), rt:(선택)순수익률(있으면 가격으로 다시 계산하지 않음), s:(선택)종목 번호 }]
//   series : [{ t:[], c:[], lab:[] }]  봉 시각·종가·그 봉이 마감된 시점의 장세(완성 봉 기준). 종목마다 하나
// 규칙
//   - 진입 장세 = 신호 봉(마감된 봉)의 장세. 벤치마크도 같은 기준: 봉 i 의 수익률은 '봉 i 시작 때 이미 알던 장세' = lab[i-1] 에 넣는다(미래 참조 없음).
//   - 전략 수익률 = 그 장세 거래를 청산 시각 순으로 복리 누적, '단순합'(비복리)도 같이 낸다. 모든 % 값은 % 단위.
//   - 하락 계열(panicSell·downOne·down): 벤치마크 = 단순 숏 보유 -(종가/직전 종가-1) 복리 / 횡보: 0 / 상승 계열(up·upOne·panicBuy): 단순 롱 보유
//   - 거래 < minTrades(30) 이면 status = INSUFFICIENT_DATA (수치는 계산하되 참고용)
(function (root) {
  var KEYS = ['panicSell', 'downOne', 'down', 'range', 'up', 'upOne', 'panicBuy'];
  var G3 = { panicSell: '하락', downOne: '하락', down: '하락', range: '횡보', up: '상승', upOne: '상승', panicBuy: '상승' };
  var FAM = { '하락': 'down', '횡보': 'range', '상승': 'up' };
  var STOPS = { '손절': 1, 'STOP': 1, 'SL': 1, 'stop': 1 };

  function compound(a) { var e = 1, i; for (i = 0; i < a.length; i++) e *= 1 + a[i]; return e - 1; }
  function simple(a) { var s = 0, i; for (i = 0; i < a.length; i++) s += a[i]; return s; }
  function mdd(a) { var e = 1, pk = 1, w = 0, i; for (i = 0; i < a.length; i++) { e *= 1 + a[i]; if (e > pk) pk = e; if (pk > 0 && (pk - e) / pk > w) w = (pk - e) / pk; } return w; }
  function avg(a) { return a.length ? simple(a) / a.length : 0; }
  function tradeRet(t) {
    if (t.rt != null) return t.rt;
    return t.side * (t.x / t.e - 1) - (t.fee || 0);
  }
  function group(lab, mode) { return mode === 3 ? (G3[lab] || lab) : lab; }
  function family(g) { return FAM[g] || FAM[G3[g]] || 'range'; }

  function evaluate(o) {
    var mode = o.mode === 3 ? 3 : 7, minN = o.minTrades || 30, win = o.win || 12, series = o.series || [], from = o.from || 0, to = o.to || Infinity;
    var names = mode === 3 ? ['하락', '횡보', '상승'] : KEYS, rows = [], gi, i, k;
    var T = (o.trades || []).map(function (t) { return { t: t, r: tradeRet(t), g: group(t.lab, mode) }; });

    for (gi = 0; gi < names.length; gi++) {
      var g = names[gi], fam = family(g), ts = T.filter(function (x) { return x.g === g; }).sort(function (a, b) { return a.t.t1 - b.t.t1; }), rets = ts.map(function (x) { return x.r; });
      var n = ts.length, win_ = 0, los = 0, fee = 0;
      for (i = 0; i < n; i++) { if (rets[i] > 0) win_ += rets[i]; else if (rets[i] < 0) los += rets[i]; fee += ts[i].t.fee || 0; }
      var bc = [], bs = [], bm = [];                      // 종목별 벤치마크 → 평균
      if (fam !== 'range') for (k = 0; k < series.length; k++) {
        var S = series[k], br = [], sgn = fam === 'down' ? -1 : 1;
        for (i = 1; i < S.c.length; i++) if (S.t[i] >= from && S.t[i] < to && group(S.lab[i - 1], mode) === g) br.push(sgn * (S.c[i] / S.c[i - 1] - 1));
        bc.push(compound(br)); bs.push(simple(br)); bm.push(fam === 'up' ? mdd(br) : 0);
      }
      var strat = compound(rets), bench = bc.length ? avg(bc) : 0, benchM = bm.length ? avg(bm) : 0, sm = mdd(rets);
      var row = { name: g, family: fam, n: n, status: n < minN ? 'INSUFFICIENT_DATA' : 'OK', ret: strat * 100, bench: bench * 100, alpha: (strat - bench) * 100,
        retSum: simple(rets) * 100, benchSum: (bs.length ? avg(bs) : 0) * 100,
        pf: los < 0 ? Math.abs(win_ / los) : (win_ > 0 ? Infinity : null), mdd: sm * 100, feeDrag: win_ > 0 ? fee / win_ * 100 : null, whipsaw: null, mddRatio: null };
      if (fam === 'down') {   // 숏 거래 중 손절로 끝난 비율. 사유(why)가 없으면 추측하지 않고 비움
        var sh = ts.filter(function (x) { return x.t.side < 0; }), known = sh.every(function (x) { return x.t.why != null; });
        if (sh.length && known) row.whipsaw = sh.filter(function (x) { return STOPS[x.t.why]; }).length / sh.length * 100;
      }
      if (fam === 'up') row.mddRatio = benchM > 0 ? sm / benchM : null;   // 0.5 이하일수록 방어력 좋음
      rows.push(row);
    }

    // 전환 구간: 장세가 바뀐 봉에서 과거 win 봉 안에 손실로 청산된 거래의 평균 손실률(거래당 한 번만 센다)
    var seen = [], nTr = 0;
    for (k = 0; k < series.length; k++) {
      var Sx = series[k], inK = T.filter(function (x) { return (x.t.s || 0) === k && x.r < 0; });
      for (i = 1; i < Sx.lab.length; i++) {
        if (Sx.lab[i] === Sx.lab[i - 1] || Sx.t[i] < from || Sx.t[i] >= to) continue;
        nTr++;
        var lo = Sx.t[Math.max(0, i - win)], hi = Sx.t[i];
        inK.forEach(function (x) { if (x.t.t1 >= lo && x.t.t1 <= hi && seen.indexOf(x) < 0) seen.push(x); });
      }
    }
    return { mode: mode, minTrades: minN, rows: rows, transition: { count: nTr, win: win, trades: seen.length, avgLoss: seen.length ? avg(seen.map(function (x) { return x.r; })) * 100 : null } };
  }

  function f(v, d, suf) { if (v == null) return '-'; if (v === Infinity) return 'inf'; return v.toFixed(d == null ? 2 : d) + (suf || ''); }
  function pad(s, n) { s = String(s); while (s.length < n) s += ' '; return s; }
  function text(res) {
    var H = ['장세', '거래', '상태', '전략%', '벤치%', 'Alpha%', '전략합%', '벤치합%', 'PF', 'MDD%', '수수료비중%', '휩쏘%', 'MDD비율'], R = [H];
    res.rows.forEach(function (r) { R.push([r.name, r.n, r.status, f(r.ret), f(r.bench), f(r.alpha), f(r.retSum), f(r.benchSum), f(r.pf), f(r.mdd), f(r.feeDrag), f(r.whipsaw, 1), f(r.mddRatio)]); });
    var w = H.map(function (_, c) { return Math.max.apply(null, R.map(function (r) { return String(r[c]).length + (c === 0 || c === 2 ? 0 : 0); })); });
    var out = R.map(function (r) { return r.map(function (x, c) { return pad(x, w[c]); }).join('  '); }), t = res.transition;
    out.push('', '전환 구간 리스크: 장세 전환 ' + t.count + '회 · 전환 직전 ' + t.win + '봉 안에 손실 청산 ' + t.trades + '건 · 평균 손실률 ' + f(t.avgLoss) + '%');
    out.push('※ INSUFFICIENT_DATA = 거래 ' + res.minTrades + '건 미만(수치는 참고만). 벤치마크: 하락 계열=단순 숏 보유, 횡보=0, 상승 계열=단순 롱 보유. MDD비율 ≤0.5 면 롱 보유보다 낙폭이 절반 이하.');
    return out.join('\n');
  }

  var API = { evaluate: evaluate, text: text, KEYS: KEYS, G3: G3 };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.RegimeEval = API;
})(typeof window !== 'undefined' ? window : this);
