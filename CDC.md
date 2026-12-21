# Cahier des Charges — Voyage_a
## Application mobile de planification de voyage

| | |
|---|---|
| **Projet** | Voyage_a |
| **Version du document** | 1.4 |
| **Statut** | Brouillon |
| **Licence** | MIT |

---

## 1. Contexte et objectifs

**Voyage_a** est une application mobile dont le rôle est d'aider l'utilisateur à **planifier un voyage de bout en bout** : saisie du vol, organisation de l'arrivée, météo, planning thématique quotidien adapté en continu grâce à un chatbot IA, et gestion d'un historique de voyages.

### Objectifs
- Centraliser la préparation d'un voyage dans une seule application mobile.
- Générer automatiquement un planning personnalisé (arrivée, activités, météo, transports).
- Permettre à l'utilisateur d'affiner le planning par conversation avec un chatbot IA.
- Conserver l'historique des voyages passés, à venir, archivés ou annulés.

---

## 2. Périmètre fonctionnel

### 2.1 Création d'un voyage
L'utilisateur saisit les informations de base du voyage :

| Champ | Détail |
|---|---|
| **Dates de vol** | Aller et retour (date + heure si connue) |
| **Destination** | Ville / pays / aéroport d'arrivée |
| **Horaires de vol** | Récupération des horaires réels du vol (compagnie + numéro de vol ou recherche origine → destination) |
| **Voyageurs** | Nombre total de voyageurs |
| **Enfants** | Nombre d'enfants et **âge de chaque enfant**, avec l'indication « marche » / « ne marche pas » (poussette) — impacte les préconisations de transport et d'activités |
| **Quartier de séjour** | Adresse ou quartier d'hébergement |
| **Adresse exacte du logement** | Adresse postale facultative, renseignée à la création et modifiable dans la fiche du voyage ; utilisée comme **origine prioritaire** pour tous les itinéraires (excursions, trajets aéroport) |

### 2.2 Organisation de l'arrivée
À partir de l'**horaire d'atterrissage**, de la **destination** et du **quartier de séjour**, l'application préconise :
- le **mode de transport local** le plus adapté (taxi, VTC, métro, bus, train, navette aéroport…),
- l'**horaire de départ conseillé** de l'aéroport,
- le **temps de trajet estimé** et le **coût estimé**,
- les adaptations liées aux enfants (siège auto, poussette, fatigue, heure tardive).

Les trajets aéroport ↔ logement sont calculés à la demande via **Google Routes** (`computeRoutes`) : durée, distance et lignes de transport retournées ; si Google fournit un tarif de transport en commun (`travelAdvisory.transitFare`), il est affiché comme **estimation à confirmer** (`google_estimated`), sinon le tarif reste à la charge de l'opérateur (`operator_required`). Un tarif indicatif « à confirmer » peut être affiché pour des trajets identifiés (ex. VCE → Cannaregio).

### 2.3 Organisation du départ
De manière symétrique, à partir de l'**horaire de décollage**, du **quartier de séjour** et des contraintes du vol (compagnie, bagages, délais d'enregistrement), l'application préconise :
- le **mode de transport** pour rejoindre l'aéroport (taxi, VTC, métro, bus, train, navette…),
- l'**heure de départ conseillée du logement**, avec la marge nécessaire pour l'enregistrement et les contrôles de sécurité,
- le **temps de trajet estimé** et le **coût estimé**,
- les adaptations liées aux voyageurs (sièges auto et poussettes pour les enfants, heure matinale, quantité de bagages).

Le trajet logement → aéroport est également calculable via **Google Routes** (bouton « Calculer les trajets aéroport »), avec la même distinction entre tarif estimé par Google et tarif à relever auprès de l'opérateur.

### 2.4 Météo de la destination
- Récupération des **informations météorologiques** de la destination sur la période du voyage (prévisions jour par jour : température, précipitations, vent, pictogramme).
- Affichage clair de la météo dans la fiche du voyage.
- Le **planning est construit en fonction de la météo** : activités extérieures privilégiées par beau temps, activités couvertes (musées, centres commerciaux, aquariums…) en cas de pluie.

### 2.5 Thèmes d'activités (par jour)
L'utilisateur choisit un ou plusieurs **thèmes par jour de voyage** (et chaque activité du planning porte son propre thème), qui orientent les préconisations :
- Musées & culture
- Gastronomie
- Visites guidées / monuments
- Bateau / croisière
- Parcs & nature
- Shopping
- Famille / enfants
- Sport & aventure
- Nightlife

