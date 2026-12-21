-- Voyage_a — schéma Supabase (PostgreSQL)
-- Conforme au modèle de données de SFD.md v1.0

do $$ begin
  create type public.trip_status as enum ('brouillon', 'planifie', 'en_cours', 'passe', 'avorte', 'archive');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.traveler_kind as enum ('adult', 'child');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.theme_type as enum ('musee', 'gastronomie', 'visite', 'bateau', 'parc', 'shopping', 'famille', 'sport');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.chat_role as enum ('user', 'assistant');
exception when duplicate_object then null;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  destination text not null,
  airport_code text,
  airline text,
  flight_number text,
  departure_datetime timestamptz,
  arrival_datetime timestamptz,
  return_departure_datetime timestamptz,
  return_arrival_datetime timestamptz,
  schedule_estimated boolean not null default false,
  neighborhood text,
  residence_address text,
  excursion_destination text,
  excursion_neighborhood text,
  status trip_status not null default 'brouillon',
  archived_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.excursions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  title text not null,
  destination text not null,
  neighborhood text,
  day_index integer,
  start_time time,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.travelers (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  kind traveler_kind not null,
  age integer,
  walks boolean
);

create table if not exists public.themes (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  theme theme_type not null,
  unique (trip_id, theme)
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid references public.trips (id) on delete cascade,
  place_id text,
  title text not null,
  description text,
  image_url text,
  duration_min integer,
  lat double precision,
  lng double precision,
  tips text,
  nearby_restaurants jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- Thèmes choisis par jour (la table "themes" par séjour est remplacée par day_themes)
create table if not exists public.day_themes (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  day_index integer not null,
  theme theme_type not null,
  unique (trip_id, day_index, theme)
);

create table if not exists public.planning_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  activity_id uuid references public.activities (id) on delete set null,
  day_index integer not null,
  theme theme_type,
  start_time time,
  duration_min integer,
  title text not null,
  transport_mode text,
  transport_price numeric,
  transport_duration_min integer,
  next_suggestion text,
  notes text
);

create table if not exists public.suggestions (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  planning_item_id uuid references public.planning_items (id) on delete set null,
  place_id text,
  dedupe_key text not null,
  theme theme_type not null,
  title text not null,
  description text not null default '',
  reason text not null default '',
  address text,
  lat double precision,
  lng double precision,
  duration_min integer,
  price_estimate text,
  price_level text,
  opening_hours text,
  rating numeric,
  rating_count integer,
  image_url text,
  source_name text not null,
  source_url text,
  external_url text,
  ai_documented boolean not null default false,
  status text not null default 'proposee' check (status in ('proposee', 'enregistree', 'ignoree', 'ajoutee')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trip_id, dedupe_key)
);

create index if not exists suggestions_trip_status_idx on public.suggestions (trip_id, status, created_at desc);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  role chat_role not null,
  content text not null,
  planning_change jsonb,
  actions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.chat_messages add column if not exists actions jsonb not null default '[]'::jsonb;
alter table public.suggestions add column if not exists excursion_id uuid references public.excursions (id) on delete set null;
alter table public.planning_items add column if not exists excursion_id uuid references public.excursions (id) on delete set null;
create index if not exists excursions_trip_idx on public.excursions (trip_id, created_at);
create index if not exists suggestions_excursion_idx on public.suggestions (excursion_id);
create index if not exists planning_items_excursion_idx on public.planning_items (excursion_id);

insert into public.excursions (trip_id, title, destination, neighborhood)
select
  t.id,
  'Zone principale',
  coalesce(t.excursion_destination, t.destination),
  t.excursion_neighborhood
from public.trips t
where (t.excursion_destination is not null or t.excursion_neighborhood is not null)
  and not exists (
    select 1 from public.excursions e where e.trip_id = t.id
  );

-- Valeur par défaut user_id = utilisateur connecté (bases existantes)
alter table public.trips alter column user_id set default auth.uid();
alter table public.trips add column if not exists excursion_destination text;
alter table public.trips add column if not exists excursion_neighborhood text;
alter table public.trips add column if not exists residence_address text;

-- Ajout de la colonne theme sur planning_items (bases existantes)
alter table public.planning_items add column if not exists theme theme_type;

-- Création automatique du profil à l'inscription (auth.users -> profiles)
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'display_name');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- rattrapage pour les comptes existants
insert into public.profiles (id, email)
select id, email from auth.users
on conflict (id) do nothing;

-- Row Level Security : chaque utilisateur ne voit que ses données
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.excursions enable row level security;
alter table public.travelers enable row level security;
alter table public.themes enable row level security;
alter table public.day_themes enable row level security;
alter table public.activities enable row level security;
alter table public.planning_items enable row level security;
alter table public.suggestions enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists "profiles: self" on public.profiles;
create policy "profiles: self" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "trips: owner" on public.trips;
create policy "trips: owner" on public.trips
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "excursions: via trip" on public.excursions;
create policy "excursions: via trip" on public.excursions
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

drop policy if exists "travelers: via trip" on public.travelers;
create policy "travelers: via trip" on public.travelers
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

drop policy if exists "themes: via trip" on public.themes;
create policy "themes: via trip" on public.themes
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

drop policy if exists "day_themes: via trip" on public.day_themes;
create policy "day_themes: via trip" on public.day_themes
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

