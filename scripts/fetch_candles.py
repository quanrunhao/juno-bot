"""OKX 무기한 스왑(BTC-USDT-SWAP 등)과 Bybit 무기한(QQQUSDT, SOXXUSDT 등, 이름에 "-"가 없는 것)의 봉을 과거까지 받아 data/ 에 CSV 로 저장한다. (백테스트·소거 실험용 데이터)
사용: python3 scripts/fetch_candles.py [봉=15m] [일수=182] [종목,종목...=BTC-USDT-SWAP,ETH-USDT-SWAP]   예) ... 15m 182 QQQUSDT,SOXXUSDT
이미 받은 파일이 있으면 이어서 합친다. 마감된 봉만 저장한다. 시세는 공개 API라 키가 필요 없다."""
import csv, json, os, sys, time, urllib.error, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = os.environ.get('OKX_BASE', 'https://www.okx.com')
BYBIT_HOSTS = [os.environ['BYBIT_BASE']] if os.environ.get('BYBIT_BASE') else ['https://api.bybit.com', 'https://api.bytick.com', 'https://api.bybit.nl']   # 막히면 다음 주소로
BY_IV = {'5m': '5', '15m': '15', '1H': '60', '4H': '240'}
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


def fetch_bybit(inst, bar, days):
    """Bybit v5 kline(선물 linear). 최신이 앞, 한 번에 최대 1000봉. 마감 안 된 마지막 봉은 버린다."""
    path = os.path.join(ROOT, 'data', '%s_%s.csv' % (inst, bar))
    rows = load(path)
    now_ms = int(time.time() * 1000)
    start_ms = now_ms - days * 86400000
    step = BAR_MS[bar]
    new, end = 0, None
    while True:
        p = {'category': 'linear', 'symbol': inst, 'interval': BY_IV[bar], 'limit': 1000}
        if end is not None:
            p['end'] = end
        data, err = None, ''
        for host in BYBIT_HOSTS:
            url = host + '/v5/market/kline?' + urllib.parse.urlencode(p)
            for k in range(3):
                try:
                    r = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}), timeout=20)
                    j = json.loads(r.read().decode('utf8'))
                    if j.get('retCode') == 0:
                        data = j['result']['list']
                        break
                    err = '%s retCode=%s %s' % (host, j.get('retCode'), j.get('retMsg'))
                except urllib.error.HTTPError as e:
                    err = '%s HTTP %s' % (host, e.code)
                    if e.code in (403, 451):    # 지역 차단: 같은 주소로 다시 해도 소용없다
                        break
                except Exception as e:
                    err = '%s %s' % (host, type(e).__name__)
                time.sleep(1.5 * (k + 1))
            if data is not None:
                break
        if data is None:
            raise RuntimeError('Bybit 받기 실패: %s %s' % (inst, err))
        if not data:
            break
        for r in data:
            t = int(r[0])
            if t + step > now_ms:      # 아직 마감 안 된 봉
                continue
            if t not in rows and t >= start_ms:
                new += 1
            rows[t] = [r[0], r[1], r[2], r[3], r[4], r[5]]
        oldest = int(data[-1][0])
        if oldest <= start_ms or (end is not None and oldest - 1 >= end):
            break
        end = oldest - 1
        time.sleep(0.2)
    save(path, rows, start_ms, inst, bar, new)


def save(path, rows, start_ms, inst, bar, new):
    out = [rows[t] for t in sorted(rows) if t >= start_ms]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['t', 'o', 'h', 'l', 'c', 'v'])
        w.writerows(out)
    gaps = sum(1 for a, b in zip(out, out[1:]) if int(b[0]) - int(a[0]) != BAR_MS.get(bar, 0)) if bar in BAR_MS else 0
    print('%s %s: %d봉 저장 (새로 %d봉, 빈 구간 %d곳) %s ~ %s' % (inst, bar, len(out), new, gaps,
          time.strftime('%Y-%m-%d', time.gmtime(int(out[0][0]) / 1000)) if out else '-', time.strftime('%Y-%m-%d', time.gmtime(int(out[-1][0]) / 1000)) if out else '-'))


def fetch(inst, bar, days):
    if '-' not in inst:
        return fetch_bybit(inst, bar, days)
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
    save(path, rows, start_ms, inst, bar, new)


def main():
    bar = sys.argv[1] if len(sys.argv) > 1 else '15m'
    days = int(sys.argv[2]) if len(sys.argv) > 2 else 182
    insts = (sys.argv[3] if len(sys.argv) > 3 else 'BTC-USDT-SWAP,ETH-USDT-SWAP').split(',')
    bad = []
    for inst in insts:
        try:
            fetch(inst, bar, days)
        except Exception as e:      # 한 종목이 막혀도 나머지는 저장한다
            print('실패: %s (%s)' % (inst, e))
            bad.append(inst)
    if bad:
        print('받지 못한 종목: ' + ', '.join(bad))
        sys.exit(1)


if __name__ == '__main__':
    main()
