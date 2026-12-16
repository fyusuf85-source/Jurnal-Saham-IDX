import { sanitasiNamaFile } from '@/lib/csv';

export type TargetField =
  | 'tanggal'
  | 'kode'
  | 'tipe'
  | 'lot'
  | 'lembar'
  | 'harga'
  | 'fee_pct'
  | 'alasan'
  | 'catatan';

export type PresetKey = 'manual' | 'stockbit' | 'ajaib' | 'ipot' | 'mirae';

export interface OpsiPreset {
  value: PresetKey;
  label: string;
}

export const OPSI_PRESET: OpsiPreset[] = [
  { value: 'manual', label: 'Manual mapping' },
  { value: 'stockbit', label: 'Stockbit' },
  { value: 'ajaib', label: 'Ajaib' },
  { value: 'ipot', label: 'IPOT' },
  { value: 'mirae', label: 'Mirae' },
];

export const URUTAN_TARGET: TargetField[] = [
  'tanggal',
  'kode',
  'tipe',
  'harga',
  'fee_pct',
  'lot',
  'lembar',
  'alasan',
  'catatan',
];

export const LABEL_TARGET: Record<TargetField, string> = {
  tanggal: 'Tanggal',
  kode: 'Kode Saham',
  tipe: 'Tipe (beli/jual)',
  lot: 'Lot (×100 lembar)',
  lembar: 'Lembar',
  harga: 'Harga / lembar',
  fee_pct: 'Fee (fraksi, mis. 0,0015)',
  alasan: 'Alasan',
  catatan: 'Catatan',
};

const ALIAS_UMUM: Record<TargetField, string[]> = {
  tanggal: [
    'tanggal',
    'date',
    'tgl',
    'trade date',
    'transaction date',
    'tanggal transaksi',
    'trade_date',
    'order date',
  ],
  kode: [
    'kode',
    'symbol',
    'ticker',
    'saham',
    'kode saham',
    'stock',
    'code',
    'emiten',
    'stock code',
  ],
  tipe: ['tipe', 'type', 'side', 'action', 'jenis', 'transaksi', 'buy/sell', 'order side'],
  lot: ['lot', 'lots', 'lot saham'],
  lembar: ['lembar', 'shares', 'share', 'qty', 'quantity', 'volume', 'jumlah lembar'],
  harga: [
    'harga',
    'price',
    'harga saham',
    'harga rata-rata',
    'avg price',
    'average price',
    'harga eksekusi',
    'execution price',
    'trade price',
  ],
  fee_pct: [
    'fee_pct',
    'fee',
    'fee pct',
    'fee (%)',
    'fee(%)',
    'fee percent',
    'biaya',
    'komisi',
    'fee persen',
  ],
  alasan: ['alasan', 'alasan_kategori', 'reason', 'kategori', 'strategy', 'strategi'],
  catatan: ['catatan', 'note', 'notes', 'keterangan', 'remark', 'remarks'],
};

const ALIAS_PRESET: Record<PresetKey, Partial<Record<TargetField, string[]>>> = {
  manual: {},
  stockbit: {
    tanggal: ['trade date', 'transaction date', 'date'],
    kode: ['symbol', 'ticker', 'stock'],
    tipe: ['side', 'type', 'action'],
    lot: ['lot', 'lots'],
    lembar: ['shares', 'share', 'quantity', 'qty', 'volume'],
    harga: ['price', 'average price', 'avg price', 'trade price'],
    fee_pct: ['fee', 'fee pct', 'fee percent'],
    alasan: ['strategy', 'reason'],
    catatan: ['notes', 'note', 'remark', 'remarks'],
  },
  ajaib: {
    tanggal: ['tanggal transaksi', 'trade date', 'date'],
    kode: ['kode saham', 'symbol', 'stock code', 'ticker'],
    tipe: ['jenis transaksi', 'side', 'action', 'type'],
    lot: ['lot', 'lot saham', 'lots'],
    lembar: ['lembar', 'shares', 'quantity', 'volume'],
    harga: ['harga', 'price', 'harga transaksi', 'harga eksekusi'],
    fee_pct: ['fee', 'biaya', 'komisi', 'fee pct', 'fee percent'],
    alasan: ['alasan', 'reason'],
    catatan: ['catatan', 'keterangan', 'notes', 'note'],
  },
  ipot: {
    tanggal: ['trade date', 'tanggal', 'date'],
    kode: ['stock code', 'kode', 'symbol', 'ticker'],
    tipe: ['buy/sell', 'side', 'type', 'action', 'jenis'],
    lot: ['lot', 'lots'],
    lembar: ['shares', 'share', 'volume', 'quantity', 'qty'],
    harga: ['price', 'harga', 'trade price', 'avg price'],
    fee_pct: ['fee', 'fee pct', 'fee percent', 'komisi', 'biaya'],
    alasan: ['reason', 'alasan'],
    catatan: ['remark', 'remarks', 'note', 'notes', 'keterangan', 'catatan'],
  },
  mirae: {
    tanggal: ['tanggal', 'trade date', 'date'],
    kode: ['kode', 'stock code', 'symbol', 'ticker'],
    tipe: ['jenis', 'side', 'type', 'action', 'buy/sell'],
    lot: ['lot', 'lots'],
    lembar: ['lembar', 'shares', 'quantity', 'volume'],
    harga: ['harga', 'price', 'harga transaksi', 'avg price'],
    fee_pct: ['fee', 'fee pct', 'biaya', 'komisi'],
    alasan: ['alasan', 'reason'],
    catatan: ['keterangan', 'catatan', 'note', 'notes', 'remark'],
  },
};

