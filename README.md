# Voyage_a

Application mobile Expo / React Native de planification de voyage, avec Supabase, Mistral AI, Google Places, Google Routes et OpenStreetMap.

## Assistant et suggestions

- Le chatbot propose des actions concrètes : voir une suggestion, ouvrir le portail, ajouter un lieu au planning ou appliquer une modification.
- Les recherches de restaurants, musées, parcs et activités utilisent **Google Places et OpenStreetMap**, puis dédupliquent les lieux.
- Chaque suggestion documente sa description, son intérêt pour le voyage, son adresse, ses horaires, sa note, son niveau de prix et sa source lorsqu’ils sont disponibles.
- Les idées générées par Mistral sont explicitement marquées **« à vérifier »**. L’IA ne doit pas inventer de lieu, d’horaire ou de tarif.
- Le portail permet de filtrer, enregistrer, masquer et ajouter les suggestions à un jour et une heure choisis.
- Les modifications du chatbot sont des opérations ciblées sur le planning. Elles restent des propositions jusqu’à validation explicite ; l’ancien remplacement complet du planning n’est plus utilisé.

## Configuration

### Application mobile

```bash
cd mobile
cp .env.example .env
npm ci
npm run typecheck
npm start
```

Renseigner dans `mobile/.env` :

- `EXPO_PUBLIC_SUPABASE_URL` ;
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` ;
- `EXPO_PUBLIC_GOOGLE_PLACES_API_KEY` pour les recherches directement affichées dans les fiches activités existantes.

Une clé `EXPO_PUBLIC_*` est visible dans l’application. La restreindre par application et par API dans Google Cloud.

### Supabase

Appliquer `supabase/schema.sql` dans le projet Supabase avec le rôle `postgres` du SQL Editor. Le script est **idempotent** : il peut être rejoué après une installation partiellement effectuée, sans supprimer les données. Les notices `if not exists` sont normales. Il crée notamment :

- la table `suggestions` et ses politiques RLS ;
- la colonne `chat_messages.actions` ;
- les fonctions transactionnelles `apply_planning_operations` et `add_suggestion_to_planning`.

Configurer les secrets des Edge Functions, sans les mettre dans l’application :

```bash
supabase secrets set MISTRAL_API_KEY=<cle_mistral>
supabase secrets set GOOGLE_PLACES_API_KEY=<cle_google_serveur>
supabase secrets set GOOGLE_ROUTES_API_KEY=<cle_google_routes_serveur>
supabase functions deploy chat
supabase functions deploy suggestions
supabase functions deploy routes
```

Activer **Places API (New)** pour la clé Google serveur. `GOOGLE_PLACES_API_KEY` est lu uniquement par les Edge Functions et n’est jamais renvoyée aux clients. **Supabase utilise uniquement Google Places** : une recherche texte au payload minimal, puis **Places Nearby** si elle ne retourne rien ou reçoit un HTTP 400. Si l’Edge Function échoue ou ne retourne aucun lieu, le portail et le chat mobile effectuent la recherche **depuis le téléphone** avec **OpenStreetMap/Photon**, puis Nominatim en dernier recours, et enregistrent les suggestions avec les politiques RLS. Pour une erreur Google `400` ou `403`, vérifier l’API activée, la validité de la clé, la facturation et ses restrictions d’API ; une clé serveur ne doit pas être bloquée par des règles de référant prévues pour un site web. Si Mistral est absent ou refuse une demande liée au voyage, le chat bascule sur une recherche locale de lieux ; les réponses conversationnelles générales restent désactivées.

Les fonctions utilisent la clé anon et le JWT de l’utilisateur. Pour `chat` et `suggestions`, les politiques RLS et la vérification explicite du propriétaire du voyage s’appliquent aux lectures et écritures ; `routes` exige également un JWT valide.

## Devises, transports et Google Routes

L’affichage utilise le profil de la destination pour choisir la devise et son code ISO, par exemple `18 € (EUR)` ou `SOM (KGS)`. Les pays utilisant l’euro sont couverts par les alias de destination ; le Kirghizistan utilise le code ISO `KGS` avec l’affichage `SOM`. Aucune colonne de devise n’est ajoutée à `planning_items` et les données existantes ne sont pas converties automatiquement.

Les nouvelles activités générées distinguent `walking`, `public` et `boat`. À Venise, les transports publics et les activités bateau utilisent **Vaporetto (bateau-bus)**. Les prix et durées des transports payants restent nuls tant qu’une source fiable ne les a pas fournis. Les anciennes valeurs sont affichées comme **« tarif à vérifier »** et **« durée à vérifier »**, sans réutiliser les anciens montants en yen comme des tarifs confirmés.

La génération depuis l’écran **Thèmes** est additive : elle insère seulement les activités absentes, identifiées par le jour, l’horaire et le titre. Elle ne supprime plus les activités manuelles ni celles ajoutées depuis une suggestion.

Pour les trajets aéroport, le bouton **« Calculer les trajets aéroport avec Google Routes »** appelle l’Edge Function `routes` avec le JWT de l’utilisateur. La fonction utilise `computeRoutes` en mode `TRANSIT` et retourne une durée, une distance et les lignes de transport disponibles. Si Google fournit `travelAdvisory.transitFare`, le montant et sa devise sont retournés avec `fareStatus: google_estimated` et affichés comme une estimation à confirmer. Sinon, `fare` reste `null` et `fareStatus` vaut `operator_required` : le tarif doit alors venir de l’opérateur ou de ses données GTFS.

Dans l’écran **Suggestions**, chaque excursion dispose de son propre calcul **point de résidence → destination de l’excursion**. Le point de résidence est l’adresse exacte du logement lorsqu’elle est renseignée, sinon le quartier de séjour puis la ville du voyage ; le quartier de l’excursion précise son arrivée sans devenir le point de départ. La comparaison à la demande porte sur `WALK`, `TRANSIT` et `DRIVE`, jusqu’à trois appels Routes par excursion ; le calcul groupé traite les excursions une par une. Chaque carte affiche la **distance**, le **mode conseillé**, le **temps de trajet** et le motif de la recommandation. La marche est privilégiée pour les courtes distances, les transports locaux sont privilégiés à Venise si l’écart de durée reste limité, et les modes indisponibles sont signalés. Les itinéraires à pied affichent l’avertissement bêta de Google. Il faut redéployer l’Edge Function pour activer cette comparaison multi-modes.

L’adresse exacte du logement se renseigne lors de la création du voyage et se modifie dans sa fiche avec **« Enregistrer l’adresse »**. Elle est stockée dans `trips.residence_address` et utilisée comme origine prioritaire pour les excursions, les trajets aéroport et l’origine affichée sur les fiches activités. Laisser le champ vide conserve le repli quartier puis ville. Sur une base existante, appliquer le script idempotent `supabase/schema.sql` ou uniquement :

```sql
alter table public.trips add column if not exists residence_address text;
```

Activer **Routes API** dans Google Cloud et configurer le secret côté Supabase :

```bash
supabase secrets set GOOGLE_ROUTES_API_KEY=<cle_google_routes_serveur>
supabase functions deploy routes
```

La même clé Google Cloud que Places peut être utilisée si Routes API est activé et si ses restrictions le permettent. Une clé serveur distincte, restreinte à Routes API, est recommandée. Ne pas ajouter cette clé dans `mobile/.env` ni dans une variable `EXPO_PUBLIC_*`.

Pour un déploiement depuis le dashboard Supabase, créer une Edge Function nommée `routes`, coller le contenu de `supabase/dashboard/routes.ts`, ajouter le secret `GOOGLE_ROUTES_API_KEY`, puis déployer. Le fichier dashboard épingle l’import partagé à un commit GitHub précis. Pour les excursions multi-modes, remplacer également le code de la fonction existante par cette nouvelle version avant de tester.

Le tarif de **18 € (EUR)** pour **Aéroport de Venise-Marco-Polo (VCE) → Cannaregio** est une indication fournie par l’utilisateur, pas un tarif officiel vérifié. Il est affiché avec la mention **« tarif indicatif à confirmer »**, uniquement lorsque le code aéroport est `VCE` et le quartier `Cannaregio`. Il n’est pas appliqué aux autres trajets ni au trajet retour.

## Excursions multiples

La table `excursions` permet de créer plusieurs excursions par voyage, avec un titre, une ville, un quartier, un jour et un horaire optionnels. Les colonnes `suggestions.excursion_id` et `planning_items.excursion_id` relient chaque recherche et chaque activité à l’excursion choisie. Le portail permet de créer les excursions et de sélectionner celle utilisée pour la prochaine recherche.

Les anciennes colonnes `trips.excursion_destination` et `trips.excursion_neighborhood` sont conservées pour la compatibilité et migrées vers une excursion « Zone principale ». Pour une base existante, rejouer tout `supabase/schema.sql` : le script est idempotent et crée la table, les liens, les index et la politique RLS sans supprimer les données.

## Vérifications

```bash
cd mobile
npm run typecheck
npm test
npx expo export --platform android --output-dir dist

