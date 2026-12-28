import csv
import json
import re
from datetime import datetime

path = "D:/MEGA/HRD/JURNAL SAHAM/data-import/Salinan Riwayat Transaksi Stockbit (2025-2026)"

months = {
    'Jan': '01', 'Feb': '02', 'Mar': '03', 'Apr': '04', 'May': '05', 'Jun': '06',
    'Jul': '07', 'Aug': '08', 'Sep': '09', 'Oct': '10', 'Nov': '11', 'Dec': '12',
    'Mei': '05', 'Okt': '10', 'Des': '12'
}

def parse_date(dstr):
    dstr = dstr.strip()
    # YYYY-MM-DD
    if re.match(r'^\d{4}-\d{2}-\d{2}$', dstr):
        return dstr
    # DD MMM YYYY (e.g. 22 Des 2026)
    parts = dstr.split()
    if len(parts) == 3:
        day, mon, yr = parts
        m = months.get(mon, '01')
        return f"{yr}-{m}-{int(day):02d}"
    return dstr

def parse_num(nstr):
    if not nstr or nstr.strip() == '':
        return 0.0
    # Remove dots as thousand separators, replace comma with dot for decimals
    clean = nstr.strip().replace('.', '').replace(',', '.')
    # Handle trailing dots
    clean = clean.rstrip('.')
    try:
        return float(clean)
    except:
        return 0.0

transaksi = []
arus_dana = []
dividen = []

with open(path, encoding='utf-8') as f:
    reader = csv.reader(f)
    header = next(reader)
    for row in reader:
        if not row or len(row) < 7:
            continue
        raw_type = row[0].strip()
        t_upper = raw_type.upper()
        date_str = parse_date(row[6])
        
        if t_upper.startswith('BUY') or t_upper.startswith('SELL'):
            parts = t_upper.split()
            tipe = parts[0] # BUY or SELL
            kode = parts[1] if len(parts) > 1 else ''
            
            lembar = int(parse_num(row[1]) * 100) # Lot to shares (1 lot = 100 shares)
            harga = parse_num(row[2])
            fee = parse_num(row[4])
            
            transaksi.append({
                "tanggal": date_str,
                "kode_saham": kode,
                "tipe": tipe,
                "lembar": lembar,
                "harga": harga,
                "fee_input": fee,
                "catatan": f"Import Stockbit {raw_type}"
            })
        elif t_upper == 'DEPOSIT':
            jumlah = parse_num(row[5])
            if jumlah == 0:
                jumlah = parse_num(row[3])
            arus_dana.append({
                "tanggal": date_str,
                "tipe": "setor",
                "arah": "masuk",
                "jumlah": jumlah,
                "catatan": "Setoran Stockbit"
            })
        elif t_upper.startswith('WITHDRAW'):
            jumlah = parse_num(row[5])
            if jumlah == 0:
                jumlah = parse_num(row[1].replace(',', ''))
            arus_dana.append({
                "tanggal": date_str,
                "tipe": "tarik",
                "arah": "keluar",
                "jumlah": jumlah,
                "catatan": "Penarikan Stockbit"
            })
        elif t_upper.startswith('DIVIDEND'):
            parts = t_upper.split()
            kode = parts[1] if len(parts) > 1 else ''
            jumlah_bersih = parse_num(row[5])
            dividen.append({
                "tanggal": date_str,
                "kode_saham": kode,
                "jumlah": jumlah_bersih,
                "catatan": f"Dividen {raw_type}"
            })

print(f"Parsed: {len(transaksi)} transaksi, {len(arus_dana)} arus dana, {len(dividen)} dividen")
with open("D:/MEGA/HRD/JURNAL SAHAM/data-import/parsed_stockbit.json", "w", encoding="utf-8") as out:
    json.dump({"transaksi": transaksi, "arus_dana": arus_dana, "dividen": dividen}, out, indent=2)