function normHeader(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function aliasTarget(preset: PresetKey, target: TargetField): string[] {
  const khusus = ALIAS_PRESET[preset][target] ?? [];
  const semua = [...khusus, ...ALIAS_UMUM[target]];
  const unik = new Set<string>();
  for (const alias of semua) {
    const n = normHeader(alias);
    if (n) unik.add(n);
  }
  return Array.from(unik);
}

/** Deteksi kolom best-effort berdasarkan preset broker + alias umum. */
export function deteksiMapping(
  headers: string[],
  preset: PresetKey,
): Record<number, TargetField | ''> {
  const mapping: Record<number, TargetField | ''> = {};
  const terpakai = new Set<TargetField>();
  const normal = headers.map(normHeader);

  for (let i = 0; i < headers.length; i += 1) {
    const h = normal[i];
    if (!h) {
      mapping[i] = '';
      continue;
    }

    let ketemu: TargetField | undefined;

    for (const target of URUTAN_TARGET) {
      if (terpakai.has(target)) continue;
      if (aliasTarget(preset, target).includes(h)) {
        ketemu = target;
        break;
      }
    }

    if (!ketemu) {
      for (const target of URUTAN_TARGET) {
        if (terpakai.has(target)) continue;
        const cocok = aliasTarget(preset, target).some(
          (alias) => alias.length >= 5 && h.includes(alias),
        );
        if (cocok) {
          ketemu = target;
          break;
        }
      }
    }

    mapping[i] = ketemu ?? '';
    if (ketemu) terpakai.add(ketemu);
  }

  return mapping;
}

// ============================================================
// Template CSV + keamanan CSV
// ============================================================

export const TEMPLATE_HEADERS = [
  'tanggal',
  'kode',
  'tipe',
  'lot',
  'harga',
  'fee_pct',
  'alasan',
  'catatan',
];

export const TEMPLATE_ROWS: string[][] = [
  ['2026-01-05', 'BBRI', 'beli', '5', '4500', '0.0015', 'fundamental', 'Entry awal'],
  ['2026-01-12', 'BBRI', 'jual', '2', '4700', '0.0025', 'ambil_untung', 'TP1'],
  ['2026-01-15', 'TLKM', 'beli', '10', '2800', '0.0015', 'fundamental', 'Average down terbatas'],
];

export const NAMA_TEMPLATE_CSV = 'template-impor-jurnal-saham.csv';

export { sanitasiSelCsv, buatCsv, sanitasiNamaFile } from '@/lib/csv';

// ============================================================
// Baca file CSV/Excel
// ============================================================

export const MAKS_UKURAN_FILE = 5 * 1024 * 1024;
export const MAKS_BARIS_IMPOR = 500;

export interface BarisMentah {
  baris: number;
  nilai: unknown[];
}

export interface HasilBacaFile {
  headers: string[];
  baris: BarisMentah[];
  namaSheet: string;
}

function selKosong(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (value instanceof Date) return Number.isNaN(value.getTime());
  if (typeof value === 'string') return value.trim() === '';
  return false;
}

function teksSel(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return parseTanggal(value) ?? '';
  if (typeof value === 'object') return '';
  return String(value).trim();
}

/**
 * CSV dibaca sendiri (bukan lewat auto-detect SheetJS) agar tanggal dd/mm/yyyy
 * tidak ditukar menjadi format US dan pemisah , / ; / tab dikenali eksplisit.
 */
function deteksiDelimiterCsv(teks: string): string {
  const lineEnd = teks.search(/\r?\n/);
  const firstLine = lineEnd === -1 ? teks : teks.slice(0, lineEnd);
  let terbaik = ',';
  let max = -1;
  for (const d of [',', ';', '\t']) {
    let count = 0;
    let dalamKutip = false;
    for (let i = 0; i < firstLine.length; i += 1) {
      const ch = firstLine[i];
      if (ch === '"') dalamKutip = !dalamKutip;
      else if (ch === d && !dalamKutip) count += 1;
    }
    if (count > max) {
      max = count;
      terbaik = d;
    }
  }
  return terbaik;
}

function parseCsv(teks: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let dalamKutip = false;

  const pushField = () => {
    row.push(field.trim());
    field = '';
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };

  let i = 0;
  while (i < teks.length) {
    const ch = teks[i];
    if (dalamKutip) {
      if (ch === '"') {
        if (teks[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        dalamKutip = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }
    if (ch === '"' && field.trim() === '') {
      dalamKutip = true;
      field = '';
      i += 1;
      continue;
    }
    if (ch === delimiter) {
      pushField();
      i += 1;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && teks[i + 1] === '\n') i += 1;
      pushRow();
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }
  if (field !== '' || row.length > 0) pushRow();
  return rows;
}

interface SsfMinimal {
  is_date?: (fmt: string) => boolean;
  parse_date_code?: (
    v: number,
    opts?: { date1904?: boolean },
  ) => { y: number; m: number; d: number } | null;
}

function nilaiSelExcel(
  cell: import('xlsx').CellObject | undefined,
  ssf: SsfMinimal,
  date1904: boolean,
): unknown {
  if (!cell) return '';
  const v = cell.v;
  if (v === null || v === undefined) return '';

  if (cell.t === 'n') {
    if (typeof v !== 'number') return String(v);
    if (typeof cell.z === 'string' && cell.z && typeof ssf.is_date === 'function') {
      let formatTanggal = false;
      try {
        formatTanggal = ssf.is_date(cell.z);
      } catch {
        formatTanggal = false;
      }
      if (formatTanggal && typeof ssf.parse_date_code === 'function') {
        const d = ssf.parse_date_code(v, { date1904 });
        const iso = d ? buatTanggalValid(d.y, d.m, d.d) : null;
        if (iso) return iso;
      }
    }
    return v;
  }

  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return '';
    return buatTanggalValid(v.getFullYear(), v.getMonth() + 1, v.getDate()) ?? '';
  }
  if (cell.t === 'b') return v ? 'TRUE' : 'FALSE';
  if (cell.t === 'e') return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'object') return '';
  return String(v);
}

function bacaSheetExcel(
  XLSX: typeof import('xlsx'),
  wb: import('xlsx').WorkBook,
  sheet: import('xlsx').WorkSheet,
): { aoa: unknown[][]; offsetBaris: number } {
  const ref = sheet['!ref'];
  if (!ref) return { aoa: [], offsetBaris: 0 };

  const range = XLSX.utils.decode_range(ref);
  const wbProps = (
    wb as unknown as { Workbook?: { WBProps?: { date1904?: boolean } } }
  ).Workbook?.WBProps;
  const date1904 = Boolean(wbProps?.date1904);
  const ssf = XLSX.SSF as unknown as SsfMinimal;

  const aoa: unknown[][] = [];
  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const row: unknown[] = [];
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const alamat = XLSX.utils.encode_cell({ r, c });
      const cell = sheet[alamat] as import('xlsx').CellObject | undefined;
      row.push(nilaiSelExcel(cell, ssf, date1904));
    }
    aoa.push(row);
  }
  return { aoa, offsetBaris: range.s.r };
}

