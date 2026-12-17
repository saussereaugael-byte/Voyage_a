-- Voyage_a — schéma Supabase (PostgreSQL)
-- Conforme au modèle de données de SFD.md v1.0

create type trip_status as enum ('brouillon', 'planifie', 'en_cours', 'passe', 'avorte', 'archive');
create type traveler_kind as enum ('adult', 'child');
create type theme_type as enum ('musee', 'gastronomie', 'visite', 'bateau', 'parc', 'shopping', 'famille', 'sport');
create type chat_role as enum ('user', 'assistant');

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
  status trip_status not null default 'brouillon',
  archived_at timestamptz,
  deleted_at timestamptz,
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

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips (id) on delete cascade,
  role chat_role not null,
  content text not null,
  planning_change jsonb,
  created_at timestamptz not null default now()
);

-- Valeur par défaut user_id = utilisateur connecté (bases existantes)
alter table public.trips alter column user_id set default auth.uid();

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
alter table public.travelers enable row level security;
alter table public.themes enable row level security;
alter table public.day_themes enable row level security;
alter table public.activities enable row level security;
alter table public.planning_items enable row level security;
alter table public.chat_messages enable row level security;

create policy "profiles: self" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "trips: owner" on public.trips
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "travelers: via trip" on public.travelers
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

create policy "themes: via trip" on public.themes
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

create policy "day_themes: via trip" on public.day_themes
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

create policy "activities: via trip" on public.activities
  for all using (trip_id is null or exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (trip_id is null or exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

create policy "planning_items: via trip" on public.planning_items
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

create policy "chat_messages: via trip" on public.chat_messages
  for all using (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()))
  with check (exists (select 1 from public.trips t where t.id = trip_id and t.user_id = auth.uid()));

-- Bucket de stockage des images d'activités
insert into storage.buckets (id, name, public)
values ('activity-images', 'activity-images', true)
on conflict (id) do nothing;