cd ..
npx deno fmt --check supabase/functions supabase/dashboard
npx deno check supabase/functions/chat/index.ts supabase/functions/suggestions/index.ts supabase/functions/routes/index.ts supabase/functions/_shared/schema_test.ts supabase/functions/_shared/chatIntents_test.ts supabase/functions/_shared/googleRoutes_test.ts supabase/dashboard/routes.ts
npx deno test --allow-env --allow-read supabase/functions/_shared/
npx deno lint supabase/functions supabase/dashboard
```

Les tests unitaires simulent Google Places, Nominatim, Photon et les réponses Google Routes : aucun appel externe ni secret réel n’est nécessaire.

## Intégration continue

Le workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) exécute ces vérifications sur les pull requests, sur `main` et manuellement. Les jobs **Mobile** et **Supabase Functions** utilisent respectivement Node.js 22.24.0 et Deno 2.9.9, avec des permissions GitHub limitées à la lecture du contenu.

## Sources et vérification des informations

- Google Places Texte et Nearby, côté Supabase : identité du lieu, adresse, coordonnées et lien Google Maps.
- Google Routes `computeRoutes`, côté Supabase : itinéraires à pied, en transports en commun ou en voiture, avec durée, distance et estimation du tarif transit lorsqu’elle est disponible ; toute estimation reste à confirmer auprès de l’opérateur.
- OpenStreetMap via Photon puis Nominatim, uniquement dans le secours depuis le téléphone : complément de lieux, adresse, cuisine, horaires et accessibilité renseignés par la communauté.
- Mistral AI : idées et rédaction contextualisée, clairement distinguées des fiches sourcées.

Les horaires, prix et disponibilités peuvent changer. L’utilisateur doit les revérifier avant le départ.
