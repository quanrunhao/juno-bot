# Juno Bot
Juno Chart의 짝 프로젝트: 5분봉 장세 판별(원웨이/일반장) + 자동매매 관찰 모드. 정적 사이트, 빌드 없음. UI 문구는 모두 한국어, 사용자에게는 짧고 쉬운 말로 답한다.
- `core.js`: 엘리게이터·장세 판별(화면/서버 공용). `test.js`: 가짜 데이터로 확인 (`node test.js`).
- 시세는 OKX 공개 API. 지금은 주문 기능이 없다(관찰 모드). 실전 주문은 모의투자 검증 뒤에.
- 울타리(최대 비중·손절·일일 손실 한도·원웨이 중 역추세 금지)는 AI 판단이 아니라 코드로 고정한다.
- `core.js`의 `vwb`(거래량 가중 밴드)는 Uptrick "Volume Weighted Bands"(CC BY-SA 4.0, © Uptrick)를 Juno Chart에서 옮겨 온 것. 출처 표시를 지울 것.
