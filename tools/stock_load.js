// 실제 주식 봉(data/stocks/<종목>_1H|1D.csv, 야후)을 backtest 가 읽는 형태({t초,o,h,l,c,v})로 읽는다.
var fs = require('fs');
function load(name, tag) {
  var L = fs.readFileSync(__dirname + '/../data/stocks/' + name + '_' + tag + '.csv', 'utf8').trim().split('\n').slice(1).map(function (l) { return l.split(',').map(Number); }), d = { t: [], o: [], h: [], l: [], c: [], v: [] };
  L.forEach(function (r) { if (!(r[4] > 0)) return; d.t.push(Math.round(r[0] / 1000)); d.o.push(r[1]); d.h.push(r[2]); d.l.push(r[3]); d.c.push(r[4]); d.v.push(r[5]); });
  return d;
}
module.exports = { load: load };
