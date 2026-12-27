export type TipeTransaksiImport = 'beli' | 'jual';

export interface BarisTransaksiBroker {
  tanggal: string;
  kode: string;
  tipe: TipeTransaksiImport;
  lembar: number;
  harga: number;
  fee_pct: number | null;
}

export interface BarisTransaksiJurnal {
  tanggal: string;
  kode_saham: string;
  tipe: string;
  lembar: number | string;
  harga: number | string;
  fee_pct: number | string | null;
}

export interface PasanganTransaksi {
  broker: BarisTransaksiBroker;
  jurnal: BarisTransaksiJurnal;
}

export interface TransaksiBerbeda extends PasanganTransaksi {
  perbedaan: Array<'harga' | 'fee_pct'>;
}

export interface HasilBandingTransaksi {
  cocok: PasanganTransaksi[];
  berbeda: TransaksiBerbeda[];
  hanyaDiBroker: BarisTransaksiBroker[];
  hanyaDiJurnal: BarisTransaksiJurnal[];
  terhitungBroker: number;
  terhitungJurnal: number;
}

function normalKode(value: string): string {
  return value.trim().toUpperCase();
}

function normalTanggal(value: string): string {
  return value.slice(0, 10);
}

function angka(value: number | string | null): number {
  if (value === null || value === '') return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function samaAngka(a: number | string | null, b: number | string | null): boolean {
  if (a === null || a === '') return b === null || b === '';
  if (b === null || b === '') return false;
  const na = angka(a);
  const nb = angka(b);
  return Number.isFinite(na) && Number.isFinite(nb) && Math.abs(na - nb) <= 0.000001;
}

function samaAngkaJikaDiketahui(a: number | string | null, b: number | string | null): boolean {
  return a === null || a === '' || b === null || b === '' || samaAngka(a, b);
}

function kunciInti(row: {
  tanggal: string;
  kode?: string;
  kode_saham?: string;
  tipe: string;
  lembar: number | string;
}): string {
  return [
    normalTanggal(row.tanggal),
    normalKode(row.kode ?? row.kode_saham ?? ''),
    row.tipe.trim().toLowerCase(),
    String(Math.trunc(Number(row.lembar))),
  ].join('|');
}

export function bandingkanTransaksiBroker(
  brokerRows: BarisTransaksiBroker[],
  journalRows: BarisTransaksiJurnal[],
): HasilBandingTransaksi {
  const unmatchedJournal = new Set(journalRows.map((_, i) => i));
  const cocok: PasanganTransaksi[] = [];
  const berbeda: TransaksiBerbeda[] = [];
  const hanyaDiBroker: BarisTransaksiBroker[] = [];

  for (const broker of brokerRows) {
    const core = kunciInti(broker);
    const candidates = [...unmatchedJournal].filter((index) => kunciInti(journalRows[index]) === core);
    const exact = candidates.find((index) =>
      samaAngka(broker.harga, journalRows[index].harga) &&
      samaAngkaJikaDiketahui(broker.fee_pct, journalRows[index].fee_pct),
    );

    if (exact !== undefined) {
      cocok.push({ broker, jurnal: journalRows[exact] });
      unmatchedJournal.delete(exact);
      continue;
    }

    const near = candidates[0];
    if (near !== undefined) {
      const jurnal = journalRows[near];
      const perbedaan: TransaksiBerbeda['perbedaan'] = [];
      if (!samaAngka(broker.harga, jurnal.harga)) perbedaan.push('harga');
      if (!samaAngkaJikaDiketahui(broker.fee_pct, jurnal.fee_pct)) perbedaan.push('fee_pct');
      berbeda.push({ broker, jurnal, perbedaan });
      unmatchedJournal.delete(near);
    } else {
      hanyaDiBroker.push(broker);
    }
  }

  const hanyaDiJurnal = [...unmatchedJournal].map((index) => journalRows[index]);
  return {
    cocok,
    berbeda,
    hanyaDiBroker,
    hanyaDiJurnal,
    terhitungBroker: brokerRows.length,
    terhitungJurnal: journalRows.length,
  };
}
