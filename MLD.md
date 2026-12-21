# MLD — Modèle Logique de Données — Voyage_a

| | |
|---|---|
| **Projet** | Voyage_a |
| **Version** | 1.0 |
| **Référence** | MCD v1.0, SFD v1.2 §4 |

Modèle logique relationnel. **PK** = clé primaire, **FK** = clé étrangère, les soulignés sont les clés primaires.

---

## 1. Relations

### PROFILES
- <u>id</u> (PK, référence `auth.users.id`, suppression en cascade)
- email, display_name, created_at

### TRIPS
- <u>id</u> (PK)
- user_id (FK → PROFILES.id, défaut `auth.uid()`, cascade)
- destination, airport_code, airline, flight_number
- departure_datetime, arrival_datetime, return_departure_datetime, return_arrival_datetime, schedule_estimated
- neighborhood, residence_address
- excursion_destination, excursion_neighborhood (legacy — migrées vers une EXCURSIONS « Zone principale »)
- status (enum `trip_status`), archived_at, deleted_at, created_at, updated_at

### EXCURSIONS
- <u>id</u> (PK)
- trip_id (FK → TRIPS.id, cascade)
- title, destination, neighborhood, day_index, start_time, notes, created_at, updated_at

### TRAVELERS
- <u>id</u> (PK)
- trip_id (FK → TRIPS.id, cascade)
- kind (enum `traveler_kind`), age, walks

### DAY_THEMES
- <u>id</u> (PK)
- trip_id (FK → TRIPS.id, cascade)
- day_index, theme (enum `theme_type`)
- unique (trip_id, day_index, theme)

### ACTIVITIES
- <u>id</u> (PK)
- trip_id (FK → TRIPS.id, cascade, **nullable** : activité générique)
- place_id, title, description, image_url, duration_min, lat, lng, tips, nearby_restaurants (jsonb)
- created_at

### PLANNING_ITEMS
- <u>id</u> (PK)
- trip_id (FK → TRIPS.id, cascade)
- activity_id (FK → ACTIVITIES.id, `on delete set null`)
- excursion_id (FK → EXCURSIONS.id, `on delete set null`)
- day_index, theme (enum `theme_type`), start_time, duration_min, title
- transport_mode, transport_price, transport_duration_min, next_suggestion, notes

### SUGGESTIONS
- <u>id</u> (PK)
- trip_id (FK → TRIPS.id, cascade)
- planning_item_id (FK → PLANNING_ITEMS.id, `on delete set null`)
- excursion_id (FK → EXCURSIONS.id, `on delete set null`)
- place_id, dedupe_key, theme (enum `theme_type`), title, description, reason
- address, lat, lng, duration_min, price_estimate, price_level, opening_hours
- rating, rating_count, image_url, source_name, source_url, external_url
- ai_documented, status (`proposee` | `enregistree` | `ignoree` | `ajoutee`)
- created_at, updated_at
- unique (trip_id, dedupe_key)

### CHAT_MESSAGES
- <u>id</u> (PK)
- trip_id (FK → TRIPS.id, cascade)
- role (enum `chat_role`), content, planning_change (jsonb, nullable), actions (jsonb), created_at

---

## 2. Liens et cardinalités (rappel du MCD)

- TRIPS.user_id → PROFILES : n..1 (un voyage a un propriétaire).
- EXCURSIONS, TRAVELERS, DAY_THEMES, ACTIVITIES, PLANNING_ITEMS, SUGGESTIONS, CHAT_MESSAGES → TRIPS : n..1 (cascade).
- PLANNING_ITEMS.activity_id → ACTIVITIES : n..0..1 (`set null`).
- PLANNING_ITEMS.excursion_id → EXCURSIONS : n..0..1 (`set null`).
- SUGGESTIONS.excursion_id → EXCURSIONS : n..0..1 (`set null`).
- SUGGESTIONS.planning_item_id → PLANNING_ITEMS : 0..1..1 (`set null`) — une suggestion ajoutée est liée à l'élément de planning créé.

## 3. Contraintes logiques

- `SUGGESTIONS.status = 'ajoutee'` implique `planning_item_id` non null (posposé par la fonction transactionnelle `add_suggestion_to_planning`).
- `DAY_THEMES` : thèmes par jour, pas par séjour (la table historique `THEMES` par séjour est conservée mais non alimentée).
- `TRIPS.excursion_destination` / `excursion_neighborhood` : colonnes legacy, migrées vers EXCURSIONS puis conservées pour compatibilité.
