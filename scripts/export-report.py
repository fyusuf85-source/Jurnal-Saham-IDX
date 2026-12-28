import urllib.request
import json
import os
from datetime import datetime

# Export portfolio report to JSON/CSV for local use or backup
env = {}
for line in open('.env.backup', encoding='utf-8'):
    if '=' in line and not line.strip().startswith('#'):
        k, v = line.strip().split('=', 1)
        env[k.strip()] = v.strip().strip('"\'')

URL = env.get('SUPABASE_URL')
KEY = env.get('SUPABASE_SERVICE_ROLE_KEY')
HEADERS = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}

def export_report():
    os.makedirs('reports', exist_ok=True)
    today = datetime.now().strftime('%Y-%m-%d')
    
    # Fetch transaksi
    req = urllib.request.Request(f"{URL}/rest/v1/transaksi?select=*", headers=HEADERS)
    with urllib.request.urlopen(req) as resp:
        transaksi = json.loads(resp.read().decode())
        
    # Fetch posisi_saham / harga
    req_pos = urllib.request.Request(f"{URL}/rest/v1/posisi_saham?select=*", headers=HEADERS)
    with urllib.request.urlopen(req_pos) as resp:
        posisi = json.loads(resp.read().decode())
        
    report = {
        "tanggal_export": today,
        "total_transaksi": len(transaksi),
        "total_posisi": len(posisi),
        "transaksi": transaksi,
        "posisi": posisi
    }
    
    path = f"reports/laporan_saham_{today}.json"
    with open(path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)
    print(f"Report exported successfully to {path}")

if __name__ == "__main__":
    export_report()
