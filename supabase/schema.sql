-- ============================================================================
-- Raasa Stays — Complete Supabase PostgreSQL Schema, Server-Side Pricing & RLS
-- Paste this entire script into Supabase Dashboard → SQL Editor → New Query → Run.
-- Safe to re-run (uses IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS).
-- ============================================================================

-- ============================================================================
-- PART 1: SUPABASE AUTH PROFILES + AUTO-SYNC TRIGGER (auth.users → profiles)
-- ============================================================================

-- 1A. Custom User Profiles Table (synced automatically on Email/Password or Google Sign-Up)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text not null default '',
  avatar_url text not null default '', -- Cloudinary CDN profile photo URL
  phone text not null default '',
  whatsapp_number text not null default '',
  role text not null default 'guest' check (role in ('guest', 'host', 'admin')),
  gov_id_status text not null default 'unverified' check (gov_id_status in ('unverified', 'pending', 'verified')),
  wishlist_stay_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_email on public.profiles (email);
create index if not exists idx_profiles_role on public.profiles (role);

-- 1B. Authoritative Residence & Add-On Pricing Catalog Tables
-- Used by database triggers to recalculate & enforce tariffs inside PostgreSQL
-- even if a request bypasses frontend state.
create table if not exists public.raasa_stays_pricing (
  stay_id text primary key,
  stay_title text not null,
  nightly_rate_inr integer not null check (nightly_rate_inr > 0),
  max_guests integer not null check (max_guests >= 1 and max_guests <= 30),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.raasa_stays_pricing (stay_id, stay_title, nightly_rate_inr, max_guests, active)
values
  ('hasiru-timber-pavilion', 'Hasiru Main Timber Pavilion', 28500, 6, true),
  ('zest43-courtyard-villa', 'Zest 43 Courtyard Pool Villa', 36000, 8, true),
  ('hasiru-canopy-deck', 'Hasiru Canopy Plunge Villa', 31500, 2, true),
  ('zest43-double-height-loft', 'Zest 43 Travertine Residence', 26000, 4, true),
  ('hasiru-ridge-glasshouse', 'Hasiru Ridge Glasshouse', 24000, 4, true),
  ('zest43-garden-suite', 'Zest 43 Sandstone Suite', 22000, 4, true)
on conflict (stay_id) do update set
  stay_title = excluded.stay_title,
  nightly_rate_inr = excluded.nightly_rate_inr,
  max_guests = excluded.max_guests,
  updated_at = now();

create table if not exists public.raasa_addons_pricing (
  addon_id text primary key,
  title text not null,
  price_inr integer not null check (price_inr >= 0),
  billing text not null check (billing in ('per-stay', 'per-night')),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.raasa_addons_pricing (addon_id, title, price_inr, billing, active)
values
  ('private-chef', 'Private Estate Chef', 8500, 'per-night', true),
  ('chauffeur-transfer', 'Bengaluru & KIA Chauffeur', 5500, 'per-stay', true),
  ('wellness-ritual', 'In-Villa Botanical Wellness Ritual', 9500, 'per-stay', true)
on conflict (addon_id) do update set
  title = excluded.title,
  price_inr = excluded.price_inr,
  billing = excluded.billing,
  updated_at = now();

-- 1C. Bookings History Table (linked to auth.users / profiles)
create table if not exists public.bookings (
  id text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  confirmation_code text not null unique,
  stay_id text not null,
  stay_title text not null,
  room_type text not null default '',
  check_in date not null,
  check_out date not null,
  guests integer not null check (guests >= 1 and guests <= 30),
  selected_add_ons jsonb not null default '[]'::jsonb,
  total_amount_inr integer not null check (total_amount_inr > 0),
  payment_txn_id text not null default '', -- Razorpay / UPI transaction reference ID
  booking_status text not null default 'confirmed' check (booking_status in ('confirmed', 'cancelled', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_valid_date_range check (check_out > check_in and (check_out - check_in) <= 90)
);

alter table public.bookings add column if not exists selected_add_ons jsonb not null default '[]'::jsonb;
alter table public.bookings drop constraint if exists bookings_valid_date_range;
alter table public.bookings add constraint bookings_valid_date_range
  check (check_out > check_in and (check_out - check_in) <= 90);

create index if not exists idx_bookings_user_id on public.bookings (user_id, created_at desc);
create index if not exists idx_bookings_status on public.bookings (booking_status);
create index if not exists idx_bookings_stay_dates on public.bookings (stay_id, check_in, check_out);

-- 1D. Guest Stay Reviews & Ratings Table
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  booking_id text references public.bookings(id) on delete set null,
  stay_id text not null,
  rating integer not null check (rating >= 1 and rating <= 5),
  headline text not null default '',
  feedback text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reviews_stay_id on public.reviews (stay_id, created_at desc);
create index if not exists idx_reviews_user_id on public.reviews (user_id);

-- 1E. Auto-Sync Trigger: Copies id, email, full_name, avatar_url & phone into public.profiles
-- the instant any user signs up via Email/Password or Google Sign-In in Supabase Auth.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    phone,
    whatsapp_number,
    role,
    gov_id_status,
    created_at,
    updated_at
  )
  values (
    new.id,
    lower(coalesce(new.email, '')),
    coalesce(
      new.raw_user_meta_data ->> 'full_name',
      new.raw_user_meta_data ->> 'name',
      split_part(coalesce(new.email, 'guest'), '@', 1)
    ),
    coalesce(
      new.raw_user_meta_data ->> 'avatar_url',
      new.raw_user_meta_data ->> 'picture',
      ''
    ),
    coalesce(new.phone, new.raw_user_meta_data ->> 'phone', ''),
    coalesce(new.raw_user_meta_data ->> 'whatsapp_number', new.phone, ''),
    'guest',
    'unverified',
    now(),
    now()
  )
  on conflict (id) do update set
    email = excluded.email,
    full_name = case when public.profiles.full_name = '' then excluded.full_name else public.profiles.full_name end,
    avatar_url = case when public.profiles.avatar_url = '' then excluded.avatar_url else public.profiles.avatar_url end,
    updated_at = now();

  return new;
end;
$$;

-- Lock direct RPC execution of trigger function from public API roles
revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ============================================================================
-- PART 2: RAASA STAYS SERVER SYNC & CMS TABLES (Used by Admin Panel & API Proxy)
-- ============================================================================

-- 2A. Storefront CMS Configuration (brand, hero, cinema, SEO, media, flagships, stays, add-ons, about, testimonials, plugins)
create table if not exists public.raasa_site_config (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 2B. Architectural Gallery Items (stores lightweight Cloudinary CDN URLs)
create table if not exists public.raasa_gallery_items (
  id text primary key,
  title text not null,
  caption text not null default '',
  house text not null check (house in ('Hasiru Farm Stay', 'Zest 43')),
  location text not null default 'Bengaluru',
  category text not null check (category in ('Hasiru Farm Stay', 'Zest 43', 'Architecture & Pools')),
  image_url text not null,
  span text not null default 'standard' check (span in ('wide', 'tall', 'standard')),
  is_custom boolean not null default true,
  visibility text not null default 'public' check (visibility in ('public')),
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists idx_raasa_gallery_sort
  on public.raasa_gallery_items (sort_order asc, updated_at desc);

-- 2C. Unified Guest Directory (Google ID + Email/Password hashed via scrypt + CRM Profile Fields)
create table if not exists public.raasa_guests (
  id text primary key,
  full_name text not null,
  email text not null unique,
  phone text not null default '',
  whatsapp_number text not null default '',
  avatar_url text not null default '',
  role text not null default 'guest' check (role in ('guest', 'host', 'admin')),
  gov_id_status text not null default 'unverified' check (gov_id_status in ('unverified', 'pending', 'verified')),
  wishlist_stay_ids jsonb not null default '[]'::jsonb,
  auth_provider text not null default 'email' check (auth_provider in ('google', 'email')),
  password_salt text,
  password_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_login_at timestamptz not null default now()
);

alter table public.raasa_guests add column if not exists whatsapp_number text not null default '';
alter table public.raasa_guests add column if not exists avatar_url text not null default '';
alter table public.raasa_guests add column if not exists role text not null default 'guest';
alter table public.raasa_guests add column if not exists gov_id_status text not null default 'unverified';
alter table public.raasa_guests add column if not exists wishlist_stay_ids jsonb not null default '[]'::jsonb;

create index if not exists idx_raasa_guests_last_login
  on public.raasa_guests (last_login_at desc);

-- 2D. Guest Stay Reservations (Bookings + Server-Verified Quote + Payment Reference + Status)
create table if not exists public.raasa_reservations (
  id text primary key,
  confirmation_code text not null,
  stay_id text not null,
  stay_title text not null,
  stay_location text not null,
  stay_image text not null,
  check_in text not null,
  check_out text not null,
  guests integer not null check (guests >= 1 and guests <= 30),
  guest_name text not null,
  guest_email text not null,
  guest_phone text not null default '',
  auth_provider text not null default 'email',
  selected_add_ons jsonb not null default '[]'::jsonb,
  quote jsonb not null,
  payment_txn_id text not null default '',
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.raasa_reservations add column if not exists guest_phone text not null default '';
alter table public.raasa_reservations add column if not exists auth_provider text not null default 'email';
alter table public.raasa_reservations add column if not exists payment_txn_id text not null default '';

create index if not exists idx_raasa_reservations_created
  on public.raasa_reservations (created_at desc);
create index if not exists idx_raasa_reservations_guest_email
  on public.raasa_reservations (lower(guest_email));
create index if not exists idx_raasa_reservations_stay_dates
  on public.raasa_reservations (stay_id, check_in, check_out);

-- ============================================================================
-- PART 3: AUTHORITATIVE DATABASE PRICING & IMMUTABILITY TRIGGERS
-- ============================================================================

-- Helper (SECURITY INVOKER): Calculates authoritative quote JSONB from CMS / pricing tables
create or replace function public.calculate_authoritative_stay_quote(
  p_stay_id text,
  p_check_in date,
  p_check_out date,
  p_guests integer,
  p_selected_add_ons jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_nights integer;
  v_nightly_rate integer;
  v_max_guests integer;
  v_base_amount integer;
  v_addons_amount integer := 0;
  v_subtotal integer;
  v_gst_amount integer;
  v_total_amount integer;
  v_cms_stays jsonb;
  v_cms_addons jsonb;
  v_addon_id text;
  v_addon_price integer;
  v_addon_billing text;
begin
  if p_check_in is null or p_check_out is null or p_check_out <= p_check_in then
    raise exception 'Check-out date must be at least 1 night after check-in.'
      using errcode = '22023';
  end if;

  v_nights := (p_check_out - p_check_in);
  if v_nights < 1 or v_nights > 90 then
    raise exception 'Stay duration (%) must be between 1 and 90 nights.', v_nights
      using errcode = '22023';
  end if;

  -- 1. Check live CMS catalog (raasa_site_config) first so Admin tariff updates apply immediately
  select c.data -> 'stays', c.data -> 'addOns'
    into v_cms_stays, v_cms_addons
    from public.raasa_site_config c
    where c.id = 'main';

  if v_cms_stays is not null and jsonb_typeof(v_cms_stays) = 'array' then
    select
      (elem ->> 'nightlyRateINR')::integer,
      coalesce((elem ->> 'maxGuests')::integer, 30)
    into v_nightly_rate, v_max_guests
    from jsonb_array_elements(v_cms_stays) as elem
    where elem ->> 'id' = p_stay_id
    limit 1;
  end if;

  -- 2. Fallback to seeded raasa_stays_pricing catalog
  if v_nightly_rate is null then
    select sp.nightly_rate_inr, sp.max_guests
      into v_nightly_rate, v_max_guests
      from public.raasa_stays_pricing sp
      where sp.stay_id = p_stay_id and sp.active = true;
  end if;

  if v_nightly_rate is null or v_nightly_rate <= 0 then
    raise exception 'Residence "%" is not in the authoritative Raasa Stays catalog.', p_stay_id
      using errcode = '22023';
  end if;

  if p_guests is null or p_guests < 1 or p_guests > v_max_guests then
    raise exception 'Guest count (%) exceeds residence limit (1..%).', p_guests, v_max_guests
      using errcode = '22023';
  end if;

  v_base_amount := v_nightly_rate * v_nights;

  -- 3. Sum deduplicated add-ons strictly from authoritative CMS / raasa_addons_pricing
  if p_selected_add_ons is not null and jsonb_typeof(p_selected_add_ons) = 'array' then
    for v_addon_id in
      select distinct jsonb_array_elements_text(p_selected_add_ons)
    loop
      v_addon_price := null;
      v_addon_billing := null;

      if v_cms_addons is not null and jsonb_typeof(v_cms_addons) = 'array' then
        select
          (ae ->> 'priceINR')::integer,
          ae ->> 'billing'
        into v_addon_price, v_addon_billing
        from jsonb_array_elements(v_cms_addons) as ae
        where ae ->> 'id' = v_addon_id
        limit 1;
      end if;

      if v_addon_price is null then
        select ap.price_inr, ap.billing
          into v_addon_price, v_addon_billing
          from public.raasa_addons_pricing ap
          where ap.addon_id = v_addon_id and ap.active = true;
      end if;

      if v_addon_price is null then
        raise exception 'Unrecognized concierge add-on "%".', v_addon_id
          using errcode = '22023';
      end if;

      if v_addon_billing = 'per-night' then
        v_addons_amount := v_addons_amount + (v_addon_price * v_nights);
      else
        v_addons_amount := v_addons_amount + v_addon_price;
      end if;
    end loop;
  end if;

  v_subtotal := v_base_amount + v_addons_amount;
  v_gst_amount := round(v_subtotal * 0.12)::integer;
  v_total_amount := v_subtotal + v_gst_amount;

  return jsonb_build_object(
    'nights', v_nights,
    'baseAmount', v_base_amount,
    'addOnsAmount', v_addons_amount,
    'serviceAndGstAmount', v_gst_amount,
    'totalAmount', v_total_amount
  );
end;
$$;

-- Trigger on public.bookings: Recalculate total_amount_inr & lock immutable columns on client updates
create or replace function public.enforce_bookings_security()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_quote jsonb;
  v_expected_total integer;
begin
  if tg_op = 'INSERT' then
    v_quote := public.calculate_authoritative_stay_quote(
      new.stay_id,
      new.check_in,
      new.check_out,
      new.guests,
      coalesce(new.selected_add_ons, '[]'::jsonb)
    );
    v_expected_total := (v_quote ->> 'totalAmount')::integer;

    if new.total_amount_inr is distinct from v_expected_total then
      raise exception 'Price tampering rejected: expected INR %, received INR %.', v_expected_total, new.total_amount_inr
        using errcode = '22023';
    end if;

    new.total_amount_inr := v_expected_total;
    new.created_at := now();
    new.updated_at := now();
    return new;
  end if;

  if tg_op = 'UPDATE' then
    -- Non-privileged callers (authenticated guests) can ONLY cancel their own confirmed booking
    if current_user not in ('postgres', 'service_role', 'supabase_admin') then
      if new.id is distinct from old.id
        or new.user_id is distinct from old.user_id
        or new.confirmation_code is distinct from old.confirmation_code
        or new.stay_id is distinct from old.stay_id
        or new.stay_title is distinct from old.stay_title
        or new.room_type is distinct from old.room_type
        or new.check_in is distinct from old.check_in
        or new.check_out is distinct from old.check_out
        or new.guests is distinct from old.guests
        or new.selected_add_ons is distinct from old.selected_add_ons
        or new.total_amount_inr is distinct from old.total_amount_inr
        or new.payment_txn_id is distinct from old.payment_txn_id
        or new.created_at is distinct from old.created_at
      then
        raise exception 'Booking details and tariff are immutable after confirmation.'
          using errcode = '42501';
      end if;

      if old.booking_status <> 'confirmed' or new.booking_status <> 'cancelled' then
        raise exception 'Guests may only transition an active confirmed booking to cancelled.'
          using errcode = '42501';
      end if;
    end if;

    new.updated_at := now();
    return new;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_bookings_security on public.bookings;
create trigger trg_enforce_bookings_security
  before insert or update on public.bookings
  for each row execute function public.enforce_bookings_security();

-- Trigger on public.raasa_reservations: Enforce ISO dates & server-side quote integrity
create or replace function public.enforce_raasa_reservations_pricing()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_check_in date;
  v_check_out date;
  v_authoritative_quote jsonb;
begin
  if new.check_in !~ '^\d{4}-\d{2}-\d{2}$' or new.check_out !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Reservation check_in and check_out must be strict YYYY-MM-DD dates.'
      using errcode = '22023';
  end if;

  v_check_in := new.check_in::date;
  v_check_out := new.check_out::date;

  if tg_op = 'INSERT' or new.stay_id is distinct from old.stay_id
     or new.check_in is distinct from old.check_in
     or new.check_out is distinct from old.check_out
     or new.guests is distinct from old.guests
     or new.selected_add_ons is distinct from old.selected_add_ons
  then
    v_authoritative_quote := public.calculate_authoritative_stay_quote(
      new.stay_id,
      v_check_in,
      v_check_out,
      new.guests,
      coalesce(new.selected_add_ons, '[]'::jsonb)
    );
    new.quote := v_authoritative_quote;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_enforce_raasa_reservations_pricing on public.raasa_reservations;
create trigger trg_enforce_raasa_reservations_pricing
  before insert or update on public.raasa_reservations
  for each row execute function public.enforce_raasa_reservations_pricing();

-- ============================================================================
-- PART 4: ROW LEVEL SECURITY (RLS) POLICIES & EXPLICIT PRIVILEGE HARDENING
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.raasa_stays_pricing enable row level security;
alter table public.raasa_stays_pricing force row level security;

alter table public.raasa_addons_pricing enable row level security;
alter table public.raasa_addons_pricing force row level security;

alter table public.bookings enable row level security;
alter table public.bookings force row level security;

alter table public.reviews enable row level security;
alter table public.reviews force row level security;

alter table public.raasa_site_config enable row level security;
alter table public.raasa_site_config force row level security;

alter table public.raasa_gallery_items enable row level security;
alter table public.raasa_gallery_items force row level security;

alter table public.raasa_guests enable row level security;
alter table public.raasa_guests force row level security;

alter table public.raasa_reservations enable row level security;
alter table public.raasa_reservations force row level security;

-- Least-Privilege Table Grants:
-- 1. Unauthenticated (`anon`) users are completely barred from `bookings`, `profiles`, `raasa_guests`, and `raasa_reservations`.
revoke all on table public.bookings from public, anon;
revoke delete, truncate on table public.bookings from authenticated;
grant select, insert, update on table public.bookings to authenticated;

revoke all on table public.profiles from public, anon;
revoke delete, truncate on table public.profiles from authenticated;
grant select, update on table public.profiles to authenticated;

-- 2. Server-managed CRM & reservation tables are strictly locked to `service_role` on the backend.
revoke all on table public.raasa_guests from public, anon, authenticated;
revoke all on table public.raasa_reservations from public, anon, authenticated;

-- 3. Public read-only storefront catalogs & authenticated review mutations:
grant select on table public.raasa_stays_pricing, public.raasa_addons_pricing, public.raasa_site_config, public.raasa_gallery_items, public.reviews to anon, authenticated;
grant insert, update, delete on table public.reviews to authenticated;

-- Profiles: non-anonymous authenticated user can view and update ONLY their own profile
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile"
  on public.profiles
  for select
  to authenticated
  using (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = id
  );

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile"
  on public.profiles
  for update
  to authenticated
  using (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = id
  )
  with check (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = id
    and role = (select p.role from public.profiles p where p.id = (select auth.uid()))
    and gov_id_status = (select p.gov_id_status from public.profiles p where p.id = (select auth.uid()))
  );

-- Bookings: strictly isolated to non-anonymous authenticated row owner (zero anon access, zero cross-user read/modify)
drop policy if exists "Users read own bookings" on public.bookings;
create policy "Users read own bookings"
  on public.bookings
  for select
  to authenticated
  using (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = user_id
  );

drop policy if exists "Users create own bookings" on public.bookings;
create policy "Users create own bookings"
  on public.bookings
  for insert
  to authenticated
  with check (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = user_id
    and booking_status = 'confirmed'
  );

drop policy if exists "Users cancel own bookings" on public.bookings;
create policy "Users cancel own bookings"
  on public.bookings
  for update
  to authenticated
  using (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = user_id
    and booking_status = 'confirmed'
  )
  with check (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = user_id
    and booking_status in ('confirmed', 'cancelled')
  );

-- Pricing Catalogs: public read-only so SECURITY INVOKER triggers can verify rates; writes restricted to service_role
drop policy if exists "Public read stay pricing" on public.raasa_stays_pricing;
create policy "Public read stay pricing"
  on public.raasa_stays_pricing
  for select
  to anon, authenticated
  using (active = true);

drop policy if exists "Public read addon pricing" on public.raasa_addons_pricing;
create policy "Public read addon pricing"
  on public.raasa_addons_pricing
  for select
  to anon, authenticated
  using (active = true);

-- Reviews: anyone can read published reviews; non-anonymous signed-in guests manage only their own reviews
drop policy if exists "Public read stay reviews" on public.reviews;
create policy "Public read stay reviews"
  on public.reviews
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Users write own reviews" on public.reviews;
create policy "Users write own reviews"
  on public.reviews
  for insert
  to authenticated
  with check (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = user_id
  );

drop policy if exists "Users update own reviews" on public.reviews;
create policy "Users update own reviews"
  on public.reviews
  for update
  to authenticated
  using (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = user_id
  )
  with check (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = user_id
  );

drop policy if exists "Users delete own reviews" on public.reviews;
create policy "Users delete own reviews"
  on public.reviews
  for delete
  to authenticated
  using (
    (select auth.uid()) is not null
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
    and (select auth.uid()) = user_id
  );

-- Public Storefront CMS & Gallery: read-only for visitors; writes go through server service_role
drop policy if exists "Public read storefront CMS" on public.raasa_site_config;
create policy "Public read storefront CMS"
  on public.raasa_site_config
  for select
  to anon, authenticated
  using (id = 'main');

drop policy if exists "Public read gallery items" on public.raasa_gallery_items;
create policy "Public read gallery items"
  on public.raasa_gallery_items
  for select
  to anon, authenticated
  using (visibility = 'public');

-- Note: public.raasa_guests and public.raasa_reservations intentionally have ZERO client policies
-- and explicit REVOKEs so password hashes and guest PII are strictly isolated to server-side SUPABASE_SERVICE_ROLE_KEY.

do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'rls_auto_enable'
  ) then
    execute 'revoke execute on function public.rls_auto_enable() from public, anon, authenticated';
  end if;
end;
$$;
