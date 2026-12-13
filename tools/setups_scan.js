// 반자동 매매용 '자리 후보' 감시 (후보 B: 이평선 티어 겹침). 30분봉 마감 때마다 실행(Actions "자리 후보 감시").
// 코인(OKX)·미국 주식(야후, scripts/fetch_stocks_30m.py 가 .cache 에 저장)에서 선 2개 이상이 0.5% 안에 모인 자리에 닿으면 후보로 기록하고, (설정돼 있으면) 텔레그램으로 알린다.
// 판단은 사람이 한다(setups.html). 이 스크립트는 후보·제안 손절/목표·확인용 사실·지나간 후보의 가상 결과만 만든다. 주문 없음.
// 파일: data/setups/{universe,state,history,candidates}.json  (decisions.json 은 setups.html 이 씀)
var fs = require('fs'), path = require('path'), B = require('../mix.js'), T = require('./tier_backtest.js');
var ROOT = path.join(__dirname, '..'), SD = process.env.SETUPS_DIR || ROOT + '/data/setups', BASE = process.env.OKX_BASE || 'https://www.okx.com';
var CACHE = process.env.STOCK_CACHE || ROOT + '/.cache/stocks_30m.json', PAGE = 'https://quanrunhao.github.io/juno-bot/setups.html', BARS_SHOW = 130, KEEP_H = 72, COOL_BARS = 24, PAD = 0.3;
function rj(f, def) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return def; } }
function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
async function get(p, params) {
  var url = BASE + p + '?' + new URLSearchParams(params).toString(), err = '';
  for (var k = 0; k < 5; k++) { try { var r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }), j = await r.json(); if (j.code === '0') return j.data; err = j.msg || r.status; } catch (e) { err = String(e.message || e); } await new Promise(function (ok) { setTimeout(ok, 1200 * (k + 1)); }); }
  throw new Error('OKX 받기 실패 ' + p + ' ' + err);
}
async function okxBars(inst, n) {   // 마감된 30분봉 n개(오래된 순)
  var rows = [], after = null, live = null;
  while (rows.length < n) { var p = { instId: inst, bar: '30m', limit: '100' }; if (after) p.after = after; var data = await get('/api/v5/market/history-candles', p); if (!data.length) break; data.forEach(function (r) { if (r[8] === '1') rows.push(r); else if (!live || +r[0] > +live[0]) live = r; }); after = data[data.length - 1][0]; }
  rows.sort(function (a, b) { return a[0] - b[0]; }); var d = { t: [], o: [], h: [], l: [], c: [], v: [] }, seen = {};
  rows.forEach(function (r) { var t = Math.round(r[0] / 1000); if (seen[t]) return; seen[t] = 1; d.t.push(t); d.o.push(+r[1]); d.h.push(+r[2]); d.l.push(+r[3]); d.c.push(+r[4]); d.v.push(+r[5]); });
  if (live) d.live = [Math.round(live[0] / 1000), +live[1], +live[2], +live[3], +live[4], +live[5]]; return d;
}
function stockSeries(rows) { var d = { t: [], o: [], h: [], l: [], c: [], v: [] }; rows.forEach(function (r) { d.t.push(r[0]); d.o.push(r[1]); d.h.push(r[2]); d.l.push(r[3]); d.c.push(r[4]); d.v.push(r[5]); }); return d; }
function stockVol(d) {   // 변동폭 %: 앞선 20거래일 하루 고저폭(고가-저가)/종가 평균. 거래일은 UTC 날짜로 묶음
  var days = {}, order = [], i, k; for (i = 0; i < d.t.length; i++) { k = Math.floor(d.t[i] / 86400); if (!days[k]) { days[k] = { h: -1e18, l: 1e18, c: 0 }; order.push(k); } days[k].h = Math.max(days[k].h, d.h[i]); days[k].l = Math.min(days[k].l, d.l[i]); days[k].c = d.c[i]; }
  var rng = {}; order.forEach(function (k) { rng[k] = (days[k].h - days[k].l) / days[k].c * 100; }); var out = new Array(d.t.length).fill(0), idx = {}; order.forEach(function (k, n) { idx[k] = n; });
  for (i = 0; i < d.t.length; i++) { var n0 = idx[Math.floor(d.t[i] / 86400)], a = order.slice(Math.max(0, n0 - 20), n0); out[i] = a.length >= 5 ? a.reduce(function (s, kk) { return s + rng[kk]; }, 0) / a.length : 0; }
  return out;
}
function lines(d) { return { s20: T.sma(d.c, 20), s50: T.sma(d.c, 50), s200: T.sma(d.c, 200), vw: T.vwma(d.c, d.v, 100) }; }
function watchEntry(d, Ls, volArr) {   // 다음(진행 중) 봉에서 감시할 자리: 마지막 마감 봉의 선 기준 가장 점수 높은 겹침 + 최근 k봉 고저 (워커가 현재가만 보고 닿았는지 판단)
  var N = d.t.length, i = N - 1, v = volArr[i] / 100, WTt = T.WT, DF = T.DEF, ls = [], tr, a, b, grp, best = null, j;
  if (!(v > 0)) return null;
  [['1', Ls.s200[i]], ['2', Ls.vw[i]], ['3', Ls.s50[i]], ['4', Ls.s20[i]]].forEach(function (x) { if (x[1] != null) ls.push({ tr: +x[0], x: x[1] }); }); ls.sort(function (p, q) { return p.x - q.x; });
  for (a = 0; a < ls.length; a++) { grp = [ls[a]]; for (b = a + 1; b < ls.length && ls[b].x <= ls[a].x * (1 + DF.cl); b++) grp.push(ls[b]); if (grp.length < 2) continue; var sc = grp.reduce(function (s0, g) { return s0 + WTt[g.tr]; }, 0); if (!best || sc > best.sc) best = { g: grp, sc: sc }; }
  if (!best) return null;
  var kb = Math.max(2, Math.round(DF.k * 3600 / (d.t[1] - d.t[0]))), hiP = -Infinity, loP = Infinity; for (j = N - kb; j < N; j++) { hiP = Math.max(hiP, d.h[j]); loP = Math.min(loP, d.l[j]); }
  return { v: v, zlo: best.g[0].x, zhi: best.g[best.g.length - 1].x, tiers: best.g.map(function (g) { return g.tr; }).join(''), sc: best.sc, hiP: hiP, loP: loP, tc: DF.tc, ap: DF.ap, pad: DF.pad };
}
function r2(x) { return x == null ? null : Math.round(x * 100) / 100; }
function pr(x) { return x == null ? null : (x >= 1000 ? Math.round(x * 10) / 10 : Math.round(x * 1000) / 1000); }
function build(sym, mk, d, Ls, e, lab) {   // 신호(e)로 후보 한 개 만들기
  var i = e.i, c = d.c[i], v = e.v, side = e.side, j, k;
  var all = [['1', Ls.s200[i]], ['2', Ls.vw[i]], ['3', Ls.s50[i]], ['4', Ls.s20[i]]].filter(function (x) { return x[1] != null; });
  var stop = side < 0 ? e.zhi * (1 + PAD * v) : e.zlo * (1 - PAD * v), cand = all.map(function (x) { return x[1]; }).filter(function (x) { return side < 0 ? x < c * (1 - 0.5 * v) : x > c * (1 + 0.5 * v); });
  var t1 = cand.length ? (side < 0 ? Math.max.apply(null, cand) : Math.min.apply(null, cand)) : null, ex = side < 0 ? 1e18 : -1e18, kt = 96;
  for (j = Math.max(0, i - kt); j <= i; j++) ex = side < 0 ? Math.min(ex, d.l[j]) : Math.max(ex, d.h[j]);
  var t2 = (side < 0 ? ex < c * (1 - 0.5 * v) : ex > c * (1 + 0.5 * v)) ? ex : null; if (t1 == null && t2 == null) t1 = c * (1 + side * 2 * v);
  var risk = Math.abs(stop - c);
  function pc(x) { return x == null ? null : r2((x / c - 1) * 100); }
  var plan = { e: pr(c), stop: pr(stop), stopPct: pc(stop), t1: pr(t1), t1Pct: pc(t1), rr1: t1 == null ? null : r2(Math.abs(t1 - c) / risk), t2: pr(t2), t2Pct: pc(t2), rr2: t2 == null ? null : r2(Math.abs(t2 - c) / risk) };
  var wrong = 0; for (j = i - 11; j <= i; j++) if (Ls.s20[j] != null && (side < 0 ? d.c[j] > Ls.s20[j] : d.c[j] < Ls.s20[j])) wrong++;
  var pth = 0, vsum = 0; for (j = i - 47; j <= i; j++) pth += Math.abs(d.c[j] - d.c[j - 1]); for (j = i - 48; j < i; j++) vsum += d.v[j];
  var rng = d.h[i] - d.l[i] || 1, wick = side < 0 ? (d.h[i] - Math.max(d.o[i], c)) / rng : (Math.min(d.o[i], c) - d.l[i]) / rng, bigW = 0, maxVr = 0;
  for (j = i - 11; j <= i; j++) { var rg = (d.h[j] - d.l[j]) || 1; bigW = Math.max(bigW, Math.max(d.h[j] - Math.max(d.o[j], d.c[j]), Math.min(d.o[j], d.c[j]) - d.l[j]) / d.c[j] / v); maxVr = Math.max(maxVr, d.v[j] / (vsum / 48 || 1)); }
  var facts = { inc200: e.tiers.indexOf('1') >= 0, d200: Ls.s200[i] != null ? r2(Math.abs(c - Ls.s200[i]) / c / v) : null, wrong20: wrong, er: pth > 0 ? r2(Math.abs(c - d.c[i - 48]) / pth) : null, vr: r2(d.v[i] / (vsum / 48 || 1)), wick: r2(wick), bigWick: r2(bigW), maxVr12: r2(maxVr), lab: lab };
  var a0 = Math.max(0, i - BARS_SHOW + 1), bars = [], ln = { s20: [], s50: [], s200: [], vw: [] };
  for (k = a0; k <= i; k++) { bars.push([d.t[k], pr(d.o[k]), pr(d.h[k]), pr(d.l[k]), pr(d.c[k]), Math.round(d.v[k])]); ['s20', 's50', 's200', 'vw'].forEach(function (n) { ln[n].push(pr(Ls[n][k])); }); }
  return { id: sym + '|' + d.t[i] + '|' + side, sym: sym, mk: mk, side: side, t: d.t[i], tc: d.t[i] + 1800, price: pr(c), zlo: pr(e.zlo), zhi: pr(e.zhi), tiers: e.tiers, sc: e.sc, v: r2(v * 100), plan: plan, facts: facts, bars: bars, ln: ln };
}
function simulate(h, d) {   // 지나간 후보의 가상 결과: 다음 봉 시가 진입, 제안 손절·목표 중 먼저 닿는 쪽 (손익을 위험 1배=R 로 표시). 둘 다 정해지면 done
  var i0 = d.t.indexOf(h.t); if (i0 < 0) return null; if (i0 + 1 >= d.t.length) return { st: 'open' };
  var side = h.side, e = d.o[i0 + 1], stop = h.plan.stop, risk = Math.abs(e - stop), H = h.mk === 'crypto' ? 240 : 130, res = { st: 'open', e: pr(e) }, j;
  if (!(risk > 0) || (side < 0 ? e >= stop : e <= stop)) return { st: 'skip' };
  [['o1', h.plan.t1], ['o2', h.plan.t2]].forEach(function (x) {
    var tg = x[1]; if (tg == null) { res[x[0]] = null; return; }
    for (j = i0 + 1; j < d.t.length && j <= i0 + H; j++) {
      if (side < 0 ? d.h[j] >= stop : d.l[j] <= stop) { res[x[0]] = { why: '손절', r: -1, n: j - i0 }; return; }
      if (side < 0 ? d.l[j] <= tg : d.h[j] >= tg) { res[x[0]] = { why: '목표', r: r2(Math.abs(tg - e) / risk), n: j - i0 }; return; }
    }
    if (j > i0 + H) res[x[0]] = { why: '시간', r: r2(side * (d.c[i0 + H] - e) / risk), n: H };
  });
  if (['o1', 'o2'].every(function (k) { return res[k] === null || (res[k] && res[k].why); })) res.st = 'done'; return res;
}
async function tg(text) {
  var tok = process.env.TG_TOKEN, chat = process.env.TG_CHAT; if (!tok || !chat) { console.log('텔레그램 설정 없음(TG_TOKEN, TG_CHAT) — 알림 건너뜀'); return false; }
  try { var r = await fetch('https://api.telegram.org/bot' + tok + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: text, disable_web_page_preview: true }) }), j = await r.json(); if (!j.ok) console.log('텔레그램 실패:', j.description); return !!j.ok; } catch (e) { console.log('텔레그램 실패:', e.message); return false; }
}
function msg(c) { var p = c.plan, s = c.side < 0 ? '숏 (위로 올라와 닿음)' : '롱 (아래로 내려와 닿음)', f = function (x) { return x == null ? '-' : (x > 0 ? '+' : '') + x + '%'; };
  return '🔔 자리 후보 · ' + c.sym + ' ' + s + '\n가격 ' + p.e + ' · 겹친 선 티어 ' + c.tiers.split('').join('·') + ' (점수 ' + c.sc + ')\n제안 손절 ' + p.stop + ' (' + f(p.stopPct) + ')' + (p.t1 != null ? '\n목표1 ' + p.t1 + ' (' + f(p.t1Pct) + ', 손익비 ' + p.rr1 + ')' : '') + (p.t2 != null ? '\n목표2 ' + p.t2 + ' (' + f(p.t2Pct) + ', 손익비 ' + p.rr2 + ')' : '') + '\n판단하러 가기: ' + PAGE; }
