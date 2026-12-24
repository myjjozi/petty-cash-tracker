-- Petty Cash Tracker – attendance update (Supabase). MIT licensed.
-- Paste this whole file into Supabase > SQL Editor > New query > Run.
-- Safe to run again. It only adds things: existing claims, deposits, people and PINs are not touched.

-- ---------- one row per clock-in/clock-out, or one row for a leave / holiday day ----------
create table if not exists public.attendance (
  id         uuid primary key default gen_random_uuid(),
  emp_id     uuid not null references public.staff(id) on delete cascade,
  day        date not null,
  kind       text not null default 'work' check (kind in ('work','paid_leave','sick','holiday','unpaid_leave','off')),
  time_in    timestamptz,
  time_out   timestamptz,
  note       text not null default '',
  edited_by  text,
  created_at timestamptz not null default now(),
  check (kind <> 'work' or time_in is not null),
  check (time_out is null or time_out > time_in)
);
create index if not exists attendance_emp_day on public.attendance (emp_id, day);
create index if not exists attendance_day on public.attendance (day);

-- the admin and approvers see everyone; an employee sees only their own rows. Version 2 tells the app this rule is in place.
insert into public.settings (id, data) values ('att_ver', '{"v":2}') on conflict (id) do update set data = excluded.data;

-- ---------- salaries: only the admin can read or change them ----------
create table if not exists public.pay (
  emp_id     uuid primary key references public.staff(id) on delete cascade,
  salary     numeric(12,2) not null check (salary >= 0),
  updated_at timestamptz not null default now()
);

alter table public.attendance enable row level security;
alter table public.pay        enable row level security;
revoke all on public.attendance, public.pay from anon, authenticated;
grant select on public.attendance to authenticated;
grant select, insert, update, delete on public.pay to authenticated;

drop policy if exists att_sel on public.attendance;
create policy att_sel on public.attendance for select to authenticated using (public.is_reviewer() or emp_id = public.my_staff_id());
drop policy if exists pay_all on public.pay;
create policy pay_all on public.pay for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------- clock in / out: the time comes from the server, never from the phone ----------
create or replace function public.clock_in() returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.my_staff_id();
begin
  if v_emp is null then raise exception 'This account is not active'; end if;
  perform pg_advisory_xact_lock(hashtext('clock:' || v_emp::text));
  if exists (select 1 from public.attendance where emp_id = v_emp and kind = 'work' and time_out is null and time_in > now() - interval '16 hours') then
    raise exception 'You are already clocked in';
  end if;
  insert into public.attendance (emp_id, day, time_in) values (v_emp, (now() at time zone 'Asia/Riyadh')::date, now());
end $$;

create or replace function public.clock_out() returns void language plpgsql security definer set search_path = public as $$
declare v_emp uuid := public.my_staff_id(); v_id uuid;
begin
  if v_emp is null then raise exception 'This account is not active'; end if;
  select id into v_id from public.attendance
    where emp_id = v_emp and kind = 'work' and time_out is null and time_in > now() - interval '16 hours'
    order by time_in desc limit 1 for update;
  if v_id is null then raise exception 'You are not clocked in'; end if;
  update public.attendance set time_out = clock_timestamp() where id = v_id;
end $$;

