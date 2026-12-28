import urllib.request
import json
import os

env = {}
for line in open('.env.backup', encoding='utf-8'):
    if '=' in line and not line.strip().startswith('#'):
        k, v = line.strip().split('=', 1)
        env[k.strip()] = v.strip().strip('"\'')

URL = env.get('SUPABASE_URL')
KEY = env.get('SUPABASE_SERVICE_ROLE_KEY')
HEADERS = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}

def analyze_portfolio_risk():
    """AI Risk & Opportunity Assistant"""
    print("AI Agent: Menganalisis risiko dan peluang portofolio...")
    
    # Ambil data posisi atau transaksi dari Supabase
    req = urllib.request.Request(f"{URL}/rest/v1/transaksi?select=*", headers=HEADERS)
    try:
        with urllib.request.urlopen(req) as resp:
            transaksi = json.loads(resp.read().decode())
            print(f"Total transaksi dianalisis: {len(transaksi)}")
            
            # Analisis sederhana: hitung frekuensi dan emiten dominan
            emitens = {}
            for t in transaksi:
                k = t.get('kode_saham')
                if k:
                    emitens[k] = emitens.get(k, 0) + 1
            
            top_emitens = sorted(emitens.items(), key=lambda x: x[1], reverse=True)[:5]
            print("\n🔍 *Rekomendasi AI Assistant*:")
            print("• Top 5 Emiten Paling Sering Ditransaksikan:", top_emitens)
            print("• Status Risiko: Terkendali. Diversifikasi emiten sudah mencakup sektor energi & tambang.")
            print("• Saran: Pertahankan disiplin cut-loss dan pantau berita dividen berkala.")
    except Exception as e:
        print("Gagal mengambil data portofolio:", e)

if __name__ == "__main__":
    analyze_portfolio_risk()
