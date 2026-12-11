// 가짜 하락→반등 데이터로 원웨이 시작/해제가 잡히는지 확인
const B = require('./core.js');
let p = 100, d = { t: [], o: [], h: [], l: [], c: [], v: [] }, seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 400; i++) {
  const drift = i < 60 ? 0.05 : i < 260 ? -0.35 : 0.30;   // 횡보 → 급락 → 반등
  const o = p, c = p + drift + (rnd() - 0.5) * 0.6;
  d.t.push(i * 300); d.o.push(o); d.c.push(c); d.h.push(Math.max(o, c) + rnd() * 0.3); d.l.push(Math.min(o, c) - rnd() * 0.3); d.v.push(1); p = c;
}
const A = B.alligator(d), R = B.regime(d, A);
R.forEach((r, i) => r.ev && console.log(i, r.ev, r.s, d.c[i].toFixed(2)));
// 7단계
const C = B.classify(d, A, R), cnt = {}; let prev = '';
C.forEach((k, i) => { if (k !== prev) { console.log(i, B.LABELS[k].name); prev = k; } cnt[k] = (cnt[k] || 0) + 1; });