async function main() {
  if (process.argv.indexOf('--tg-test') >= 0) { var ok = await tg('✅ Juno Bot 알림 연결 확인: 이 메시지가 보이면 텔레그램 설정이 맞아요.'); process.exit(ok ? 0 : 1); }
  var now = Math.floor(Date.now() / 1000), U = rj(SD + '/universe.json', { crypto: [], stocks: [] }), ST = rj(SD + '/state.json', { done: {} }), HI = rj(SD + '/history.json', []), CA = rj(SD + '/candidates.json', { items: [] });
  var feeds = [], errs = [];
  for (var q = 0; q < U.crypto.length; q++) { try { feeds.push({ sym: U.crypto[q].slice(0, U.crypto[q].indexOf('-')), mk: 'crypto', d: await okxBars(U.crypto[q], 1700) }); } catch (e) { errs.push(e.message); } }
  var SC = rj(CACHE, null); if (SC && SC.bars) Object.keys(SC.bars).forEach(function (s) { if (U.stocks.indexOf(s) >= 0) { var sd = stockSeries(SC.bars[s]); if (SC.live && SC.live[s]) sd.live = SC.live[s]; feeds.push({ sym: s, mk: 'stock', d: sd }); } }); else console.log('주식 봉 없음(장이 닫혀 있거나 받기 실패) — 주식은 건너뜀');
  var fresh = [], lastT = {}, touching = [], watch = {};
  feeds.forEach(function (F) {
    var d = F.d, N = d.t.length; if (N < 260) { console.log(F.sym, '봉이 부족해서 건너뜀', N); return; }
    var Ls = lines(d), volArr, labArr;
    if (F.mk === 'crypto') { var res = B.analyse(d, B.defaults()); volArr = res.base.vol; labArr = res.labels; } else { volArr = stockVol(d); labArr = new Array(N).fill('n/a'); }
    var sigs = [], done = ST.done[F.sym], from = done != null ? d.t.findIndex(function (t) { return t > done; }) : N - 1; if (from < 0) from = N;
    T.run(d, F.sym, { dir: 'free', volArr: volArr, labArr: labArr, scanLast: true, onSignal: function (e) { if (e.i >= from) sigs.push(e); } });
    sigs.forEach(function (e) { var dup = HI.some(function (h) { return h.sym === F.sym && h.side === e.side && Math.abs(h.t - d.t[e.i]) < COOL_BARS * 1800; }) || sigs.some(function (o) { return o !== e && o.side === e.side && o.i < e.i && e.i - o.i < COOL_BARS; }); if (dup) return; fresh.push(build(F.sym, F.mk, d, Ls, e, labArr[e.i])); });
    ST.done[F.sym] = d.t[N - 1]; lastT[F.sym] = d;
    if (F.mk === 'crypto') watch[F.sym] = watchEntry(d, Ls, volArr);
    var lv = d.live; if (lv && lv[0] === d.t[N - 1] + 1800 && now >= lv[0] && now < lv[0] + 1800 + 120) {   // 진행 중인 봉(마감 전)에 지금 닿아 있나
      var dp = { t: d.t.concat([lv[0]]), o: d.o.concat([lv[1]]), h: d.h.concat([lv[2]]), l: d.l.concat([lv[3]]), c: d.c.concat([lv[4]]), v: d.v.concat([lv[5]]) }, Lp = lines(dp);
      T.run(dp, F.sym, { dir: 'free', volArr: volArr.concat([volArr[N - 1]]), labArr: labArr.concat([labArr[N - 1]]), scanLast: true, onSignal: function (e) { if (e.i === N) touching.push(Object.assign(build(F.sym, F.mk, dp, Lp, e, labArr[N - 1]), { pre: true })); } });
    }
  });
  fresh.forEach(function (c) { var light = JSON.parse(JSON.stringify(c)); delete light.bars; delete light.ln; light.out = null; HI.push(light); });
  var changed = fresh.length > 0;
  HI.forEach(function (h) { var d = lastT[h.sym]; if (!d || (h.out && (h.out.st === 'done' || h.out.st === 'skip'))) return; var o = simulate(h, d); if (o && !same(o, h.out)) { h.out = o; changed = true; } });
  var cutoff = now - KEEP_H * 3600, items = CA.items.filter(function (c) { return c.t >= cutoff; }).concat(fresh); if (items.length !== CA.items.length || fresh.length) changed = true;
  items.forEach(function (c) { var h = HI.filter(function (x) { return x.id === c.id; })[0]; if (h && !same(c.out, h.out)) { c.out = h.out; changed = true; } });
  items.sort(function (a, b) { return b.t - a.t; });
  if (changed) { fs.mkdirSync(SD, { recursive: true }); fs.writeFileSync(SD + '/candidates.json', JSON.stringify({ updated: now, items: items })); fs.writeFileSync(SD + '/history.json', JSON.stringify(HI)); }
  if (!same(ST, rj(SD + '/state.json', null))) fs.writeFileSync(SD + '/state.json', JSON.stringify(ST));
  console.log('확인한 종목', feeds.length, '· 새 후보', fresh.length, '· 현재 표시 후보', items.length, errs.length ? '· 오류 ' + errs.join(' / ') : '');
  var W0 = rj(SD + '/watch.json', null), asOf = Math.max.apply(null, feeds.filter(function (F) { return F.mk === 'crypto'; }).map(function (F) { return F.d.t[F.d.t.length - 1]; }).concat([0]));
  if (asOf && (!W0 || W0.asOf !== asOf)) { fs.mkdirSync(SD, { recursive: true }); fs.writeFileSync(SD + '/watch.json', JSON.stringify({ asOf: asOf, at: now, bar: 1800, syms: watch })); }
  var tids = touching.map(function (c) { return c.id; }).sort(), old = rj(SD + '/touching.json', { items: [] }), oids = (old.items || []).map(function (c) { return c.id; }).sort();
  touching.forEach(function (c) { delete c.bars; delete c.ln; });
  if (!same(tids, oids)) { fs.mkdirSync(SD, { recursive: true }); fs.writeFileSync(SD + '/touching.json', JSON.stringify({ updated: now, items: touching })); }
  var PRE = rj(SD + '/pre_sent.json', {}), preChanged = false;
  Object.keys(PRE).forEach(function (k) { if (PRE[k] < now - 86400) { delete PRE[k]; preChanged = true; } });
  for (var m = 0; m < touching.length; m++) { var tc = touching[m]; if (PRE[tc.id]) continue; if (process.env.NO_PRE_TG === '1') { PRE[tc.id] = now; preChanged = true; continue; } PRE[tc.id] = now; preChanged = true; await tg('👀 닿는 중 (아직 봉 마감 전, 확정 아님)\n' + msg(tc).replace(/^🔔 자리 후보 · /, '')); }
  if (preChanged) fs.writeFileSync(SD + '/pre_sent.json', JSON.stringify(PRE));
  for (var n = 0; n < fresh.length; n++) await tg(msg(fresh[n]));
  if (errs.length && !feeds.length) process.exit(1);
}
main().catch(function (e) { console.error('실패:', e.message); process.exit(1); });
