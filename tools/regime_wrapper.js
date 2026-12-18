  // ---- JunoRegime: 봉 배열을 넣으면 장세를 돌려주는 겉껍질 ----
  // 입력: 오래된 봉 → 최신 봉 순. 봉은 {t,o,h,l,c,v}(t = 초 또는 밀리초) 배열이거나, 열 묶음 {t:[],o:[],h:[],l:[],c:[],v:[]}.
  // 같은 간격의 봉(5m·15m·1H·4H)이어야 하고, 마감된 봉만 넣을 것(진행 중 봉 금지). 200선 계산에 최소 200봉, 변동성에 30일치가 있으면 안정적.
  function toCols(x) {
    var d = { t: [], o: [], h: [], l: [], c: [], v: [] }, i, r;
    if (x && x.c && !Array.isArray(x[0])) { for (i = 0; i < x.c.length; i++) { d.t.push(x.t[i]); d.o.push(x.o[i]); d.h.push(x.h[i]); d.l.push(x.l[i]); d.c.push(x.c[i]); d.v.push(x.v ? x.v[i] : 0); } }
    else for (i = 0; i < x.length; i++) { r = x[i]; if (Array.isArray(r)) { d.t.push(+r[0]); d.o.push(+r[1]); d.h.push(+r[2]); d.l.push(+r[3]); d.c.push(+r[4]); d.v.push(+(r[5] || 0)); } else { d.t.push(+r.t); d.o.push(+r.o); d.h.push(+r.h); d.l.push(+r.l); d.c.push(+r.c); d.v.push(+(r.v || 0)); } }
    if (d.t.length && d.t[d.t.length - 1] > 1e11) d.t = d.t.map(function (t) { return Math.floor(t / 1000); });   // 밀리초 → 초
    return d;
  }
  function analyze(candles, opts) {
    opts = opts || {};
    var d = toCols(candles), N = d.c.length;
    if (N < 60) throw new Error('봉이 너무 적어요(' + N + '개). 최소 200개, 가능하면 30일치 이상.');
    for (var k = 1; k < N; k++) if (!(d.t[k] > d.t[k - 1])) throw new Error('봉 시각이 오름차순이 아니에요(' + k + '번째).');
    var cfg = opts.config || __mix.defaults(), res = __mix.analyse(d, cfg), i = N - 1, names = __mix.KEYS, L = __mix.LABELS;
    function at(j) {
      var ratios = {}, m = __mix.mixAt(res, j);
      names.forEach(function (key) { ratios[key] = res.W[key][j]; });
      var lab = res.labels[j];
      return { index: j, t: d.t[j], label: lab, name: L[lab].name, color: L[lab].color, guide: L[lab].guide, ratios: ratios, mixed: m ? { key: m.key, name: m.name } : null };
    }
    var out = at(i);
    out.bars = N; out.warmupOk = N >= 200;
    out.history = function (n) { var o = [], s = Math.max(0, N - (n || N)); for (var j = s; j < N; j++) o.push(at(j)); return o; };
    out.labels = res.labels.slice();
    out.at = at; out.raw = res; out.explain = function () { return __mix.explain(res); };
    return out;
  }
  var api = { analyze: analyze, defaults: function () { return __mix.defaults(); }, LABELS: __core.LABELS, KEYS: __mix.KEYS, engine: __mix, core: __core, version: '1.0' };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else G.JunoRegime = api;
