/* OKX 5분봉 받기(화면 공용, 옛 브라우저용 문법). 받은 봉은 종목별로 모아 두고, 새로고침은 최근 것만 합치고, 과거는 버튼으로 더 받는다. */
(function (root) {
  'use strict';
  var BASE = 'https://www.okx.com/api/v5/market/', MAX = 30000, S = {};
  function get(url) {
    return new Promise(function (res, rej) {
      var x = new XMLHttpRequest(); x.open('GET', url); x.timeout = 15000;
      x.onload = function () { try { res(JSON.parse(x.responseText)); } catch (e) { rej(new Error('응답을 읽지 못했어요')); } };
      x.onerror = x.ontimeout = function () { rej(new Error('OKX에 연결하지 못했어요')); }; x.send();
    });
  }
  function st(inst, bar) { var k = inst + '|' + bar; return S[k] || (S[k] = { map: {}, cursor: null, done: false, n: 0 }); }
  function page(inst, bar, path, after) {
    var s = st(inst, bar);
    return get(BASE + path + '?instId=' + inst + '&bar=' + bar + '&limit=300' + (after ? '&after=' + after : '')).then(function (j) {
      if (j.code !== '0') throw new Error(j.msg || '받기 실패');
      j.data.forEach(function (r) { if (r[8] === '1' && !s.map[r[0]]) { s.map[r[0]] = r; s.n++; } });
      return j.data.length ? j.data[j.data.length - 1][0] : null;   // 이 쪽에서 가장 오래된 봉 시각
    });
  }
  // 최근 봉 합치기. 처음이면 과거 두 쪽(약 600봉)도 같이 받는다
  function latest(inst, bar) {
    var s = st(inst, bar), first = s.cursor === null;
    return page(inst, bar, 'candles').then(function (old) {
      if (!first) return;
      s.cursor = old;
      return more(inst, bar, 2);
    });
  }
  // 과거 pages쪽(1쪽=300봉) 더 받기
  function more(inst, bar, pages) {
    var s = st(inst, bar), k = 0;
    function step() {
      if (k >= pages || s.done || s.cursor === null || s.n >= MAX) { if (s.n >= MAX) s.done = true; return Promise.resolve(); }
      k++;
      return page(inst, bar, 'history-candles', s.cursor).then(function (old) {
        if (old === null || old === s.cursor) { s.done = true; return; }
        s.cursor = old; return step();
      });
    }
    return step();
  }
  function bars(inst, bar) {
    var s = st(inst, bar), d = { t: [], o: [], h: [], l: [], c: [], v: [] };
    Object.keys(s.map).map(function (k) { return s.map[k]; }).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (r) {
      d.t.push(Math.floor(+r[0] / 1000)); d.o.push(+r[1]); d.h.push(+r[2]); d.l.push(+r[3]); d.c.push(+r[4]); d.v.push(+r[5]);
    });
    return d;
  }
  function info(inst, bar) { var s = st(inst, bar); return { n: s.n, done: s.done }; }
  root.JunoFeed = { latest: latest, more: more, bars: bars, info: info };
})(window);
