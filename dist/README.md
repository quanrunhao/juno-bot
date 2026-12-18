# Juno 장세 판별기 — 이식용 단독 파일

`junobot-regime.js` 하나(의존성 없음, ES5)에 core.js + mix.js + 겉껍질이 들어 있어요. 다시 만들기: `node tools/build_regime_bundle.js`.

```html
<script src="junobot-regime.js"></script>
<script>
var r = JunoRegime.analyze(candles);   // candles: 오래된 봉 → 최신 봉
r.label   // 'panicSell'|'downOne'|'down'|'range'|'up'|'upOne'|'panicBuy'
r.name, r.color, r.guide, r.ratios   // 한글 이름·색·안내·7칸 비율(합 1)
r.mixed   // 횡보+하락/상승 복합이면 {name:'횡보 하락장'} 아니면 null
r.history(200)  // 최근 200봉 각각의 판정, r.labels = 봉별 라벨 전체
</script>
```
node: `var J = require('./junobot-regime.js')`.

## 입력 규칙 (중요)
- 봉: `{t,o,h,l,c,v}` 배열(t는 초·밀리초 모두 가능) 또는 열 묶음 `{t:[],o:[],h:[],l:[],c:[],v:[]}`. 간격이 일정해야 하고 **마감된 봉만**(진행 중 봉 금지).
- **봉 크기 5분·15분·1시간·4시간**. 엔진 값은 5분봉으로 맞춘 '봉 개수'라 봉이 클수록 다른 판별기처럼 움직여요(1H는 5분봉 라벨과 일치율 34%, 4H 29%). 쓰는 봉으로 직접 확인할 것.
- 봉이 **200개 이상, 가능하면 30일치 이상**(200선·변동성 계산). 앞쪽 라벨은 워밍업 차이가 있고, 최근 봉 판정은 입력 길이와 무관하게 안정적(6,000봉 vs 전체 비교에서 마지막 400봉 불일치 0).
- 거래량이 없는 시장이면 `v`를 0으로 넣어도 돌지만 거래량 기준(패닉·원웨이)은 꺼진 것과 같아져요.

## 알아둘 점
- 미래 참조 없음: 봉 i의 라벨은 i까지의 데이터만 씀(앞쪽 잘라 다시 계산해도 같음).
- 장세는 **"지금이 어떤 장인가"를 읽는 인식기**이지 예측기가 아니에요(시작은 늦게 잡음). 매매 신호로 쓰면 안 됨 — 검증은 `CLAUDE.md` 참고.
- 기본값은 BTC·ETH(코인) 정답 구간으로 맞춘 시작값. 다른 종목은 `JunoRegime.defaults()`를 고쳐 `{config: ...}`로 넘기세요.
- 출처 표시: 거래량 가중 밴드는 Uptrick(CC BY-SA 4.0) 기반 — 파일 머리말의 표시를 지우지 말 것.
