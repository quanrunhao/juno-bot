# 자리 후보 — Cloudflare Workers 가벼운 감시

1분마다 BTC·ETH 현재 봉이 '이평선 겹침 자리'에 닿았는지만 보고 텔레그램으로 알립니다(주문 없음). 무거운 계산은 GitHub Actions 가 하고 `data/setups/watch.json` 에 남깁니다(봉 마감마다 갱신).

## 배포 (대시보드만으로, iPad 가능)
1. Cloudflare 대시보드 → Workers & Pages → Create → Hello World 로 워커 하나 만들기 → Edit code → 기본 코드를 지우고 `worker/setups_watch.js` 전체를 붙여 넣고 Deploy.
2. Settings → Variables and Secrets 에서 **Secret** 두 개: `TG_TOKEN`, `TG_CHAT` (채팅·코드에 값을 쓰지 마세요).
3. Storage & Databases → KV → 네임스페이스 하나 만들기 → 워커 Settings → Bindings → KV namespace, **변수 이름은 `KV`**.
4. Settings → Triggers → Cron Triggers → `* * * * *`.
5. 확인: 워커 주소 뒤에 `?test=1` 을 붙여 열면 텔레그램 시험 메시지, 그냥 열면 지금 상태(JSON, 알림은 안 보냄).
6. 알림이 Actions 와 겹치지 않게: GitHub 저장소 Settings → Secrets and variables → Actions → Variables 에 `NO_PRE_TG` = `1` 추가(Actions 는 화면용 기록만 하고 '닿는 중' 텔레그램은 안 보냄).

## 한계
- 선 값은 마지막 마감 봉 기준이라 진행 중 봉의 실제 값과 조금 다를 수 있음. Pages 반영·Actions 지연으로 봉 전환 직후 몇 분은 자료가 한 봉 늦을 수 있음(그땐 알림에 표시).
- 코인만(주식 제외). 무료 플랜 CPU 한도(10ms) 안에 들도록 계산을 최소화함.
- OKX 가 Cloudflare 쪽 접속을 막으면 `note` 에 'OKX 오류'가 나옵니다.
