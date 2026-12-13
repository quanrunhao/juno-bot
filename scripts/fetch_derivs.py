"""파생상품 보조 데이터(펀딩비·미결제약정·롱숏 비율·테이커 비율)를 Binance 공개 보관소(data.binance.vision)에서 받아 data/derivs/ 에 저장한다.
키 없음, 읽기만. 사용: python3 scripts/fetch_derivs.py [일수=730] [종목,종목..=BTCUSDT,ETHUSDT]
저장: data/derivs/<종목>_funding.csv (t,rate)  /  data/derivs/<종목>_metrics15m.csv (t,oi,oi_value,top_ls_count,top_ls_sum,ls_count,taker_ls)
- 펀딩비: 월별 zip (fundingRate), 미결제약정·롱숏: 일별 zip (metrics, 5분 단위 → 15분 끝값으로 줄여 저장). 없는 날은 건너뛴다."""
import csv, io, os, sys, time, zipfile, datetime, urllib.request, urllib.error

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
BASE = 'https://data.binance.vision/data/futures/um'
UA = {'User-Agent': 'juno-bot-derivs'}


def fetch_zip(url):
    for k in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=40) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (404, 403):
                return None            # 없는 날(또는 막힘)
            time.sleep(1 + k)
        except Exception:
            time.sleep(1 + k)
    return None


def rows_of(blob):
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        name = z.namelist()[0]
        text = z.read(name).decode('utf-8', 'replace')
    return list(csv.reader(io.StringIO(text)))


def to_ms(s):
    s = s.strip()
    if s.isdigit():
        return int(s)
    return int(datetime.datetime.strptime(s[:19], '%Y-%m-%d %H:%M:%S').replace(tzinfo=datetime.timezone.utc).timestamp() * 1000)


def parse_funding(rows):
    """calc_time,funding_interval_hours,last_funding_rate (머리글이 있을 수도 없을 수도 있다)"""
    out = []
    for r in rows:
        if len(r) < 3:
            continue
        try:
            out.append((to_ms(r[0]), float(r[2])))
        except Exception:
            continue                   # 머리글
    return out


def parse_metrics(rows):
    """create_time,symbol,sum_open_interest,sum_open_interest_value,count_toptrader_long_short_ratio,sum_toptrader_long_short_ratio,count_long_short_ratio,sum_taker_long_short_vol_ratio"""
    out = []
    for r in rows:
        if len(r) < 8:
            continue
        try:
            t = to_ms(r[0])
            vals = [float(x) if x not in ('', 'null', 'NULL') else None for x in r[2:8]]
        except Exception:
            continue
        out.append((t, vals))
    return out


def month_list(days):
    end = datetime.datetime.utcnow().date()
    start = end - datetime.timedelta(days=days)
    m, out = datetime.date(start.year, start.month, 1), []
    while m <= end:
        out.append('%04d-%02d' % (m.year, m.month))
        m = datetime.date(m.year + (m.month == 12), m.month % 12 + 1, 1)
    return out


def do_symbol(sym, days):
    d = os.path.join(ROOT, 'data', 'derivs')
    os.makedirs(d, exist_ok=True)
    # 펀딩비
    fund = {}
    miss = 0
    for ym in month_list(days):
        blob = fetch_zip('%s/monthly/fundingRate/%s/%s-fundingRate-%s.zip' % (BASE, sym, sym, ym))
        if blob is None:
            miss += 1
            continue
        for t, v in parse_funding(rows_of(blob)):
            fund[t] = v
    start_ms = int((time.time() - days * 86400) * 1000)
    fr = sorted((t, v) for t, v in fund.items() if t >= start_ms)
    with open(os.path.join(d, '%s_funding.csv' % sym), 'w', newline='') as f:
        w = csv.writer(f); w.writerow(['t', 'rate']); w.writerows(fr)
    print('%s 펀딩비: %d개 (없는 달 %d) %s ~ %s' % (sym, len(fr), miss, ts(fr[0][0]) if fr else '-', ts(fr[-1][0]) if fr else '-'), flush=True)
    # 미결제약정·롱숏 (일별)
    today = datetime.datetime.utcnow().date()
    rows15, nd, miss = [], 0, 0
    for k in range(days, 0, -1):
        day = today - datetime.timedelta(days=k)
        blob = fetch_zip('%s/daily/metrics/%s/%s-metrics-%s.zip' % (BASE, sym, sym, day.isoformat()))
        if blob is None:
            miss += 1
            continue
        nd += 1
        for t, vals in parse_metrics(rows_of(blob)):
            if (t // 60000) % 15 == 0:          # 15분 끝값만
                rows15.append((t, vals))
        time.sleep(0.02)
    with open(os.path.join(d, '%s_metrics15m.csv' % sym), 'w', newline='') as f:
        w = csv.writer(f); w.writerow(['t', 'oi', 'oi_value', 'top_ls_count', 'top_ls_sum', 'ls_count', 'taker_ls'])
        for t, vals in rows15:
            w.writerow([t] + ['' if v is None else v for v in vals])
    print('%s 미결제약정·롱숏: %d일 받음 (없는 날 %d) %d행 %s ~ %s' % (sym, nd, miss, len(rows15), ts(rows15[0][0]) if rows15 else '-', ts(rows15[-1][0]) if rows15 else '-'), flush=True)


def ts(ms):
    return datetime.datetime.utcfromtimestamp(ms / 1000).strftime('%Y-%m-%d')


def main():
    days = int(sys.argv[1]) if len(sys.argv) > 1 else 730
    syms = (sys.argv[2] if len(sys.argv) > 2 else 'BTCUSDT,ETHUSDT').split(',')
    bad = 0
    for s in syms:
        try:
            do_symbol(s, days)
        except Exception as e:
            print('실패: %s (%s)' % (s, e)); bad += 1
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
