"""Prediksi arah & harga saham (ML sederhana) - Ridge Regression.
Input: tabel harga_harian (kode_saham, tanggal, close_price) di Supabase.
Output: tabel prediksi_harian + reports/prediksi_YYYY-MM-DD.json
"""
import sys
import os
# Add local user temp site-packages where packages were installed
sys.path.insert(0, os.path.expandvars(r'$LOCALAPPDATA/Temp/hermes-site'))

import urllib.request
import json
import math
from datetime import datetime, timedelta

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error

env = {}
for line in open('.env.backup', encoding='utf-8'):
    if '=' in line and not line.strip().startswith('#'):
        k, v = line.strip().split('=', 1)
        env[k.strip()] = v.strip().strip('"\'')
URL = env.get('SUPABASE_URL')
KEY = env.get('SUPABASE_SERVICE_ROLE_KEY')
HEADERS = {"apikey": KEY, "Authorization": f"Bearer {KEY}", "Content-Type": "application/json"}


def fetch_prices():
    rows = []
    offset = 0
    while True:
        req = urllib.request.Request(
            f"{URL}/rest/v1/harga_harian?select=kode_saham,tanggal,close_price&order=tanggal.asc&limit=1000&offset={offset}",
            headers=HEADERS)
        with urllib.request.urlopen(req) as resp:
            batch = json.loads(resp.read().decode())
        if not batch:
            break
        rows.extend(batch)
        offset += 1000
    return pd.DataFrame(rows)


def make_features(df):
    df = df.sort_values('tanggal').copy()
    df['close'] = pd.to_numeric(df['close_price'], errors='coerce')
    df = df.dropna(subset=['close'])
    df['ret1'] = df['close'].pct_change()
    df['ret2'] = df['close'].pct_change(2)
    df['ret5'] = df['close'].pct_change(5)
    df['ma5'] = df['close'].rolling(5).mean()
    df['ma20'] = df['close'].rolling(20).mean()
    df['ratio_ma5'] = df['close'] / df['ma5'] - 1
    df['ratio_ma20'] = df['close'] / df['ma20'] - 1
    df['vol10'] = df['ret1'].rolling(10).std()
    df['vol20'] = df['close'].rolling(20).std() / df['close']
    df['target_ret'] = df['close'].shift(-1) / df['close'] - 1
    return df


FEATURES = ['ret1', 'ret2', 'ret5', 'ratio_ma5', 'ratio_ma20', 'vol10', 'vol20']


def predict_stock(df):
    df = make_features(df)
    data = df.dropna(subset=FEATURES + ['target_ret'])
    if len(data) < 40:
        return None
    X = data[FEATURES].values
    y = data['target_ret'].values
    split = int(len(X) * 0.8)
    if split < 25:
        return None
    X_tr, X_te = X[:split], X[split:]
    y_tr, y_te = y[:split], y[split:]
    model = Ridge(alpha=1.0)
    model.fit(X_tr, y_tr)
    pred_te = model.predict(X_te)
    mae = float(mean_absolute_error(y_te, pred_te))
    dir_acc = float(np.mean(np.sign(pred_te) == np.sign(y_te)))

    # Retrain on all data, predict next day
    model.fit(X, y)
    last = data.iloc[-1]
    x_next = last[FEATURES].values.reshape(1, -1)
    pred_ret = float(model.predict(x_next)[0])
    close_last = float(last['close'])
    pred_close = close_last * (1 + pred_ret)
    if pred_ret > 0.002:
        arah = 'naik'
    elif pred_ret < -0.002:
        arah = 'turun'
    else:
        arah = 'netral'
    last_date = pd.to_datetime(last['tanggal']).date()
    next_date = last_date + timedelta(days=1)
    # skip weekend
    while next_date.weekday() >= 5:
        next_date += timedelta(days=1)
    return {
        "kode_saham": last['kode_saham'],
        "tanggal_data": str(last_date),
        "tanggal_prediksi": str(next_date),
        "close_terakhir": round(close_last, 2),
        "prediksi_close": round(pred_close, 2),
        "prediksi_return_pct": round(pred_ret * 100, 2),
        "arah": arah,
        "akurasi_arah": round(dir_acc, 3),
        "mae": round(mae, 5),
        "model": "ridge-regression",
    }


def main():
    print("Fetching harga_harian...")
    df = fetch_prices()
    print(f"Total baris: {len(df)}, saham: {df['kode_saham'].nunique()}")
    results = []
    skipped = []
    for code, g in df.groupby('kode_saham'):
        r = predict_stock(g)
        if r:
            results.append(r)
        else:
            skipped.append(code)
    results.sort(key=lambda x: x['prediksi_return_pct'], reverse=True)
    print(f"Prediksi selesai: {len(results)} saham, skip {len(skipped)} (data kurang)")
    for r in results:
        print(f"  {r['kode_saham']}: {r['arah']} ({r['prediksi_return_pct']:+.2f}%) "
              f"close {r['close_terakhir']} -> {r['prediksi_close']} | akurasi {r['akurasi_arah']*100:.1f}%")

    # Save JSON report
    today = datetime.now().strftime('%Y-%m-%d')
    report_path = f"reports/prediksi_{today}.json"
    with open(report_path, 'w', encoding='utf-8') as f:
        json.dump({"generated_at": datetime.now().isoformat(), "results": results, "skipped": skipped},
                  f, indent=2, ensure_ascii=False)
    print(f"Report: {report_path}")

    # Upsert ke Supabase
    ok = 0
    for r in results:
        payload = {k: v for k, v in r.items() if k != 'prediksi_return_pct'}
        try:
            req = urllib.request.Request(
                f"{URL}/rest/v1/prediksi_harian",
                data=json.dumps(payload).encode(),
                headers={**HEADERS, "Prefer": "resolution=merge-duplicates"}, method="POST")
            urllib.request.urlopen(req, timeout=20)
            ok += 1
        except Exception as e:
            print(f"  Upsert gagal {r['kode_saham']}: {e}")
    print(f"Upsert DB: {ok}/{len(results)} tersimpan")
    return results


if __name__ == "__main__":
    main()
