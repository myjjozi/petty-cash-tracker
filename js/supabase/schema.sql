-- Petty Cash Tracker – shared database (Supabase). MIT licensed.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- It is safe to run again (it only adds or replaces things).
--
-- BEFORE YOU RUN: change the admin name on the line marked  <<< EDIT ME  (optional).
-- Then in Supabase: Authentication > Sign In / Providers > Email > turn OFF "Confirm email".

create extension if not exists pgcrypto with schema extensions;

-- ---------- people ----------
create table if not exists public.staff (
  id          uuid primary key default gen_random_uuid(),
  code        text not null,
  name        text not null,
  position    text default '',
  phone       text default '',
  role        text not null default 'employee' check (role in ('admin','employee')),
  is_approver boolean not null default false,
  active      boolean not null default true,
  user_id     uuid unique references auth.users(id) on delete set null,
  created_at  timestamptz not null default now()
);
create unique index if not exists staff_code_uq on public.staff (upper(code));

-- ---------- data (one JSON document per row, so the app keeps its shape) ----------
create table if not exists public.settings (id text primary key, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.claims   (id text primary key, emp_id uuid, status text, data jsonb not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now());
create table if not exists public.advances (id text primary key, emp_id uuid, data jsonb not null, updated_at timestamptz not null default now());
create table if not exists public.activity (id text primary key, data jsonb not null, at timestamptz not null default now());
create table if not exists public.audit    (id text primary key, data jsonb not null, at timestamptz not null default now());
create index if not exists claims_emp_idx on public.claims (emp_id);
create index if not exists adv_emp_idx on public.advances (emp_id);
create sequence if not exists public.claim_serial_seq;

-- ---------- who is calling? ----------
create or replace function public.my_staff_id() returns uuid language sql stable security definer set search_path = public as
$$ select id from public.staff where user_id = auth.uid() and active limit 1 $$;
create or replace function public.is_member() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.staff where user_id = auth.uid() and active) $$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.staff where user_id = auth.uid() and active and role = 'admin') $$;
create or replace function public.is_reviewer() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.staff where user_id = auth.uid() and active and (role = 'admin' or is_approver)) $$;

-- ---------- claims: keep helper columns in sync and hand out serial numbers ----------
create or replace function public.claims_before() returns trigger language plpgsql security definer set search_path = public as $$
declare pfx text;
begin
  new.emp_id := nullif(new.data->>'empId','')::uuid;
  new.status := new.data->>'status';
  new.updated_at := now();
  if tg_op = 'INSERT' and coalesce(new.data->>'serial','') = '' then
    select coalesce(nullif(data->>'prefix',''),'PC') into pfx from public.settings where id = 'cfg';
    pfx := coalesce(pfx,'PC');
    new.data := jsonb_set(new.data, '{serial}', to_jsonb(pfx || '-' || lpad(nextval('public.claim_serial_seq')::text, 4, '0')));
  end if;
  return new;
end $$;
drop trigger if exists claims_before on public.claims;
create trigger claims_before before insert or update on public.claims for each row execute function public.claims_before();

create or replace function public.advances_before() returns trigger language plpgsql security definer set search_path = public as $$
begin new.emp_id := nullif(new.data->>'empId','')::uuid; new.updated_at := now(); return new; end $$;
drop trigger if exists advances_before on public.advances;
create trigger advances_before before insert or update on public.advances for each row execute function public.advances_before();

-- ---------- login: a new auth user may only be created for a code the admin added ----------
create or replace function public.pct_link_staff() returns trigger language plpgsql security definer set search_path = public as $$
declare v_code text; v_id uuid;
begin
  if new.email is null or new.email not like '%@pct.example.com' then
    raise exception 'Only staff added in the Petty Cash Tracker may sign up';
  end if;
  v_code := upper(split_part(new.email,'@',1));
  select id into v_id from public.staff where upper(code) = v_code and user_id is null and active for update;
  if v_id is null then raise exception 'Unknown or already activated employee code'; end if;
  update public.staff set user_id = new.id where id = v_id;
  return new;
end $$;
drop trigger if exists pct_link_staff on auth.users;
create trigger pct_link_staff after insert on auth.users for each row execute function public.pct_link_staff();

-- ---------- admin tools that need the auth schema ----------
create or replace function public.admin_reset_pin(p_staff uuid, p_password text) returns void language plpgsql security definer set search_path = public, extensions as $$
declare v_uid uuid;
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  if length(coalesce(p_password,'')) < 6 then raise exception 'PIN too short'; end if;
  select user_id into v_uid from public.staff where id = p_staff;
  if v_uid is null then raise exception 'This employee has not been activated yet'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf',10)), email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now() where id = v_uid;
end $$;
create or replace function public.admin_delete_staff(p_staff uuid) returns void language plpgsql security definer set search_path = public as $$
declare v_uid uuid; v_role text;
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  select user_id, role into v_uid, v_role from public.staff where id = p_staff;
  if v_role = 'admin' then raise exception 'The admin cannot be removed'; end if;
  if exists (select 1 from public.claims where emp_id = p_staff) or exists (select 1 from public.advances where emp_id = p_staff) then
    raise exception 'This person has claims or deposits. Deactivate instead of removing.';
  end if;
  delete from public.staff where id = p_staff;
  if v_uid is not null then delete from auth.users where id = v_uid; end if;
