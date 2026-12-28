import urllib.request
import json
import time
from datetime import datetime

# Load configuration
env = {}
for line in open('.env.backup', encoding='utf-8'):
    if '=' in line and not line.strip().startswith('#'):
        k, v = line.strip().split('=', 1)
        env[k.strip()] = v.strip().strip('"\'')

URL = env.get('SUPABASE_URL')
KEY = env.get('SUPABASE_SERVICE_ROLE_KEY')
HEADERS = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}

# 1. Get unique codes
req_codes = urllib.request.Request(f"{URL}/rest/v1/transaksi?select=kode_saham", headers=HEADERS)
with urllib.request.urlopen(req_codes) as resp:
    data = json.loads(resp.read().decode())
    codes = sorted(list(set(x['kode_saham'] for x in data if x.get('kode_saham'))))

print(f"Fetching prices for {len(codes)} stocks...")

# 2. Fetch prices from Yahoo Finance and insert to harga_harian
today = datetime.now().strftime('%Y-%m-%d')

for code in codes:
    symbol = f"{code}.JK"
    yahoo_url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=1d&interval=1d"
    
    try:
        req = urllib.request.Request(yahoo_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req) as resp:
            res = json.loads(resp.read().decode())
            meta = res['chart']['result'][0]['meta']
            price = meta.get('regularMarketPrice') or meta.get('chartPreviousClose')
            volume = meta.get('regularMarketVolume') or 0
            
            if price:
                # Upsert to harga_harian
                payload = {
                    "kode_saham": code,
                    "tanggal": today,
                    "close_price": price,
                    "volume": volume,
                    "sumber": "realtime-fetch"
                }
                
                # PostgREST upsert (on_conflict=kode_saham,tanggal)
                req_upsert = urllib.request.Request(
                    f"{URL}/rest/v1/harga_harian", 
                    data=json.dumps(payload).encode(), 
                    headers={**HEADERS, "Prefer": "resolution=merge-duplicates"}, 
                    method="POST"
                )
                urllib.request.urlopen(req_upsert)
                print(f"Updated {code}: {price}")
            
    except Exception as e:
        print(f"Error fetching {code}: {e}")
    
    time.sleep(1) # Rate limiting
