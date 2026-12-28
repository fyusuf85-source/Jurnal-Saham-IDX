-- ============================================================
-- 022_rpc_impor_arus_dana_key_format.sql
-- Validasi format idempotency_key agar aman dipakai sebagai
-- prefix client_request_id (hanya huruf, angka, . _ : -).
-- ============================================================

create or replace function public.rpc_impor_arus_dana(
  p_sekuritas_id uuid,
  p_baris jsonb,
  p_idempotency_key text,
  p_nama_file text default null,
  p_sumber text default 'impor'
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_key text := btrim(coalesce(p_idempotency_key,''));
  v_total integer;
  v_batch_id uuid;
  v_existing record;
  v_errors jsonb := '[]'::jsonb;
  v_row jsonb;
  v_idx integer;
  v_tanggal date;
  v_tipe text;
  v_arah text;
  v_jumlah numeric;
  v_catatan text;
  v_baris integer;
  v_msg text;
begin
  if v_user is null then
    return jsonb_build_object('ok',false,'error_code','FORBIDDEN','message','Sesi tidak valid. Silakan login ulang.','batch_id',null,'total',0,'sukses',0,'gagal',0,'errors','[]'::jsonb,'warnings','[]'::jsonb,'duplicate_batch',false);
  end if;
  if v_key = '' or length(v_key) > 160 then
    return jsonb_build_object('ok',false,'error_code','VALIDATION_ERROR','message','idempotency_key wajib diisi dan maksimal 160 karakter.','batch_id',null,'total',0,'sukses',0,'gagal',0,'errors','[]'::jsonb,'warnings','[]'::jsonb,'duplicate_batch',false);
  end if;
  if v_key !~ '^[A-Za-z0-9._:-]+$' then
    return jsonb_build_object('ok',false,'error_code','VALIDATION_ERROR','message','idempotency_key hanya boleh berisi huruf, angka, titik, garis bawah, titik dua, dan tanda hubung.','batch_id',null,'total',0,'sukses',0,'gagal',0,'errors','[]'::jsonb,'warnings','[]'::jsonb,'duplicate_batch',false);
  end if;
  if not exists(select 1 from public.sekuritas s where s.id=p_sekuritas_id and s.user_id=v_user and s.is_aktif) then
    return jsonb_build_object('ok',false,'error_code','NOT_FOUND','message','Broker tidak ditemukan atau tidak aktif.','batch_id',null,'total',0,'sukses',0,'gagal',0,'errors','[]'::jsonb,'warnings','[]'::jsonb,'duplicate_batch',false);
  end if;
  if p_baris is null or jsonb_typeof(p_baris)<>'array' then
    return jsonb_build_object('ok',false,'error_code','VALIDATION_ERROR','message','Data baris harus berupa array JSON.','batch_id',null,'total',0,'sukses',0,'gagal',0,'errors','[]'::jsonb,'warnings','[]'::jsonb,'duplicate_batch',false);
  end if;
  v_total := jsonb_array_length(p_baris);
  if v_total=0 or v_total>500 then
    return jsonb_build_object('ok',false,'error_code','VALIDATION_ERROR','message','Impor harus berisi 1–500 baris.','batch_id',null,'total',v_total,'sukses',0,'gagal',0,'errors','[]'::jsonb,'warnings','[]'::jsonb,'duplicate_batch',false);
  end if;
  select b.id,b.jumlah_baris,b.sukses,b.gagal into v_existing
  from public.import_batches b where b.user_id=v_user and b.idempotency_key=v_key;
  if found then
    return jsonb_build_object('ok',true,'error_code',null,'message','Batch dengan kunci idempotensi sudah pernah diproses.','batch_id',v_existing.id,'total',v_existing.jumlah_baris,'sukses',v_existing.sukses,'gagal',v_existing.gagal,'errors','[]'::jsonb,'warnings',jsonb_build_array('DUPLICATE_BATCH'),'duplicate_batch',true);
  end if;
  insert into public.import_batches(user_id,nama_file,sumber,idempotency_key,jumlah_baris,sukses,gagal,status)
  values(v_user,left(nullif(btrim(p_nama_file),''),255),left(coalesce(nullif(btrim(p_sumber),''),'impor'),80),v_key,v_total,0,0,'importing')
  on conflict (user_id, idempotency_key) do nothing
  returning id into v_batch_id;
  if v_batch_id is null then
    select id into v_batch_id
    from public.import_batches
    where user_id=v_user and idempotency_key=v_key;
  end if;
  for v_idx in 0..v_total-1 loop
    v_row := p_baris->v_idx;
    v_baris := coalesce((v_row->>'baris')::integer,v_idx+2);
    v_tanggal := null; v_tipe := lower(btrim(coalesce(v_row->>'tipe',''))); v_arah := lower(btrim(coalesce(v_row->>'arah',''))); v_jumlah := null; v_catatan := null;
    begin v_tanggal := (v_row->>'tanggal')::date; exception when others then v_tanggal := null; end;
    begin v_jumlah := (v_row->>'jumlah')::numeric; exception when others then v_jumlah := null; end;
    v_catatan := nullif(left(btrim(coalesce(v_row->>'catatan','')),500),'');
    if v_tanggal is null then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('baris',v_baris,'pesan','Tanggal tidak valid atau kosong.'));
    elsif v_tanggal > (now() at time zone 'Asia/Jakarta')::date then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('baris',v_baris,'pesan','Tanggal tidak boleh masa depan.'));
    end if;
    if v_tipe not in ('setoran','penarikan','biaya','bunga','koreksi') then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('baris',v_baris,'pesan','Tipe harus setoran, penarikan, biaya, bunga, atau koreksi.'));
    end if;
    if v_arah not in ('masuk','keluar') then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('baris',v_baris,'pesan','Arah harus masuk atau keluar.'));
    elsif v_tipe in ('setoran','bunga') and v_arah<>'masuk' then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('baris',v_baris,'pesan','Setoran dan bunga harus berarah masuk.'));
    elsif v_tipe in ('penarikan','biaya') and v_arah<>'keluar' then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('baris',v_baris,'pesan','Penarikan dan biaya harus berarah keluar.'));
    end if;
    if v_jumlah is null or v_jumlah<=0 then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('baris',v_baris,'pesan','Jumlah harus lebih dari 0.'));
    elsif v_jumlah>999999999999999999 then
      v_errors := v_errors || jsonb_build_array(jsonb_build_object('baris',v_baris,'pesan','Jumlah melebihi batas numeric.'));
    end if;
  end loop;
  if jsonb_array_length(v_errors)>0 then
    delete from public.import_batches where id=v_batch_id and user_id=v_user;
    return jsonb_build_object('ok',false,'error_code','VALIDATION_ERROR','message','Impor ditolak; tidak ada baris yang disimpan. Perbaiki error lalu unggah ulang.','batch_id',null,'total',v_total,'sukses',0,'gagal',jsonb_array_length(v_errors),'errors',v_errors,'warnings','[]'::jsonb,'duplicate_batch',false);
  end if;
  begin
    for v_idx in 0..v_total-1 loop
      v_row := p_baris->v_idx;
      insert into public.arus_dana(user_id,sekuritas_id,tanggal,tipe,arah,jumlah,catatan,sumber,referensi_id,kode_saham,metadata,client_request_id)
      values(v_user,p_sekuritas_id,(v_row->>'tanggal')::date,lower(btrim(v_row->>'tipe')),lower(btrim(v_row->>'arah')),(v_row->>'jumlah')::numeric,nullif(left(btrim(coalesce(v_row->>'catatan','')),500),''),'impor',v_batch_id,null,jsonb_build_object('import_batch_id',v_batch_id,'source_row',coalesce((v_row->>'baris')::integer,v_idx+2)),v_key||':'||(v_idx+1)::text);
    end loop;
    update public.import_batches b set sukses=v_total,status='selesai' where b.id=v_batch_id and b.user_id=v_user;
  exception when others then
    v_msg := sqlerrm;
    delete from public.import_batches where id=v_batch_id and user_id=v_user;
    return jsonb_build_object('ok',false,'error_code','IMPORT_FAILED','message','Impor arus kas dibatalkan; tidak ada baris yang disimpan. Detail: '||left(v_msg,300),'batch_id',null,'total',v_total,'sukses',0,'gagal',v_total,'errors','[]'::jsonb,'warnings','[]'::jsonb,'duplicate_batch',false);
  end;
  return jsonb_build_object('ok',true,'error_code',null,'message','Impor arus kas selesai.','batch_id',v_batch_id,'total',v_total,'sukses',v_total,'gagal',0,'errors','[]'::jsonb,'warnings','[]'::jsonb,'duplicate_batch',false);
end;
$$;

revoke all on function public.rpc_impor_arus_dana(uuid,jsonb,text,text,text) from public,anon,authenticated;
grant execute on function public.rpc_impor_arus_dana(uuid,jsonb,text,text,text) to authenticated;