function aoaKeHasil(
  aoa: unknown[][],
  namaSheet: string,
  offsetBaris: number,
): HasilBacaFile {
  let headerIdx = -1;
  for (let i = 0; i < aoa.length; i += 1) {
    const row = aoa[i] ?? [];
    if (row.some((cell) => !selKosong(cell))) {
      headerIdx = i;
      break;
    }
  }
  if (headerIdx === -1) {
    throw new Error('File tidak berisi data.');
  }

  const headerRaw = aoa[headerIdx] ?? [];
  let jumlahKolom = 0;
  for (let i = headerRaw.length - 1; i >= 0; i -= 1) {
    if (!selKosong(headerRaw[i])) {
      jumlahKolom = i + 1;
      break;
    }
  }
  if (jumlahKolom === 0) {
    throw new Error('Header kolom tidak ditemukan.');
  }

  const headers = Array.from({ length: jumlahKolom }, (_, i) => {
    const teks = teksSel(headerRaw[i]);
    return teks || `Kolom ${i + 1}`;
  });

  const baris: BarisMentah[] = [];
  for (let i = headerIdx + 1; i < aoa.length; i += 1) {
    const row = aoa[i] ?? [];
    if (!row.some((cell) => !selKosong(cell))) continue;
    baris.push({
      baris: offsetBaris + i + 1,
      nilai: Array.from({ length: jumlahKolom }, (_, c) => row[c] ?? ''),
    });
  }

  if (baris.length === 0) {
    throw new Error('Tidak ada baris data di bawah header.');
  }
  if (baris.length > MAKS_BARIS_IMPOR) {
    throw new Error(
      `File berisi ${baris.length} baris data. Maksimal ${MAKS_BARIS_IMPOR} baris per impor; pecah file menjadi beberapa batch.`,
    );
  }

  return { headers, baris, namaSheet };
}

