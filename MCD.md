# MCD — Modèle Conceptuel de Données — Voyage_a

| | |
|---|---|
| **Projet** | Voyage_a |
| **Version** | 1.0 |
| **Référence** | SFD v1.2 §4, `supabase/schema.sql` |

Modélisation conceptuelle (style Merise). Le MLD et le MPD en sont les dérivations.

---

## 1. Entités et propriétés

### PROFIL
- id (identifiant du compte, fourni par l'authentification Supabase)
- email
- display_name
- created_at

### VOYAGE
- id
- destination, airport_code, airline, flight_number
- departure_datetime, arrival_datetime, return_departure_datetime, return_arrival_datetime, schedule_estimated
- neighborhood (quartier de séjour), residence_address (adresse exacte du logement)
- status (brouillon, planifié, en cours, passé, avorté, archivé), archived_at, deleted_at
- created_at, updated_at

### EXCURSION
- id
- title, destination, neighborhood (quartier d'arrivée de l'excursion)
- day_index, start_time (optionnels)
- notes, created_at, updated_at

### VOYAGEUR
- id
- kind (adult / child), age, walks (« marche » / « ne marche pas », null si adulte)

### THEME_JOUR
- day_index (jour du voyage, 0-based)
- theme (musée, gastronomie, visite, bateau, parc, shopping, famille, sport)

### ACTIVITE
- id, place_id (identifiant externe Google Places / OSM)
- title, description, image_url, duration_min, lat, lng, tips
- nearby_restaurants (jsonb)

### ELEMENT_PLANNING
- id, day_index, start_time, duration_min, title, theme
- transport_mode, transport_price, transport_duration_min, next_suggestion, notes

### SUGGESTION
- id, place_id, dedupe_key, theme
- title, description, reason, address, lat, lng, duration_min
- price_estimate, price_level, opening_hours, rating, rating_count, image_url
- source_name, source_url, external_url, ai_documented
- status (proposée, enregistrée, ignorée, ajoutée)

### MESSAGE_CHAT
- id, role (user / assistant), content
- planning_change (jsonb, nullable), actions (jsonb)

---

## 2. Associations et cardinalités

| Association | Cardinalités | Signification |
|---|---|---|
| PROFIL — possède — VOYAGE | 1..1 côté PROFIL, 0..n côté VOYAGE | un utilisateur possède plusieurs voyages |
| VOYAGE — comporte — EXCURSION | 1 côté VOYAGE, 0..n côté EXCURSION | plusieurs excursions par voyage ; l'excursion « Zone principale » est créée par migration des anciennes colonnes du voyage |
| VOYAGE — concerne — VOYAGEUR | 1 côté VOYAGE, 0..n côté VOYAGEUR | voyageurs du voyage (adultes, enfants avec âge et capacité de marche) |
| VOYAGE — a pour thèmes — THEME_JOUR | 1 côté VOYAGE, 0..n côté THEME_JOUR | thèmes choisis **par jour** (day_index + theme, unique) |
| VOYAGE — planifié par — ELEMENT_PLANNING | 1 côté VOYAGE, 0..n côté ELEMENT_PLANNING | activités du planning jour par jour |
| EXCURSION — rattachée à — ELEMENT_PLANNING | 0..1 côté EXCURSION, 0..n côté ELEMENT_PLANNING | chaque élément de planning appartient à une excursion (ou aucune) |
| ACTIVITE — réalisée par — ELEMENT_PLANNING | 0..1 côté ACTIVITE, 0..n côté ELEMENT_PLANNING | un élément de planning référence une activité (peut être null, `on delete set null`) |
| VOYAGE — documenté par — ACTIVITE | 0..1 côté VOYAGE, 0..n côté ACTIVITE | activité interne au voyage (trip_id nullable : activité générique) |
| VOYAGE — explore — SUGGESTION | 1 côté VOYAGE, 0..n côté SUGGESTION | portail de suggestions du voyage (dédupliqué par `dedupe_key`) |
| EXCURSION — cible — SUGGESTION | 0..1 côté EXCURSION, 0..n côté SUGGESTION | excursion active lors de la recherche |
| SUGGESTION — ajoutée comme — ELEMENT_PLANNING | 0..1 côté SUGGESTION, 0..1 côté ELEMENT_PLANNING | une suggestion ajoutée crée un élément de planning (lien `planning_item_id`) |
| VOYAGE — discuté via — MESSAGE_CHAT | 1 côté VOYAGE, 0..n côté MESSAGE_CHAT | historique de conversation du chatbot, par voyage |

---

## 3. Règles de gestion couvertes par le modèle

- Un voyage appartient à un seul profil (RLS : propriétaire uniquement).
- Les suppressions en cascade : profil → voyages → excursions / voyageurs / thèmes / activités / plannings / suggestions / messages.
- `ELEMENT_PLANNING.excursion_id` et `SUGGESTION.excursion_id` : `on delete set null` (la suppression d'une excursion ne supprime pas l'historique).
- `ELEMENT_PLANNING.activity_id` : `on delete set null`.
- Unicité : `(trip_id, dedupe_key)` sur SUGGESTION ; `(trip_id, day_index, theme)` sur THEME_JOUR.
