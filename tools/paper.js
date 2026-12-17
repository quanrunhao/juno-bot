// 키 없는 가상 매매 기록 (v1.0 규칙 · BTC·ETH 1시간봉). 주문은 하지 않는다 — 공개 시세만 받아 같은 규칙을 새 구간에 돌려 거래 기록을 남긴다.
// 사용: node tools/paper.js   (Actions "가상 매매 기록"이 매시 실행. 받은 새 봉·펀딩·미결제약정은 data/paper/ 에 이어서 저장)
// 판단은 마감된 1시간봉 기준, 진입가는 신호 다음 봉 시가(백테스트와 같음). 기록은 마감된 봉만 반영하므로 실행이 늦어져도 결과는 같다.
var fs = require('fs'), os = require('os'), path = require('path');
var ROOT = path.join(__dirname, '..'), PD = ROOT + '/data/paper', BASE = process.env.OKX_BASE || 'https://www.okx.com';
var INSTS = ['BTC-USDT-SWAP', 'ETH-USDT-SWAP'], MAP = { 'BTC-USDT-SWAP': 'BTCUSDT', 'ETH-USDT-SWAP': 'ETHUSDT' };
var TMP = path.join(os.tmpdir(), 'junopaper_derivs');
fs.mkdirSync(PD, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
process.env.DERIVS_DIR = TMP;   // derivs.js 가 불러오기 전에 지정(기존 파일 + 새로 받은 행을 합친 임시 폴더)
var bt = require('./backtest.js'), run = require('./backtest2.js'), pb = require('./pullback_stats.js'), V1 = require('./rule_v1.js');
var B = require('../mix.js');   // 장세별 성적표용 봉별 장세(마감된 봉 기준)

async function get(p, params) {
  var url = BASE + p + '?' + new URLSearchParams(params).toString(), err = '';
  for (var k = 0; k < 5; k++) {
    try { var r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }), j = await r.json(); if (j.code === '0') return j.data; err = j.msg || r.status; } catch (e) { err = String(e.message || e); }
    await new Promise(function (ok) { setTimeout(ok, 1500 * (k + 1)); });
  }
  throw new Error('OKX 받기 실패 ' + p + ' ' + err);
}
function readRows(f) { return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').slice(1).filter(Boolean).map(function (l) { return l.split(','); }) : []; }
function writeRows(f, head, rows) { fs.writeFileSync(f, head + '\n' + rows.map(function (r) { return r.join(','); }).join('\n') + '\n'); }
function lastOf(f) { var r = readRows(f); return r.length ? r[r.length - 1] : null; }

async function updateCandles(inst) {   // 마감된 15분봉을 기존 data 파일 끝 이후부터 이어 받는다
  var live = PD + '/' + inst + '_15m.csv', rows = readRows(live), base = lastOf(ROOT + '/data/' + inst + '_15m.csv');
  var since = Math.max(rows.length ? +rows[rows.length - 1][0] : 0, base ? +base[0] : 0), map = new Map(rows.map(function (r) { return [+r[0], r]; })), after = null, add = 0;
  for (var pg = 0; pg < 60; pg++) {
    var p = { instId: inst, bar: '15m', limit: '100' }; if (after) p.after = after;
    var data = await get('/api/v5/market/history-candles', p); if (!data.length) break;
    data.forEach(function (r) { if (r[8] === '1' && +r[0] > since && !map.has(+r[0])) { map.set(+r[0], [r[0], r[1], r[2], r[3], r[4], r[5]]); add++; } });
    after = data[data.length - 1][0]; if (+after <= since) break;
  }
  var all = Array.from(map.values()).sort(function (a, b) { return a[0] - b[0]; }); writeRows(live, 't,o,h,l,c,v', all); return add;
}
async function updateDerivs(inst) {   // 펀딩비(정산 기록)·미결제약정(1시간)을 이어 받아 기존 Binance 자료 뒤에 붙인다
  var P = MAP[inst], fl = PD + '/' + P + '_funding.csv', ol = PD + '/' + P + '_oi.csv', bf = readRows(ROOT + '/data/derivs/' + P + '_funding.csv'), bm = readRows(ROOT + '/data/derivs/' + P + '_metrics15m.csv');
  var fmap = new Map(readRows(fl).map(function (r) { return [+r[0], r]; })), omap = new Map(readRows(ol).map(function (r) { return [+r[0], r]; })), bfT = +bf[bf.length - 1][0], bmT = +bm[bm.length - 1][0];
  (await get('/api/v5/public/funding-rate-history', { instId: inst, limit: '100' })).forEach(function (r) { if (+r.fundingTime > bfT) fmap.set(+r.fundingTime, [r.fundingTime, r.fundingRate]); });
  (await get('/api/v5/rubik/stat/contracts/open-interest-history', { instId: inst, period: '1H', limit: '100' })).forEach(function (r) { omap.set(+r[0], [r[0], r[2]]); });   // r[2] = 코인 수량 기준 미결제약정
  var fA = Array.from(fmap.values()).sort(function (a, b) { return a[0] - b[0]; }), oA = Array.from(omap.values()).sort(function (a, b) { return a[0] - b[0]; });
  writeRows(fl, 'fundingTime,rate', fA); writeRows(ol, 't,oi', oA);
  var sf = PD + '/oi_scale.json', sc = fs.existsSync(sf) ? JSON.parse(fs.readFileSync(sf, 'utf8')) : {};   // 출처가 달라(Binance→OKX) 이어붙이는 시점에 크기를 맞춘다(24시간 변화율만 쓰므로 비율이 중요)
  if (!sc[P]) { var ref = oA.filter(function (r) { return +r[0] >= bmT; })[0] || oA[0]; if (!ref) throw new Error('미결제약정 기록 없음'); sc[P] = +bm[bm.length - 1][1] / +ref[1]; fs.writeFileSync(sf, JSON.stringify(sc)); }
  writeRows(TMP + '/' + P + '_funding.csv', 'fundingTime,rate', bf.concat(fA.filter(function (r) { return +r[0] > bfT; })));
  writeRows(TMP + '/' + P + '_metrics15m.csv', 't,oi,oi_value,top_ls_count,top_ls_sum,ls_count,taker_ls', bm.concat(oA.filter(function (r) { return +r[0] > bmT; }).map(function (r) { return [r[0], (+r[1] * sc[P]).toFixed(3), '', '', '', '', '']; })));
}
function series(inst) {   // 기존 15분봉 + 새로 받은 봉 → 1시간봉
  var d = bt.load(inst, '15m'); readRows(PD + '/' + inst + '_15m.csv').forEach(function (r) { var t = +r[0] / 1000; if (t > d.t[d.t.length - 1]) { d.t.push(t); d.o.push(+r[1]); d.h.push(+r[2]); d.l.push(+r[3]); d.c.push(+r[4]); d.v.push(+r[5]); } });
  return { d15: d, d: pb.resample(d, V1.BAR_MIN) };
}
(async function () {
  var now = Math.floor(Date.now() / 1000), out = { updated: now, rule: 'v1.0 · 1시간봉 · 숏만(반대 장세 청산) · OI 크기 조절 · 펀딩 반영', syms: {} }, sf = PD + '/start.json';
  for (var q = 0; q < INSTS.length; q++) { var n = await updateCandles(INSTS[q]); await updateDerivs(INSTS[q]); console.log(INSTS[q], '새 15분봉', n); }
  if (!fs.existsSync(sf)) fs.writeFileSync(sf, JSON.stringify({ t: Math.floor(now / 3600) * 3600 }));
  var START = JSON.parse(fs.readFileSync(sf, 'utf8')).t; out.start = START;
  var tot = { n: 0, g: 0, win: 0 }, sh = { n: 0, g: 0 };
  INSTS.forEach(function (inst) {
    var S = series(inst), r = run.run2(S.d, inst, V1.rule()), rs = run.run2(S.d, inst, V1.rule(null, true)), key = inst.slice(0, 3), shT = {}, lastBar = S.d.t[S.d.t.length - 1] + 3600, lastC = S.d15.c[S.d15.c.length - 1];
    rs.trades.forEach(function (t) { shT[t.t0] = 1; });
    var trades = r.trades.filter(function (t) { return t.t0 >= START; }).map(function (t) { return { t0: t.t0, t1: t.t1, e: +t.e0.toFixed(2), s0: +t.s0.toFixed(2), stop: +t.stop.toFixed(2), tg: +t.tgt.toFixed(2), x: +t.px.toFixed(2), m: +t.m.toFixed(1), g: +t.g.toFixed(2), why: t.why, add: t.nAdd, dry: shT[t.t0] ? 0 : 1, lab: t.lab, rt: +(t.g / (t.m * (t.lev || V1.rule().lev[inst] || 2))).toFixed(5), fee: V1.rule().fee, sd: t.side }; });   // 장세별 성적표용: lab = 진입 신호 봉(마감)의 장세, rt = 명목 대비 순수익률(수수료·펀딩 반영), fee = 규칙 설정값
    var o = r.open && r.open.t0 >= START ? r.open : null, op = null;
    if (o) op = { t0: o.t0, e: +o.e0.toFixed(2), avg: +o.avg.toFixed(2), stop: +o.stop.toFixed(2), s0: +o.s0.toFixed(2), tg: +o.tgt.toFixed(2), m: +o.m.toFixed(1), add: o.nAdd, lev: o.lev, px: lastC, gUnreal: +(o.side * (lastC / o.avg - 1) * o.m * o.lev).toFixed(2), dry: rs.open && rs.open.t0 === o.t0 ? 0 : 1 };
    var shTr = rs.trades.filter(function (t) { return t.t0 >= START; });
    var LB = B.analyse(S.d, B.defaults()).labels, q0 = Math.max(0, S.d.t.findIndex(function (x) { return x >= START; }) - 24), SR = { t: S.d.t.slice(q0), c: S.d.c.slice(q0), labs: LB.slice(q0).map(function (x) { return require('../regime_eval.js').KEYS.indexOf(x); }) };   // 기록 시작 24봉 전부터의 종가·장세(벤치마크·전환 구간 계산용)
    out.syms[key] = { series: SR, trades: trades, open: op, lastBar: lastBar, lastClose: lastC, lev: o ? o.lev : V1.rule().lev[inst] };
    trades.forEach(function (t) { tot.n++; tot.g += t.g; if (t.g > 0) tot.win++; }); shTr.forEach(function (t) { sh.n++; sh.g += t.g; });
    console.log(key, '마지막 봉', new Date((lastBar - 3600) * 1000).toISOString(), '기록 거래', trades.length, '진행 중', op ? '있음' : '없음', '(그림자 거래', shTr.length + ')');
  });
  out.sum = tot; out.shadow = sh; out.fromBacktest = null;
  fs.writeFileSync(ROOT + '/paper_data.json', JSON.stringify(out)); fs.writeFileSync(ROOT + '/paper_data.js', 'window.JUNO_PAPER = ' + JSON.stringify(out) + ';\n');
  console.log('합계', tot.n + '회', tot.g.toFixed(1) + '$', '그림자(거래량 필터)', sh.n + '회', sh.g.toFixed(1) + '$');
})().catch(function (e) { console.error('실패:', e.message); process.exit(1); });
