import json
import urllib.request
from datetime import datetime

# ---------- Auto-Rebalancing Assistant ----------
# Reads portfolio positions vs target allocation, prints buy/sell suggestions.

env = {}
for line in open('.env.backup', encoding='utf-8'):
    if '=' in line and not line.strip().startswith('#'):
        k, v = line.strip().split('=', 1)
        env[k.strip()] = v.strip().strip('"\'')

URL = env.get('SUPABASE_URL')
KEY = env.get('SUPABASE_SERVICE_ROLE_KEY')
HEADERS = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}

# Target allocation (contoh sederhana - ubah sesuai strategi Bos Fuad)
TARGET_ALLOC = {
    'ADRO': 0.10, 'PTBA': 0.08, 'BUMI': 0.06, 'BRMS': 0.06,
    'MBMA': 0.08, 'ANTM': 0.06, 'ASII': 0.06, 'BBCA': 0.06,
    'UNIQ': 0.05, 'TLKM': 0.05, 'PGAS': 0.04, 'MRAS': 0.04,
    'MEDC': 0.04, 'TINS': 0.04, 'SMRA': 0.04, 'DIVK': 0.04,
    'BUVA': 0.04, 'INET': 0.04, 'MNCN': 0.04, 'TOWR': 0.02,
}

def fetch_positions():
    """Ambil posisi saham dari transaksi (agregasi net)."""
    req = urllib.request.Request(f"{URL}/rest/v1/transaksi?select=kode_saham,tipe,lembar,harga", headers=HEADERS)
    try:
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode())
    except Exception as e:
        print("Gagal ambil transaksi:", e)
        return {}
    # Agregasi net lembar (beli - jual)
    positions = {}
    for d in data:
        k = d['kode_saham']
        jml = int(d.get('lembar') or 0)
        tipe = (d.get('tipe') or '').lower()
        if tipe == 'beli':
            positions[k] = positions.get(k, 0) + jml
        elif tipe == 'jual':
            positions[k] = positions.get(k, 0) - jml
    # Filter hanya posisi positif
    return {k: v for k, v in positions.items() if v > 0}

def fetch_latest_prices():
    """Ambil harga terakhir tiap saham dari harga_harian."""
    req = urllib.request.Request(f"{URL}/rest/v1/harga_harian?select=kode_saham,close_price,tanggal&order=tanggal.desc", headers=HEADERS)
    try:
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode())
    except Exception as e:
        print("Gagal ambil harga:", e)
        return {}
    prices = {}
    for d in data:
        k = d['kode_saham']
        if k not in prices:
            prices[k] = float(d['close_price'])
    return prices

def rebalance(positions, prices, total_cash=100_000_000):
    print("\n📊 AUTO-REBALANCING RECOMMENDATIONS")
    print("=" * 60)
    total_portfolio_value = sum(positions.get(k, 0) * prices.get(k, 0) for k in positions)
    total_value = total_portfolio_value + total_cash
    
    suggestions = []
    for target_kode, target_pct in TARGET_ALLOC.items():
        curr_val = positions.get(target_kode, 0) * prices.get(target_kode, 0)
        curr_pct = curr_val / total_value if total_value else 0
        target_val = total_value * target_pct
        diff = target_val - curr_val
        price = prices.get(target_kode, 0)
        
        if abs(diff) > total_value * 0.01:  # threshold 1%
            lots = int(abs(diff) // (price * 100)) if price else 0  # 1 lot = 100 lembar
            action = "BELI" if diff > 0 else "JUAL"
            suggestions.append({
                "kode": target_kode,
                "action": action,
                "lots": lots,
                "diff": diff,
                "curr_pct": curr_pct * 100,
                "target_pct": target_pct * 100
            })
    
    suggestions.sort(key=lambda x: abs(x['diff']), reverse=True)
    for s in suggestions:
        print(f"{s['action']} {s['lots']} lot {s['kode']} | "
              f"Saat ini: {s['curr_pct']:.1f}% | Target: {s['target_pct']:.1f}% | "
              f"Selisih: Rp {s['diff']:+,.0f}")
    
    if not suggestions:
        print("Portfolio sudah seimbang sesuai target allocation.")
    
    # Save report
    report = {
        "generated_at": datetime.now().isoformat(),
        "total_value": total_value,
        "portfolio_value": total_portfolio_value,
        "positions_count": len(positions),
        "cash_assumed": total_cash,
        "suggestions": suggestions
    }
    with open("reports/rebalancing_suggestion.json", "w") as f:
        json.dump(report, f, indent=2)
    print("\nReport saved: reports/rebalancing_suggestion.json")
    return report

def main():
    positions = fetch_positions()
    prices = fetch_latest_prices()
    print(f"Portfolio: {len(positions)} saham | Harga tersedia: {len(prices)} saham")
    rebalance(positions, prices)

if __name__ == "__main__":
    main()
