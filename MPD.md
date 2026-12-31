# MPD — Modèle Physique de Données — Voyage_a

| | |
|---|---|
| **Projet** | Voyage_a |
| **Version** | 1.0 |
| **Référence** | MLD v1.0, implémentation : [`supabase/schema.sql`](supabase/schema.sql) |

SGBD : **PostgreSQL** (Supabase). Le script `supabase/schema.sql` est **idempotent** et peut être rejoué sans perte de données.

---

## 1. Types énumérés (schéma `public`)

| Type | Valeurs |
|---|---|
| `trip_status` | `brouillon`, `planifie`, `en_cours`, `passe`, `avorte`, `archive` |
| `traveler_kind` | `adult`, `child` |
| `theme_type` | `musee`, `gastronomie`, `visite`, `bateau`, `parc`, `shopping`, `famille`, `sport` |
| `chat_role` | `user`, `assistant` |

## 2. Tables

### `public.profiles`
| Colonne | Type | Contrainte |
|---|---|---|
| id | uuid | PK, FK → `auth.users(id)` `on delete cascade` |
| email | text | |
| display_name | text | |
| created_at | timestamptz | not null, default `now()` |

### `public.trips`
| Colonne | Type | Contrainte |
|---|---|---|
| id | uuid | PK, default `gen_random_uuid()` |
| user_id | uuid | not null, default `auth.uid()`, FK → profiles(id) cascade |
| destination | text | not null |
| airport_code, airline, flight_number | text | nullable |
| departure_datetime, arrival_datetime, return_departure_datetime, return_arrival_datetime | timestamptz | nullable |
| schedule_estimated | boolean | not null, default false |
| neighborhood | text | nullable |
| residence_address | text | nullable (origine prioritaire des itinéraires) |
| excursion_destination, excursion_neighborhood | text | nullable (legacy, migrées vers excursions) |
| status | trip_status | not null, default `brouillon` |
| archived_at, deleted_at | timestamptz | nullable |
| created_at, updated_at | timestamptz | not null, default `now()` |

### `public.excursions`
| Colonne | Type | Contrainte |
|---|---|---|
| id | uuid | PK |
| trip_id | uuid | not null, FK → trips(id) cascade |
| title, destination | text | not null |
| neighborhood | text | nullable |
| day_index | integer | nullable |
| start_time | time | nullable |
| notes | text | nullable |
| created_at, updated_at | timestamptz | not null, default `now()` |

### `public.travelers`
id uuid PK · trip_id uuid not null FK cascade · kind traveler_kind not null · age integer · walks boolean

### `public.day_themes`
id uuid PK · trip_id uuid not null FK cascade · day_index integer not null · theme theme_type not null · **unique (trip_id, day_index, theme)**

### `public.themes` (legacy, conservée)
id uuid PK · trip_id uuid not null FK cascade · theme theme_type not null · unique (trip_id, theme)

### `public.activities`
id uuid PK · trip_id uuid FK cascade **nullable** · place_id text · title text not null · description, image_url text · duration_min integer · lat, lng double precision · tips text · nearby_restaurants jsonb not null default `'[]'` · created_at timestamptz

### `public.planning_items`
id uuid PK · trip_id uuid not null FK cascade · activity_id uuid FK → activities(id) `on delete set null` · excursion_id uuid FK → excursions(id) `on delete set null` · day_index integer not null · theme theme_type · start_time time · duration_min integer · title text not null · transport_mode text · transport_price numeric · transport_duration_min integer · next_suggestion, notes text

### `public.suggestions`
id uuid PK · trip_id uuid not null FK cascade · planning_item_id uuid FK → planning_items(id) `on delete set null` · excursion_id uuid FK → excursions(id) `on delete set null` · place_id text · dedupe_key text not null · theme theme_type not null · title text not null · description, reason text not null default `''` · address text · lat, lng double precision · duration_min integer · price_estimate, price_level, opening_hours text · rating numeric · rating_count integer · image_url text · source_name text not null · source_url, external_url text · ai_documented boolean not null default false · status text not null default `proposee` check in (`proposee`,`enregistree`,`ignoree`,`ajoutee`) · created_at, updated_at timestamptz · **unique (trip_id, dedupe_key)**

### `public.chat_messages`
id uuid PK · trip_id uuid not null FK cascade · role chat_role not null · content text not null · planning_change jsonb nullable · actions jsonb not null default `'[]'` · created_at timestamptz

## 3. Index

- `suggestions_trip_status_idx` sur `suggestions (trip_id, status, created_at desc)`
- `excursions_trip_idx` sur `excursions (trip_id, created_at)`
- `suggestions_excursion_idx` sur `suggestions (excursion_id)`
- `planning_items_excursion_idx` sur `planning_items (excursion_id)`

## 4. Sécurité (Row Level Security)

RLS activée sur toutes les tables `public`. Chaque table a une policy « via trip » : lecture/écriture autorisée si `trips.user_id = auth.uid()` (directement pour `profiles` : `auth.uid() = id`). `activities` accepte en outre `trip_id is null` (activités génériques). Aucune policy pour `anon` / `public`.

## 5. Fonctions stockées (exécutables par `authenticated` uniquement)

- `public.handle_new_user()` — trigger `on_auth_user_created` : crée le profil à l'inscription (security definer).
- `public.apply_planning_operations(p_trip_id uuid, p_operations jsonb) returns integer` — applique des opérations ciblées (`add` / `update` / `delete`) sur `planning_items` après vérification du propriétaire ; lève `trip_not_found`, `planning_item_not_found`, `unsupported_operation`.
- `public.add_suggestion_to_planning(p_suggestion_id uuid, p_day_index integer, p_start_time time) returns uuid` — transaction : crée l'activité, l'élément de planning (avec `excursion_id`) et met la suggestion `ajoutee` ; valide le jour contre les dates du voyage (`trip_dates_required`, `invalid_trip_day`).

## 6. Stockage

Bucket `storage.buckets` : `activity-images` (public) pour les images des activités.

## 7. Migration des bases existantes

Le script idempotent ajoute les colonnes `trips.residence_address`, `trips.excursion_destination`, `trips.excursion_neighborhood`, `planning_items.theme`, `chat_messages.actions`, `suggestions.excursion_id`, `planning_items.excursion_id`, crée la table `excursions` et migre les anciennes valeurs vers une excursion « Zone principale » (une seule fois par voyage).
