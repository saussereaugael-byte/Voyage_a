# Spécifications Fonctionnelles détaillées (SFd) — Voyage_a

| | |
|---|---|
| **Projet** | Voyage_a |
| **Version** | 1.1 |
| **Référence** | CDC v1.3, MAQUETTES v1 |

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
Préconise, à partir de l'horaire d'atterrissage/décollage et du quartier de séjour, le mode de transport local, l'horaire conseillé, la durée et le coût estimés, avec adaptations enfants (RN-02, RN-03, RN-04).

### UC-03 — Consulter la météo de la destination (EC-04)
Affiche la météo du jour et les prévisions sur la durée du voyage. Le planning est généré en tenant compte des prévisions (RN-05).

### UC-04 — Choisir ses thèmes et générer le planning (EC-05, EC-06)
Sélection d'au moins un thème (RN-06) → génération d'un planning jour par jour (UC-05).

### UC-05 — Consulter le planning et une fiche activité (EC-06, EC-07)
Le planning liste les activités par jour (horaire, durée, accès + prix transport, resto à proximité). Chaque activité ouvre une fiche complète : image, texte, préconisations, durée, « ensuite », restaurants à proximité, itinéraire et prix des transports en commun (RN-07).

### UC-06 — Interagir avec le chatbot et adapter le planning (EC-08)
L'utilisateur formule une question, une recherche de lieu ou un retour en langage naturel. Le chatbot s'appuie sur le contexte du voyage, Google Places, OpenStreetMap et le LLM. Sa réponse contient des actions : consulter une suggestion, ouvrir le portail, choisir un créneau ou valider des opérations ciblées sur le planning. Toute modification reste une proposition jusqu'au clic explicite de l'utilisateur. Historique de conversation conservé par voyage (RN-08, RN-09, RN-12 à RN-15).

### UC-07 — Gérer l'historique des voyages (EC-01)
Consulter les voyages **à venir**, **passés**, **archivés** ; ajouter un voyage (UC-01) ; **supprimer** un voyage avorté ; **archiver**/désarchiver un voyage ancien (RN-10, RN-11).

### UC-08 — Consulter le portail de suggestions (EC-09)
Le voyageur recherche par thème des lieux nommés dans un rayon de 5 km autour de son quartier ou de sa destination. Google Places et OpenStreetMap sont combinés et dédupliqués. Il filtre les fiches par statut, consulte leurs sources et informations pratiques, les enregistre ou les masque, puis choisit un jour et une heure pour les ajouter au planning (RN-12 à RN-15).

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

---

## 4. Modèle de données (Supabase / PostgreSQL)

| Table | Champs principaux |
|---|---|
| `profiles` | id (auth.uid), email, display_name, created_at |
| `trips` | id, user_id, destination, airport_code, airline, flight_number, departure_datetime, arrival_datetime, return_departure_datetime, return_arrival_datetime, schedule_estimated (bool), neighborhood, status (enum RN-10), archived_at, created_at, updated_at |
| `travelers` | id, trip_id, kind (`adult`/`child`), age, walks (bool, null si adulte) |
| `themes` | id, trip_id, theme (enum : musee, gastronomie, visite, bateau, parc, shopping, famille, sport) |
| `planning_items` | id, trip_id, day_index, start_time, duration_min, activity_id (ref externe ou interne), title, transport_mode, transport_price, transport_duration_min, next_suggestion, notes |
| `activities` | id, trip_id (nullable), place_id (externe), title, description, image_url, duration_min, lat, lng, tips, nearby_restaurants (jsonb), created_at |
| `suggestions` | id, trip_id, planning_item_id, place_id, dedupe_key, theme, title, description, reason, address, lat, lng, duration_min, price_estimate, price_level, opening_hours, rating, rating_count, image_url, source_name, source_url, external_url, ai_documented, status, created_at, updated_at |
| `chat_messages` | id, trip_id, role (`user`/`assistant`), content, planning_change (jsonb, nullable), actions (jsonb), created_at |

Stockage images : bucket Supabase `activity-images`.

---

## 5. Enchaînement des écrans

```
EC-01 Accueil ──▶ EC-02 Nouveau voyage ──▶ EC-03 Arrivée & départ
     │                                                    │
     │◀─────────────── UC-07 (archiver/supprimer) ◀───────┘
     ▼
EC-04 Météo ──▶ EC-05 Thèmes ──▶ EC-06 Planning ──▶ EC-07 Fiche activité
                                              │              │
                                              ▼              ▼
                                        EC-08 Chatbot ◀──▶ EC-09 Suggestions
                                              │              │
                                              └────▶ EC-06 ◀┘
```

---

## 6. Gestion des erreurs et cas limites

| Cas | Comportement |
|---|---|
| API météo indisponible | Affiche la dernière météo en cache ; planning généré sans contrainte météo, badge « météo indisponible » |
| API vol indisponible | Saisie manuelle des horaires (RN-01) |
| Aucun transport local trouvé pour le quartier | Propose taxi/VTC par défaut + note « données de transport incomplètes » |
| Chatbot indisponible | Mode dégradé : recherche de lieux et suggestions rapides restent accessibles, message d'erreur explicite |
| Google Places indisponible ou non configuré | OpenStreetMap prend le relais ; si les deux sources échouent, aucun lieu non vérifié n'est inventé |
| Mistral indisponible pendant une recherche | Les fiches Google Places / OpenStreetMap sont conservées sans enrichissement rédactionnel IA |
| Proposition de planning expirée ou invalide | Aucun changement n'est appliqué ; le planning est rechargé et une nouvelle proposition est demandée |
| Voyage sans thème | Redirection forcée vers EC-05 avant toute génération de planning |
| Suppression d'un voyage en cours | Interdite ; seuls les voyages `avortés` sont supprimables (RN-10) |
