"""OKX 무기한 스왑 봉을 과거까지 받아 data/ 에 CSV 로 저장한다. (백테스트·소거 실험용 데이터)
사용: python3 scripts/fetch_candles.py [봉=15m] [일수=182] [종목,종목...=BTC-USDT-SWAP,ETH-USDT-SWAP]
이미 받은 파일이 있으면 이어서 합친다. 마감된 봉만 저장한다. 시세는 공개 API라 키가 필요 없다."""
import csv, json, os, sys, time, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get('OKX_BASE', 'https://www.okx.com')
BAR_MS = {'5m': 300000, '15m': 900000, '1H': 3600000, '4H': 14400000}


def get(path, params, tries=5):
    url = BASE + path + '?' + urllib.parse.urlencode(params)
    for k in range(tries):
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=20)
            j = json.loads(r.read().decode('utf8'))
            if j.get('code') == '0':
                return j['data']
            err = j.get('msg')
        except Exception as e:
            err = type(e).__name__
        time.sleep(1.5 * (k + 1))
    raise RuntimeError('OKX 받기 실패: %s %s' % (path, err))


def load(path):
    rows = {}
    if os.path.exists(path):
        with open(path) as f:
            for r in csv.reader(f):
                if r and r[0] != 't':
                    rows[int(r[0])] = r
    return rows


def fetch(inst, bar, days):
    path = os.path.join(ROOT, 'data', '%s_%s.csv' % (inst, bar))
    rows = load(path)
    start_ms = int(time.time() * 1000) - days * 86400000
    new = 0
    # 최근 쪽 먼저(공개 candles), 그다음 history-candles 로 과거로 거슬러 간다
    after = None
    data = get('/api/v5/market/candles', {'instId': inst, 'bar': bar, 'limit': 300})
    while True:
        for r in data:
            if r[8] == '1':
                t = int(r[0])
                if t not in rows and t >= start_ms:
                    new += 1
                rows[t] = [r[0], r[1], r[2], r[3], r[4], r[5]]
        if not data:
            break
        oldest = int(data[-1][0])
        if oldest <= start_ms:
            break
        if after is not None and oldest >= after:   # 더 안 내려가면 멈춤(방어)
            break
        # 이미 받아 둔 구간이면 건너뛰기: 연속으로 이어져 있으면 더 받을 필요 없다
        after = oldest
        time.sleep(0.15)    # 공개 API 요청 제한(2초에 20번)보다 느리게
        data = get('/api/v5/market/history-candles', {'instId': inst, 'bar': bar, 'after': after, 'limit': 300})
    out = [rows[t] for t in sorted(rows) if t >= start_ms]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['t', 'o', 'h', 'l', 'c', 'v'])
        w.writerows(out)
    gaps = sum(1 for a, b in zip(out, out[1:]) if int(b[0]) - int(a[0]) != BAR_MS.get(bar, 0)) if bar in BAR_MS else 0
    print('%s %s: %d봉 저장 (새로 %d봉, 빈 구간 %d곳) %s ~ %s' % (inst, bar, len(out), new, gaps,
          time.strftime('%Y-%m-%d', time.gmtime(int(out[0][0]) / 1000)) if out else '-', time.strftime('%Y-%m-%d', time.gmtime(int(out[-1][0]) / 1000)) if out else '-'))


def main():
    bar = sys.argv[1] if len(sys.argv) > 1 else '15m'
    days = int(sys.argv[2]) if len(sys.argv) > 2 else 182
    insts = (sys.argv[3] if len(sys.argv) > 3 else 'BTC-USDT-SWAP,ETH-USDT-SWAP').split(',')
    for inst in insts:
        fetch(inst, bar, days)


if __name__ == '__main__':
    main()
