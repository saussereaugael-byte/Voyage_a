# Maquettes — Voyage_a

| | |
|---|---|
| **Version** | 2 |
| **Référence** | CDC v1.4, SFD v1.2 |

Wireframes des écrans principaux, en SVG (viewables directement sur GitHub), dossier [`maquettes/`](maquettes/).
Format : cadre mobile 390×844. Navigation commune : barre d'onglets **Voyages / Chatbot / Profil**.

| # | Écran | Fichier | Rôle |
|---|---|---|---|
| 1 | **Accueil — Mes voyages** | [`01-accueil.svg`](maquettes/01-accueil.svg) | Onglets À venir / Passés / Archivés, cartes voyage (destination, dates, vol, voyageurs), bouton « + » nouveau voyage |
| 2 | **Nouveau voyage** | [`02-creer-voyage.svg`](maquettes/02-creer-voyage.svg) | Formulaire : vol (compagnie/n°, destination, dates, horaires récupérés), voyageurs, enfants (nb, âges, « marche / poussette »), quartier de séjour |
| 3 | **Arrivée & départ** | [`03-arrivee-depart.svg`](maquettes/03-arrivee-depart.svg) | Deux blocs : préconisations d'arrivée (mode, horaire, durée, coût, adaptations enfants) et de départ (heure de départ du logement avec marge enregistrement), avec bouton « Calculer les trajets aéroport avec Google Routes » (durée, distance, tarif estimé « à confirmer » ou « opérateur requis ») |
| 4 | **Météo** | [`04-meteo.svg`](maquettes/04-meteo.svg) | Météo du jour + prévisions 7 jours, bandeau « pluie prévue → activités couvertes » qui pilote le planning |
| 5 | **Thèmes** | [`05-themes.svg`](maquettes/05-themes.svg) | Grille de thèmes sélectionnables **par jour** (musées, gastronomie, visites, bateau, parcs, shopping, famille, sport) + génération additive du planning |
| 6 | **Planning** | [`06-planning.svg`](maquettes/06-planning.svg) | Sélecteur de jours, timeline des activités (horaire, durée, accès + prix transport, resto à proximité), raccourci vers le chatbot |
| 7 | **Fiche activité** | [`07-fiche-activite.svg`](maquettes/07-fiche-activite.svg) | Image, description, durée, préconisations, « ensuite », restaurants à proximité, itinéraire + prix des transports en commun |
| 8 | **Chatbot IA** | [`08-chatbot.svg`](maquettes/08-chatbot.svg) | Recherches et suggestions rapides, cartes d'actions, proposition de modification du planning à valider explicitement |
| 9 | **Portail de suggestions** | [`09-suggestions.svg`](maquettes/09-suggestions.svg) | Sélecteur d'excursion active, recherche Google Places (serveur) avec secours OpenStreetMap mobile, filtres par thème/statut, fiches nommées et sourcées, enregistrement et ajout à un créneau |
| 10 | **Excursions & itinéraires** | [`10-excursions.svg`](maquettes/10-excursions.svg) | Liste des excursions du voyage (création, excursion active), comparaison multi-modes WALK / TRANSIT / DRIVE depuis le logement : distance, mode conseillé, temps de trajet, motif |

## Parcours maqueté

`Accueil → Nouveau voyage → Arrivée & départ (Google Routes) → Météo → Thèmes (par jour) → Planning → Fiche activité ⇄ Chatbot ⇄ Suggestions (excursion active) ⇄ Excursions & itinéraires`

Gestion de l'historique (supprimer un voyage avorté, archiver un voyage ancien) : actions sur les cartes de l'écran d'accueil (balayer ou menu « … » de chaque carte) — à détailler à l'itération suivante.
