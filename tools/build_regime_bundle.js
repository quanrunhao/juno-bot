// core.js + mix.js 를 파일 하나(dist/junobot-regime.js)로 묶고, 쓰기 쉬운 겉껍질 JunoRegime 을 붙인다. ES5, 의존성 없음.
// 실행: node tools/build_regime_bundle.js
var fs = require('fs'), path = require('path'), R = path.join(__dirname, '..');
var core = fs.readFileSync(path.join(R, 'core.js'), 'utf8'), mix = fs.readFileSync(path.join(R, 'mix.js'), 'utf8');
var head = '/* Juno Bot 장세 판별기 (단독 번들) — core.js + mix.js + JunoRegime. 브라우저: <script src="junobot-regime.js">, node: require().\n' +
  '   거래량 가중 밴드(vwb)는 Uptrick "Volume Weighted Bands"(CC BY-SA 4.0, © Uptrick)에서 옮겨 온 것이다. 출처 표시를 지우지 말 것. */\n';
var wrap = fs.readFileSync(path.join(R, 'tools', 'regime_wrapper.js'), 'utf8');
var out = head + '(function (G) {\n  "use strict";\n  var __core, __mix;\n' +
  '  (function () { var module = { exports: {} }, exports = module.exports; var window = undefined;\n' + core + '\n  __core = module.exports; })();\n' +
  '  (function () { var module = { exports: {} }, require = function () { return __core; };\n' + mix + '\n  __mix = module.exports; })();\n' +
  wrap + '\n})(typeof window !== "undefined" ? window : globalThis);\n';
fs.mkdirSync(path.join(R, 'dist'), { recursive: true });
fs.writeFileSync(path.join(R, 'dist', 'junobot-regime.js'), out);
console.log('dist/junobot-regime.js', out.length, 'bytes');
