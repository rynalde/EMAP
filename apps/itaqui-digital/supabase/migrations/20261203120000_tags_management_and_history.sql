-- Gestão de tags/gateways e otimização de histórico/posições do itaqui-digital
-- Servidor: Supabase self-hosted em https://emap.rynalde.com (Postgres 17)
--
-- Depende das tabelas `public.devices` e `public.readings` (periplus) e
-- `public.profiles` (20261014180000_user_approval_admin.sql).
--
-- Idempotente. Não revoga a leitura `anon` de `devices`/`readings` nem altera
-- `public.ingest`, para não quebrar ferramentas de bancada do periplus que
-- compartilham o mesmo banco até o corte definitivo da Fase 2.

-- ---------------------------------------------------------------------------
-- Auxiliares de permissão
-- ---------------------------------------------------------------------------
create or replace function public.is_approved()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.status = 'aprovado'
  );
$$;

revoke execute on function public.is_approved() from public, anon;
grant execute on function public.is_approved() to authenticated;

create or replace function public.can_manage_tags()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('admin', 'gestor')
      and p.status = 'aprovado'
  );
$$;

revoke execute on function public.can_manage_tags() from public, anon;
grant execute on function public.can_manage_tags() to authenticated;

-- ---------------------------------------------------------------------------
-- Índice e view O(nº de dispositivos) para latest_positions e histórico
-- ---------------------------------------------------------------------------
create index if not exists readings_device_time_id_idx
  on public.readings (device_id, recorded_at desc, id desc);

create or replace view public.latest_positions
with (security_invoker = on)
as
select
  d.device_id,
  d.label,
  d.kind,
  d.link,
  d.board_model,
  d.firmware_version,
  r.recorded_at,
  r.device_time,
  r.seq,
  coalesce(r.status, 'unknown') as status,
  r.lat,
  r.lng,
  r.hdop,
  r.sats,
  r.distance_m,
  r.battery_mv,
  r.rssi,
  r.snr,
  r.reported_by,
  rep.label as reported_by_label,
  rep.last_lat as origin_lat,
  rep.last_lng as origin_lng,
  case when r.lat is null then r.distance_m end as radius_m,
  r.payload
from public.devices d
left join lateral (
  select
    rd.recorded_at,
    rd.device_time,
    rd.seq,
    rd.status,
    rd.lat,
    rd.lng,
    rd.hdop,
    rd.sats,
    rd.distance_m,
    rd.battery_mv,
    rd.rssi,
    rd.snr,
    rd.reported_by,
    rd.payload
  from public.readings rd
  where rd.device_id = d.device_id
  order by rd.recorded_at desc, rd.id desc
  limit 1
) r on true
left join public.devices rep on rep.device_id = r.reported_by;

