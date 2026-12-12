// 지표 모음(백테스트용). 주문 기능 없음.
// kNN: 트레이딩뷰 "Machine Learning: kNN (New Approach)" 를 옮긴 것. © capissimo, Mozilla Public License 2.0 (https://mozilla.org/MPL/2.0/). 원본 파인스크립트의 계산 방식을 그대로 따르되 현재 봉 단위로만 계산한다(다른 시간봉 호출·그리기는 옮기지 않음).
//  - 최근 N개 종가에서 이웃값을 모아 평균을 예측값으로 쓴다(원본 논리상 N≤K이면 사실상 최근 N봉 단순 평균과 같다).
//  - 방향 dir: 예측값 < 현재 종가(adj=true)면 +1, > 이면 −1.
//  - 부가 필터 addon: 'zscore'면 (종가−SMA(lagz))/표준편차(lagz) 부호가 dir과 같을 때만 신호(+1/−1), 'pivot'이면 최근 lagp봉 고점(저점)일 때만, 'none'이면 dir 그대로.
function knn(d, o) {
  o = Object.assign({ N: 10, K: 100, adj: true, addon: 'zscore', lagp: 5, lagz: 20 }, o || {});
  var c = d.c, n = c.length, pred = new Array(n).fill(null), dir = new Array(n).fill(0), sig = new Array(n).fill(0), i, j;
  for (i = o.N + 1; i < n; i++) {
    var dist = [], nb = [], sum = 0;
    for (j = 0; j < o.N; j++) {
      var a = c[i - j], b = c[i - j - 1], dd = Math.abs(a - b); dist.push(dd);
      var nth = dist.length > o.K ? o.K : 0, srt = dist.slice().sort(function (x, y) { return x - y; }), mn = srt[Math.min(nth, srt.length - 1)];
      var nn = dd < mn ? b : a; nb.push(nn); sum += nn;
    }
    pred[i] = sum / o.N;
    var ref = o.adj ? c[i] : c[i - 1];
    dir[i] = pred[i] < ref ? 1 : pred[i] > ref ? -1 : 0;
    if (o.addon === 'zscore') {
      if (i >= o.lagz) {
        var m = 0, v = 0; for (j = 0; j < o.lagz; j++) m += c[i - j]; m /= o.lagz; for (j = 0; j < o.lagz; j++) v += (c[i - j] - m) * (c[i - j] - m); var sd = Math.sqrt(v / o.lagz), zs = sd > 0 ? (c[i] - m) / sd : 0;
        sig[i] = zs > 0 && dir[i] === 1 ? 1 : zs < 0 && dir[i] === -1 ? -1 : 0;
      }
    } else if (o.addon === 'pivot') {
      var hh = -Infinity, ll = Infinity; for (j = 0; j < o.lagp; j++) { hh = Math.max(hh, d.h[i - j]); ll = Math.min(ll, d.l[i - j]); }
      sig[i] = d.h[i] >= hh && dir[i] === 1 ? 1 : d.l[i] <= ll && dir[i] === -1 ? -1 : 0;
    } else sig[i] = dir[i];
  }
  return { pred: pred, dir: dir, sig: sig };
}
module.exports = { knn: knn };