### 2.6 Fiche activité
Quand une activité est préconisée, sa page affiche :
- une **image** représentant l'activité,
- un **petit texte** de description,
- des **préconisations** (meilleur horaire, conseils, accessibilité enfants),
- la **durée** de l'activité,
- **ce qu'il est possible de faire après** (chaînage d'activités),
- **où manger à proximité** (restaurants recommandés à proximité),
- **comment se rendre sur place** (itinéraire depuis le logement ou l'activité précédente), avec un mode parmi `walking` / `public` / `boat` (à Venise, les transports publics et activités bateau passent par le **Vaporetto**),
- les **prix des transports en commun** pour s'y rendre, affichés dans la **devise de la destination** (code ISO, ex. `18 € (EUR)`, `SOM (KGS)`) ; tant qu'aucune source fiable ne fournit prix ou durée, l'affichage indique « tarif à vérifier » / « durée à vérifier ».

### 2.7 Chatbot IA et adaptation du planning
- Un **chatbot IA** intégré permet à l'utilisateur de demander des idées, de rechercher des restaurants ou activités à proximité et de faire des retours en langage naturel (« trop chargé le mardi », « on veut plus de musées », « les enfants n'aiment pas marcher »…).
- Chaque réponse propose des **actions utilisables** : consulter une fiche, ouvrir le portail, enregistrer une idée, choisir un créneau ou appliquer une modification.
- Les modifications sont des opérations ciblées (ajout, déplacement, remplacement ou suppression). Elles sont présentées comme des propositions et ne sont appliquées qu'après validation explicite de l'utilisateur.
- Le chatbot répond aussi aux questions sur le voyage (météo, transports, horaires) sans modifier les vols, les dates ou les voyageurs.

### 2.8 Portail de suggestions documentées
- Un portail relié à chaque voyage présente des **lieux nommés** correspondant à sa destination, son quartier, ses dates, ses voyageurs, ses thèmes et **l'excursion sélectionnée**.
- Les recherches sont effectuées **côté serveur via Google Places** (texte puis Nearby) dans un rayon de 5 km, avec déduplication ; si l'Edge Function échoue, le portail bascule en **secours depuis le mobile** via **OpenStreetMap (Photon, puis Nominatim)**. Aucune fiche non sourcée n'est inventée.
- Chaque fiche indique sa source et, lorsque disponible : description, raison de la recommandation, adresse, coordonnées, durée conseillée, horaires, note, nombre d'avis, niveau de prix, site officiel et lien cartographique.
- L'utilisateur peut filtrer par thème et par statut, enregistrer ou masquer une suggestion, puis l'ajouter transactionnellement au planning à un jour et une heure choisis.
- Les suggestions rédigées par Mistral AI sont distinguées des fiches sourcées et portent la mention « informations à vérifier ».

### 2.9 Excursions multiples
- Un voyage peut comporter **plusieurs excursions** (titre, ville, quartier, jour et horaire optionnels), sans modifier le quartier de séjour.
- Le portail permet de **créer des excursions** et de choisir **celle utilisée pour la prochaine recherche** ; chaque suggestion et chaque activité du planning est reliée à son excursion.
- Chaque excursion dispose de son propre calcul d'itinéraire **point de résidence → destination de l'excursion** (origine : adresse exacte du logement, sinon quartier de séjour, sinon ville du voyage ; le quartier de l'excursion précise l'arrivée sans devenir le point de départ).
- Une **comparaison à la demande** porte sur les modes `WALK`, `TRANSIT` et `DRIVE` (jusqu'à trois appels Google Routes par excursion), et un calcul groupé traite les excursions une par une ; chaque carte affiche distance, mode conseillé, temps de trajet et le motif de la recommandation (marche privilégiée sur courte distance, transports locaux privilégiés à Venise si l'écart de durée reste limité, modes indisponibles signalés, avertissement bêta pour la marche).

### 2.10 Gestion de l'historique des voyages
- Les voyages sont **historisés**.
- L'utilisateur peut consulter ses voyages **passés** et **à venir**.
- Il peut **ajouter un nouveau voyage** à planifier.
- Il peut **supprimer les voyages avortés** (annulés).
- Il peut **archiver les voyages anciens** qu'il ne souhaite plus consulter (ils restent conservés mais masqués de la vue principale).

---

## 3. Parcours utilisateur (synthèse)

1. **Accueil** : liste des voyages (à venir / passés / archivés) + bouton « Nouveau voyage ».
2. **Création** : formulaire vol + voyageurs + enfants + quartier + adresse exacte du logement.
3. **Arrivée & départ** : préconisations d'organisation de l'arrivée et du départ (transports locaux, horaires, coûts), calculables via Google Routes.
4. **Météo** : affichage des prévisions de la destination.
5. **Thèmes** : sélection des centres d'intérêt **par jour**.
6. **Planning** : planning jour par jour généré (météo + thèmes du jour + contraintes voyageurs).
7. **Détail activité** : fiche complète (image, texte, durée, enchaînement, restaurants, accès, prix transports en devise locale).
8. **Chatbot** : recherches, suggestions et ajustements du planning avec actions et validation.
9. **Suggestions** : portail de lieux nommés et documentés, avec sélecteur d'excursion, enregistrables et ajoutables au planning.
10. **Excursions & itinéraires** : liste des excursions du voyage et comparaison multi-modes (marche / transports / voiture) depuis le logement.
11. **Historique** : consultation, ajout, suppression (avortés), archivage.