export async function bacaFileImpor(file: File): Promise<HasilBacaFile> {
  const namaAman = sanitasiNamaFile(file.name);
  const ext = namaAman.toLowerCase().split('.').pop() ?? '';
  if (!['csv', 'xlsx', 'xls'].includes(ext)) {
    throw new Error('Format file harus CSV atau Excel (.xlsx/.xls).');
  }
  if (file.size === 0) {
    throw new Error('File kosong.');
  }
  if (file.size > MAKS_UKURAN_FILE) {
    throw new Error('Ukuran file melebihi batas 5 MB.');
  }

  if (ext === 'csv') {
    let teks = await file.text();
    if (teks.charCodeAt(0) === 0xfeff) teks = teks.slice(1);
    if (!teks.trim()) throw new Error('File tidak berisi data.');
    const delimiter = deteksiDelimiterCsv(teks);
    const aoa = parseCsv(teks, delimiter);
    return aoaKeHasil(aoa, 'CSV', 0);
  }

  let XLSX: typeof import('xlsx');
  try {
    XLSX = await import('xlsx');
  } catch {
    throw new Error('Gagal memuat modul pembaca Excel.');
  }

  const buffer = await file.arrayBuffer();
  let wb: import('xlsx').WorkBook;
  try {
    // cellDates: false — tanggal dibaca sebagai serial + format lalu dikonversi
    // ke ISO memakai SSF agar tidak bergeser oleh zona waktu.
    wb = XLSX.read(buffer, { type: 'array', cellDates: false, cellNF: true });
  } catch {
    throw new Error('File tidak dapat dibaca. Pastikan format CSV/Excel valid.');
  }

  const namaSheet = wb.SheetNames[0];
  if (!namaSheet) {
    throw new Error('Sheet tidak ditemukan di file.');
  }
  const sheet = wb.Sheets[namaSheet];
  if (!sheet) {
    throw new Error('Sheet tidak dapat dibaca.');
  }

  const { aoa, offsetBaris } = bacaSheetExcel(XLSX, wb, sheet);
  return aoaKeHasil(aoa, namaSheet, offsetBaris);
}

// ============================================================
// Parsing nilai
// ============================================================

function buatTanggalValid(y: number, m: number, d: number): string | null {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m - 1 ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function parseTanggal(value: unknown): string | null {
  if (value === null || value === undefined) return null;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return buatTanggalValid(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 20000 || value > 60000) return null;
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86400000));
    return buatTanggalValid(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  const s = String(value).trim();
  if (!s) return null;

  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/);
  if (m) {
    return buatTanggalValid(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:[ T].*)?$/);
  if (m) {
    let y = Number(m[3]);
    if (m[3].length === 2) y = y < 70 ? 2000 + y : 1900 + y;
    return buatTanggalValid(y, Number(m[2]), Number(m[1]));
  }

  return null;
}

