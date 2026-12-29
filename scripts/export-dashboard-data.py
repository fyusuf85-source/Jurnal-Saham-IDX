"""Export data ringkasan untuk dashboard statis (tanpa kredensial).
Output: reports/dashboard_data.js -> window.DASHBOARD_DATA = {...}
"""
import urllib.request
import json
from datetime import datetime

env = {}
for line in open('.env.backup', encoding='utf-8'):
    if '=' in line and not line.strip().startswith('#'):
        k, v = line.strip().split('=', 1)
        env[k.strip()] = v.strip().strip('"\'')
URL = env.get('SUPABASE_URL')
KEY = env.get('SUPABASE_SERVICE_ROLE_KEY')
H = {"apikey": KEY, "Authorization": f"Bearer {KEY}"}


def get(path):
    req = urllib.request.Request(f"{URL}/rest/v1/{path}", headers=H)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode())


def count(table):
    req = urllib.request.Request(f"{URL}/rest/v1/{table}?select=*", headers={**H, "Prefer": "count=exact"})
    req.add_header('Range', '0-0')
    with urllib.request.urlopen(req, timeout=30) as r:
        return int(r.headers.get('content-range', '0-0/0').split('/')[-1])


data = {"generated_at": datetime.now().isoformat(), "summary": {}, "prediksi": [], "chart": {}}

try:
    data["summary"] = {
        "saham": count('transaksi'),
        "harga_harian": count('harga_harian'),
        "prediksi": count('prediksi_harian'),
    }
except Exception as e:
    print("summary error:", e)

try:
    preds = get("prediksi_harian?select=kode_saham,close_terakhir,prediksi_close,arah,akurasi_arah,tanggal_prediksi&order=akurasi_arah.desc&limit=20")
    data["prediksi"] = preds
except Exception as e:
    print("prediksi error:", e)

try:
    hist = get("harga_harian?select=tanggal,close_price&kode_saham=eq.ADRO&order=tanggal.asc&limit=60")
    data["chart"] = {"kode": "ADRO", "labels": [h['tanggal'] for h in hist],
                     "values": [float(h['close_price']) for h in hist]}
except Exception as e:
    print("chart error:", e)

with open('reports/dashboard_data.js', 'w', encoding='utf-8') as f:
    f.write("window.DASHBOARD_DATA = " + json.dumps(data, ensure_ascii=False) + ";\n")
print("reports/dashboard_data.js written; prediksi:", len(data["prediksi"]))
