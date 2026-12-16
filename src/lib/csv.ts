// Utilitas CSV yang aman untuk export/download (sanitasi formula injection).

/** Prefix apostrof untuk sel yang diawali karakter formula (CSV injection). */
export function sanitasiSelCsv(value: unknown): string {
  let s = value === null || value === undefined ? '' : String(value);
  // Angka murni (termasuk negatif) aman; hanya teks yang diawali karakter formula yang diberi prefix.
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) {
    s = `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buatCsv(headers: string[], rows: unknown[][]): string {
  const lines = [headers, ...rows].map((row) => row.map(sanitasiSelCsv).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

export function sanitasiNamaFile(name: string): string {
  const base = name
    .replace(/^.*[\\/]/, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 80);
  return base || 'file';
}

export function unduhBlob(namaFile: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = sanitasiNamaFile(namaFile);
  a.click();
  URL.revokeObjectURL(url);
}
