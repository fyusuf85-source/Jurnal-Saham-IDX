import { parseAngka, parseTanggal } from './imporUtils';

export type TipeArusKasCsv = 'setoran' | 'penarikan' | 'biaya' | 'bunga' | 'koreksi';
export type ArahArusKasCsv = 'masuk' | 'keluar';

export interface BarisArusKasCsv {
  baris: number;
  tanggal: string;
  tipe: TipeArusKasCsv;
  arah: ArahArusKasCsv;
  jumlah: number;
  catatan: string | null;
}
export interface ErrorArusKasCsv { baris: number; pesan: string }
export interface HasilArusKasCsv { rows: BarisArusKasCsv[]; errors: ErrorArusKasCsv[]; total: number }

function deteksiDelimiter(teks: string): string {
  const firstLine = teks.split(/\r?\n/, 1)[0] ?? '';
  const options = [',', ';', '\t'];
  return options.reduce((best, candidate) => {
    const count = firstLine.split(candidate).length - 1;
    return count > best.count ? { delimiter: candidate, count } : best;
  }, { delimiter: ',', count: -1 }).delimiter;
}

function parseCsv(teks: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < teks.length; i += 1) {
    const ch = teks[i];
    if (quoted) {
      if (ch === '"' && teks[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (quoted) throw new Error('CSV berisi tanda kutip yang tidak ditutup.');
  if (cell.length > 0 || row.length > 0) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

function headerKey(value: string): string {
  return value.replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

export function parseArusKasCsv(teksMentah: string): HasilArusKasCsv {
  const teks = teksMentah.replace(/^\uFEFF/, '').trim();
  if (!teks) return { rows: [], errors: [{ baris: 1, pesan: 'File tidak berisi data.' }], total: 0 };
  let cells: string[][];
  try { cells = parseCsv(teks, deteksiDelimiter(teks)); }
  catch (error) { return { rows: [], errors: [{ baris: 1, pesan: error instanceof Error ? error.message : 'CSV tidak valid.' }], total: 0 }; }
  if (cells.length < 2) return { rows: [], errors: [{ baris: 1, pesan: 'File harus berisi header dan minimal satu baris data.' }], total: 0 };
  const header = cells[0].map(headerKey);
  const index = new Map(header.map((name, i) => [name, i]));
  const required = ['tanggal', 'tipe', 'arah', 'jumlah'];
  const missing = required.filter((name) => !index.has(name));
  if (missing.length) return { rows: [], errors: [{ baris: 1, pesan: `Header wajib tidak ditemukan: ${missing.join(', ')}.` }], total: 0 };
  const idx = (name: string, row: string[]) => row[index.get(name) ?? -1] ?? '';
  const rows: BarisArusKasCsv[] = [];
  const errors: ErrorArusKasCsv[] = [];
  for (let i = 1; i < cells.length; i += 1) {
    const raw = cells[i];
    const baris = i + 1;
    const tanggal = parseTanggal(idx('tanggal', raw));
    const tipe = idx('tipe', raw).trim().toLowerCase() as TipeArusKasCsv;
    const arah = idx('arah', raw).trim().toLowerCase() as ArahArusKasCsv;
    const jumlah = parseAngka(idx('jumlah', raw));
    const catatan = (idx('catatan', raw).trim() || null);
    const pesan: string[] = [];
    if (!tanggal) pesan.push('Tanggal tidak valid atau kosong.');
    if (!['setoran', 'penarikan', 'biaya', 'bunga', 'koreksi'].includes(tipe)) pesan.push('Tipe harus setoran, penarikan, biaya, bunga, atau koreksi.');
    if (!['masuk', 'keluar'].includes(arah)) pesan.push('Arah harus masuk atau keluar.');
    else if (['setoran', 'bunga'].includes(tipe) && arah !== 'masuk') pesan.push('Setoran dan bunga harus berarah masuk.');
    else if (['penarikan', 'biaya'].includes(tipe) && arah !== 'keluar') pesan.push('Penarikan dan biaya harus berarah keluar.');
    if (jumlah === null || jumlah <= 0) pesan.push('Jumlah harus angka lebih dari 0.');
    if (pesan.length) errors.push({ baris, pesan: pesan.join(' ') });
    else rows.push({ baris, tanggal: tanggal!, tipe, arah, jumlah: jumlah!, catatan });
  }
  if (cells.length - 1 > 500) errors.unshift({ baris: 1, pesan: 'Maksimal 500 baris per impor.' });
  return { rows, errors, total: cells.length - 1 };
}
