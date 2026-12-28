import csv
import json

path = "D:/MEGA/HRD/JURNAL SAHAM/data-import/Salinan Riwayat Transaksi Stockbit (2025-2026)"

with open(path, encoding='utf-8') as f:
    reader = csv.reader(f)
    for i, row in enumerate(reader):
        if i < 20:
            print(row)