-- ---------- admin correction of one day: replaces the day and always writes the old times to Activity ----------
create or replace function public.admin_save_day(p_emp uuid, p_day date, p_kind text, p_sessions jsonb, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare v_name text; v_by text; v_byid uuid; v_old text; v_new text; s jsonb; v_id uuid := gen_random_uuid();
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  if length(trim(coalesce(p_reason,''))) < 3 then raise exception 'Write a short reason'; end if;
  select name into v_name from public.staff where id = p_emp;
  if v_name is null then raise exception 'Unknown employee'; end if;
  select id, name into v_byid, v_by from public.staff where user_id = auth.uid();
  perform pg_advisory_xact_lock(hashtext('clock:' || p_emp::text));

  select string_agg(case when kind = 'work' then to_char(time_in at time zone 'Asia/Riyadh','HH24:MI') || '-' || coalesce(to_char(time_out at time zone 'Asia/Riyadh','HH24:MI'),'open') else kind end, ', ' order by time_in)
    into v_old from public.attendance where emp_id = p_emp and day = p_day;
  delete from public.attendance where emp_id = p_emp and day = p_day;

  if p_kind <> 'work' then
    insert into public.attendance (emp_id, day, kind, note, edited_by) values (p_emp, p_day, p_kind, trim(p_reason), v_by);
  else
    for s in select * from jsonb_array_elements(coalesce(p_sessions,'[]'::jsonb)) loop
      insert into public.attendance (emp_id, day, time_in, time_out, note, edited_by)
      values (p_emp, p_day, (s->>'in')::timestamptz, nullif(s->>'out','')::timestamptz, trim(p_reason), v_by);
    end loop;
    if exists (select 1 from public.attendance a join public.attendance b on a.emp_id = b.emp_id and a.day = b.day and a.id <> b.id
               where a.emp_id = p_emp and a.day = p_day and a.time_in <= b.time_in and coalesce(a.time_out,'infinity') > b.time_in) then
      raise exception 'The times overlap';
    end if;
  end if;

  select string_agg(case when kind = 'work' then to_char(time_in at time zone 'Asia/Riyadh','HH24:MI') || '-' || coalesce(to_char(time_out at time zone 'Asia/Riyadh','HH24:MI'),'open') else kind end, ', ' order by time_in)
    into v_new from public.attendance where emp_id = p_emp and day = p_day;
  insert into public.activity (id, data) values (v_id::text, jsonb_build_object('id',v_id,'by',v_by,'byEmp',v_byid,'action','attendance edited','claimId','',
    'supplier','Attendance ' || p_day,'total',0,'date',p_day,'owner',p_emp,'at',to_char(now() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'note','was ' || coalesce(v_old,'nothing') || ' > now ' || coalesce(v_new,'nothing') || ' · ' || trim(p_reason)));
end $$;

-- ---------- clean start before go-live: removes test entries, keeps team, PINs, salaries and setup ----------
create or replace function public.admin_clear_tests() returns void language plpgsql security definer set search_path = public as $$
declare v_live date := coalesce((select nullif(data->>'goLive','')::date from public.settings where id = 'cfg'), date '2027-01-01');
begin
  if not public.is_admin() then raise exception 'Admin only'; end if;
  if (now() at time zone 'Asia/Riyadh')::date >= v_live then raise exception 'The app is live since %, so test data can no longer be cleared', v_live; end if;
  delete from public.claims where true;
  delete from public.advances where true;
  delete from public.activity where true;
  delete from public.audit where true;
  delete from public.attendance where true;
  delete from public.settings where id like 'period:%';
  update public.settings set data = jsonb_set(data, '{start}', to_jsonb(v_live::text)) where id = 'att';
  perform setval('public.claim_serial_seq', 1, false);
end $$;
revoke all on function public.admin_clear_tests() from public, anon;
grant execute on function public.admin_clear_tests() to authenticated;

revoke all on function public.clock_in() from public, anon;
revoke all on function public.clock_out() from public, anon;
revoke all on function public.admin_save_day(uuid,date,text,jsonb,text) from public, anon;
grant execute on function public.clock_in(), public.clock_out(), public.admin_save_day(uuid,date,text,jsonb,text) to authenticated;

-- ---------- duplicate-invoice check across all employees (added only if an earlier update did not install it) ----------
do $do$ begin
  if to_regprocedure('public.invoice_check(text,text,text,text)') is null then
    execute $f$
      create function public.invoice_check(p_invoice text, p_vat text, p_supplier text, p_exclude text)
      returns table (blocks boolean, by text, date text, serial text, supplier text, total numeric)
      language sql stable security definer set search_path = public as $q$
        select true, coalesce(s.name,'another employee'), c.data->>'date', c.data->>'serial', c.data->>'supplier', nullif(c.data->>'total','')::numeric
        from public.claims c left join public.staff s on s.id = c.emp_id
        where public.is_member() and c.id <> coalesce(p_exclude,'') and c.status <> 'rejected'
          and regexp_replace(upper(coalesce(p_invoice,'')),'[^[:alnum:]]','','g') <> ''
          and regexp_replace(upper(coalesce(c.data->>'invoiceNo','')),'[^[:alnum:]]','','g') = regexp_replace(upper(p_invoice),'[^[:alnum:]]','','g')
          and (not public.is_admin()
               or (coalesce(p_vat,'') <> '' and c.data->>'vatNo' = p_vat)
               or lower(trim(coalesce(c.data->>'supplier',''))) = lower(trim(coalesce(p_supplier,''))))
        limit 5 $q$ $f$;
    execute 'revoke all on function public.invoice_check(text,text,text,text) from public, anon';
    execute 'grant execute on function public.invoice_check(text,text,text,text) to authenticated';
  end if;
end $do$;

notify pgrst, 'reload schema';
