# Spécifications Fonctionnelles détaillées (SFd) — Voyage_a

| | |
|---|---|
| **Projet** | Voyage_a |
| **Version** | 1.2 |
| **Référence** | CDC v1.4, MAQUETTES v2 |

Conventions : **UC-xx** = cas d'utilisation, **RN-xx** = règle métier, **EC-xx** = écran (cf. `MAQUETTES.md`).

---

## 1. Acteurs

- **Voyageur** (utilisateur authentifié) : seul acteur métier.
- **Systèmes externes** : API vol, API météo, API lieux/transports, LLM (chatbot), Supabase (auth/BDD/stockage).

---

## 2. Cas d'utilisation

### UC-01 — Créer un voyage (EC-02)
**Nominal** : le voyageur saisit compagnie + n° de vol (ou origine/destination + date), la destination, les dates aller/retour, le nombre de voyageurs, les enfants (nombre, âge de chacun, « marche »/« ne marche pas »), et le quartier de séjour. L'app récupère les horaires de vol et crée le voyage à l'état `brouillon`.
**Alternatifs** :
- Vol introuvable → saisie manuelle des horaires (RN-01).
- Aucun enfant → champ « marche » masqué.
**Postcondition** : voyage créé, redirection vers UC-03.

### UC-02 — Organiser l'arrivée et le départ (EC-03)
Préconise, à partir de l'horaire d'atterrissage/décollage et du quartier de séjour, le mode de transport local, l'horaire conseillé, la durée et le coût estimés, avec adaptations enfants (RN-02, RN-03, RN-04). Les trajets aéroport ↔ logement peuvent être recalculés à la demande via **Google Routes** (`computeRoutes`, mode TRANSIT) : durée, distance, lignes de transport, et tarif transit estimé (`google_estimated`) ou restant à relever chez l'opérateur (`operator_required`) (RN-16, RN-17).

### UC-03 — Consulter la météo de la destination (EC-04)
Affiche la météo du jour et les prévisions sur la durée du voyage. Le planning est généré en tenant compte des prévisions (RN-05).

### UC-04 — Choisir ses thèmes et générer le planning (EC-05, EC-06)
Sélection d'au moins un thème **par jour** (RN-06) → génération d'un planning jour par jour (UC-05). La génération est **additive** : elle insère uniquement les activités absentes (identifiées par jour, horaire et titre) et ne supprime ni les activités manuelles ni celles ajoutées depuis une suggestion (RN-18).

### UC-05 — Consulter le planning et une fiche activité (EC-06, EC-07)
Le planning liste les activités par jour (horaire, durée, accès + prix transport, resto à proximité). Chaque activité ouvre une fiche complète : image, texte, préconisations, durée, « ensuite », restaurants à proximité, itinéraire et prix des transports en commun (RN-07).

### UC-06 — Interagir avec le chatbot et adapter le planning (EC-08)
L'utilisateur formule une question, une recherche de lieu ou un retour en langage naturel. Le chatbot s'appuie sur le contexte du voyage, Google Places (serveur), OpenStreetMap en secours mobile et le LLM. Sa réponse contient des actions : consulter une suggestion, ouvrir le portail, choisir un créneau, **répondre par un choix rapide (`quick_reply`)** ou valider des opérations ciblées sur le planning. Toute modification reste une proposition jusqu'au clic explicite de l'utilisateur. Historique de conversation conservé par voyage (RN-08, RN-09, RN-12 à RN-15).

### UC-07 — Gérer l'historique des voyages (EC-01)
Consulter les voyages **à venir**, **passés**, **archivés** ; ajouter un voyage (UC-01) ; **supprimer** un voyage avorté ; **archiver**/désarchiver un voyage ancien (RN-10, RN-11).

### UC-08 — Consulter le portail de suggestions (EC-09)
Le voyageur recherche par thème des lieux nommés dans un rayon de 5 km autour de son quartier, de sa destination **ou de l'excursion sélectionnée**. La recherche est faite côté serveur via Google Places (texte, puis Nearby en repli) ; en cas d'échec, le mobile bascule sur OpenStreetMap (Photon, puis Nominatim). Les résultats sont dédupliqués. Il filtre les fiches par statut, consulte leurs sources et informations pratiques, les enregistre ou les masque, puis choisit un jour et une heure pour les ajouter au planning (RN-12 à RN-15).

### UC-09 — Gérer les excursions du voyage (EC-09, EC-10)
Le voyageur crée plusieurs excursions (titre, ville, quartier, jour et horaire optionnels) sans modifier le quartier de séjour, et choisit **l'excursion active** utilisée pour la prochaine recherche ; chaque suggestion et chaque élément de planning est relié à son excursion (RN-19, RN-20).

