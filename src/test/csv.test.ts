import { describe, expect, it } from 'vitest';
import { buatCsv, sanitasiNamaFile, sanitasiSelCsv } from '@/lib/csv';

describe('sanitasiSelCsv', () => {
  it('memberi prefix apostrof untuk sel berawalan formula', () => {
    expect(sanitasiSelCsv('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitasiSelCsv('+cmd')).toBe("'+cmd");
    expect(sanitasiSelCsv('-2+3')).toBe("'-2+3");
    expect(sanitasiSelCsv('@import')).toBe("'@import");
  });

  it('tidak memberi prefix untuk angka murni termasuk negatif', () => {
    expect(sanitasiSelCsv(-1500)).toBe('-1500');
    expect(sanitasiSelCsv(0.0015)).toBe('0.0015');
  });

  it('meng-escape kutip, koma, dan baris baru', () => {
    expect(sanitasiSelCsv('a,b')).toBe('"a,b"');
    expect(sanitasiSelCsv('kata "kutip"')).toBe('"kata ""kutip"""');
    expect(sanitasiSelCsv('baris1\nbaris2')).toBe('"baris1\nbaris2"');
    expect(sanitasiSelCsv(null)).toBe('');
  });
});

describe('buatCsv', () => {
  it('menyertakan BOM UTF-8, header, dan CRLF', () => {
    const csv = buatCsv(['kode', 'catatan'], [['BBRI', '=berbahaya']]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toBe("\uFEFFkode,catatan\r\nBBRI,'=berbahaya\r\n");
  });
});

describe('sanitasiNamaFile', () => {
  it('membuang path traversal dan karakter aneh', () => {
    expect(sanitasiNamaFile('../../etc/passwd')).toBe('passwd');
    expect(sanitasiNamaFile('jurnal saham!?.csv')).toBe('jurnal_saham_.csv');
    expect(sanitasiNamaFile('')).toBe('file');
    expect(sanitasiNamaFile('...')).toBe('file');
  });
});