end $$;
revoke all on function public.admin_reset_pin(uuid,text) from public, anon;
revoke all on function public.admin_delete_staff(uuid) from public, anon;
grant execute on function public.admin_reset_pin(uuid,text) to authenticated;
grant execute on function public.admin_delete_staff(uuid) to authenticated;

-- ---------- permissions (new Supabase projects do not grant these automatically) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

-- ---------- row level security ----------
alter table public.staff    enable row level security;
alter table public.settings enable row level security;
alter table public.claims   enable row level security;
alter table public.advances enable row level security;
alter table public.activity enable row level security;
alter table public.audit    enable row level security;

drop policy if exists staff_sel on public.staff;       create policy staff_sel on public.staff for select to authenticated using (is_reviewer() or user_id = auth.uid());
drop policy if exists staff_ins on public.staff;       create policy staff_ins on public.staff for insert to authenticated with check (is_admin());
drop policy if exists staff_upd on public.staff;       create policy staff_upd on public.staff for update to authenticated using (is_admin()) with check (is_admin());
drop policy if exists staff_del on public.staff;       create policy staff_del on public.staff for delete to authenticated using (is_admin());

drop policy if exists set_sel on public.settings;      create policy set_sel on public.settings for select to authenticated using (is_member());
drop policy if exists set_ins on public.settings;      create policy set_ins on public.settings for insert to authenticated with check (is_admin());
drop policy if exists set_upd on public.settings;      create policy set_upd on public.settings for update to authenticated using (is_admin()) with check (is_admin());
drop policy if exists set_del on public.settings;      create policy set_del on public.settings for delete to authenticated using (is_admin());

drop policy if exists cl_sel on public.claims;         create policy cl_sel on public.claims for select to authenticated using (is_reviewer() or emp_id = my_staff_id());
drop policy if exists cl_ins_admin on public.claims;   create policy cl_ins_admin on public.claims for insert to authenticated with check (is_admin());
drop policy if exists cl_ins_own on public.claims;     create policy cl_ins_own on public.claims for insert to authenticated with check (emp_id = my_staff_id() and status = 'submitted');
drop policy if exists cl_upd_admin on public.claims;   create policy cl_upd_admin on public.claims for update to authenticated using (is_admin()) with check (is_admin());
drop policy if exists cl_upd_rev on public.claims;     create policy cl_upd_rev on public.claims for update to authenticated using (is_reviewer() and status <> 'posted') with check (is_reviewer() and status in ('submitted','approved','returned','rejected'));
drop policy if exists cl_upd_own on public.claims;     create policy cl_upd_own on public.claims for update to authenticated using (emp_id = my_staff_id() and status in ('submitted','returned')) with check (emp_id = my_staff_id() and status = 'submitted');
drop policy if exists cl_del_admin on public.claims;   create policy cl_del_admin on public.claims for delete to authenticated using (is_admin());
drop policy if exists cl_del_own on public.claims;     create policy cl_del_own on public.claims for delete to authenticated using (emp_id = my_staff_id() and status = 'submitted');

drop policy if exists adv_sel on public.advances;      create policy adv_sel on public.advances for select to authenticated using (is_reviewer() or emp_id = my_staff_id());
drop policy if exists adv_ins on public.advances;      create policy adv_ins on public.advances for insert to authenticated with check (is_admin());
drop policy if exists adv_upd on public.advances;      create policy adv_upd on public.advances for update to authenticated using (is_admin()) with check (is_admin());
drop policy if exists adv_del on public.advances;      create policy adv_del on public.advances for delete to authenticated using (is_admin());

drop policy if exists act_sel on public.activity;      create policy act_sel on public.activity for select to authenticated using (is_reviewer());
drop policy if exists act_ins on public.activity;      create policy act_ins on public.activity for insert to authenticated with check (is_member());
drop policy if exists act_del on public.activity;      create policy act_del on public.activity for delete to authenticated using (is_admin());

drop policy if exists aud_sel on public.audit;         create policy aud_sel on public.audit for select to authenticated using (is_reviewer());
drop policy if exists aud_ins on public.audit;         create policy aud_ins on public.audit for insert to authenticated with check (is_admin());

-- ---------- receipt files ----------
insert into storage.buckets (id, name, public) values ('receipts','receipts', false) on conflict (id) do nothing;
drop policy if exists rc_ins on storage.objects;  create policy rc_ins on storage.objects for insert to authenticated with check (bucket_id = 'receipts' and (storage.foldername(name))[1] = auth.uid()::text and public.is_member());
drop policy if exists rc_sel on storage.objects;  create policy rc_sel on storage.objects for select to authenticated using (bucket_id = 'receipts' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_reviewer()));
drop policy if exists rc_del on storage.objects;  create policy rc_del on storage.objects for delete to authenticated using (bucket_id = 'receipts' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));

-- ---------- the first account: the admin (you) ----------
-- You activate it in the app ("First time? Activate my code") with code ADMIN and a PIN you choose.
insert into public.staff (code, name, position, role)
select 'ADMIN', 'Muhammad Yousaf', 'Admin', 'admin'            -- <<< EDIT ME (your name)
where not exists (select 1 from public.staff where role = 'admin');
