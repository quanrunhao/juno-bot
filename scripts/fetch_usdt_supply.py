"""스테이블코인 발행량(USDT 등) 일별 전체 기록을 DefiLlama 공개 API 에서 받아 data/dominance/ 에 저장한다. 키 없음, 읽기만.
사용: python3 scripts/fetch_usdt_supply.py
저장: data/dominance/usdt_supply_daily.csv (t ms, 총 발행량 달러), usdc_supply_daily.csv. 2017년부터."""
import csv, json, os, time, urllib.request, urllib.error

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'data', 'dominance')
UA = {'User-Agent': 'juno-bot-supply', 'Accept': 'application/json'}
# DefiLlama 스테이블코인 번호: 1=USDT, 2=USDC
COINS = [('usdt', 1), ('usdc', 2)]


def get(url):
    for k in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return json.loads(r.read())
        except Exception as e:
            print('  오류', e)
            time.sleep(3 + 4 * k)
    return None


def main():
    os.makedirs(OUT, exist_ok=True)
    for name, sid in COINS:
        j = get('https://stablecoins.llama.fi/stablecoincharts/all?stablecoin=%d' % sid)
        if not isinstance(j, list):
            print(name, '실패')
            continue
        rows = []
        for x in j:
            try:
                t = int(x['date']) * 1000
                v = x.get('totalCirculatingUSD', {}).get('peggedUSD')
                if v is None:
                    v = x.get('totalCirculating', {}).get('peggedUSD')
                if v:
                    rows.append([t, round(float(v), 2)])
            except Exception:
                continue
        rows.sort()
        with open(os.path.join(OUT, '%s_supply_daily.csv' % name), 'w', newline='') as f:
            w = csv.writer(f)
            w.writerow(['t', 'supply'])
            w.writerows(rows)
        print(name, len(rows), '개', rows[0][0] if rows else '', rows[-1][0] if rows else '')


if __name__ == '__main__':
    main()