### UC-10 — Calculer et comparer les itinéraires (EC-03, EC-10)
Pour chaque excursion, l'application calcule à la demande les itinéraires **point de résidence → destination de l'excursion** en modes `WALK`, `TRANSIT` et `DRIVE` (jusqu'à 3 appels Google Routes par excursion) ; un calcul groupé traite les excursions une par une. L'origine est l'adresse exacte du logement si renseignée, sinon le quartier de séjour, sinon la ville du voyage. Chaque carte affiche distance, mode conseillé, temps de trajet et le motif de la recommandation (RN-16, RN-17, RN-21).

---

## 3. Règles métier

| ID | Règle |
|---|---|
| RN-01 | Si le vol n'est pas trouvé via l'API, les horaires aller/retour sont saisis manuellement et marqués « estimé ». |
| RN-02 | Arrivée : mode de transport proposé = le plus rapide/économique depuis l'aéroport vers le quartier (navette/métro/train/bus/taxi/VTC), avec durée et coût estimés. |
| RN-03 | Départ : heure de départ du logement = heure de décollage − marge d'enregistrement (3 h pour un vol international, 2 h domestique) − temps de trajet estimé vers l'aéroport. |
| RN-04 | Si au moins un enfant « ne marche pas » (poussette) : privilégier les modes compatibles poussette, prévoir siège auto en taxi/VTC, allonger les temps de trajet (+15 min). |
| RN-05 | Jour de pluie (précipitations ≥ 50 %) : activités extérieures remplacées par des activités couvertes (musées, aquariums, centres commerciaux) quand c'est possible. |
| RN-06 | Thèmes : au moins 1 requis ; le planning pondère les activités selon les thèmes choisis. |
| RN-07 | Fiche activité obligatoire : image, description, durée, préconisations, « ensuite », restaurants à proximité, itinéraire + prix des transports en commun. |
| RN-08 | Chatbot : chaque message est interprété dans le contexte du voyage ; les modifications sont journalisées comme propositions puis appliquées seulement après validation explicite. |
| RN-09 | Le chatbot ne modifie jamais les vols, dates ou voyageurs ; il ne fait que proposer des suggestions ou réorganiser des activités. |
| RN-10 | États d'un voyage : `brouillon` → `planifié` → `en cours` → `passé` ; états terminaux : `avorté` (supprimable), `archivé` (désarchivable). |
| RN-11 | Suppression d'un voyage avorté = définitive (soft-delete 30 jours puis purge). Archivage = masquage de la vue principale, données conservées. |
| RN-12 | Les lieux nommés sont recherchés avec Google Places et OpenStreetMap dans un rayon de 5 km ; les doublons proches sont fusionnés et la source est conservée. |
| RN-13 | Une suggestion documente son lien avec le voyage et sa source. Les idées Mistral AI sont marquées « informations à vérifier » et ne doivent pas inventer de lieu, horaire, tarif ou lien. |
| RN-14 | Une modification du planning est une opération ciblée validée (identifiant appartenant au voyage, jour, heure, durée et thème). Tout remplacement complet ou opération invalide est refusé. |
| RN-15 | L'ajout d'une suggestion au planning exige un jour et une heure valides et s'effectue dans une fonction transactionnelle qui crée l'activité, l'élément de planning et le lien de statut. |
| RN-16 | Les itinéraires (aéroport, excursions) sont calculés via l'Edge Function `routes` (Google Routes `computeRoutes`). Si Google fournit `travelAdvisory.transitFare`, le tarif est retourné avec `fareStatus: google_estimated` et affiché « estimation à confirmer » ; sinon `fare` est nul et `fareStatus: operator_required`. |
| RN-17 | Origine des itinéraires : adresse exacte du logement (`trips.residence_address`) si renseignée, sinon quartier de séjour, sinon ville de destination. Le quartier de l'excursion précise l'arrivée sans devenir le point de départ. |
| RN-18 | La génération du planning depuis l'écran Thèmes est additive (clé jour + horaire + titre) : aucune suppression d'activités manuelles ou issues de suggestions. |
| RN-19 | Un voyage comporte 0..n excursions ; l'excursion active pilote la prochaine recherche du portail. Les anciennes colonnes `trips.excursion_destination` / `excursion_neighborhood` sont migrées vers une excursion « Zone principale ». |
| RN-20 | `suggestions.excursion_id` et `planning_items.excursion_id` relient chaque recherche et chaque activité à son excursion (suppression en cascade sur l'excursion : `on delete set null`). |
| RN-21 | Comparaison multi-modes d'une excursion : `WALK`, `TRANSIT`, `DRIVE` (≤ 3 appels Routes par excursion) ; la marche est privilégiée sur courte distance, les transports locaux à Venise si l'écart de durée reste limité, les modes indisponibles sont signalés et la marche affiche l'avertissement bêta de Google. |
| RN-22 | Les prix de transport sont affichés dans la devise de la destination (profil de destination, code ISO) ; sans source fiable, afficher « tarif à vérifier » / « durée à vérifier » sans réutiliser d'anciens montants comme tarifs confirmés. Les modes d'accès distinguent `walking`, `public` et `boat` (Vaporetto à Venise). |

---

## 4. Modèle de données (Supabase / PostgreSQL)

| Table | Champs principaux |
|---|---|
| `profiles` | id (auth.uid), email, display_name, created_at |
| `trips` | id, user_id, destination, airport_code, airline, flight_number, departure_datetime, arrival_datetime, return_departure_datetime, return_arrival_datetime, schedule_estimated (bool), neighborhood, **residence_address**, excursion_destination / excursion_neighborhood (legacy, migrées vers une excursion « Zone principale »), status (enum RN-10), archived_at, deleted_at, created_at, updated_at |
| `excursions` | id, trip_id, title, destination, neighborhood, day_index, start_time, notes, created_at, updated_at |
| `travelers` | id, trip_id, kind (`adult`/`child`), age, walks (bool, null si adulte) |
| `day_themes` | id, trip_id, day_index, theme (enum : musee, gastronomie, visite, bateau, parc, shopping, famille, sport) — thèmes choisis **par jour** (remplace la sélection par séjour) |
| `planning_items` | id, trip_id, activity_id (ref, `on delete set null`), **excursion_id** (ref, `on delete set null`), day_index, **theme**, start_time, duration_min, title, transport_mode, transport_price, transport_duration_min, next_suggestion, notes |
| `activities` | id, trip_id (nullable), place_id (externe), title, description, image_url, duration_min, lat, lng, tips, nearby_restaurants (jsonb), created_at |
| `suggestions` | id, trip_id, planning_item_id, **excursion_id** (`on delete set null`), place_id, dedupe_key, theme, title, description, reason, address, lat, lng, duration_min, price_estimate, price_level, opening_hours, rating, rating_count, image_url, source_name, source_url, external_url, ai_documented, status (`proposee`/`enregistree`/`ignoree`/`ajoutee`), created_at, updated_at |
| `chat_messages` | id, trip_id, role (`user`/`assistant`), content, planning_change (jsonb, nullable), actions (jsonb), created_at |

Stockage images : bucket Supabase `activity-images`.

Fonctions transactionnelles : `apply_planning_operations(trip_id, operations jsonb)` (opérations ciblées add/update/delete validées) et `add_suggestion_to_planning(suggestion_id, day_index, start_time)` (crée activité + élément de planning + lien de statut). Voir MPD pour le détail physique.

---

## 5. Enchaînement des écrans

```
EC-01 Accueil ──▶ EC-02 Nouveau voyage ──▶ EC-03 Arrivée & départ (Google Routes)
     │                                                    │
     │◀─────────────── UC-07 (archiver/supprimer) ◀───────┘
     ▼
EC-04 Météo ──▶ EC-05 Thèmes (par jour) ──▶ EC-06 Planning ──▶ EC-07 Fiche activité
                                                        │              │
                                                        ▼              ▼
                                        EC-08 Chatbot ◀──▶ EC-09 Suggestions (sélecteur d'excursion)
                                              │              │              │
                                              │              └────▶ EC-06 ◀┘
                                              ▼              ▼
                                        EC-10 Excursions & itinéraires (comparaison WALK / TRANSIT / DRIVE)
```

---

## 6. Gestion des erreurs et cas limites

| Cas | Comportement |
|---|---|
| API météo indisponible | Affiche la dernière météo en cache ; planning généré sans contrainte météo, badge « météo indisponible » |
| API vol indisponible | Saisie manuelle des horaires (RN-01) |
| Aucun transport local trouvé pour le quartier | Propose taxi/VTC par défaut + note « données de transport incomplètes » |
| Chatbot indisponible | Mode dégradé : recherche de lieux et suggestions rapides restent accessibles, message d'erreur explicite |
| Google Places indisponible ou non configuré | OpenStreetMap (Photon, puis Nominatim) prend le relais **depuis le mobile** ; si les deux sources échouent, aucun lieu non vérifié n'est inventé |
| Google Routes indisponible ou clé absente | Bouton de calcul désactivé ou message explicite ; les préconisations manuelles (RN-02/RN-03) restent affichées ; les itinéraires à pied affichent l'avertissement bêta de Google |
| Tarif transit non fourni par Google | `fareStatus: operator_required` : affichage « tarif à confirmer auprès de l'opérateur », jamais d'ancien montant réutilisé comme tarif confirmé |
| Excursion sans point de résidence renseigné | Repli origine = quartier de séjour puis ville du voyage ; si aucun point de départ n'est calculable, message explicite invitant à renseigner résidence ou destination |
| Mistral indisponible pendant une recherche | Les fiches Google Places / OpenStreetMap sont conservées sans enrichissement rédactionnel IA |
| Proposition de planning expirée ou invalide | Aucun changement n'est appliqué ; le planning est rechargé et une nouvelle proposition est demandée |
| Voyage sans thème | Redirection forcée vers EC-05 avant toute génération de planning |
| Suppression d'un voyage en cours | Interdite ; seuls les voyages `avortés` sont supprimables (RN-10) |
