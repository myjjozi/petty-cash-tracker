-- Petty Cash Tracker – fleet update (Supabase). MIT licensed.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again. It only adds things: existing claims, deposits, attendance, people and PINs are not touched.

-- ---------- one table: vehicles, who has them, daily log, one-time expenses, fixed costs ----------
create table if not exists public.fleet (
  id         text primary key,
  kind       text not null check (kind in ('vehicle','assign','log','exp','cost')),
  veh        text,
  day        date,
  data       jsonb not null,
  edited_by  text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists fleet_kind_day on public.fleet (kind, day);
create index if not exists fleet_veh on public.fleet (veh);
create unique index if not exists fleet_one_open on public.fleet (veh) where kind = 'assign' and coalesce(data->>'to','') = '';

-- the admin names one person in charge (settings row 'fleet'); that person and the admin can write, approvers can read
create or replace function public.is_fleet_mgr() returns boolean language sql stable security definer set search_path = public as
$$ select public.is_admin() or exists (select 1 from public.staff s join public.settings t on t.id = 'fleet'
     where s.user_id = auth.uid() and s.active and t.data->>'incharge' = s.id::text) $$;

create or replace function public.fleet_before() returns trigger language plpgsql security definer set search_path = public as $$
declare d jsonb; k text; v numeric;
begin
  d := new.data;
  if tg_op = 'UPDATE' then
    if new.kind <> old.kind or new.id <> old.id then raise exception 'This entry cannot change its type'; end if;
    new.created_at := old.created_at;
  end if;
  if new.kind = 'vehicle' then
    if length(trim(coalesce(d->>'name',''))) < 2 then raise exception 'Enter the vehicle name'; end if;
    new.veh := new.id; new.day := null;
  else
    new.veh := d->>'veh';
    if not exists (select 1 from public.fleet where id = new.veh and kind = 'vehicle') then raise exception 'Choose the vehicle'; end if;
    new.day := nullif(coalesce(d->>'day', d->>'from'),'')::date;
    if new.day is null then raise exception 'Enter the date'; end if;
    if new.kind in ('log','exp') and new.day > (now() at time zone 'Asia/Riyadh')::date then raise exception 'The date is in the future'; end if;
  end if;
  foreach k in array array['kmStart','kmEnd','litres','fuel','amount'] loop
    v := nullif(d->>k,'')::numeric;
    if v < 0 or v > 99999999 then raise exception 'Check the amounts: a number is negative or too large'; end if;
  end loop;
  if new.kind = 'log' and nullif(d->>'kmEnd','')::numeric < nullif(d->>'kmStart','')::numeric then raise exception 'The end reading is lower than the start reading'; end if;
  if new.kind in ('exp','cost') and coalesce(nullif(d->>'amount','')::numeric,0) <= 0 then raise exception 'Enter the amount'; end if;
  if new.kind = 'cost' and nullif(d->>'until','')::date < new.day then raise exception 'The end date is before the start date'; end if;
  new.edited_by := (select name from public.staff where user_id = auth.uid());
  new.updated_at := clock_timestamp();
  new.data := d || jsonb_build_object('id', new.id);
  return new;
end $$;
drop trigger if exists fleet_before on public.fleet;
create trigger fleet_before before insert or update on public.fleet for each row execute function public.fleet_before();

-- every change or deletion is written to Activity with the old values
create or replace function public.fleet_audit() returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid := gen_random_uuid(); v_by text; v_byid uuid; v_name text; o jsonb := old.data;
begin
  if old.kind = 'assign' or auth.uid() is null then return null; end if;
  if tg_op = 'UPDATE' and new.data = old.data then return null; end if;
  select id, name into v_byid, v_by from public.staff where user_id = auth.uid();
  select trim(coalesce(data->>'name','') || ' ' || coalesce(data->>'plate','')) into v_name from public.fleet where id = old.veh and kind = 'vehicle';
  insert into public.activity (id, data) values (v_id::text, jsonb_build_object('id',v_id,'by',v_by,'byEmp',v_byid,
    'action', case when tg_op = 'DELETE' then 'fleet deleted' else 'fleet edited' end,'claimId','',
    'supplier','Fleet – ' || coalesce(v_name, o->>'name', 'vehicle'),'total',coalesce(nullif(o->>'amount','')::numeric, nullif(o->>'fuel','')::numeric, 0),
    'date',coalesce(old.day::text,''),'at',to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'note', left(case old.kind when 'log' then 'Daily log' when 'exp' then 'Expense' when 'cost' then 'Fixed cost' else 'Vehicle' end || ', was: ' ||
      (select string_agg(key || ' ' || value, ', ') from jsonb_each_text(o) where key not in ('id','veh','emp') and value <> ''), 400)));
  return null;
end $$;
drop trigger if exists fleet_audit on public.fleet;
create trigger fleet_audit after update or delete on public.fleet for each row execute function public.fleet_audit();

create or replace function public.fleet_del() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.kind = 'vehicle' then
    if exists (select 1 from public.fleet where veh = old.id and kind in ('log','exp','cost')) then
      raise exception 'This vehicle has entries. Mark it as not in use instead of deleting it.'; end if;
    delete from public.fleet where veh = old.id and kind = 'assign';
  end if;
  return old;
end $$;
drop trigger if exists fleet_del on public.fleet;
create trigger fleet_del before delete on public.fleet for each row execute function public.fleet_del();

alter table public.fleet enable row level security;
revoke all on public.fleet from anon, authenticated;
grant select, insert, update, delete on public.fleet to authenticated;
drop policy if exists fl_sel on public.fleet;
create policy fl_sel on public.fleet for select to authenticated using (public.is_reviewer() or public.is_fleet_mgr());
drop policy if exists fl_ins on public.fleet;
create policy fl_ins on public.fleet for insert to authenticated with check (public.is_fleet_mgr() and kind <> 'assign');
drop policy if exists fl_upd on public.fleet;
create policy fl_upd on public.fleet for update to authenticated using (public.is_fleet_mgr() and kind <> 'assign') with check (public.is_fleet_mgr() and kind <> 'assign');
drop policy if exists fl_del on public.fleet;
create policy fl_del on public.fleet for delete to authenticated using (public.is_admin() or (public.is_fleet_mgr() and kind in ('log','exp','cost')));

-- ---------- hand a vehicle over: closes the old assignment and opens the new one together ----------
create or replace function public.fleet_assign(p_veh text, p_emp text, p_name text, p_from date) returns void
language plpgsql security definer set search_path = public as $$
declare r public.fleet; v_name text := trim(coalesce(p_name,''));
begin
  if not public.is_fleet_mgr() then raise exception 'Only the fleet in-charge or the admin can do this'; end if;
  if p_from is null then raise exception 'Enter the date'; end if;
  perform pg_advisory_xact_lock(hashtext('fleet:' || p_veh));
  if coalesce(p_emp,'') <> '' then
    select name into v_name from public.staff where id::text = p_emp;
    if v_name is null then raise exception 'Unknown employee'; end if;
  end if;
  select * into r from public.fleet where veh = p_veh and kind = 'assign' and coalesce(data->>'to','') = '';
  if found then
    if p_from < r.day then raise exception 'This date is before the current driver received the vehicle (%)', r.day; end if;
    update public.fleet set data = data || jsonb_build_object('to', p_from) where id = r.id;
  end if;
  if v_name <> '' then
    insert into public.fleet (id, kind, data) values (gen_random_uuid()::text, 'assign',
      jsonb_build_object('veh',p_veh,'emp',coalesce(p_emp,''),'name',v_name,'from',p_from,'to','','at',clock_timestamp()));
  end if;
end $$;

-- names only (no phone, no role) so the person in charge can choose a driver
create or replace function public.fleet_people() returns table (id uuid, code text, name text)
language sql stable security definer set search_path = public as
$$ select s.id, s.code, s.name from public.staff s where public.is_fleet_mgr() and s.active order by s.name $$;

revoke all on function public.is_fleet_mgr(), public.fleet_assign(text,text,text,date), public.fleet_people() from public, anon;
grant execute on function public.is_fleet_mgr(), public.fleet_assign(text,text,text,date), public.fleet_people() to authenticated;

notify pgrst, 'reload schema';