export function parseAngka(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) return null;

  let s = String(value)
    .trim()
    .replace(/\s+/g, '')
    .replace(/^rp\.?/i, '')
    .replace(/%$/, '');
  if (!s) return null;

  const negatif = /^\(.*\)$/.test(s);
  if (negatif) s = s.slice(1, -1);
  s = s.replace(/^\+/, '');

  const adaDot = s.includes('.');
  const adaComma = s.includes(',');
  if (adaDot && adaComma) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(/,/g, '.');
    } else {
      s = s.replace(/,/g, '');
    }
  } else if (adaComma) {
    s = s.replace(/,/g, '.');
  } else if (adaDot && /^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }

  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negatif ? -n : n;
}

export function parseTipe(value: unknown): 'beli' | 'jual' | null {
  const s = String(value ?? '')
    .trim()
    .toLowerCase();
  if (['beli', 'b', 'buy', 'pembelian', 'purchase'].includes(s)) return 'beli';
  if (['jual', 's', 'sell', 'penjualan', 'sale'].includes(s)) return 'jual';
  return null;
}

export const ALASAN_KATEGORI = [
  'teknikal',
  'fundamental',
  'ambil_untung',
  'cut_loss',
  'fomo',
  'rebalancing',
  'lainnya',
];

export function tanggalHariIniJakarta(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const ambil = (tipe: string) => parts.find((p) => p.type === tipe)?.value ?? '';
    return `${ambil('year')}-${ambil('month')}-${ambil('day')}`;
  } catch {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}

// ============================================================
// Validasi baris + deteksi duplikat lokal
// ============================================================

export interface BarisSiapImpor {
  baris: number;
  tanggal: string;
  sekuritas_id: string;
  kode: string;
  tipe: 'beli' | 'jual';
  lembar: number;
  harga: number;
  fee_pct: number | null;
  alasan_kategori: string | null;
  alasan_detail: string | null;
  catatan: string | null;
}

export interface ErrorBaris {
  baris: number;
  pesan: string;
}

export interface HasilValidasiLokal {
  total: number;
  valid: BarisSiapImpor[];
  duplikat: number;
  jumlahError: number;
  errors: ErrorBaris[];
}

export interface TransaksiDuplikat {
  tanggal: string;
  sekuritas_id: string;
  kode_saham: string;
  tipe: string;
  lembar: number | string;
  harga: number | string;
  fee_pct: number | string;
  alasan_kategori: string | null;
  alasan_detail: string | null;
  catatan: string | null;
}

function normalAngka(n: number): string {
  return String(Number(n.toFixed(6)));
}

export function kunciDuplikat(row: {
  sekuritas_id: string;
  tanggal: string;
  kode_saham: string;
  tipe: string;
  lembar: number | string;
  harga: number | string;
  fee_pct: number | string;
  alasan_kategori?: string | null;
  alasan_detail?: string | null;
  catatan?: string | null;
}): string {
  return [
    row.sekuritas_id,
    row.tanggal,
    row.kode_saham,
    row.tipe,
    String(Math.trunc(Number(row.lembar))),
    normalAngka(Number(row.harga)),
    normalAngka(Number(row.fee_pct)),
    (row.alasan_kategori ?? '').trim().toLowerCase(),
    (row.alasan_detail ?? '').trim(),
    (row.catatan ?? '').trim(),
  ].join('|');
}

export function cariIndeksKolom(
  mapping: Record<number, TargetField | ''>,
  field: TargetField,
): number | null {
  for (const [kolom, target] of Object.entries(mapping)) {
    if (target === field) return Number(kolom);
  }
  return null;
}

export interface ParameterValidasiImpor {
  baris: BarisMentah[];
  mapping: Record<number, TargetField | ''>;
  broker: { id: string; fee_beli: number | string; fee_jual: number | string };
  kodeSaham: Set<string>;
  cekKodeSaham: boolean;
  existingKeys: Set<string>;
}

