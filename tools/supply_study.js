// USDT 발행량 변화(최근 k일) → 이후 h일 BTC·ETH 수익. 발행량: data/dominance/usdt_supply_daily.csv(DefiLlama), 가격: 일봉 CSV 또는 15분봉 묶음
var fs = require('fs'), bt = require('./backtest.js');
function readSupply() { var m = {}; fs.readFileSync(__dirname + '/../data/dominance/usdt_supply_daily.csv', 'utf8').trim().split('\n').slice(1).forEach(function (l) { var a = l.split(','); m[Math.round(+a[0] / 86400e3)] = +a[1]; }); return m; }
function dailyFrom15m(inst) { var d = bt.load(inst, '15m'), m = {}, i; for (i = 0; i < d.t.length; i++) { var k = Math.floor(d.t[i] / 86400); m[k] = d.c[i]; } return m; }   // 그날 마지막 종가
function corr(a, b) { var n = a.length, ma = 0, mb = 0, i; for (i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; var sab = 0, sa = 0, sb = 0; for (i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; } return sab / Math.sqrt(sa * sb); }
module.exports = { readSupply: readSupply, dailyFrom15m: dailyFrom15m, corr: corr };
if (require.main === module) {
  var U = readSupply();
  ['BTC-USDT-SWAP', 'ETH-USDT-SWAP'].forEach(function (inst) {
    var P = dailyFrom15m(inst), days = Object.keys(P).map(Number).sort(function (a, b) { return a - b; }).filter(function (k) { return U[k] && U[k - 7] && U[k - 14]; });
    console.log('[' + inst.slice(0, 3) + '] 일 ' + days.length + '개 (' + new Date(days[0] * 86400e3).toISOString().slice(0, 10) + '~' + new Date(days[days.length - 1] * 86400e3).toISOString().slice(0, 10) + ')');
    [[7, 7], [14, 7], [7, 14], [3, 3]].forEach(function (kh) { var k = kh[0], h = kh[1], out = [];
      for (var off = 0; off < h; off++) { var x = [], y = []; for (var i = k + off; i < days.length - h; i += h) { var d = days[i]; if (P[d - k] === undefined || P[d + h] === undefined) continue; x.push(Math.log(U[d] / U[d - k])); y.push(Math.log(P[d + h] / P[d])); } out.push(corr(x, y)); }
      var h1 = Math.floor(days.length / 2), a = [], b = [], a2 = [], b2 = [];
      for (var j = k; j < days.length - h; j += h) { var dd = days[j]; if (P[dd - k] === undefined || P[dd + h] === undefined) continue; var xx = Math.log(U[dd] / U[dd - k]), yy = Math.log(P[dd + h] / P[dd]); if (j < h1) { a.push(xx); b.push(yy); } else { a2.push(xx); b2.push(yy); } }
      console.log('  과거 ' + k + '일 발행량 변화 → 이후 ' + h + '일 수익, 겹치지 않는 표본 상관(시작일 ' + h + '가지) ' + out.map(function (v) { return v.toFixed(2); }).join(' ') + ' | 앞 절반 ' + corr(a, b).toFixed(2) + '(n' + a.length + ') 뒤 절반 ' + corr(a2, b2).toFixed(2) + '(n' + a2.length + ')'); });
  });
}
