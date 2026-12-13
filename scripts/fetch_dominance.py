"""USDT 도미넌스(USDT.D)를 직접 계산하려고, 상위 코인 시가총액을 CoinGecko 공개 API 에서 받아 data/dominance/ 에 저장한다. 키 없음, 읽기만.
사용: python3 scripts/fetch_dominance.py
저장: data/dominance/<코인>_daily.csv (t,mcap,price: 최근 365일 일 단위)  /  <코인>_hourly.csv (최근 90일 시간 단위)
※ 트레이딩뷰의 USDT.D 는 전체 시장 대비라 값이 다르다. 여기서는 '상위 10개 합계 대비 USDT 비중'(근사)으로 방향·변화를 본다.
※ CoinGecko 무료 API 는 호출 제한이 있어 호출 사이에 쉬고 실패하면 다시 시도한다."""
import csv, json, os, sys, time, urllib.request, urllib.error

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'data', 'dominance')
COINS = ['tether', 'bitcoin', 'ethereum', 'binancecoin', 'ripple', 'solana', 'usd-coin', 'dogecoin', 'tron', 'cardano']
UA = {'User-Agent': 'juno-bot-dominance', 'Accept': 'application/json'}


def get(url):
    for k in range(6):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError as e:
            wait = 20 + 15 * k if e.code == 429 else 3 + 3 * k
            print('  HTTP', e.code, '→', wait, '초 쉬고 다시')
            time.sleep(wait)
        except Exception as e:
            print('  오류', e)
            time.sleep(3 + 3 * k)
    return None


def save(coin, tag, days):
    j = get('https://api.coingecko.com/api/v3/coins/%s/market_chart?vs_currency=usd&days=%d' % (coin, days))
    if not j or 'market_caps' not in j:
        print(coin, tag, '실패')
        return 0
    px = {int(t): p for t, p in j.get('prices', [])}
    rows = [[int(t), round(m, 2), round(px.get(int(t), 0), 6)] for t, m in j['market_caps'] if m]
    with open(os.path.join(OUT, '%s_%s.csv' % (coin, tag)), 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['t', 'mcap', 'price'])
        w.writerows(rows)
    print(coin, tag, len(rows), '개')
    return len(rows)


def main():
    os.makedirs(OUT, exist_ok=True)
    for c in COINS:
        save(c, 'daily', 365)
        time.sleep(8)
        save(c, 'hourly', 90)
        time.sleep(8)


if __name__ == '__main__':
    main()
