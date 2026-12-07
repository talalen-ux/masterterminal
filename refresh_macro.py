"""Download and validate new FRED macro snapshots before rebuilding the terminal."""
import csv
import io
from pathlib import Path
from urllib.request import urlopen

ROOT=Path(__file__).parent/'data'
SERIES=('SP500','NASDAQCOM','DEXUSEU','DGS10','DCOILWTICO')

def main():
    downloads={}
    for series in SERIES:
        url=f'https://fred.stlouisfed.org/graph/fredgraph.csv?id={series}&cosd=2021-01-01'
        with urlopen(url,timeout=20) as response:
            payload=response.read()
        reader=csv.DictReader(io.StringIO(payload.decode('utf-8-sig')))
        if reader.fieldnames is None or series not in reader.fieldnames or sum(1 for row in reader if row[series] not in ('','.'))<200:
            raise ValueError(f'invalid FRED response for {series}')
        downloads[series]=payload
    for series,payload in downloads.items():
        destination=ROOT/f'{series}.csv'
        temp=destination.with_suffix('.tmp')
        temp.write_bytes(payload)
        temp.replace(destination)

if __name__=='__main__':
    main()
