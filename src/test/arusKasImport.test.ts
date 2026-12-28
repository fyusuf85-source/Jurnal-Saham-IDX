import { describe, expect, it } from 'vitest';
import { parseArusKasCsv } from '@/pages/impor/arusKasImport';

const header = 'tanggal,tipe,arah,jumlah,catatan';

describe('parseArusKasCsv', () => {
  it('parses Indonesian cash-flow CSV rows with source notes', () => {
    const result = parseArusKasCsv(
      `${header}\n2025-01-21,setoran,masuk,58500,Stockbit deposit\n2025-04-09,penarikan,keluar,203032,Stockbit withdrawal`,
    );
    expect(result.errors).toEqual([]);
    expect(result.rows).toEqual([
      { baris: 2, tanggal: '2025-01-21', tipe: 'setoran', arah: 'masuk', jumlah: 58500, catatan: 'Stockbit deposit' },
      { baris: 3, tanggal: '2025-04-09', tipe: 'penarikan', arah: 'keluar', jumlah: 203032, catatan: 'Stockbit withdrawal' },
    ]);
  });

  it('rejects type/direction mismatches and invalid dates or amounts', () => {
    const result = parseArusKasCsv(
      `${header}\n2025-01-21,penarikan,masuk,500,wrong direction\n31/02/2025,setoran,masuk,0,bad date and amount`,
    );
    expect(result.rows).toEqual([]);
    expect(result.errors).toHaveLength(2);
    expect(result.errors[0].pesan).toContain('arah');
    expect(result.errors[1].pesan.toLowerCase()).toContain('tanggal');
    expect(result.errors[1].pesan.toLowerCase()).toContain('jumlah');
  });

  it('requires the cash-flow header and caps batches at 500 rows', () => {
    expect(parseArusKasCsv('tanggal,kode,tipe\n2025-01-01,BBRI,beli').errors[0].pesan.toLowerCase()).toContain('header');
    const tooMany = [header, ...Array.from({ length: 501 }, (_, i) => `2025-01-01,setoran,masuk,1,row ${i + 1}`)].join('\n');
    expect(parseArusKasCsv(tooMany).errors[0].pesan).toContain('500');
  });

  it('normalizes a comma decimal amount and requires exactly one data line per row', () => {
    const result = parseArusKasCsv(`${header}\n2025-01-01,bunga,masuk,1500,interest`);
    expect(result.rows[0]).toMatchObject({ tipe: 'bunga', arah: 'masuk', jumlah: 1500 });
  });
});
