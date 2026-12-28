import urllib.request
import json
import os
import time
from datetime import datetime

# Load config
env = {}
for line in open('.env.backup', encoding='utf-8'):
    if '=' in line and not line.strip().startswith('#'):
        k, v = line.strip().split('=', 1)
        env[k.strip()] = v.strip().strip('"\'')

URL = env.get('SUPABASE_URL')
KEY = env.get('SUPABASE_SERVICE_ROLE_KEY')
HEADERS = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}

# Daftar kode saham portfolio (bisa juga diambil dari database)
STOCK_CODES = ['ADHI', 'ADRO', 'ARCI', 'AVIA', 'AYAM', 'BEEF', 'BINO', 'BKSL', 'BMTR', 'BRMS', 'BRRC', 'BSBK', 'BUMI', 'BUVA', 'CBRE', 'CPRO', 'DEWA', 'DGNS', 'DKHH', 'DMAS', 'DOOH', 'ELIT', 'ELSA', 'ENRG', 'ESSA', 'FORE', 'FWCT', 'HUMI', 'IATA', 'INDX', 'INET', 'IRSX', 'JARR', 'KAQI', 'KJEN', 'KOKA', 'KPIG', 'KRYA', 'MBMA', 'MEDC', 'MINA', 'MLPL', 'PBID', 'PTBA', 'SICO', 'SMRA', 'SOLA', 'TEBE', 'TINS', 'UNIQ', 'WIRG']

# Keyword yang menandai pengaruh harga saham (perusahaan developments)
DEV_KEYWORDS = ['gabungan', 'penggabungan', 'peluncuran', 'produk baru', 'hasil tahunan', 'ba', 'imbauan', 'dividen', 'bonus', 're organisasi', 'pindah lokasi', 'paten', 'kontrak besar', 'penjualan', 'pembelian', 'investasi', 'expansi', 'akuisisi', 'restruktur']

def search_news(code):
    """Search news using agent-reach"""
    try:
        # panggil agent-reach search via subprocess or python import
        # Karena package terinstall, coba import
        import agent_reach
        result = agent_reach.search(f"{code} berita perusahaan")
        return result
    except Exception as e:
        print(f"Error search {code}: {e}")
        return None

def parse_developments(news_list):
    """Filter berita yang relevan untuk pengaruh harga"""
    if not news_list: return []
    relevant = []
    for n in news_list:
        title = n.get('title', '').lower()
        snippet = n.get('snippet', '').lower()
        if any(k in title or k in snippet for k in DEV_KEYWORDS):
            relevant.append(n)
    return relevant

def main():
    if not URL or not KEY:
        print("Supabase credentials missing.")
        return
    
    # Cek which codes already have news recorded (optional)
    # For now process all
    for code in STOCK_CODES:
        print(f"Processing {code}...")
        result = search_news(code)
        if result:
            dev_news = parse_developments(result)
            if dev_news:
                # Simpan ke database atau kirim alert
                today = datetime.now().strftime('%Y-%m-%d')
                for n in dev_news:
                    print(f"-> Relevant news for {code}: {n.get('title')} ({n.get('source')})")
                    # Bisa simpan ke tabel berita di Supabase jika ada
                    # Atau trigger update harga manual
        time.sleep(2) # Rate limitaga

if __name__ == "__main__":
    main()