"""실제 주식시장 봉(QQQ·SOXX 등)을 야후 파이낸스(yfinance)로 받아 data/stocks/ 에 저장한다. 키 없음, 읽기만.
사용: python3 scripts/fetch_stocks.py [종목,종목..=QQQ,SOXX,^NDX,^SOX]
저장: data/stocks/<종목>_1H.csv (최대 약 2년, 정규장 시간만)  /  <종목>_1D.csv (가능한 전체)  형식: t(ms),o,h,l,c,v  (data/*.csv 와 같음)
※ 야후는 1시간봉을 최근 730일까지만 준다. 더 긴 기간은 일봉으로만 가능."""
import os, sys, csv

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'data', 'stocks')


def save(df, path):
    rows = []
    for ts, r in df.iterrows():
        try:
            o, h, l, c, v = (float(r['Open']), float(r['High']), float(r['Low']), float(r['Close']), float(r['Volume']))
        except Exception:
            continue
        if o != o or c != c:      # NaN 건너뜀
            continue
        rows.append([int(ts.timestamp() * 1000), round(o, 4), round(h, 4), round(l, 4), round(c, 4), round(v)])
    rows.sort()
    with open(path, 'w', newline='') as f:
        w = csv.writer(f)
        w.writerow(['t', 'o', 'h', 'l', 'c', 'v'])
        w.writerows(rows)
    return rows


def main():
    import yfinance as yf
    syms = (sys.argv[1] if len(sys.argv) > 1 else 'QQQ,SOXX,^NDX,^SOX').split(',')
    os.makedirs(OUT, exist_ok=True)
    for s in syms:
        s = s.strip()
        name = s.replace('^', '')
        for tag, kw in (('1H', dict(interval='1h', period='730d')), ('1D', dict(interval='1d', period='max'))):
            try:
                df = yf.Ticker(s).history(auto_adjust=False, **kw)
                rows = save(df, os.path.join(OUT, '%s_%s.csv' % (name, tag)))
                if rows:
                    import datetime
                    a = datetime.datetime.utcfromtimestamp(rows[0][0] / 1000).date()
                    b = datetime.datetime.utcfromtimestamp(rows[-1][0] / 1000).date()
                    print('%s %s: %d봉 (%s ~ %s)' % (s, tag, len(rows), a, b))
                else:
                    print('%s %s: 받은 봉 없음' % (s, tag))
            except Exception as e:
                print('%s %s 실패: %s' % (s, tag, e))


if __name__ == '__main__':
    main()