drop policy if exists "activities: via trip" on public.activities;
create policy "activities: via trip" on public.activities
  for all using (trip_id is null or exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (trip_id is null or exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

drop policy if exists "planning_items: via trip" on public.planning_items;
create policy "planning_items: via trip" on public.planning_items
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

drop policy if exists "suggestions: via trip" on public.suggestions;
create policy "suggestions: via trip" on public.suggestions
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

drop policy if exists "chat_messages: via trip" on public.chat_messages;
create policy "chat_messages: via trip" on public.chat_messages
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

create or replace function public.apply_planning_operations(p_trip_id uuid, p_operations jsonb)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  operation jsonb;
  affected integer;
  changes integer := 0;
begin
  if not exists (select 1 from public.trips where id = p_trip_id and user_id = auth.uid()) then
    raise exception 'trip_not_found';
  end if;

  for operation in select value from jsonb_array_elements(p_operations)
  loop
    case operation ->> 'operation'
      when 'delete' then
        update public.suggestions
        set status = 'proposee', planning_item_id = null, updated_at = now()
        where planning_item_id = (operation ->> 'item_id')::uuid;
        delete from public.planning_items
        where id = (operation ->> 'item_id')::uuid and trip_id = p_trip_id;
        get diagnostics affected = row_count;
      when 'update' then
        update public.planning_items set
          day_index = coalesce((operation ->> 'day_index')::integer, day_index),
          start_time = coalesce((operation ->> 'start_time')::time, start_time),
          duration_min = coalesce((operation ->> 'duration_min')::integer, duration_min),
          title = coalesce(operation ->> 'title', title),
          theme = coalesce((operation ->> 'theme')::theme_type, theme),
          notes = coalesce(operation ->> 'notes', notes)
        where id = (operation ->> 'item_id')::uuid and trip_id = p_trip_id;
        get diagnostics affected = row_count;
      when 'add' then
        insert into public.planning_items (
          trip_id, day_index, start_time, duration_min, title, theme, notes
        ) values (
          p_trip_id,
          (operation ->> 'day_index')::integer,
          (operation ->> 'start_time')::time,
          coalesce((operation ->> 'duration_min')::integer, 60),
          operation ->> 'title',
          (operation ->> 'theme')::theme_type,
          operation ->> 'notes'
        );
        get diagnostics affected = row_count;
      else
        raise exception 'unsupported_operation';
    end case;

    if affected <> 1 then
      raise exception 'planning_item_not_found';
    end if;
    changes := changes + 1;
  end loop;
  return changes;
end;
$$;

create or replace function public.add_suggestion_to_planning(
  p_suggestion_id uuid,
  p_day_index integer,
  p_start_time time
)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  suggestion public.suggestions%rowtype;
  v_trip public.trips%rowtype;
  v_activity_id uuid;
  v_planning_item_id uuid;
  v_day_count integer;
begin
  select * into suggestion
  from public.suggestions
  where suggestions.id = p_suggestion_id
    and exists (select 1 from public.trips t where t.id = suggestions.trip_id and t.user_id = auth.uid());

  if not found then
    raise exception 'suggestion_not_found';
  end if;
  if suggestion.status = 'ajoutee' and suggestion.planning_item_id is not null then
    raise exception 'suggestion_already_added';
  end if;
  if p_day_index is null or p_start_time is null then
    raise exception 'invalid_planning_slot';
  end if;

  select * into v_trip
  from public.trips
  where id = suggestion.trip_id and user_id = auth.uid();
  if not found then
    raise exception 'trip_not_found';
  end if;
  if v_trip.departure_datetime is null or v_trip.return_departure_datetime is null then
    raise exception 'trip_dates_required';
  end if;
  v_day_count := (v_trip.return_departure_datetime::date - v_trip.departure_datetime::date) + 1;
  if p_day_index < 0 or p_day_index >= v_day_count then
    raise exception 'invalid_trip_day';
  end if;

  insert into public.activities (
    trip_id, place_id, title, description, duration_min, lat, lng, tips, image_url
  ) values (
    suggestion.trip_id,
    suggestion.place_id,
    suggestion.title,
    suggestion.description,
    suggestion.duration_min,
    suggestion.lat,
    suggestion.lng,
    suggestion.reason,
    suggestion.image_url
  ) returning id into v_activity_id;

  insert into public.planning_items (
    trip_id, activity_id, excursion_id, day_index, theme, start_time, duration_min, title, notes
  ) values (
    suggestion.trip_id,
    v_activity_id,
    suggestion.excursion_id,
    p_day_index,
    suggestion.theme,
    p_start_time,
    coalesce(suggestion.duration_min, 60),
    suggestion.title,
    concat_ws(' · ', suggestion.reason, 'Source : ' || suggestion.source_name)
  ) returning id into v_planning_item_id;

  update public.suggestions
  set status = 'ajoutee', planning_item_id = v_planning_item_id, updated_at = now()
  where id = suggestion.id;

  return v_planning_item_id;
end;
$$;

revoke all on function public.apply_planning_operations(uuid, jsonb) from public, anon;
revoke all on function public.add_suggestion_to_planning(uuid, integer, time) from public, anon;
grant execute on function public.apply_planning_operations(uuid, jsonb) to authenticated;
grant execute on function public.add_suggestion_to_planning(uuid, integer, time) to authenticated;

-- Bucket de stockage des images d'activités
insert into storage.buckets (id, name, public)
values ('activity-images', 'activity-images', true)
on conflict (id) do nothing;