-- ---------------------------------------------------------------------------
-- RPCs de gestão de dispositivos (/tags)
-- ---------------------------------------------------------------------------
create or replace function public.manage_register_device(
  p_device_id text,
  p_kind text,
  p_link text,
  p_label text default null,
  p_board_model text default null,
  p_metadata jsonb default '{}'::jsonb
)
returns table (
  device_id text,
  ingest_key text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text;
  v_label text;
  v_board text;
  v_key text;
  v_hash text;
  v_meta jsonb;
begin
  if not public.can_manage_tags() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_id := btrim(coalesce(p_device_id, ''));
  if v_id = '' then
    raise exception 'Informe o identificador do dispositivo.' using errcode = 'P0001';
  end if;

  if p_kind not in ('tag', 'gateway') then
    raise exception 'Tipo inválido. Use tag ou gateway.' using errcode = 'P0001';
  end if;

  if p_link not in ('lora', 'ble_cs', 'cellular') then
    raise exception 'Enlace inválido. Use lora, ble_cs ou cellular.' using errcode = 'P0001';
  end if;

  if p_kind = 'tag' and p_link = 'ble_cs' then
    v_id := lower(v_id);
    if v_id !~ '^[0-9a-f]{16}$' then
      raise exception 'Tag BLE CS exige ID hexadecimal de 16 caracteres.' using errcode = 'P0001';
    end if;
  end if;

  if exists (select 1 from public.devices d where d.device_id = v_id) then
    raise exception 'Dispositivo já cadastrado.' using errcode = 'P0001';
  end if;

  v_label := nullif(btrim(coalesce(p_label, '')), '');
  v_board := nullif(btrim(coalesce(p_board_model, '')), '');
  v_meta := coalesce(p_metadata, '{}'::jsonb);

  v_key := encode(extensions.gen_random_bytes(24), 'hex');
  v_hash := encode(extensions.digest(v_key, 'sha256'), 'hex');

  insert into public.devices (
    device_id,
    kind,
    link,
    label,
    board_model,
    ingest_key_hash,
    metadata
  )
  values (
    v_id,
    p_kind,
    p_link,
    coalesce(v_label, v_id),
    v_board,
    v_hash,
    v_meta
  );

  return query select v_id, v_key;
end;
$$;

revoke execute on function public.manage_register_device(text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.manage_register_device(text, text, text, text, text, jsonb) to authenticated;

create or replace function public.manage_update_device(
  p_device_id text,
  p_label text default null,
  p_board_model text default null,
  p_metadata jsonb default null,
  p_last_lat double precision default null,
  p_last_lng double precision default null,
  p_clear_coords boolean default false
)
returns table (
  device_id text,
  label text,
  board_model text,
  metadata jsonb,
  last_lat double precision,
  last_lng double precision,
  updated_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text;
begin
  if not public.can_manage_tags() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_id := btrim(coalesce(p_device_id, ''));
  if v_id = '' then
    raise exception 'Dispositivo não encontrado.' using errcode = 'P0001';
  end if;

  if p_last_lat is not null and (p_last_lat < -90 or p_last_lat > 90) then
    raise exception 'Latitude fora do intervalo (-90 a 90).' using errcode = 'P0001';
  end if;

  if p_last_lng is not null and (p_last_lng < -180 or p_last_lng > 180) then
    raise exception 'Longitude fora do intervalo (-180 a 180).' using errcode = 'P0001';
  end if;

  if (p_last_lat is null) <> (p_last_lng is null) then
    raise exception 'Informe latitude e longitude juntas.' using errcode = 'P0001';
  end if;

  update public.devices as d
  set
    label = case
      when p_label is null then d.label
      else coalesce(nullif(btrim(p_label), ''), d.device_id)
    end,
    board_model = case
      when p_board_model is null then d.board_model
      else nullif(btrim(p_board_model), '')
    end,
    metadata = case
      when p_metadata is null then d.metadata
      else coalesce(d.metadata, '{}'::jsonb) || p_metadata
    end,
    last_lat = case
      when p_clear_coords then null
      when p_last_lat is not null then p_last_lat
      else d.last_lat
    end,
    last_lng = case
      when p_clear_coords then null
      when p_last_lng is not null then p_last_lng
      else d.last_lng
    end,
    updated_at = now()
  where d.device_id = v_id;

  if not found then
    raise exception 'Dispositivo não encontrado.' using errcode = 'P0001';
  end if;

  return query
  select d.device_id, d.label, d.board_model, d.metadata, d.last_lat, d.last_lng, d.updated_at
  from public.devices d
  where d.device_id = v_id;
end;
$$;

revoke execute on function public.manage_update_device(text, text, text, jsonb, double precision, double precision, boolean) from public, anon;
grant execute on function public.manage_update_device(text, text, text, jsonb, double precision, double precision, boolean) to authenticated;

create or replace function public.manage_rotate_device_key(
  p_device_id text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text;
  v_key text;
  v_hash text;
begin
  if not public.can_manage_tags() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_id := btrim(coalesce(p_device_id, ''));
  v_key := encode(extensions.gen_random_bytes(24), 'hex');
  v_hash := encode(extensions.digest(v_key, 'sha256'), 'hex');

  update public.devices as d
  set ingest_key_hash = v_hash,
      updated_at = now()
  where d.device_id = v_id;

  if not found then
    raise exception 'Dispositivo não encontrado.' using errcode = 'P0001';
  end if;

  return v_key;
end;
$$;

revoke execute on function public.manage_rotate_device_key(text) from public, anon;
grant execute on function public.manage_rotate_device_key(text) to authenticated;

create or replace function public.manage_delete_device(
  p_device_id text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text;
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_id := btrim(coalesce(p_device_id, ''));

  delete from public.devices as d
  where d.device_id = v_id;

  if not found then
    raise exception 'Dispositivo não encontrado.' using errcode = 'P0001';
  end if;

  return true;
end;
$$;

revoke execute on function public.manage_delete_device(text) from public, anon;
grant execute on function public.manage_delete_device(text) to authenticated;

notify pgrst, 'reload schema';
