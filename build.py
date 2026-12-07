"""Export real market observations and research outputs as a portable web application."""
import csv
import json
from pathlib import Path
import sqlite3
import sys
import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent
RFSD = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT.parent/'rfsd'
sys.path.insert(0,str(RFSD))
from features import inputs, build, STRUCT

def rows(frame):
    return json.loads(frame.round(8).to_json(orient='values'))

def load():
    markets = {}
    def add(key, label, group, unit, source, url, frame, candles=False):
        frame=frame.loc['2021-01-01':].dropna()
        dated=frame.reset_index(drop=True).copy()
        dated.insert(0,'date',frame.index.strftime('%Y-%m-%d'))
        markets[key]=dict(label=label,group=group,unit=unit,source=source,url=url,candles=candles,bars=rows(dated))
    indices,vix,stable = inputs()
    research={}
    for symbol, frame in indices.items():
        add(symbol, symbol[:-4]+' perpetual', 'Crypto', 'USDT', 'Binance USD-M archive','https://github.com/binance/binance-public-data', frame[['open','high','low','close']],True)
        feat, labels, pivots = build(symbol,indices,vix,stable)
        cols=STRUCT+['atom','dna','dependency','compound_alignment','vol']
        feat=feat[cols].copy()
        feat.insert(0,'date',feat.index.strftime('%Y-%m-%d'))
        research[symbol]={'columns':cols,'features':rows(feat),'pivots':[[float(scale),frame.index[event.extreme].strftime('%Y-%m-%d'),frame.index[event.confirmed].strftime('%Y-%m-%d'),round(float(np.exp(event.value)),6),event.kind] for scale,event in pivots]}
    macro = [
        ('SP500','S&P 500','Equities','pts'),('NASDAQCOM','Nasdaq Composite','Equities','pts'),
        ('DCOILWTICO','WTI crude spot','Commodities','USD/bbl'),('DEXUSEU','EUR/USD','FX','USD'),
        ('DGS10','US 10Y yield','Rates','%')
    ]
    for code,label,group,unit in macro:
        frame=pd.read_csv(ROOT/'data'/f'{code}.csv',index_col=0,parse_dates=True).apply(pd.to_numeric,errors='coerce')
        add(code,label,group,unit,'FRED daily observation',f'https://fred.stlouisfed.org/series/{code}',frame[[code]])
    vx=pd.read_csv((ROOT/'data'/'VIX.csv') if (ROOT/'data'/'VIX.csv').exists() else (RFSD/'data'/'vix.csv'),parse_dates=['DATE'],index_col='DATE')
    add('VIX','Cboe VIX','Volatility','pts','Cboe daily history','https://www.cboe.com/tradable-products/vix/vix-historical-data/',vx[['OPEN','HIGH','LOW','CLOSE']],True)
    st=pd.DataFrame(json.loads((RFSD/'data'/'stable.json').read_text()))
    st.index=pd.to_datetime(st.date.astype('int64'),unit='s').dt.normalize()
    supply=st.totalCirculatingUSD.map(lambda x:x.get('peggedUSD',np.nan))
    add('STABLE','USD stablecoin supply','Dominance','USD bn','DefiLlama historical snapshot','https://stablecoins.llama.fi/stablecoincharts/all',(supply/1e9).to_frame())
    caps=[]
    for coin in ['btc','eth','ltc']:
        base=pd.read_csv(RFSD/'data'/f'{coin}.csv',usecols=['time','SplyCur','PriceUSD'],index_col='time',parse_dates=True)
        # Supplemental network supply lacks independent spot prices. Do not extend market cap using futures.
        caps.append(base.SplyCur*base.PriceUSD)
    cap=pd.concat(caps,axis=1).sum(axis=1,min_count=3)
    dominance=(100*supply/(cap+supply)).dropna()
    add('DOM','Stablecoin share proxy','Dominance','%','DefiLlama + Coin Metrics snapshot','https://github.com/coinmetrics/data',dominance.to_frame())
    ledger=pd.read_csv(ROOT/'data'/'forecast_ledger.csv')
    ledger=ledger[ledger.model=='full']
    with sqlite3.connect(f'file:{ROOT}/data/v3_research_final.sqlite?mode=ro',uri=True) as db:
        registry=[{'version':json.loads(body)['model_version'],'status':status} for body,status in db.execute('SELECT body,status FROM protocols')]
    results=json.loads((ROOT/'data'/'rfsd_results.json').read_text())
    with (ROOT/'data'/'public_predictions.csv').open(newline='') as handle:
        audit=list(csv.DictReader(handle))
    return {'markets':markets,'research':research,'forecasts':json.loads(ledger.to_json(orient='records')),
            'audit':audit,'registry':registry,'results':results['summaries']}

if __name__=='__main__':
    dataset = json.dumps(load(),separators=(',',':'),allow_nan=False).replace('<','\\u003c')
    # Page assembly lives in tools/bundle.py so the shell, styles and scripts stay in one place.
    sys.path.insert(0,str(ROOT/'tools'))
    from bundle import assemble
    page=assemble(dataset)
    (ROOT/'dist').mkdir(exist_ok=True)
    (ROOT/'dist'/'index.html').write_text(page)
    print(f'Exported {len(page):,} characters')
