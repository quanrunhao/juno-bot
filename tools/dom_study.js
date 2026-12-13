// USDT 도미넌스(상위 10개 합계 대비 근사)와 BTC·ETH 움직임 비교. 데이터: data/dominance (scripts/fetch_dominance.py)
var fs = require('fs');
var COINS = ['tether', 'bitcoin', 'ethereum', 'binancecoin', 'ripple', 'solana', 'usd-coin', 'dogecoin', 'tron', 'cardano'];
function rd(c, tag) { return fs.readFileSync(__dirname + '/../data/dominance/' + c + '_' + tag + '.csv', 'utf8').trim().split('\n').slice(1).map(function (l) { return l.split(',').map(Number); }); }
// step(ms) 간격의 일정한 격자로 맞춤(각 격자 시각 이전 마지막 값)
function grid(tag, step) {
  var S = {}, t0 = 0, t1 = 1e18; COINS.forEach(function (c) { S[c] = rd(c, tag); t0 = Math.max(t0, S[c][0][0]); t1 = Math.min(t1, S[c][S[c].length - 1][0]); });
  var T = [], k; for (k = Math.ceil(t0 / step) * step; k <= t1; k += step) T.push(k);
  var out = { t: T, m: {}, p: {} };
  COINS.forEach(function (c) { var a = S[c], j = 0, m = [], p = []; T.forEach(function (t) { while (j + 1 < a.length && a[j + 1][0] <= t) j++; m.push(a[j][1]); p.push(a[j][2]); }); out.m[c] = m; out.p[c] = p; });
  out.D = T.map(function (t, i) { var s = 0; COINS.forEach(function (c) { s += out.m[c][i]; }); return out.m.tether[i] / s * 100; });
  return out;
}
function corr(a, b) { var n = a.length, ma = 0, mb = 0, i; for (i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; var sab = 0, sa = 0, sb = 0; for (i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) * (a[i] - ma); sb += (b[i] - mb) * (b[i] - mb); } return sab / Math.sqrt(sa * sb); }
function study(g, lbl, kPast, hFut) {
  var n = g.t.length, btc = g.p.bitcoin, eth = g.p.ethereum, D = g.D, r = {}, i;
  console.log('[' + lbl + '] 격자 ' + n + '개, 도미넌스 근사 ' + D[0].toFixed(2) + '% → ' + D[n - 1].toFixed(2) + '%, 범위 ' + Math.min.apply(null, D).toFixed(2) + '~' + Math.max.apply(null, D).toFixed(2));
  // 같은 시각 변화율 상관(한 칸)
  var dD = [], rb = [], re = [], dU = [];
  for (i = 1; i < n; i++) { dD.push(D[i] - D[i - 1]); rb.push(Math.log(btc[i] / btc[i - 1])); re.push(Math.log(eth[i] / eth[i - 1])); dU.push(Math.log(g.m.tether[i] / g.m.tether[i - 1])); }
  console.log('  같은 시각: ΔD↔BTC수익 ' + corr(dD, rb).toFixed(2) + ', ΔD↔ETH수익 ' + corr(dD, re).toFixed(2) + ' (BTC가 분모에 있어 자연히 음수), USDT 발행량 변화↔BTC수익 ' + corr(dU, rb).toFixed(2));
  kPast.forEach(function (k) { hFut.forEach(function (h) {
    var x = [], yb = [], ye = [], yu = [], xu = [], rbp = [];
    for (i = k; i + h < n; i++) { x.push(D[i] - D[i - k]); xu.push(Math.log(g.m.tether[i] / g.m.tether[i - k])); rbp.push(Math.log(btc[i] / btc[i - k])); yb.push(Math.log(btc[i + h] / btc[i])); ye.push(Math.log(eth[i + h] / eth[i])); }
    // 부분상관: 과거 BTC 수익에서 도미넌스 변화가 설명하는 부분을 빼고 본 뒤 미래와의 상관(근사: BTC 자기 모멘텀 대비)
    console.log('  과거 ' + k + '칸 도미넌스 변화 → 이후 ' + h + '칸 수익: BTC 상관 ' + corr(x, yb).toFixed(3) + ', ETH ' + corr(x, ye).toFixed(3) + ' | (대조) 과거 BTC 수익 → 이후 BTC ' + corr(rbp, yb).toFixed(3) + ' | USDT 발행량 변화 → BTC ' + corr(xu, yb).toFixed(3));
  }); });
  // 3분위: 과거 k 도미넌스 변화 큰 쪽/작은 쪽 뒤의 평균 수익(겹침 있음)
  var k = kPast[kPast.length > 1 ? 1 : 0], h = hFut[hFut.length > 1 ? 1 : 0], xs = [], i2;
  for (i2 = k; i2 + h < n; i2++) xs.push({ x: D[i2] - D[i2 - k], b: Math.log(btc[i2 + h] / btc[i2]) * 100, e: Math.log(eth[i2 + h] / eth[i2]) * 100 });
  var so = xs.slice().sort(function (a, b) { return a.x - b.x; }), q = [so[Math.floor(so.length / 3)].x, so[Math.floor(so.length * 2 / 3)].x], B = [[], [], []];
  xs.forEach(function (o) { B[o.x < q[0] ? 0 : o.x < q[1] ? 1 : 2].push(o); });
  var av = function (a, f) { return a.length ? (a.reduce(function (s, o) { return s + o[f]; }, 0) / a.length).toFixed(2) : '-'; };
  console.log('  도미넌스 ' + k + '칸 변화 3분위(내림/중간/오름) 뒤 ' + h + '칸 평균 수익 %: BTC ' + [0, 1, 2].map(function (j) { return av(B[j], 'b'); }).join(' / ') + ' | ETH ' + [0, 1, 2].map(function (j) { return av(B[j], 'e'); }).join(' / ') + ' (칸 ' + B.map(function (a) { return a.length; }).join('/') + ', 경계 ' + q[0].toFixed(3) + '·' + q[1].toFixed(3) + ')');
  var half = Math.floor(xs.length / 2), H1 = xs.slice(0, half), H2 = xs.slice(half);
  [H1, H2].forEach(function (H, hi) { var s2 = H.slice().sort(function (a, b) { return a.x - b.x; }), t3 = [s2[Math.floor(s2.length / 3)].x, s2[Math.floor(s2.length * 2 / 3)].x], L = [], M = [], U = []; H.forEach(function (o) { (o.x < t3[0] ? L : o.x < t3[1] ? M : U).push(o); }); console.log('    ' + (hi ? '뒤' : '앞') + ' 절반: BTC ' + [L, M, U].map(function (a) { return av(a, 'b'); }).join(' / ') + ' | ETH ' + [L, M, U].map(function (a) { return av(a, 'e'); }).join(' / '));
  });
}
module.exports = { grid: grid, corr: corr };
if (require.main === module) {
  study(grid('hourly', 3600e3), '시간 단위 최근 90일', [6, 24], [6, 24, 48]);
  study(grid('daily', 86400e3), '일 단위 최근 1년', [1, 3, 7], [1, 3, 7]);
}
