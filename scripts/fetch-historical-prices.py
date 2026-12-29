import urllib.request
import json
import time
from datetime import datetime

env = {}
for line in open('.env.backup', encoding='utf-8'):
    if '=' in line and not line.strip().startswith('#'):
        k, v = line.strip().split('=', 1)
        env[k.strip()] = v.strip().strip('"\'')
url = env.get('SUPABASE_URL')
key = env.get('SUPABASE_SERVICE_ROLE_KEY')
headers = {"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json"}

req = urllib.request.Request(f"{url}/rest/v1/transaksi?select=kode_saham", headers=headers)
with urllib.request.urlopen(req) as resp:
    data = json.loads(resp.read().decode())
    codes = sorted(list(set(x['kode_saham'] for x in data if x.get('kode_saham'))))
print(f"Fetching historical data for {len(codes)} stocks...")

# Existing rows to skip duplicates
existing = set()
offset = 0
while True:
    req_e = urllib.request.Request(
        f"{url}/rest/v1/harga_harian?select=kode_saham,tanggal&limit=1000&offset={offset}", headers=headers)
    with urllib.request.urlopen(req_e) as resp:
        rows = json.loads(resp.read().decode())
    if not rows:
        break
    for r in rows:
        existing.add((r['kode_saham'], r['tanggal']))
    offset += 1000
print(f"Existing rows: {len(existing)}")

for i, code in enumerate(codes):
    symbol = f"{code}.JK"
    yahoo_url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range=6mo&interval=1d"
    try:
        req_y = urllib.request.Request(yahoo_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req_y, timeout=20) as resp:
            res = json.loads(resp.read().decode())
            ts_list = res['chart']['result'][0]['timestamp']
            closes = res['chart']['result'][0]['indicators']['quote'][0]['close']
    except Exception as e:
        print(f"[{i+1}/{len(codes)}] {code}: ERROR {e}")
        continue
    batch = []
    for ts, cl in zip(ts_list, closes):
        if not cl:
            continue
        d = datetime.fromtimestamp(ts).strftime('%Y-%m-%d')
        if (code, d) in existing:
            continue
        batch.append({"kode_saham": code, "tanggal": d, "close_price": float(cl), "sumber": "yahoo-historical"})
    if batch:
        try:
            req_b = urllib.request.Request(
                f"{url}/rest/v1/harga_harian",
                data=json.dumps(batch).encode(),
                headers=headers, method="POST")
            urllib.request.urlopen(req_b, timeout=30)
            print(f"[{i+1}/{len(codes)}] {code}: {len(batch)} bars inserted")
        except Exception as e:
            print(f"[{i+1}/{len(codes)}] {code}: INSERT ERROR {e}")
    else:
        print(f"[{i+1}/{len(codes)}] {code}: 0 new bars")
    time.sleep(0.5)

print("Done.")
