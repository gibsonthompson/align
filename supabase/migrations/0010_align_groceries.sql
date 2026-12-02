-- Align 0010: groceries.
--
-- A trip is one store visit: the store, the day, what it cost, and the receipt
-- photos it was read from. Each trip has its line items. A small top-up trip
-- (milk on the way home) does not reset the "how long food lasts" clock, and a
-- trip can record the day the food ran out, which beats guessing from the next
-- visit. Receipt photos live in the private align-receipts bucket.

create table if not exists public.align_grocery_trips (
  id uuid primary key default gen_random_uuid(),
  store text not null default '' check (char_length(store) <= 120),
  purchased_on date not null,
  subtotal numeric(10, 2),
  tax numeric(10, 2),
  total numeric(10, 2) not null check (total >= 0),
  top_up boolean not null default false,
  ran_out_on date,
  notes text not null default '' check (char_length(notes) <= 2000),
  receipt_paths text[] not null default '{}',
  source text not null default 'receipt' check (source in ('receipt', 'manual', 'chatgpt')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ran_out_on is null or ran_out_on >= purchased_on)
);
create index if not exists align_grocery_trips_day_idx on public.align_grocery_trips (purchased_on desc);

create table if not exists public.align_grocery_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.align_grocery_trips (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  raw_name text not null default '' check (char_length(raw_name) <= 200),
  category text not null default 'other' check (category in (
    'produce', 'meat_seafood', 'dairy_eggs', 'bakery', 'pantry', 'frozen', 'snacks',
    'drinks', 'prepared', 'household', 'personal_care', 'other'
  )),
  quantity numeric(10, 3) not null default 1 check (quantity > 0),
  unit text not null default '' check (char_length(unit) <= 12),
  price numeric(10, 2) not null,
  is_food boolean not null default true,
  sort integer not null default 0
);
create index if not exists align_grocery_items_trip_idx on public.align_grocery_items (trip_id, sort);
create index if not exists align_grocery_items_name_idx on public.align_grocery_items (lower(name));

create or replace function public.align_grocery_trips_touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end; $$;
drop trigger if exists align_grocery_trips_touch on public.align_grocery_trips;
create trigger align_grocery_trips_touch before update on public.align_grocery_trips
  for each row execute function public.align_grocery_trips_touch();

-- Saves a trip and replaces its items in one step, so a trip is never left half written.
-- p_trip: { id?, store, purchased_on, subtotal, tax, total, top_up, ran_out_on, notes, receipt_paths, source }
-- p_items: [{ name, raw_name, category, quantity, unit, price, is_food }]
create or replace function public.align_grocery_save(p_trip jsonb, p_items jsonb)
returns uuid language plpgsql set search_path = '' as $$
declare
  v_id uuid := nullif(p_trip ->> 'id', '')::uuid;
begin
  if v_id is null then
    insert into public.align_grocery_trips (store, purchased_on, subtotal, tax, total, top_up, ran_out_on, notes, receipt_paths, source)
    values (
      coalesce(p_trip ->> 'store', ''),
      (p_trip ->> 'purchased_on')::date,
      nullif(p_trip ->> 'subtotal', '')::numeric,
      nullif(p_trip ->> 'tax', '')::numeric,
      (p_trip ->> 'total')::numeric,
      coalesce((p_trip ->> 'top_up')::boolean, false),
      nullif(p_trip ->> 'ran_out_on', '')::date,
      coalesce(p_trip ->> 'notes', ''),
      coalesce(array(select jsonb_array_elements_text(p_trip -> 'receipt_paths')), '{}'),
      coalesce(p_trip ->> 'source', 'receipt')
    )
    returning id into v_id;
  else
    update public.align_grocery_trips set
      store = coalesce(p_trip ->> 'store', ''),
      purchased_on = (p_trip ->> 'purchased_on')::date,
      subtotal = nullif(p_trip ->> 'subtotal', '')::numeric,
      tax = nullif(p_trip ->> 'tax', '')::numeric,
      total = (p_trip ->> 'total')::numeric,
      top_up = coalesce((p_trip ->> 'top_up')::boolean, false),
      ran_out_on = nullif(p_trip ->> 'ran_out_on', '')::date,
      notes = coalesce(p_trip ->> 'notes', '')
    where id = v_id;
    if not found then
      raise exception 'trip not found' using errcode = 'P0002';
    end if;
    delete from public.align_grocery_items where trip_id = v_id;
  end if;

  insert into public.align_grocery_items (trip_id, name, raw_name, category, quantity, unit, price, is_food, sort)
  select v_id, i ->> 'name', coalesce(i ->> 'raw_name', ''), coalesce(i ->> 'category', 'other'),
         coalesce(nullif(i ->> 'quantity', '')::numeric, 1), coalesce(i ->> 'unit', ''),
         (i ->> 'price')::numeric, coalesce((i ->> 'is_food')::boolean, true), (ord - 1)::int
  from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality as t(i, ord);

  return v_id;
end; $$;

-- Locked down like every other align_ table.
do $$
declare t text;
begin
  foreach t in array array['align_grocery_trips', 'align_grocery_items']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists align_deny_public on public.%I', t);
    execute format('create policy align_deny_public on public.%I for all to anon, authenticated using (false) with check (false)', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('align_grocery_trips_touch', 'align_grocery_save')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

-- Receipt photos: private, images only, 12 MB each. Only the server (service key) reads or writes them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('align-receipts', 'align-receipts', false, 12582912, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
