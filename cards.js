/* 장세 7개 칸 화면(공용, 옛 브라우저용 문법). 칸마다 자기 기준을 펼쳐 놓고, 켜고 끄고, 접고 펼 수 있다. 설정은 이 기기에 저장된다. */
(function (root) {
  'use strict';
  var B = root.JunoBot, KEY = 'junobot.cfg.v3', impEl = null, sym = '', hostEl = null, cfg, onChange = null, els = {}, saveT = null, last = null, lastEx = null;
  var css = '.cds{margin:0 14px 10px}.cd{background:#171b24;border:1px solid #262b38;border-radius:10px;margin-bottom:6px;overflow:hidden}' +
    '.cd.cur{border-color:#5b9dff}.cd.off{opacity:.45}.cd-h{padding:9px 12px;cursor:pointer;display:block;position:relative;-webkit-user-select:none;user-select:none}' +
    '.cd-h .ar{display:inline-block;width:14px;color:#8a90a0}.cd-h .dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:7px}' +
    '.cd-h b{font-size:15px}.cd-h .pct{display:inline-block;min-width:46px;text-align:right;margin-left:10px;color:#e8eaf0;font-weight:600}' +
    '.cd-h .bar{display:inline-block;vertical-align:middle;width:90px;height:7px;background:#0f1218;border-radius:4px;margin-left:8px;overflow:hidden}' +
    '.cd-h .bar i{display:block;height:100%;width:0}.cd-h .sw{float:right;color:#8a90a0;font-size:13px;cursor:pointer}.cd-h .sw input{margin:0 4px 0 0;vertical-align:middle}' +
    '.cd-b{padding:4px 14px 10px 31px;border-top:1px solid #262b38;color:#8a90a0;font-size:13px}.cd-b .desc{margin:6px 0 8px}' +
    '.cd-b .f{display:block;margin:5px 0}.cd-b input[type=number]{width:62px;background:#0f1218;color:#e8eaf0;border:1px solid #262b38;border-radius:6px;padding:4px 6px;font-size:14px}' +
    '.cd-b select{background:#0f1218;color:#e8eaf0;border:1px solid #262b38;border-radius:6px;padding:4px 6px;font-size:14px}' +
    '.cd-b .now{margin-top:8px;padding-top:6px;border-top:1px dashed #262b38}.cd-b .now div{padding:1px 0}.ok{color:#26a69a}.no{color:#8a90a0}' +
    '.imp{background:#171b24;border:1px solid #262b38;border-radius:10px;padding:8px 10px;overflow:hidden}.imp table{width:100%;border-collapse:collapse;font-size:12px}.imp th{padding:2px 0}.imp th i,.imp .lg i{display:inline-block;width:9px;height:9px;border-radius:50%}.imp td{text-align:center;padding:3px 0;border-top:1px solid #20242f}.imp td.n{text-align:left;color:#c8ccd8;white-space:nowrap;padding-right:6px}.imp td.u{color:#26a69a;font-weight:600}.imp td.d{color:#ff9f43;font-weight:600}.imp td.z{color:#4a5060}.imp tr.off td{opacity:.45}.imp tr.tt td{border-top:2px solid #3a4152;font-weight:700}.imp .lg{margin-top:6px;color:#8a90a0;font-size:11px}.imp .lg span{display:inline-block;margin-right:8px}.imp .lg i{margin-right:3px}.cmn{margin:8px 14px 0;color:#8a90a0;font-size:13px}.cmn input{width:56px;background:#171b24;color:#e8eaf0;border:1px solid #262b38;border-radius:6px;padding:4px 6px;font-size:14px}' +
    '.cmn span{display:inline-block;margin-right:14px}.cds-h{margin:0 14px 6px;color:#8a90a0;font-size:13px}.cds-h button{background:#171b24;color:#e8eaf0;border:1px solid #262b38;border-radius:6px;padding:3px 9px;font-size:13px;margin-left:6px;cursor:pointer}';
  var NUM = function (k, pre, post, step) { return { k: k, t: 'num', pre: pre, post: post || '', step: step || 1 }; };
  var PANIC = function (dn) { return [NUM('pw', '최근', '봉 동안'), NUM('pk', '가격이 ATR의', '배 이상 ' + (dn ? '하락' : '상승'), 0.5), NUM('pv', '그 사이 거래량이 평소(20봉 평균)의', '배 이상', 0.5), NUM('cool', '조건이 끝나도', '봉 동안 서서히 줄어듦'), NUM('rk', dn ? 'RSI가' : 'RSI가 (100 − 이 값) 이상,', dn ? '이하일수록 (0이면 끔)' : '예) 25 → 75 이상일수록 (0이면 끔)', 1), NUM('rp', 'RSI 기간', '봉')]; };
  var ONEW = function (dn) { var w = dn ? '하락' : '상승';
    return [{ k: 'multi', t: 'bool', pre: '며칠 단위 기준 사용 (아래 5개)' },
    NUM('rh', '', '시간 동안 ' + w + '률이'), NUM('rx', '', '배 이상 (변동성 = 하루 고저폭 평균. 이 값에서 점수 만점)', 0.25),
    NUM('dx', '24시간 고점' + (dn ? '' : '(저점)') + ' 대비', '배 ' + (dn ? '낙폭' : '상승') + ' 이상 (변동성 배수)', 0.25), NUM('bf', '24시간 중 세 선 ' + (dn ? '아래' : '위') + ' 마감 비율 ≥', '(0.4 = 40%)', 0.05),
    NUM('vh', '24시간 거래량 ≥ 7일 평균의', '배', 0.1), NUM('th', '점수가', '이상이면 원웨이 시작 (0~1)', 0.05),
    NUM('eh', '끝: 20이평 ' + (dn ? '위' : '아래') + ' 마감이', '시간 이어지면 해제', 0.5), NUM('em', '끝: 20이평에서 ATR의', '배 이상 벗어나야 인정', 0.25),
    NUM('rk', dn ? '느린 RSI가' : '느린 RSI가 (100 − 이 값) 이상,', dn ? '이하일수록 (0이면 끔)' : '예) 40 → 60 이상일수록 (0이면 끔)'), NUM('rn', '느린 RSI 기간', '봉 (5분봉 168봉=14시간)'),
    { k: 'short', t: 'bool', pre: '짧은 기준(12봉, 엘리게이터) 같이 사용 — 둘 중 큰 점수를 씀' },
    NUM('n', '[12봉] 최근', '봉 중'), NUM('m', '', '봉 이상이 세 선 ' + (dn ? '아래' : '위') + '에서 마감'), { k: 'order', t: 'bool', pre: '선 순서 정렬 필요 (' + (dn ? '입술<이빨<턱' : '입술>이빨>턱') + ')' },
    NUM('sk', '턱 기울기 ≥', 'ATR/12봉 (0이면 끔)', 0.25), NUM('gk', '입 벌림 ≥', 'ATR (0이면 끔)', 0.25), NUM('vk', '거래량 ≥ 평소의', '배 (0이면 끔)', 0.1),
    { k: 'brk', t: 'sel', pre: '해제:', post: '', opts: [['close', '턱을 종가로 돌파'], ['touch', '턱을 꼬리로 터치']] }, NUM('hold', '위 조건이', '봉 연속이면 해제'), NUM('cool', '해제 후', '봉 쉬기'), NUM('minMin', '시작~해제가', '분 이하면 없던 일로 (0이면 끔)')]; };
  var CARDS = {
    panicSell: { desc: '짧은 시간에 가격이 급락하고 거래량이 터질 때.', f: PANIC(true) },
    downOne: { desc: '며칠에 걸쳐 크게 밀리는 장. 숏만 허용, 롱 차단. 기본은 며칠 단위 기준(48시간 낙폭 등)으로 판단해요.', f: ONEW(true) },
    down: { desc: '원웨이는 아니지만 20이평이 50이평 아래로 벌어져 내려가는 장.', f: [NUM('flat', '20·50이평 간격이 ATR의', '배 이상 (+ 가격이 50이평 아래)', 0.25)] },
    range: { desc: '위 상태가 아닐수록 커져요. 20·50이평 간격이 좁을수록 횡보. (기준은 하락장·상승장 간격의 평균)', f: [] },
    up: { desc: '원웨이는 아니지만 20이평이 50이평 위로 벌어져 오르는 장.', f: [NUM('flat', '20·50이평 간격이 ATR의', '배 이상 (+ 가격이 50이평 위)', 0.25)] },
    upOne: { desc: '며칠에 걸쳐 크게 오르는 장. 롱만 허용, 숏 차단.', f: ONEW(false) },
    panicBuy: { desc: '짧은 시간에 가격이 급등하고 거래량이 터질 때.', f: PANIC(false) }
  };
  var DUR_KEYS = [['panicSell', '패닉셀'], ['downOne', '하락 원웨이'], ['down', '하락장'], ['range', '횡보장'], ['up', '상승장'], ['upOne', '상승 원웨이'], ['panicBuy', '패닉바이']];
  CARDS.dur = { desc: '가격이 200선 한쪽에 머문 시간으로 등급을 매기고, 그 세기만큼 위 7개 장세의 점수에 영향을 줘요. 200선 "아래"일 때의 영향을 적으면, "위"일 때는 좌우 대칭(하락↔상승)으로 적용돼요.',
    f: [{ k: 'basis', t: 'sel', pre: '등급 기준:', opts: [['stay', '지금 쪽에 머문 시간 (이탈 기간)'], ['before', '이탈 직전에 지킨 시간 (이탈·회복 등급)']] },
      NUM('h1', '1티어:', '시간 이상'), NUM('h2', '2티어:', '시간 이상'), NUM('h3', '3티어:', '시간 이상 (그 미만은 영향 없음)'), NUM('tol', '이탈 확정:', '봉 넘게 반대편에서 마감 (그 이하의 찌름은 무시)'),
      NUM('s1', '1티어 세기', '%', 10), NUM('s2', '2티어 세기', '%', 10), NUM('s3', '3티어 세기', '%', 10),
      { k: 'dist', t: 'bool', pre: '200선과 가격의 거리(%)도 반영 — 기간 영향과 곱해져요' }, NUM('dmin', '거리가 변동성의', '배 이하면 영향 없음', 0.1), NUM('dmax', '거리가 변동성의', '배 이상이면 최대 세기 (사이는 비례)', 0.1),
      { k: 'rec', t: 'bool', pre: '회복 신호 사용: 1티어 이상 머문 뒤 가격이 엘리게이터 2번째 선(이빨)을 되찾아 유지하면 원웨이를 낮춰요' }, NUM('rh', '이빨선 반대편에서 연속 마감', '시간 이상이면 같은 방향 원웨이를', 0.5), NUM('ra', '', '% 낮추기', 5), NUM('rr', '그 뒤 1시간 유지할 때마다 같은 방향(패닉·원웨이·일반장) 비율을', '%씩 더 낮추기 (곱해져요)', 5),
      { k: '_h', t: 'h', pre: '200선 아래일 때 각 장세 점수에 더할 % (기간·거리 모두 이 값을 씀) (마이너스는 줄이기)' }].concat(DUR_KEYS.map(function (x) { return NUM('b_' + x[0], x[1], '%', 5); })) };
  CARDS.vwb = { desc: '거래량 가중 밴드 중앙선의 색(민트=상승, 보라=하락)과, 가격이 그 선에서 얼마나 떨어져 있는지(%)를 7개 장세 점수에 반영해요. 입력한 %는 "보라(하락)·가격이 선 아래"일 때이고, 민트·선 위는 좌우 대칭이에요.',
    f: [NUM('len', '추세 길이', '봉'), NUM('smooth', '평활', '봉'), NUM('mult', '폭', '', 0.1), NUM('ss', '색 영향 세기', '% (0이면 색은 무시)', 10),
      { k: 'dist', t: 'bool', pre: '가격과 중앙선의 거리(%)도 반영 — 색 영향과 곱해져요' }, NUM('dmin', '거리가 변동성의', '배 이하면 영향 없음', 0.05), NUM('dmax', '거리가 변동성의', '배 이상이면 최대 세기', 0.05),
      { k: '_h', t: 'h', pre: '보라일 때·선 아래일 때 각 장세 점수에 더할 % (마이너스는 줄이기)' }].concat(DUR_KEYS.map(function (x) { return NUM('b_' + x[0], x[1], '%', 5); })) };
  CARDS.vrb = { desc: '급락한 뒤 V자로 되돌릴수록(되돌림이 클수록 세게) 하락 원웨이·패닉셀·하락장 점수를 낮추고 상승장·패닉바이 점수를 올려요. 저점에 거래량이 터지거나 긴 아래꼬리가 있고 빨리 올라올수록 더 세게 반영해요. 다시 내려가면 바로 줄어요(미국 주식처럼 저점 반등이 잦은 종목용). 급등 뒤 되돌림은 반대쪽(상승 원웨이·패닉바이)에 같은 방식으로 적용돼요.',
    f: [NUM('lh', '최근', '시간의 고점→저점을 봄'), NUM('mn', '그 하락 폭이 변동성의', '배 이상일 때만 판단', 0.25), NUM('t1', '되돌림이 하락의', '%부터 반영 시작', 5), NUM('t3', '', '%에서 최대로 반영', 5), NUM('fh', '저점에서', '시간 안에 올라오면 빠른 반등으로 +25%', 1),
      NUM('vv', '저점 확인: 거래량이 평균의', '배 이상이거나', 0.25), NUM('wk', '아래꼬리가 봉 길이의', '(0.5 = 50%) 이상이면', 0.05), NUM('cf', '세기', '% 더하기', 5), NUM('hh', '저점 뒤', '시간에 걸쳐 서서히 반영', 0.25),
      NUM('cut', '하락 원웨이·패닉셀 점수를', '% 낮추기', 5), NUM('cutd', '하락장 점수를', '% 낮추기', 5), NUM('lift', '상승장·패닉바이 점수를', '% 올리기', 5)] };
  CARDS.box = { desc: '같은 가격대가 이어지는 횡보를 "박스"로 잡아요. 박스가 이어진 시간으로 티어를 매기고(거래량이 낮으면 한 칸 위), 그 세기만큼 횡보장 점수를 키우고 원웨이·패닉 점수를 낮춰요. 큰 하락(상승) 뒤의 횡보는 간보기 단계라서 그쪽 방향은 덜 낮춰요.',
    f: [NUM('lh', '박스 시작: 최근', '시간 고저폭이'), NUM('bw', '변동성의', '배 이하', 0.1), NUM('mg', '끝: 종가가 박스 밖으로 변동성의', '배 넘게 나가면', 0.05),
      { k: 'vol', t: 'bool', pre: '거래량도 봄: 낮으면 티어 한 칸 위, 보통 이상이면 한 칸 아래' }, NUM('vh', '거래량: 최근', '시간 평균을'), NUM('vd', '', '일 평균과 비교'), NUM('vlow', '비율이', '이하면 낮음', 0.05),
      NUM('h1', '1티어:', '시간 이상'), NUM('h2', '2티어:', '시간 이상'), NUM('h3', '3티어:', '시간 이상 (그 미만은 영향 없음)'), NUM('s1', '1티어 세기', '%', 10), NUM('s2', '2티어 세기', '%', 10), NUM('s3', '3티어 세기', '%', 10),
      NUM('br', '횡보장 점수 +', '%', 5), NUM('bo', '원웨이·패닉 점수 −', '%', 5),
      { k: 'pd', t: 'bool', pre: '큰 하락·상승 뒤의 횡보는 간보기로 따로 봄' }, NUM('pdm', '"큰 하락" = 하락 원웨이 때 고점→저점이 변동성의', '배 이상', 0.5), NUM('pdh', '그 하락 원웨이가 끝난 뒤', '시간까지 "큰 하락 뒤"로 봄'), NUM('rc', '가격이 그 하락폭의', '%까지 못 돌아왔을 때만', 5), NUM('bp', '간보기일 때 그쪽 방향(하락 뒤면 하락)은 낮추는 양의', '%만 적용', 10)] };
  var DURMETA = { name: '200선 이탈 기간', color: '#b0b6c8' }, EXTRA = ['dur', 'vwb', 'vrb', 'box'], META = { box: { name: '횡보 박스', color: '#9aa3b8' }, vrb: { name: 'V자 반등', color: '#ffb74d' }, dur: DURMETA, vwb: { name: '거래량 가중 밴드 중앙선', color: '#5cf0d7' } };
  // 설정은 종목마다 따로 저장한다(키: junobot.cfg.v3.종목). 처음 여는 종목은 코인이면 기존 공용 설정을 복사하고, 주식 선물(이름에 '-' 없음)이면 기본값에 반등을 세게 본 초기값으로 시작한다.
  function skey() { return sym ? KEY + '.' + sym : KEY; }
  function load() {
    try {
      var s = localStorage.getItem(skey()), o;
      if (s) return B.merge(JSON.parse(s));
      if (sym && sym.indexOf('-') < 0) { o = B.merge(null); o.vrb.t1 = 25; o.vrb.t3 = 55; o.vrb.cut = 40; o.vrb.cutd = 40; o.vrb.lift = 25; return o; }
      s = localStorage.getItem(KEY);
      if (s) return B.merge(JSON.parse(s));
      s = localStorage.getItem('junobot.cfg.v2');          // v2(%)로 저장된 설정은 BTC 평균 변동성 3.4%로 나눠 배수로 옮긴다
      if (s) {
        o = JSON.parse(s); var r = function (x) { return Math.round(x / 3.4 * 20) / 20; };
        ['downOne', 'upOne'].forEach(function (k) { if (o[k]) { if (o[k].rx != null) o[k].rx = r(o[k].rx); if (o[k].dx != null) o[k].dx = r(o[k].dx); } });
        ['dur', 'vwb'].forEach(function (k) { if (o[k]) { if (o[k].dmin != null) o[k].dmin = r(o[k].dmin); if (o[k].dmax != null) o[k].dmax = r(o[k].dmax); } });
        return B.merge(o);
      }
    } catch (e) {}
    return B.merge(null);
  }
  function save() { clearTimeout(saveT); var k = skey(), snap = cfg; saveT = setTimeout(function () { try { localStorage.setItem(k, JSON.stringify(snap)); } catch (e) {} }, 200); }
  function flush() { clearTimeout(saveT); try { localStorage.setItem(skey(), JSON.stringify(cfg)); } catch (e) {} }
  function setSymbol(s) { if (s === sym) return; if (cfg) flush(); sym = s; cfg = load(); if (hostEl) build(hostEl); }
  function ce(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function fire() { save(); if (onChange) onChange(); }

  function field(k, f) {
    var row = ce('label', 'f'), P = cfg[k], inp;
    if (f.t === 'h') { row.style.color = '#e8eaf0'; row.style.marginTop = '10px'; row.appendChild(document.createTextNode(f.pre)); return row; }
    if (f.t === 'num') {
      row.appendChild(document.createTextNode(f.pre + ' ')); inp = ce('input'); inp.type = 'number'; inp.step = f.step; inp.value = P[f.k];
      inp.addEventListener('change', function () { var v = parseFloat(inp.value); if (v === v) { P[f.k] = v; fire(); } });
      row.appendChild(inp); row.appendChild(document.createTextNode(' ' + f.post));
    } else if (f.t === 'bool') {
      inp = ce('input'); inp.type = 'checkbox'; inp.checked = !!P[f.k]; inp.addEventListener('change', function () { P[f.k] = inp.checked; fire(); });
      row.appendChild(inp); row.appendChild(document.createTextNode(' ' + f.pre));
    } else {
      row.appendChild(document.createTextNode(f.pre + ' ')); inp = ce('select');
      f.opts.forEach(function (o) { var op = ce('option', '', o[1]); op.value = o[0]; inp.appendChild(op); }); inp.value = P[f.k];
      inp.addEventListener('change', function () { P[f.k] = inp.value; fire(); }); row.appendChild(inp);
    }
    return row;
  }
  function build(host) {
    host.innerHTML = '';
    var top = ce('div', 'cds-h', '장세 7칸 — 칸을 누르면 그 장세의 기준이 펼쳐져요. 안 쓰는 칸은 "사용"을 꺼요.' + (sym ? ' 설정은 종목별로 따로 저장돼요 (지금: ' + sym + ').' : ''));
    var bo = ce('button', '', '모두 펼치기'), bc = ce('button', '', '모두 접기'), br = ce('button', '', '기본값으로');
    top.appendChild(bo); top.appendChild(bc); top.appendChild(br); host.appendChild(top);
    var wrap = ce('div', 'cds'); host.appendChild(wrap);
    B.KEYS.concat(EXTRA).forEach(function (k) {
      if (k === 'dur') wrap.appendChild(ce('div', 'cds-h', '↓ 위 7개 장세에 영향을 주는 칸')).style.margin = '10px 0 4px';
      var L = META[k] || B.LABELS[k], P = cfg[k], c = ce('div', 'cd'), h = ce('div', 'cd-h'), b = ce('div', 'cd-b'), e = els[k] = {};
      h.innerHTML = '<span class="ar"></span><span class="dot" style="background:' + L.color + '"></span><b>' + L.name + '</b><span class="pct">-</span><span class="bar"><i style="background:' + L.color + '"></i></span>';
      var sw = ce('label', 'sw'), cb = ce('input'); cb.type = 'checkbox'; cb.checked = P.on; sw.appendChild(cb); sw.appendChild(document.createTextNode('사용')); h.appendChild(sw);
      b.appendChild(ce('div', 'desc', CARDS[k].desc));
      CARDS[k].f.forEach(function (f) { b.appendChild(field(k, f)); });
      var now = ce('div', 'now'); b.appendChild(now);
      c.appendChild(h); c.appendChild(b); wrap.appendChild(c);
      e.c = c; e.ar = h.firstChild; e.pct = h.querySelector('.pct'); e.bar = h.querySelector('.bar i'); e.now = now; e.b = b; e.cb = cb;
      function view() { b.style.display = P.open ? 'block' : 'none'; e.ar.textContent = P.open ? '▾' : '▸'; c.className = 'cd' + (P.on ? '' : ' off') + (e.cur ? ' cur' : ''); }
      e.view = view; view();
      e.fill = function () { if (!last || !P.open) return; e.now.innerHTML = '<div style="color:#e8eaf0">지금 값</div>' + (lastEx[k].length ? lastEx[k].map(function (x) { return '<div class="' + (x.ok ? 'ok' : 'no') + '">' + (x.ok ? '✓ ' : '· ') + x.t + '</div>'; }).join('') : '<div>계산 중…</div>'); };
      h.addEventListener('click', function (ev) { if (ev.target === cb || ev.target === sw) return; P.open = !P.open; view(); e.fill(); save(); });
      cb.addEventListener('change', function () { P.on = cb.checked; view(); fire(); });
    });
    wrap.appendChild(ce('div', 'cds-h', '↓ 영향 한눈에 보기 (지금 이 시점에 각 장세 점수에 곱해지는 값)')).style.margin = '12px 0 4px';
    impEl = ce('div', 'imp'); wrap.appendChild(impEl);
    var cm = ce('div', 'cmn');
    var s1 = ce('span', '', '비율 부드럽게 '), i1 = ce('input'), s2 = ce('span', '', '바뀜 방지 '), i2 = ce('input'), s3 = ce('span', '', '주의 문구: 비교 '), i3 = ce('input'), i4 = ce('input'), s4 = ce('span', '', '변동성: 최근 '), i5 = ce('input'), i6 = ce('input'), s6 = ce('span', '', ''), s5 = ce('span', '', '복합 장세: 횡보장과 하락장(상승장)이 1·2위이고 2위가 1위의 '), i7 = ce('input');
    i1.type = 'number'; i1.step = 1; i1.value = cfg.common.smooth; s1.appendChild(i1); s1.appendChild(document.createTextNode('봉'));
    i2.type = 'number'; i2.step = 0.05; i2.value = cfg.common.stick; s2.appendChild(i2); s2.appendChild(document.createTextNode(' (1·2위 비율 차가 이보다 작으면 직전 장세 유지)'));
    i1.addEventListener('change', function () { var v = parseFloat(i1.value); if (v === v) { cfg.common.smooth = v; fire(); } });
    i2.addEventListener('change', function () { var v = parseFloat(i2.value); if (v === v) { cfg.common.stick = v; fire(); } });
    i3.type = 'number'; i3.step = 1; i3.value = cfg.common.wh; s3.appendChild(i3); s3.appendChild(document.createTextNode('시간 전보다 '));
    i4.type = 'number'; i4.step = 1; i4.value = cfg.common.wr; s3.appendChild(i4); s3.appendChild(document.createTextNode('%p 이상 오르면 알림 (시간 0이면 끔)'));
    i3.addEventListener('change', function () { var v = parseFloat(i3.value); if (v === v) { cfg.common.wh = v; fire(); } });
    i4.addEventListener('change', function () { var v = parseFloat(i4.value); if (v === v) { cfg.common.wr = v; fire(); } });
    i5.type = 'number'; i5.step = 5; i5.value = cfg.common.vw; s4.appendChild(i5); s4.appendChild(document.createTextNode('일 평균 하루 고저폭 · 고정값(%) '));
    i6.type = 'number'; i6.step = 0.1; i6.value = cfg.common.vfix; s4.appendChild(i6); s4.appendChild(document.createTextNode(' (0이면 자동 측정, 예: 3.4 = BTC 평균)'));
    i5.addEventListener('change', function () { var v = parseFloat(i5.value); if (v === v && v > 0) { cfg.common.vw = v; fire(); } });
    i6.addEventListener('change', function () { var v = parseFloat(i6.value); if (v === v && v >= 0) { cfg.common.vfix = v; fire(); } });
    i7.type = 'number'; i7.step = 5; i7.value = cfg.common.mx; s5.appendChild(i7); s5.appendChild(document.createTextNode('% 이상이면 "횡보 하락장/횡보 상승장"으로 표시 (0이면 끔)'));
    i7.addEventListener('change', function () { var v = parseFloat(i7.value); if (v === v && v >= 0) { cfg.common.mx = v; fire(); } });
    (function () {      // 상승·하락 비대칭: 상승 계열은 느리게, 하락 계열은 빠르게
      var cb = ce('input'); cb.type = 'checkbox'; cb.checked = cfg.common.asym; cb.addEventListener('change', function () { cfg.common.asym = cb.checked; fire(); });
      var lab = ce('label'); lab.appendChild(cb); lab.appendChild(document.createTextNode(' 상승은 느리게·하락은 빠르게  '));
      function nb(k, step, pre, post) { var i = ce('input'); i.type = 'number'; i.step = step; i.value = cfg.common[k]; i.addEventListener('change', function () { var v = parseFloat(i.value); if (v === v && v >= 0) { cfg.common[k] = v; fire(); } }); lab.appendChild(document.createTextNode(pre)); lab.appendChild(i); lab.appendChild(document.createTextNode(post)); }
      nb('smUp', 1, '상승 계열 부드럽게 ', '봉, '); nb('smDn', 1, '하락 계열 ', '봉, '); nb('stUp', 0.05, '상승 바뀜 방지 ', ', '); nb('stDn', 0.05, '하락 ', ' (상승 계열=상승장·상승 원웨이, 하락 계열=하락장·하락 원웨이·패닉셀)');
      s6.appendChild(lab);
    })();
    cm.appendChild(s1); cm.appendChild(s2); cm.appendChild(s3); cm.appendChild(s4); cm.appendChild(s5); cm.appendChild(s6); host.appendChild(cm);
    bo.addEventListener('click', function () { B.KEYS.concat(EXTRA).forEach(function (k) { cfg[k].open = true; els[k].view(); els[k].fill(); }); save(); });
    bc.addEventListener('click', function () { B.KEYS.concat(EXTRA).forEach(function (k) { cfg[k].open = false; els[k].view(); }); save(); });
    br.addEventListener('click', function () { if (confirm((sym || '이 종목') + '의 기준을 모두 기본값으로 되돌릴까요?')) { cfg = B.merge(null); build(host); fire(); } });
  }
  function init(host, cb, s) {
    if (!document.getElementById('cds-css')) { var st = ce('style'); st.id = 'cds-css'; st.textContent = css; document.head.appendChild(st); }
    sym = s || ''; hostEl = host; cfg = load(); onChange = cb; build(host);
  }
  // 마지막 봉 기준 비율·현재 값 갱신 (입력칸은 다시 만들지 않아 입력 중에도 안전)
  function update(res, idx) {
    var i = idx == null ? res.labels.length - 1 : idx, ex = B.explain(res, i); last = res; lastEx = ex;
    updateDur(res, i); updateVwb(res, i); updateVrb(res, i); updateBox(res, i); updateImp(res, i);
    B.KEYS.forEach(function (k) {
      var e = els[k], on = res.cfg[k].on, w = res.W[k][i];
      e.pct.textContent = on ? Math.round(w * 100) + '%' : '꺼짐'; e.bar.style.width = on ? Math.round(w * 100) + '%' : '0';
      e.cur = res.labels[i] === k; e.view();
      e.fill();
    });
  }
  function updateDur(res, i) {
    var e = els.dur, D = B.durAt(res, i); if (!e || !D) return;
    e.pct.textContent = !D.on ? '꺼짐' : D.side ? (D.side > 0 ? '위 ' : '아래 ') + (D.tier ? D.tier + '티어' : '영향없음') + (D.dstr > 0 ? ' · 거리 ' + (D.dist > 0 ? '+' : '') + (Math.round(D.dist * 10) / 10) + '%' : '') : '-';
    e.pct.style.minWidth = '0'; e.pct.style.fontSize = '12px'; e.bar.parentNode.style.display = 'none'; e.bar.style.width = D.on ? Math.round(Math.max(D.str, D.dstr) * 100) + '%' : '0'; e.view(); e.fill();
  }
  function updateVwb(res, i) {
    var e = els.vwb, V = B.vwbAt(res, i); if (!e) return;
    e.pct.textContent = !V.on ? '꺼짐' : (V.st > 0 ? '민트' : V.st < 0 ? '보라' : '미정') + (V.dstr > 0 ? ' · 거리 ' + (V.dist > 0 ? '+' : '') + (Math.round(V.dist * 10) / 10) + '%' : '');
    e.pct.style.minWidth = '0'; e.pct.style.fontSize = '12px'; e.bar.parentNode.style.display = 'none'; e.bar.style.width = V.on ? Math.round(Math.max(V.st ? res.cfg.vwb.ss / 100 : 0, V.dstr) * 100) + '%' : '0'; e.view(); e.fill();
  }
  function updateVrb(res, i) {
    var e = els.vrb, R = B.vrbAt(res, i); if (!e) return;
    e.pct.textContent = !R.on ? '꺼짐' : R.sdn > 0 ? '급락 후 반등 ' + Math.round(R.rdn * 100) + '% · 세기 ' + Math.round(R.sdn * 100) + '%' : R.sup > 0 ? '급등 후 되돌림 ' + Math.round(R.rup * 100) + '% · 세기 ' + Math.round(R.sup * 100) + '%' : '해당 없음';
    e.pct.style.minWidth = '0'; e.pct.style.fontSize = '12px'; e.bar.parentNode.style.display = 'none'; e.view(); e.fill();
  }
  // 영향 표: 가로 = 7개 장세, 세로 = 영향. 1.00보다 크면 점수를 키우고(초록), 작으면 줄인다(주황). 맨 아래가 전부 곱한 값
  function updateImp(res, i) {
    if (!impEl) return;
    var I = B.impact(res, i), L = B.LABELS, h = '<table><tr><th></th>' + B.KEYS.map(function (k) { return '<th title="' + L[k].name + '"><i style="background:' + L[k].color + '"></i></th>'; }).join('') + '</tr>';
    function cell(v, off) {
      var p = Math.round((v - 1) * 100), t = !off && Math.abs(p) >= 1 ? (p > 0 ? '+' : '') + p + '%' : '·', cl = off || Math.abs(p) < 1 ? 'z' : p > 0 ? 'u' : 'd';
      return '<td class="' + cl + '">' + t + '</td>';
    }
    I.rows.forEach(function (r) { h += '<tr' + (r.on ? '' : ' class="off"') + '><td class="n">' + r.name + (r.on ? '' : ' (꺼짐)') + '</td>' + B.KEYS.map(function (k) { return cell(r.mu[k], !r.on); }).join('') + '</tr>'; });
    h += '<tr class="tt"><td class="n">전부 곱하면</td>' + B.KEYS.map(function (k) { return cell(I.total[k], false); }).join('') + '</tr></table>';
    h += '<div class="lg">' + B.KEYS.map(function (k) { return '<span><i style="background:' + L[k].color + '"></i>' + L[k].name + '</span>'; }).join(' ') + '</div>';
    impEl.innerHTML = h;
  }
  function updateBox(res, i) {
    var e = els.box, X = B.boxAt(res, i); if (!e) return;
    e.pct.textContent = !X.on ? '꺼짐' : X.act ? (X.post ? (X.post < 0 ? '하락 뒤 ' : '상승 뒤 ') : '') + Math.round(X.hours) + '시간' + (X.tier ? ' · ' + X.tier + '티어' : '') : '없음';
    e.pct.style.minWidth = '0'; e.pct.style.fontSize = '12px'; e.bar.parentNode.style.display = 'none'; e.view(); e.fill();
  }
  function pie(cv, res, idx) {
    var ctx = cv.getContext('2d'), s = cv.width, r = s / 2 - 2, a = -Math.PI / 2, i = idx == null ? res.labels.length - 1 : idx;
    ctx.clearRect(0, 0, s, s);
    B.KEYS.forEach(function (k) {
      var w = res.W[k][i]; if (!(w > 0)) return;
      ctx.beginPath(); ctx.moveTo(s / 2, s / 2); ctx.arc(s / 2, s / 2, r, a, a + w * Math.PI * 2); ctx.closePath(); ctx.fillStyle = B.LABELS[k].color; ctx.fill(); a += w * Math.PI * 2;
    });
    ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(s / 2, s / 2, r * 0.56, 0, Math.PI * 2); ctx.fill(); ctx.globalCompositeOperation = 'source-over';
  }
  root.JunoCards = { setSymbol: setSymbol, init: init, update: update, pie: pie, cfg: function () { return cfg; } };
})(window);
