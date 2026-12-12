# Juno Bot
Juno Chart의 짝 프로젝트: 5분봉 장세 판별(원웨이/일반장) + 자동매매 관찰 모드. 정적 사이트, 빌드 없음. UI 문구는 모두 한국어, 사용자에게는 짧고 쉬운 말로 답한다.
- `core.js`: 엘리게이터·장세 판별(화면/서버 공용). `test.js`: 가짜 데이터로 확인 (`node test.js`).
- 시세는 OKX 공개 API. 지금은 주문 기능이 없다(관찰 모드). 실전 주문은 모의투자 검증 뒤에.
- 울타리(최대 비중·손절·일일 손실 한도·원웨이 중 역추세 금지)는 AI 판단이 아니라 코드로 고정한다.
- `core.js`의 `vwb`(거래량 가중 밴드)는 Uptrick "Volume Weighted Bands"(CC BY-SA 4.0, © Uptrick)를 Juno Chart에서 옮겨 온 것. 출처 표시를 지울 것.
- `mix.js`: 장세 7칸(패닉셀·하락 원웨이·하락장·횡보장·상승장·상승 원웨이·패닉바이) 점수 → 비율(원 그래프) 계산. `cards.js`: 7칸 화면(칸마다 기준 펼치기·접기·사용 끄기, 설정은 localStorage `junobot.cfg.v2`). 두 화면(index.html, bot.html)이 같이 쓴다.
- `feed.js`: OKX 시세 받기(5m/15m). `scripts/fetch_candles.py` + `.github/workflows/fetch_candles.yml`: 백테스트용 과거 봉을 data/*.csv 로 저장(Actions에서 직접 실행).
- 아이패드(iOS 12)용 `bot.html`과 공용 파일(core/mix/feed/cards.js)은 옛 문법(ES5)만 쓴다: `npx acorn --ecma5 --silent 파일` 로 확인.
- 8번째 칸 `dur`(200선 이탈 기간): 200선 한쪽에 머문 시간으로 등급(1·2·3티어)을 매기고 7개 장세의 점수에 (1 + b×세기)를 곱한다. 설정은 `cfg.dur`(mix.js DEFAULTS), 200선 아래일 때의 영향 b_*(%)를 적으면 위일 때는 좌우 대칭.
