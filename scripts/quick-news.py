import urllib.request
import json
import time

# Quick news fetcher and summarizer for CLI / chat output
# Using DuckDuckGo / web search API or simple requests
def fetch_news_summary():
    print("Mencari berita dan peluang perkembangan emiten portofolio...\n")
    
    # Contoh emiten aktif dalam portofolio
    sample_codes = ['ADRO', 'PTBA', 'BUMI', 'BRMS', 'MBMA', 'ANTM', 'ASII', 'BBCA']
    
    for code in sample_codes[:4]: # Ambil beberapa sample utama untuk demo instan
        print(f"--- Emiten: {code} ---")
        try:
            # Query web search ringkas
            url = f"https://html.duckduckgo.com/html/?q=saham+{code}+berita+terbaru+2025+2026"
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req) as resp:
                html = resp.read().decode('utf-8', errors='ignore')
                # Simple extraction of snippets
                if "result__snippet" in html:
                    parts = html.split('result__snippet')
                    for p in parts[1:3]:
                        clean = p.split('</a')[0].split('>')[-1].strip()
                        if len(clean) > 20:
                            print(f"• {clean[:150]}...")
                else:
                    print("• Belum ada ringkasan instan ditemukan.")
        except Exception as e:
            print(f"• Gagal memuat berita: {e}")
        print()

if __name__ == "__main__":
    fetch_news_summary()
