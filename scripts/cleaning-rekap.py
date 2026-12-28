import os
import json
import urllib.request
from datetime import datetime

# Script helper untuk generate rekap kinerja cleaning service harian/mingguan/bulanan
# Mengambil data dari Supabase tabel laporan_cleaning

env = {}
for line in open('.env.backup', encoding='utf-8'):
    if '=' in line and not line.strip().startswith('#'):
        k, v = line.strip().split('=', 1)
        env[k.strip()] = v.strip().strip('"\'')

URL = env.get('SUPABASE_URL')
KEY = env.get('SUPABASE_SERVICE_ROLE_KEY')
HEADERS = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}

def generate_summary():
    print("Mendapatkan rekap kinerja cleaning service...")
    req = urllib.request.Request(f"{URL}/rest/v1/laporan_cleaning?select=*", headers=HEADERS)
    try:
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode())
            print(f"Total laporan tersimpan: {len(data)}")
            
            # Hitung per petugas
            rekap = {}
            for item in data:
                nama = item.get('petugas_nama', 'Unknown')
                status = item.get('status', 'pending')
                if nama not in rekap:
                    rekap[nama] = {"total": 0, "ok": 0, "pending": 0, "ulangi": 0}
                rekap[nama]["total"] += 1
                rekap[nama][status] = rekap[nama].get(status, 0) + 1
            
            print("\n📊 Rekap Kinerja Petugas:")
            for k, v in rekap.items():
                print(f"- {k}: Total {v['total']} tugas (OK: {v['ok']}, Pending: {v['pending']}, Ulangi: {v['ulangi']})")
    except Exception as e:
        print(f"Gagal mengambil rekap: {e}")

if __name__ == "__main__":
    generate_summary()