export function validasiBarisImpor(params: ParameterValidasiImpor): HasilValidasiLokal {
  const { baris, mapping, broker, kodeSaham, cekKodeSaham, existingKeys } = params;

  const indeks = new Map<TargetField, number>();
  for (const [kolom, target] of Object.entries(mapping)) {
    if (target && !indeks.has(target)) {
      indeks.set(target, Number(kolom));
    }
  }
  const kolomTerpetakan = Array.from(new Set(indeks.values()));

  const nilai = (row: BarisMentah, field: TargetField): unknown => {
    const i = indeks.get(field);
    return i === undefined ? '' : (row.nilai[i] ?? '');
  };

  const today = tanggalHariIniJakarta();
  const feeBeli = Number(broker.fee_beli);
  const feeJual = Number(broker.fee_jual);

  const errors: ErrorBaris[] = [];
  const valid: BarisSiapImpor[] = [];
  const seenKeys = new Set<string>();
  let total = 0;
  let duplikat = 0;
  let jumlahError = 0;

  for (const row of baris) {
    const adaNilai = kolomTerpetakan.some((i) => !selKosong(row.nilai[i]));
    if (!adaNilai) continue;
    total += 1;

    const pesan: string[] = [];

    const tanggal = parseTanggal(nilai(row, 'tanggal'));
    if (!tanggal) {
      pesan.push('Tanggal tidak valid atau kosong.');
    } else if (tanggal > today) {
      pesan.push('Tanggal tidak boleh masa depan.');
    }

    const kode = teksSel(nilai(row, 'kode')).toUpperCase();
    if (!kode) {
      pesan.push('Kode saham wajib diisi.');
    } else if (cekKodeSaham && !kodeSaham.has(kode)) {
      pesan.push(`Kode saham tidak dikenal: ${kode}`);
    }

    const tipe = parseTipe(nilai(row, 'tipe'));
    if (!tipe) {
      pesan.push('Tipe transaksi harus beli atau jual.');
    }

    let lembar: number | null = null;
    if (indeks.has('lembar')) {
      const n = parseAngka(nilai(row, 'lembar'));
      if (n === null || n <= 0 || !Number.isInteger(n)) {
        pesan.push('Lembar harus bilangan bulat lebih dari 0.');
      } else {
        lembar = n;
      }
    } else {
      const n = parseAngka(nilai(row, 'lot'));
      if (n === null || n <= 0) {
        pesan.push('Lot harus berupa angka lebih dari 0.');
      } else {
        const l = Math.round(n * 100);
        if (Math.abs(n * 100 - l) > 1e-6) {
          pesan.push('Lot menghasilkan lembar pecahan; gunakan kolom lembar untuk odd lot.');
        } else if (l <= 0) {
          pesan.push('Lot harus lebih dari 0.');
        } else {
          lembar = l;
        }
      }
    }

    const harga = parseAngka(nilai(row, 'harga'));
    if (harga === null || harga <= 0) {
      pesan.push('Harga harus berupa angka lebih dari 0.');
    }

    let fee_pct: number | null = null;
    const feeRaw = nilai(row, 'fee_pct');
    if (!selKosong(feeRaw)) {
      const n = parseAngka(feeRaw);
      if (n === null || n < 0 || n > 0.05) {
        pesan.push('fee_pct harus 0 sampai 0,05 (fraksi, mis. 0,0015).');
      } else {
        fee_pct = n;
      }
    }

    let alasan_kategori: string | null = null;
    let alasan_detail: string | null = null;
    const alasanRaw = teksSel(nilai(row, 'alasan'));
    if (alasanRaw) {
      const slug = alasanRaw.toLowerCase().replace(/\s+/g, '_');
      if (ALASAN_KATEGORI.includes(slug)) {
        alasan_kategori = slug;
      } else {
        alasan_detail = alasanRaw;
      }
    }

    const catatanRaw = teksSel(nilai(row, 'catatan'));
    const catatan = catatanRaw || null;

    if (pesan.length > 0) {
      jumlahError += 1;
      for (const p of pesan) {
        errors.push({ baris: row.baris, pesan: p });
      }
      continue;
    }

    if (!tanggal || !tipe || lembar === null || harga === null) continue;

    const feeEfektif = fee_pct ?? (tipe === 'beli' ? feeBeli : feeJual);
    const key = kunciDuplikat({
      sekuritas_id: broker.id,
      tanggal,
      kode_saham: kode,
      tipe,
      lembar,
      harga,
      fee_pct: feeEfektif,
      alasan_kategori,
      alasan_detail,
      catatan,
    });

    if (existingKeys.has(key) || seenKeys.has(key)) {
      duplikat += 1;
      continue;
    }
    seenKeys.add(key);

    valid.push({
      baris: row.baris,
      tanggal,
      sekuritas_id: broker.id,
      kode,
      tipe,
      lembar,
      harga,
      fee_pct,
      alasan_kategori,
      alasan_detail,
      catatan,
    });
  }

  return { total, valid, duplikat, jumlahError, errors };
}
