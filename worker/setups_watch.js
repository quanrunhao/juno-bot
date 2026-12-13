// Juno Bot 자리 후보 — Cloudflare Workers 가벼운 감시 (1분마다 현재가만 보고 '닿는 중' 텔레그램 알림)
// 무거운 계산(이평선·변동폭)은 GitHub Actions 가 해서 data/setups/watch.json 에 남기고, 이 워커는 그 구간과 지금 봉의 고가·저가·현재가만 비교한다. 주문 없음. 코인(BTC·ETH)만.
// 필요한 것: Secrets TG_TOKEN, TG_CHAT / KV 바인딩 이름 KV (중복 알림 방지) / Cron Trigger "* * * * *"
// 선택 변수: WATCH_URL (기본: 주노 봇 Pages 의 watch.json)
var DEFAULT_URL = 'https://quanrunhao.github.io/juno-bot/data/setups/watch.json';
var PAGE = 'https://quanrunhao.github.io/juno-bot/setups.html';

// 지금 봉(h,l,c)이 자리에 닿았는지 — tools/tier_backtest.js detect() 의 닿음 조건과 같은 식 (선은 마지막 마감 봉 기준 값 사용)
export function evaluate(w, cd) {
  if (!w) return null;
  var v = w.v, c = cd.c, h = cd.h, l = cd.l, zlo = w.zlo, zhi = w.zhi, tc = w.tc, ap = w.ap;
  var dist = c < zlo ? (zlo - c) / zlo : c > zhi ? (c - zhi) / zhi : 0, near = dist <= tc * v, side = 0;
  if (near && h >= zlo * (1 - tc * v) && w.hiP < zhi * (1 + tc * v) && w.loP <= zlo * (1 - ap * v)) side = -1;   // 아래에서 올라와 닿음 → 숏
  else if (near && l <= zhi * (1 + tc * v) && w.loP > zlo * (1 - tc * v) && w.hiP >= zhi * (1 + ap * v)) side = 1;   // 위에서 내려와 닿음 → 롱
  if (!side) return null;
  var stop = side < 0 ? zhi * (1 + w.pad * v) : zlo * (1 - w.pad * v);
  return { side: side, stop: stop, price: c };
}
function fmt(x) { return x >= 1000 ? Math.round(x * 10) / 10 : Math.round(x * 1000) / 1000; }
async function tg(env, text) {
  if (!env.TG_TOKEN) return '변수 TG_TOKEN 을 못 읽었어요 (이름 철자·배포 여부 확인)';
  if (!env.TG_CHAT) return '변수 TG_CHAT 을 못 읽었어요 (이름 철자·배포 여부 확인)';
  var tok = String(env.TG_TOKEN).replace(/[\s"'<>]/g, '').replace(/^bot/i, ''), chat = String(env.TG_CHAT).replace(/[\s"'<>]/g, '');   // 붙여넣기 때 따라온 공백·따옴표·앞의 'bot' 제거
  var ci = tok.indexOf(':'), shape = '(토큰 모양: 전체 ' + tok.length + '자, 콜론 위치 ' + ci + ', 보통 전체 45자 안팎·콜론 위치 8~10)';
  if (ci < 5) return '토큰에 "숫자:영문자열" 모양의 앞부분(콜론 앞 숫자)이 없어요 ' + shape;
  var r = await fetch('https://api.telegram.org/bot' + tok + '/sendMessage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text: text, disable_web_page_preview: true }) }), j = {};
  try { j = await r.json(); } catch (e) {}
  return j.ok ? true : '텔레그램이 거절했어요: ' + (j.description || r.status) + (/chat not found/i.test(j.description || '') ? ' → 토큰은 맞아요. TG_CHAT 숫자가 틀렸거나, 그 사람이 봇 대화방에서 시작(START)을 안 눌렀어요' : /Unauthorized|Not Found/i.test(j.description || '') ? ' → 토큰이 틀렸어요 ' + shape : '');
}
async function run(env, dry) {
  var out = { at: new Date().toISOString(), items: [] };
  var wr = await fetch((env.WATCH_URL || DEFAULT_URL) + '?_=' + Math.floor(Date.now() / 60000)), W = await wr.json();
  out.asOf = W.asOf; var now = Math.floor(Date.now() / 1000);
  var syms = Object.keys(W.syms || {});
  for (var k = 0; k < syms.length; k++) {
    var s = syms[k], w = W.syms[s], it = { sym: s }; out.items.push(it); if (!w) { it.note = '지금 겹친 자리 없음'; continue; }
    var r = await fetch('https://www.okx.com/api/v5/market/candles?instId=' + s + '-USDT-SWAP&bar=30m&limit=1'), j = await r.json();
    if (j.code !== '0' || !j.data || !j.data.length) { it.note = 'OKX 오류 ' + (j.msg || r.status); continue; }
    var x = j.data[0], t = Math.round(+x[0] / 1000), cd = { o: +x[1], h: +x[2], l: +x[3], c: +x[4] };
    if (x[8] === '1') { it.note = '봉이 이미 마감됨(다음 봉 대기)'; continue; }
    if (t - W.asOf > 1800 * 2) { it.note = '감시 자료가 너무 오래됨(Actions 지연)'; continue; }
    it.live = t; it.price = cd.c; it.zone = [w.zlo, w.zhi]; it.stale = t - W.asOf > 1800;
    var e = evaluate(w, cd); if (!e) { it.note = '닿지 않음'; continue; }
    it.touch = e.side < 0 ? '숏' : '롱';
    var key = 'p|' + s + '|' + e.side + '|' + t;
    if (dry) { it.note = '닿음(시험 모드라 알림 안 보냄)'; continue; }
    if (!env.KV) { it.note = '닿음, 그런데 KV 바인딩(KV)이 없어 알림을 못 보냄'; continue; }
    if (await env.KV.get(key)) { it.note = '닿음(이미 알림)'; continue; }
    await env.KV.put(key, '1', { expirationTtl: 86400 });
    var ok = await tg(env, '👀 닿는 중 (워커, 봉 마감 전 · 확정 아님)\n' + s + ' ' + (e.side < 0 ? '숏 (위로 올라와 닿음)' : '롱 (아래로 내려와 닿음)') + '\n지금 ' + fmt(cd.c) + ' · 겹친 구간 ' + fmt(w.zlo) + '~' + fmt(w.zhi) + ' · 티어 ' + w.tiers.split('').join('·') + '\n제안 손절 ' + fmt(e.stop) + (it.stale ? '\n(감시 자료가 한 봉 늦음, 참고만)' : '') + '\n자세히: ' + PAGE);
    it.note = ok === true ? '알림 보냄' : '알림 실패: ' + ok;
  }
  return out;
}
export default {
  async scheduled(ev, env, ctx) { ctx.waitUntil(run(env, false).catch(function (e) { console.log('실패', String(e)); })); },
  async fetch(req, env) {
    var u = new URL(req.url);
    if (u.searchParams.get('test') === '1') { var ok = await tg(env, '✅ Juno Bot 워커 연결 확인: 이 메시지가 보이면 텔레그램 설정이 맞아요.'); return new Response(ok === true ? '텔레그램 보냄' : '실패: ' + ok, { status: ok === true ? 200 : 500 }); }
    try { return new Response(JSON.stringify(await run(env, true), null, 1), { headers: { 'Content-Type': 'application/json; charset=utf-8' } }); } catch (e) { return new Response('실패: ' + e, { status: 500 }); }
  }
};
