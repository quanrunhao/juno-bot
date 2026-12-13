"""미국 주식 30분봉(최근 60일)을 야후(yfinance)로 받아 .cache/stocks_30m.json 에 저장한다. 키 없음.
장이 열려 있을 때(평일 UTC 13:00~21:30)만 받는다. 아니면 {"skipped": true} 만 저장. 마감되지 않은 마지막 봉은 버린다.
종목 목록: data/setups/universe.json 의 "stocks". 형식: {"종목": [[시작초, o, h, l, c, v], ...]} (오래된 순)"""
import json, os, sys, time, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, '.cache', 'stocks_30m.json')


def market_open(now):
    t = datetime.datetime.utcfromtimestamp(now)
    return t.weekday() < 5 and (13 <= t.hour < 21 or (t.hour == 21 and t.minute <= 30))


def frame_rows(df, now, live=None):
    """DataFrame(시간 인덱스, Open/High/Low/Close/Volume) → 마감된 봉만 [[초,o,h,l,c,v]...]"""
    rows = []
    for ts, r in df.iterrows():
        try:
            o, h, l, c, v = (float(r['Open']), float(r['High']), float(r['Low']), float(r['Close']), float(r['Volume']))
        except Exception:
            continue
        if o != o or c != c or h != h or l != l:
            continue
        t = int(ts.timestamp())
        if t + 1800 > now:      # 아직 진행 중인 봉 (live 가 주어지면 따로 담는다)
            if live is not None and t <= now:
                live.append([t, round(o, 4), round(h, 4), round(l, 4), round(c, 4), round(v)])
            continue
        rows.append([t, round(o, 4), round(h, 4), round(l, 4), round(c, 4), round(v)])
    rows.sort()
    return rows


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    now = int(time.time())
    if os.environ.get('FORCE') != '1' and not market_open(now):
        json.dump({'skipped': True, 'at': now}, open(OUT, 'w'))
        print('장이 닫혀 있어서 건너뜀')
        return
    syms = json.load(open(os.path.join(ROOT, 'data', 'setups', 'universe.json')))['stocks']
    import yfinance as yf
    data = {}
    live = {}
    try:
        df = yf.download(tickers=' '.join(syms), interval='30m', period='60d', group_by='ticker', auto_adjust=False, progress=False, threads=True)
    except Exception as e:
        print('받기 실패:', type(e).__name__, e)
        sys.exit(1)
    for s in syms:
        try:
            sub = df[s].dropna(how='all') if len(syms) > 1 else df.dropna(how='all')
            lv = []
            rows = frame_rows(sub, now, lv)
            if rows:
                data[s] = rows
                if lv:
                    live[s] = lv[-1]
        except Exception as e:
            print('건너뜀', s, type(e).__name__)
    json.dump({'at': now, 'bars': data, 'live': live}, open(OUT, 'w'))
    print('받은 종목', len(data), '/', len(syms))
    if not data:
        sys.exit(1)


if __name__ == '__main__':
    main()