---

## 4. Exigences non fonctionnelles

| Domaine | Exigence |
|---|---|
| Plateforme | Mobile (iOS et Android) — solution cross-platform à confirmer (React Native / Flutter) |
| Disponibilité | Application utilisable hors connexion pour consulter un voyage déjà chargé (planning, fiches) |
| Performance | Génération du planning en moins de quelques secondes ; réponses du chatbot fluides |
| Confidentialité | Données de voyage privées par utilisateur ; conformité RGPD |
| Accessibilité | Prise en compte de l'accessibilité mobile (contrastes, tailles de police, VoiceOver/TalkBack) |
| Internationalisation | Interface en français (extensible à d'autres langues) |

---

## 5. Données et intégrations externes (à valider)

| Besoin | Source envisagée |
|---|---|
| Horaires de vol | **Hybride** : saisie manuelle (compagnie + n° de vol + date) enrichie si possible par une API de statut de vol en tier gratuit (OpenSky Network — gratuit, ~4 000 crédits/jour ; AviationStack ~100 req/mois ; AeroDataBox ~600 unités/mois). Aucune API gratuite et illimitée ne fournit d'horaires planifiés fiables (OAG/Cirium/FlightAware sont payants) |
| Météo | API météo (ex. OpenWeatherMap, Météo-France) |
| Transports locaux & prix | Données ouvertes des réseaux de transport des villes (GTFS) + estimation de tarifs |
| Lieux, activités, restaurants, images | **Google Places API (New)** côté serveur (texte puis Nearby) + **OpenStreetMap (Photon / Nominatim)** en secours depuis le mobile, avec source conservée |
| Itinéraires (aéroport, excursions) | **Google Routes API** (`computeRoutes` : WALK / TRANSIT / DRIVE), tarif transit estimé lorsqu'il est fourni, sinon opérateur requis |
| Chatbot IA | Modèle de langage (Mistral AI) avec contexte du voyage |
| Stockage | Base de données + stockage des images ; comptes utilisateurs |

---

## 6. Architecture cible (validée — socle léger)

Le socle doit rester **léger et simple à maintenir**, sans serveur dédié à opérer. **Stack retenue : Expo / React Native + Supabase.**

- **Application mobile** : **Expo / React Native** (un seul codebase JS/TS déployé sur iOS et Android).
- **Backend as a Service** : **Supabase** — authentification, base de données PostgreSQL (voyages, plannings, activités, historique) et stockage des images. Aucun backend custom.
- **Fonctions serverless légères** : **Edge Functions Supabase** pour le moteur de planification, l'appel au LLM, la recherche Google Places / OpenStreetMap et la documentation des suggestions.
- **Services externes** : vol, météo, lieux, transports (voir §5).

---

## 7. Livrables attendus (prochaines étapes)

1. Validation du présent CDC.
2. Maquettes (wireframes) des écrans principaux.
3. Choix de la stack technique mobile.
4. Mise en place du socle (projet mobile + backend + base de données).
5. Développement itératif par fonctionnalité (vol → arrivée → météo → planning → chatbot → historique).

---

## 8. Critères d'acceptation (exemples)

- Un utilisateur peut créer un voyage complet (vol, voyageurs, enfants/âges, quartier) en moins de 3 minutes.
- L'application propose un itinéraire d'arrivée adapté (mode, horaire, coût) à partir de l'heure d'atterrissage et du quartier.
- L'application propose aussi un itinéraire de départ adapté (mode, heure de départ du logement, coût) à partir de l'heure de décollage et du quartier.
- La météo de la destination s'affiche pour chaque jour du voyage et influence le planning généré.
- Chaque activité proposée dispose d'une fiche complète (image, texte, durée, enchaînement, restaurants à proximité, accès, prix des transports).
- Le chatbot propose des actions concrètes et ne modifie le planning qu'après validation explicite d'opérations ciblées.
- L'utilisateur peut rechercher un restaurant ou une activité nommée à proximité et consulter sa source et ses informations pratiques.
- Le portail propose des suggestions reliées au voyage, enregistrables et ajoutables à un créneau choisi.
- Un voyage peut contenir plusieurs excursions ; chaque excursion affiche la comparaison de ses itinéraires (marche / transports / voiture) depuis le logement, avec mode conseillé et motif.
- Les trajets aéroport sont calculables via Google Routes, avec tarif affiché comme estimation à confirmer ou comme restant à relever auprès de l'opérateur.
- Les prix de transport sont affichés dans la devise de la destination ; à défaut de source fiable, « tarif à vérifier » est affiché.
- Les voyages peuvent être ajoutés, consultés (passés/à venir), supprimés (avortés) et archivés.
