-- Momo Café: order requests from the website, the owner dashboard (/admin) and email jobs.
-- Every table has row-level security. Only the owner (a row in public.owners) can read.
-- All writes go through the checked functions below; edits made on another device are
-- rejected with 'version_conflict'. The website (anon key) can only call
-- submit_order_request() and public_availability().

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables
create table public.owners (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create table public.settings (
  id boolean primary key default true check (id),
  ordering_paused boolean not null default false,
  pause_message text not null default 'We nemen even pauze. Probeer het later opnieuw.',
  boxes_enabled boolean not null default true,
  shipping_enabled boolean not null default true,
  slot_capacity integer not null default 5 check (slot_capacity between 1 and 50),
  shipping_fee_cents integer not null default 585 check (shipping_fee_cents >= 0),
  email_enabled boolean not null default false,
  email_from_name text not null default 'Momo Café',
  email_from_address text,
  email_reply_to text not null default 'Momo.cafe1@outlook.com',
  owner_alert_email text not null default 'Momo.cafe1@outlook.com',
  expiry_enabled boolean not null default false,
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
insert into public.settings default values;

create table public.products (
  code text primary key,
  category text not null check (category in ('matcha', 'cookie', 'special')),
  name text not null,
  price_cents integer not null check (price_cents >= 0),
  sold_out boolean not null default false,
  sort integer not null default 0,
  updated_at timestamptz not null default now()
);
create table public.extras (code text primary key, name text not null, price_cents integer not null check (price_cents >= 0), grp text);
create table public.box_sizes (size integer primary key, price_cents integer not null check (price_cents >= 0));
create table public.milks (name text primary key, sort integer not null default 0);
create table public.closures (day date primary key, note text not null default 'Gesloten', created_at timestamptz not null default now());

insert into public.products (code, category, name, price_cents, sort) values
  ('matcha-original', 'matcha', 'Original', 750, 1), ('matcha-strawberry', 'matcha', 'Strawberry', 750, 2),
  ('matcha-mango', 'matcha', 'Mango', 750, 3), ('matcha-vanilla', 'matcha', 'Vanilla', 750, 4),
  ('matcha-white-chocolate', 'matcha', 'White Chocolate', 750, 5), ('matcha-banaan', 'matcha', 'Banaan', 750, 6),
  ('cookie-lotus', 'cookie', 'Lotus Speculoos', 400, 11), ('cookie-birthday', 'cookie', 'Birthday Cake', 400, 12),
  ('cookie-kinder', 'cookie', 'Kinder Chocolade', 400, 13), ('cookie-redvelvet', 'cookie', 'Red Velvet', 400, 14),
  ('cookie-kokos', 'cookie', 'Kokos White Chocolate', 400, 15), ('cookie-oreo', 'cookie', 'Oreo', 400, 16),
  ('special-chai', 'special', 'Hot Chai Latte', 450, 21), ('special-mojito', 'special', 'Iced Strawberry Mojito Mocktail', 750, 22);
insert into public.extras (code, name, price_cents, grp) values
  ('foam-strawberry', 'Strawberry Cold Foam', 100, 'foam'), ('foam-vanilla', 'Vanilla Cold Foam', 100, 'foam'),
  ('syrup', 'Extra pompje siroop', 50, null), ('extra-matcha', 'Extra matcha', 50, null);
insert into public.box_sizes (size, price_cents) values (4, 1200), (6, 1800);
insert into public.milks (name, sort) values ('Koemelk', 1), ('Havermelk', 2), ('Sojamelk', 3), ('Kokosmelk', 4);

create sequence public.order_ref_seq start 1001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  request_id uuid not null unique,
  kind text not null check (kind in ('afhalen', 'verzenden')),
  status text not null default 'nieuw' check (status in ('nieuw', 'bevestigd', 'voorbereiding', 'klaar', 'afgerond', 'verzonden', 'geweigerd', 'geannuleerd', 'verlopen')),
  pickup_date date,
  pickup_time text check (pickup_time is null or pickup_time ~ '^\d\d:\d\d$'),
  customer_first text not null,
  customer_last text not null,
  customer_phone text not null,
  customer_email text not null,
  street text, postcode text, city text,
  notes text not null default '',
  internal_note text not null default '',
  subtotal_cents integer not null,
  shipping_cents integer not null default 0,
  total_cents integer not null,
  tracking text,
  reason text,
  confirmed boolean not null default false,
  confirmed_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version integer not null default 1,
  check ((kind = 'afhalen' and pickup_date is not null and pickup_time is not null) or (kind = 'verzenden' and street is not null and postcode is not null and city is not null))
);
create index orders_pickup_idx on public.orders (pickup_date, pickup_time) where kind = 'afhalen';
create index orders_created_idx on public.orders (created_at desc);
create index orders_phone_idx on public.orders (customer_phone, created_at desc);

create table public.order_items (
  id bigserial primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  position integer not null,
  kind text not null check (kind in ('matcha', 'cookie', 'special', 'box')),
  product_code text,
  name text not null,
  qty integer not null check (qty between 1 and 50),
  unit_cents integer not null check (unit_cents >= 0),
  options jsonb not null default '{}'::jsonb,
  details text[] not null default '{}'
);
create index order_items_order_idx on public.order_items (order_id);

create table public.order_events (
  id bigserial primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  at timestamptz not null default now(),
  actor text not null,
  action text not null,
  from_status text,
  to_status text,
  note text
);
create index order_events_order_idx on public.order_events (order_id, at);

create table public.email_jobs (
  id bigserial primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  event text not null check (event in ('eigenaar_nieuw', 'klant_bevestigd', 'klant_geweigerd', 'klant_geannuleerd', 'klant_verplaatst', 'klant_verzonden')),
  dedupe_key text not null unique,
  recipient text not null,
  status text not null check (status in ('uitgeschakeld', 'wachtrij', 'bezig', 'verzonden', 'afgeleverd', 'mislukt')),
  attempts integer not null default 0,
  last_error text,
  provider_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index email_jobs_order_idx on public.email_jobs (order_id);
create index email_jobs_queue_idx on public.email_jobs (status, created_at) where status = 'wachtrij';

-- ---------------------------------------------------------------- helpers
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.owners where user_id = auth.uid());
$$;

-- Amsterdam wall-clock time, and the service evening it belongs to (before 05:00 = the evening before).
create or replace function public.ams_now() returns timestamp
language sql stable as $$ select (now() at time zone 'Europe/Amsterdam'); $$;
create or replace function public.service_day_of(ts timestamptz) returns date
language sql immutable as $$ select ((ts at time zone 'Europe/Amsterdam') - interval '5 hours')::date; $$;
create or replace function public.pickup_slots() returns text[]
language sql immutable as $$ select array['17:00','17:30','18:00','18:30','19:00','19:30','20:00','20:30','21:00','21:30','22:00','22:30','23:00','23:30','00:00','00:30']; $$;
-- The real moment of a pickup slot: 00:00 and 00:30 are the night after the service evening.
create or replace function public.slot_moment(d date, t text) returns timestamptz
language sql immutable as $$
  select ((d + t::time) + case when split_part(t, ':', 1)::int < 5 then interval '1 day' else interval '0' end) at time zone 'Europe/Amsterdam';
$$;
create or replace function public.is_open_evening(d date) returns boolean
language sql stable set search_path = public as $$
  select extract(dow from d) in (4, 5, 6, 0) and not exists (select 1 from public.closures c where c.day = d);
$$;
create or replace function public.slot_taken(d date, t text) returns integer
language sql stable set search_path = public as $$
  select count(*)::int from public.orders o
  where o.kind = 'afhalen' and o.pickup_date = d and o.pickup_time = t and o.status in ('bevestigd', 'voorbereiding', 'klaar', 'afgerond');
$$;

-- Queue an email for an order event. With email switched off the job is recorded as
-- 'uitgeschakeld' and is never sent unless the owner later chooses to send it.
create or replace function public.queue_email(p_order uuid, p_event text, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.settings; o public.orders; rcpt text;
begin
  select * into s from public.settings where id;
  select * into o from public.orders where id = p_order;
  rcpt := case when p_event = 'eigenaar_nieuw' then s.owner_alert_email else o.customer_email end;
  insert into public.email_jobs (order_id, event, dedupe_key, recipient, status)
  values (p_order, p_event, p_key, rcpt, case when s.email_enabled and s.email_from_address is not null then 'wachtrij' else 'uitgeschakeld' end)
  on conflict (dedupe_key) do nothing;
end $$;

-- ---------------------------------------------------------------- website: availability
create or replace function public.public_availability() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s public.settings; today date := public.service_day_of(now());
begin
  select * into s from public.settings where id;
  return jsonb_build_object(
    'paused', s.ordering_paused,
    'pause_message', case when s.ordering_paused then s.pause_message else '' end,
    'boxes', s.boxes_enabled,
    'shipping', s.shipping_enabled,
    'sold_out', coalesce((select jsonb_agg(code order by code) from public.products where sold_out), '[]'::jsonb),
    'closed', coalesce((select jsonb_agg(day order by day) from public.closures where day >= today and day < today + 120), '[]'::jsonb),
    'full', coalesce((select jsonb_agg(jsonb_build_object('date', pickup_date, 'time', pickup_time) order by pickup_date, pickup_time)
                      from (select pickup_date, pickup_time from public.orders
                            where kind = 'afhalen' and pickup_date >= today and status in ('bevestigd', 'voorbereiding', 'klaar', 'afgerond')
                            group by pickup_date, pickup_time having count(*) >= s.slot_capacity) f), '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------- website: save an order request
-- p_order: { method: 'pickup'|'post', date, time, first, last, phone, email, street, postcode, city, notes,
--            items: [{ type, pid, qty, milk, extras: [...], size, picks: { cookieCode: n } }] }
-- The same p_request_id always returns the first saved request (double taps, lost connection, retries).
create or replace function public.submit_order_request(p_request_id uuid, p_order jsonb) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare
  s public.settings; existing public.orders; o public.orders;
  v_kind text; v_date date; v_time text; v_items jsonb; it jsonb; i integer := 0;
  v_sub integer := 0; v_ship integer := 0; v_unit integer; v_name text; v_details text[]; v_opts jsonb;
  p public.products; ex record; v_extras text[]; v_foam integer; v_size integer; v_box integer; v_pick record; v_sum integer;
  v_first text; v_last text; v_phone text; v_email text; v_notes text; v_street text; v_pc text; v_city text;
  v_has_box boolean := false; v_only_box boolean := true; v_lines jsonb := '[]'::jsonb; v_ref text; v_id uuid; v_digits text;
  today date := public.service_day_of(now());
begin
  if p_request_id is null then raise exception 'invalid_request'; end if;
  select * into existing from public.orders where request_id = p_request_id;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference', existing.reference, 'total_cents', existing.total_cents);
  end if;
  select * into s from public.settings where id;
  if s.ordering_paused then raise exception 'ordering_paused'; end if;

  v_first := btrim(coalesce(p_order->>'first', '')); v_last := btrim(coalesce(p_order->>'last', ''));
  v_phone := btrim(coalesce(p_order->>'phone', '')); v_email := lower(btrim(coalesce(p_order->>'email', '')));
  v_notes := btrim(coalesce(p_order->>'notes', ''));
  v_digits := regexp_replace(v_phone, '\D', '', 'g');
  if v_first = '' or v_last = '' or length(v_first) > 60 or length(v_last) > 60 then raise exception 'invalid_name'; end if;
  if length(v_digits) < 9 or length(v_digits) > 15 or length(v_phone) > 25 then raise exception 'invalid_phone'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 120 then raise exception 'invalid_email'; end if;
  if length(v_notes) > 500 then raise exception 'invalid_notes'; end if;
  if (select count(*) from public.orders where regexp_replace(customer_phone, '\D', '', 'g') = v_digits and created_at > now() - interval '15 minutes') >= 5 then
    raise exception 'too_many_requests';
  end if;

  v_items := p_order->'items';
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 or jsonb_array_length(v_items) > 30 then raise exception 'invalid_items'; end if;
  for it in select * from jsonb_array_elements(v_items) loop
    i := i + 1;
    if (it->>'qty') is null or (it->>'qty') !~ '^\d+$' or (it->>'qty')::int < 1 or (it->>'qty')::int > 20 then raise exception 'invalid_qty'; end if;
    v_details := '{}'; v_opts := '{}'::jsonb;
    if it->>'type' = 'box' then
      v_has_box := true;
      if not s.boxes_enabled then raise exception 'boxes_unavailable'; end if;
      v_size := (it->>'size')::int;
      select price_cents into v_box from public.box_sizes where size = v_size;
      if v_box is null then raise exception 'invalid_box'; end if;
      if jsonb_typeof(it->'picks') <> 'object' then raise exception 'invalid_box'; end if;
      v_sum := 0;
      for v_pick in select key, value from jsonb_each(it->'picks') loop
        select * into p from public.products where code = v_pick.key and category = 'cookie';
        if not found or jsonb_typeof(v_pick.value) <> 'number' or (v_pick.value)::text::int < 1 then raise exception 'invalid_box'; end if;
        if p.sold_out then raise exception 'sold_out'; end if;
        v_sum := v_sum + (v_pick.value)::text::int;
        v_details := v_details || ((v_pick.value)::text || '× ' || p.name);
      end loop;
      if v_sum <> v_size then raise exception 'invalid_box'; end if;
      v_unit := v_box; v_name := 'Mix & Match Box · ' || v_size || ' cookies'; v_opts := jsonb_build_object('size', v_size, 'picks', it->'picks');
      v_lines := v_lines || jsonb_build_object('kind', 'box', 'code', null, 'name', v_name, 'qty', (it->>'qty')::int, 'unit', v_unit, 'opts', v_opts, 'details', to_jsonb(v_details));
    else
      v_only_box := false;
      select * into p from public.products where code = it->>'pid';
      if not found or p.category <> it->>'type' then raise exception 'invalid_product'; end if;
      if p.sold_out then raise exception 'sold_out'; end if;
      v_unit := p.price_cents; v_name := p.name;
      if p.category = 'matcha' then
        if not exists (select 1 from public.milks where name = it->>'milk') then raise exception 'invalid_milk'; end if;
        v_details := array[it->>'milk']; v_extras := '{}'; v_foam := 0;
        if it ? 'extras' then
          if jsonb_typeof(it->'extras') <> 'array' then raise exception 'invalid_extra'; end if;
          for ex in select e.code, e.name, e.price_cents, e.grp from jsonb_array_elements_text(it->'extras') x(c) left join public.extras e on e.code = x.c loop
            if ex.code is null or ex.code = any(v_extras) then raise exception 'invalid_extra'; end if;
            if ex.grp = 'foam' then v_foam := v_foam + 1; end if;
            v_extras := v_extras || ex.code; v_unit := v_unit + ex.price_cents;
            v_details := v_details || (ex.name || ' (+€' || replace(to_char(ex.price_cents / 100.0, 'FM0.00'), '.', ',') || ')');
          end loop;
          if v_foam > 1 then raise exception 'invalid_extra'; end if;
        end if;
        v_name := p.name || ' Matcha'; v_opts := jsonb_build_object('milk', it->>'milk', 'extras', to_jsonb(v_extras));
      end if;
      v_lines := v_lines || jsonb_build_object('kind', p.category, 'code', p.code, 'name', v_name, 'qty', (it->>'qty')::int, 'unit', v_unit, 'opts', v_opts, 'details', to_jsonb(v_details));
    end if;
    v_sub := v_sub + v_unit * (it->>'qty')::int;
  end loop;

  if p_order->>'method' = 'post' then
    v_kind := 'verzenden';
    if not s.shipping_enabled then raise exception 'shipping_unavailable'; end if;
    if not v_only_box then raise exception 'post_only_boxes'; end if;
    v_street := btrim(coalesce(p_order->>'street', '')); v_pc := upper(btrim(coalesce(p_order->>'postcode', ''))); v_city := btrim(coalesce(p_order->>'city', ''));
    if v_street = '' or length(v_street) > 100 or v_city = '' or length(v_city) > 60 then raise exception 'invalid_address'; end if;
    if v_pc !~ '^[1-9][0-9]{3}\s?[A-Z]{2}$' then raise exception 'invalid_postcode'; end if;
    v_ship := s.shipping_fee_cents;
  elsif p_order->>'method' = 'pickup' then
    v_kind := 'afhalen';
    begin v_date := (p_order->>'date')::date; exception when others then raise exception 'invalid_date'; end;
    v_time := p_order->>'time';
    if v_date is null then raise exception 'invalid_date'; end if;
    if not (v_time = any(public.pickup_slots())) then raise exception 'invalid_time'; end if;
    if extract(dow from v_date) not in (4, 5, 6, 0) then raise exception 'closed_day'; end if;
    if exists (select 1 from public.closures where day = v_date) then raise exception 'closed_date'; end if;
    if v_date > today + 90 then raise exception 'too_far'; end if;
    if public.slot_moment(v_date, v_time) < now() + interval '30 minutes' then raise exception 'slot_too_soon'; end if;
    if v_has_box and v_date <= today then raise exception 'box_notice'; end if;
    if public.slot_taken(v_date, v_time) >= s.slot_capacity then raise exception 'slot_full'; end if;
  else
    raise exception 'invalid_method';
  end if;

  v_ref := 'M-' || nextval('public.order_ref_seq');
  insert into public.orders (reference, request_id, kind, pickup_date, pickup_time, customer_first, customer_last, customer_phone, customer_email,
                             street, postcode, city, notes, subtotal_cents, shipping_cents, total_cents)
  values (v_ref, p_request_id, v_kind, v_date, v_time, v_first, v_last, v_phone, v_email, v_street, v_pc, v_city, v_notes, v_sub, v_ship, v_sub + v_ship)
  on conflict (request_id) do nothing
  returning id into v_id;
  if v_id is null then
    select * into existing from public.orders where request_id = p_request_id;
    return jsonb_build_object('ok', true, 'duplicate', true, 'reference', existing.reference, 'total_cents', existing.total_cents);
  end if;
  i := 0;
  for it in select * from jsonb_array_elements(v_lines) loop
    i := i + 1;
    insert into public.order_items (order_id, position, kind, product_code, name, qty, unit_cents, options, details)
    values (v_id, i, it->>'kind', it->>'code', it->>'name', (it->>'qty')::int, (it->>'unit')::int, it->'opts', array(select jsonb_array_elements_text(it->'details')));
  end loop;
  insert into public.order_events (order_id, actor, action, to_status, note) values (v_id, 'website', 'aanvraag', 'nieuw', 'Aanvraag opgeslagen via de website');
  perform public.queue_email(v_id, 'eigenaar_nieuw', v_id || ':eigenaar_nieuw');
  return jsonb_build_object('ok', true, 'duplicate', false, 'reference', v_ref, 'total_cents', v_sub + v_ship);
end $$;

-- ---------------------------------------------------------------- owner: checked writes
create or replace function public.require_owner() returns void
language plpgsql stable security definer set search_path = public as $$
begin if not public.is_owner() then raise exception 'not_owner'; end if; end $$;

create or replace function public.lock_order(p_order uuid, p_expected_version integer) returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  perform public.require_owner();
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'not_found'; end if;
  if p_expected_version is distinct from o.version then raise exception 'version_conflict'; end if;
  return o;
end $$;

create or replace function public.set_order_status(p_order uuid, p_expected_version integer, p_to text, p_reason text default null, p_tracking text default null)
returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders; ok boolean; v_mail text; v_from text;
begin
  o := public.lock_order(p_order, p_expected_version);
  v_from := o.status;
  ok := case o.status
    when 'nieuw' then p_to in ('bevestigd', 'geweigerd')
    when 'verlopen' then p_to in ('bevestigd')
    when 'bevestigd' then p_to in ('voorbereiding', 'geannuleerd')
    when 'voorbereiding' then p_to in ('bevestigd', 'geannuleerd') or (p_to = 'klaar' and o.kind = 'afhalen') or (p_to = 'verzonden' and o.kind = 'verzenden')
    when 'klaar' then p_to in ('afgerond', 'voorbereiding', 'geannuleerd')
    when 'geannuleerd' then p_to = 'bevestigd'
    else false end;
  if not ok then raise exception 'invalid_transition'; end if;
  if p_reason is not null and length(p_reason) > 300 then raise exception 'invalid_reason'; end if;
  if p_tracking is not null and length(p_tracking) > 200 then raise exception 'invalid_tracking'; end if;
  update public.orders set
    status = p_to,
    confirmed = confirmed or p_to = 'bevestigd',
    confirmed_at = case when p_to = 'bevestigd' and confirmed_at is null then now() else confirmed_at end,
    completed_at = case when p_to in ('afgerond', 'verzonden') then now() when p_to in ('klaar', 'voorbereiding', 'bevestigd') then null else completed_at end,
    cancelled_at = case when p_to in ('geannuleerd', 'geweigerd') then now() when p_to = 'bevestigd' then null else cancelled_at end,
    reason = case when p_to in ('geannuleerd', 'geweigerd') then nullif(btrim(coalesce(p_reason, '')), '') else reason end,
    tracking = case when p_to = 'verzonden' then nullif(btrim(coalesce(p_tracking, '')), '') else tracking end,
    version = version + 1, updated_at = now()
  where id = p_order returning * into o;
  insert into public.order_events (order_id, actor, action, from_status, to_status, note)
  values (p_order, 'eigenaar', 'status', v_from, p_to, nullif(btrim(coalesce(p_reason, p_tracking, '')), ''));
  v_mail := case
    when p_to = 'bevestigd' and not exists (select 1 from public.email_jobs where order_id = p_order and event = 'klant_bevestigd') then 'klant_bevestigd'
    when p_to = 'geweigerd' then 'klant_geweigerd'
    when p_to = 'geannuleerd' then 'klant_geannuleerd'
    when p_to = 'verzonden' then 'klant_verzonden'
    else null end;
  if v_mail is not null then perform public.queue_email(p_order, v_mail, p_order || ':' || v_mail || ':' || o.version); end if;
  return o;
end $$;

create or replace function public.reschedule_order(p_order uuid, p_expected_version integer, p_date date, p_time text)
returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders; old text;
begin
  o := public.lock_order(p_order, p_expected_version);
  if o.kind <> 'afhalen' or o.status not in ('bevestigd', 'voorbereiding', 'klaar') then raise exception 'invalid_transition'; end if;
  if not (p_time = any(public.pickup_slots())) then raise exception 'invalid_time'; end if;
  if extract(dow from p_date) not in (4, 5, 6, 0) then raise exception 'closed_day'; end if;
  if exists (select 1 from public.closures where day = p_date) then raise exception 'closed_date'; end if;
  if public.slot_moment(p_date, p_time) < now() then raise exception 'slot_too_soon'; end if;
  old := to_char(o.pickup_date, 'YYYY-MM-DD') || ' ' || o.pickup_time;
  update public.orders set pickup_date = p_date, pickup_time = p_time, version = version + 1, updated_at = now() where id = p_order returning * into o;
  insert into public.order_events (order_id, actor, action, note) values (p_order, 'eigenaar', 'verplaatst', old || ' → ' || to_char(p_date, 'YYYY-MM-DD') || ' ' || p_time);
  perform public.queue_email(p_order, 'klant_verplaatst', p_order || ':klant_verplaatst:' || o.version);
  return o;
end $$;

create or replace function public.set_internal_note(p_order uuid, p_expected_version integer, p_note text)
returns public.orders
language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  o := public.lock_order(p_order, p_expected_version);
  if length(coalesce(p_note, '')) > 1000 then raise exception 'invalid_note'; end if;
  update public.orders set internal_note = coalesce(p_note, ''), version = version + 1, updated_at = now() where id = p_order returning * into o;
  insert into public.order_events (order_id, actor, action, note) values (p_order, 'eigenaar', 'notitie', 'Interne notitie bijgewerkt');
  return o;
end $$;

create or replace function public.set_product_sold_out(p_code text, p_sold_out boolean) returns public.products
language plpgsql security definer set search_path = public as $$
declare p public.products;
begin
  perform public.require_owner();
  update public.products set sold_out = p_sold_out, updated_at = now() where code = p_code returning * into p;
  if not found then raise exception 'not_found'; end if;
  return p;
end $$;

create or replace function public.save_settings(p_expected_version integer, p_data jsonb) returns public.settings
language plpgsql security definer set search_path = public as $$
declare s public.settings;
begin
  perform public.require_owner();
  select * into s from public.settings where id for update;
  if p_expected_version is distinct from s.version then raise exception 'version_conflict'; end if;
  if (p_data ? 'pause_message') and length(p_data->>'pause_message') > 300 then raise exception 'invalid_message'; end if;
  if (p_data ? 'slot_capacity') and ((p_data->>'slot_capacity')::int < 1 or (p_data->>'slot_capacity')::int > 50) then raise exception 'invalid_capacity'; end if;
  if coalesce((p_data->>'email_enabled')::boolean, false) and s.email_from_address is null then raise exception 'email_not_configured'; end if;
  update public.settings set
    ordering_paused = coalesce((p_data->>'ordering_paused')::boolean, ordering_paused),
    pause_message = coalesce(p_data->>'pause_message', pause_message),
    boxes_enabled = coalesce((p_data->>'boxes_enabled')::boolean, boxes_enabled),
    shipping_enabled = coalesce((p_data->>'shipping_enabled')::boolean, shipping_enabled),
    slot_capacity = coalesce((p_data->>'slot_capacity')::int, slot_capacity),
    email_enabled = coalesce((p_data->>'email_enabled')::boolean, email_enabled),
    version = version + 1, updated_at = now()
  where id returning * into s;
  return s;
end $$;

create or replace function public.add_closure(p_day date, p_note text default 'Gesloten') returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_owner();
  if p_day < public.service_day_of(now()) then raise exception 'invalid_date'; end if;
  insert into public.closures (day, note) values (p_day, left(coalesce(nullif(btrim(p_note), ''), 'Gesloten'), 80)) on conflict (day) do update set note = excluded.note;
end $$;
create or replace function public.remove_closure(p_day date) returns void
language plpgsql security definer set search_path = public as $$
begin perform public.require_owner(); delete from public.closures where day = p_day; end $$;

-- The owner explicitly asks to (re)send one email. Never automatic for 'uitgeschakeld' jobs.
create or replace function public.retry_email(p_job bigint) returns public.email_jobs
language plpgsql security definer set search_path = public as $$
declare j public.email_jobs; s public.settings;
begin
  perform public.require_owner();
  select * into s from public.settings where id;
  if not (s.email_enabled and s.email_from_address is not null) then raise exception 'email_disabled'; end if;
  update public.email_jobs set status = 'wachtrij', last_error = null, updated_at = now()
  where id = p_job and status in ('mislukt', 'uitgeschakeld') returning * into j;
  if not found then raise exception 'not_found'; end if;
  return j;
end $$;

-- ---------------------------------------------------------------- access
alter table public.owners enable row level security;
alter table public.settings enable row level security;
alter table public.products enable row level security;
alter table public.extras enable row level security;
alter table public.box_sizes enable row level security;
alter table public.milks enable row level security;
alter table public.closures enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_events enable row level security;
alter table public.email_jobs enable row level security;

create policy owner_read on public.owners for select to authenticated using (public.is_owner());
create policy owner_read on public.settings for select to authenticated using (public.is_owner());
create policy owner_read on public.products for select to authenticated using (public.is_owner());
create policy owner_read on public.extras for select to authenticated using (public.is_owner());
create policy owner_read on public.box_sizes for select to authenticated using (public.is_owner());
create policy owner_read on public.milks for select to authenticated using (public.is_owner());
create policy owner_read on public.closures for select to authenticated using (public.is_owner());
create policy owner_read on public.orders for select to authenticated using (public.is_owner());
create policy owner_read on public.order_items for select to authenticated using (public.is_owner());
create policy owner_read on public.order_events for select to authenticated using (public.is_owner());
create policy owner_read on public.email_jobs for select to authenticated using (public.is_owner());

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.submit_order_request(uuid, jsonb) to anon, authenticated;
grant execute on function public.public_availability() to anon, authenticated;
grant execute on function public.is_owner() to authenticated;
grant execute on function public.set_order_status(uuid, integer, text, text, text) to authenticated;
grant execute on function public.reschedule_order(uuid, integer, date, text) to authenticated;
grant execute on function public.set_internal_note(uuid, integer, text) to authenticated;
grant execute on function public.set_product_sold_out(text, boolean) to authenticated;
grant execute on function public.save_settings(integer, jsonb) to authenticated;
grant execute on function public.add_closure(date, text) to authenticated;
grant execute on function public.remove_closure(date) to authenticated;
grant execute on function public.retry_email(bigint) to authenticated;

-- Functions created later are not executable by the website unless granted explicitly.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Live updates in /admin (row-level security still applies to every change event).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders, public.email_jobs, public.order_events, public.products, public.settings, public.closures;
  end if;
end $$;
