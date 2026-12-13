"""외부 데이터(펀딩비·미결제약정·롱숏비율·청산 등)를 어디서 얼마나 과거까지 받을 수 있는지 확인한다. 읽기만 한다(저장 없음, 키 없음).
Actions "데이터 출처 확인"에서 실행하면 로그에 표로 나온다. 사용: python3 scripts/probe_data.py"""
import json, time, urllib.request, urllib.error, datetime

UA = {'User-Agent': 'juno-bot-probe'}


def get(url, method='GET'):
    req = urllib.request.Request(url, headers=UA, method=method)
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            body = r.read() if method == 'GET' else b''
            return r.status, body
    except urllib.error.HTTPError as e:
        return e.code, b''
    except Exception as e:
        return 0, str(e).encode()[:80]


def day(ms):
    return datetime.datetime.utcfromtimestamp(int(ms) / 1000).strftime('%Y-%m-%d')


def jget(url):
    s, b = get(url)
    try:
        return s, json.loads(b)
    except Exception:
        return s, None


def line(name, status, note):
    print('%-44s %-5s %s' % (name, status, note), flush=True)


def okx_paged(name, path, base_params, ts_idx=0, key='data', after_key='after', pages=60):
    n, oldest, newest, st = 0, None, None, None
    after = None
    for _ in range(pages):
        q = dict(base_params)
        if after:
            q[after_key] = after
        s, j = jget('https://www.okx.com' + path + '?' + '&'.join('%s=%s' % kv for kv in q.items()))
        st = s
        if not j or j.get('code') not in ('0', 0) or not j.get(key):
            break
        rows = j[key]
        n += len(rows)
        ts = [int(r[ts_idx]) if isinstance(r, list) else int(r.get('fundingTime') or r.get('ts')) for r in rows]
        newest = max(ts) if newest is None else max(newest, max(ts))
        oldest = min(ts) if oldest is None else min(oldest, min(ts))
        after = str(min(ts))
        time.sleep(0.15)
    line(name, st, '%d개, %s ~ %s' % (n, day(oldest) if oldest else '-', day(newest) if newest else '-') if n else '데이터 없음/막힘')


def main():
    print('== OKX ==')
    okx_paged('OKX 펀딩비 기록', '/api/v5/public/funding-rate-history', {'instId': 'BTC-USDT-SWAP', 'limit': '100'}, key='data', after_key='after')
    for nm, path, extra in [('OKX 미결제약정+거래량(1H)', '/api/v5/rubik/stat/contracts/open-interest-volume', {'ccy': 'BTC', 'period': '1H'}),
                            ('OKX 롱숏 계정비(1H)', '/api/v5/rubik/stat/contracts/long-short-account-ratio', {'ccy': 'BTC', 'period': '1H'}),
                            ('OKX 테이커 매수/매도(1H)', '/api/v5/rubik/stat/taker-volume', {'ccy': 'BTC', 'instType': 'CONTRACTS', 'period': '1H'})]:
        s, j = jget('https://www.okx.com' + path + '?' + '&'.join('%s=%s' % kv for kv in extra.items()))
        rows = (j or {}).get('data') or []
        line(nm, s, '%d개, %s ~ %s' % (len(rows), day(min(int(r[0]) for r in rows)), day(max(int(r[0]) for r in rows))) if rows else '데이터 없음/막힘')
    s, j = jget('https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=BTC-USDT&state=filled')
    rows = (j or {}).get('data') or []
    line('OKX 청산 주문(최근)', s, '있음(최근만)' if rows else '데이터 없음/막힘')

    print('== Binance 선물 API ==')
    s, j = jget('https://fapi.binance.com/fapi/v1/fundingRate?symbol=BTCUSDT&limit=1000&startTime=0')
    line('Binance 펀딩비 기록', s, '%d개, 첫 기록 %s' % (len(j), day(j[0]['fundingTime'])) if isinstance(j, list) and j else '막힘')
    for nm, path in [('Binance 미결제약정 기록(1h)', '/futures/data/openInterestHist?symbol=BTCUSDT&period=1h&limit=500'),
                     ('Binance 롱숏 계정비(1h)', '/futures/data/globalLongShortAccountRatio?symbol=BTCUSDT&period=1h&limit=500'),
                     ('Binance 상위 트레이더 롱숏(1h)', '/futures/data/topLongShortPositionRatio?symbol=BTCUSDT&period=1h&limit=500'),
                     ('Binance 테이커 매수/매도(1h)', '/futures/data/takerlongshortRatio?symbol=BTCUSDT&period=1h&limit=500')]:
        s, j = jget('https://fapi.binance.com' + path)
        line(nm, s, '%d개, %s ~ %s' % (len(j), day(j[0]['timestamp']), day(j[-1]['timestamp'])) if isinstance(j, list) and j else '막힘')

    print('== Binance 공개 보관 데이터 (data.binance.vision, 파일 존재 확인) ==')
    for d in ['2020-06-01', '2021-12-01', '2022-06-01', '2023-06-01', '2024-06-01', '2025-06-01']:
        s, _ = get('https://data.binance.vision/data/futures/um/daily/metrics/BTCUSDT/BTCUSDT-metrics-%s.zip' % d, 'HEAD')
        line('보관 metrics(미결제약정·롱숏비) ' + d, s, '있음' if s == 200 else '없음')
    for m in ['2019-12', '2020-06', '2022-06', '2025-06']:
        s, _ = get('https://data.binance.vision/data/futures/um/monthly/fundingRate/BTCUSDT/BTCUSDT-fundingRate-%s.zip' % m, 'HEAD')
        line('보관 펀딩비(월) ' + m, s, '있음' if s == 200 else '없음')
    for m in ['2020-06', '2022-06']:
        s, _ = get('https://data.binance.vision/data/futures/um/monthly/klines/BTCUSDT/15m/BTCUSDT-15m-%s.zip' % m, 'HEAD')
        line('보관 15분봉(월) ' + m, s, '있음' if s == 200 else '없음')

    print('== Bybit ==')
    s, j = jget('https://api.bybit.com/v5/market/funding/history?category=linear&symbol=BTCUSDT&limit=200')
    rows = ((j or {}).get('result') or {}).get('list') or []
    line('Bybit 펀딩비 기록', s, '%d개' % len(rows) if rows else '막힘')
    s, j = jget('https://api.bybit.com/v5/market/open-interest?category=linear&symbol=BTCUSDT&intervalTime=1h&limit=200')
    rows = ((j or {}).get('result') or {}).get('list') or []
    line('Bybit 미결제약정(1h)', s, '%d개' % len(rows) if rows else '막힘')
    s, j = jget('https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=BTCUSDT&period=1h&limit=500')
    rows = ((j or {}).get('result') or {}).get('list') or []
    line('Bybit 롱숏 계정비(1h)', s, '%d개' % len(rows) if rows else '막힘')


if __name__ == '__main__':
    main()
