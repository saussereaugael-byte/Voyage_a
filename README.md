# Voyage_a

Application mobile Expo / React Native de planification de voyage, avec Supabase, Mistral AI, Google Places et OpenStreetMap.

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
supabase functions deploy chat
supabase functions deploy suggestions
```

Activer **Places API (New)** pour la clé Google serveur. `GOOGLE_PLACES_API_KEY` est lu uniquement par les Edge Functions et n’est jamais renvoyée aux clients. **Supabase utilise uniquement Google Places** : une recherche texte au payload minimal, puis **Places Nearby** si elle ne retourne rien ou reçoit un HTTP 400. Si l’Edge Function échoue ou ne retourne aucun lieu, le portail et le chat mobile effectuent la recherche **depuis le téléphone** avec **OpenStreetMap/Photon**, puis Nominatim en dernier recours, et enregistrent les suggestions avec les politiques RLS. Pour une erreur Google `400` ou `403`, vérifier l’API activée, la validité de la clé, la facturation et ses restrictions d’API ; une clé serveur ne doit pas être bloquée par des règles de référant prévues pour un site web. Si Mistral est absent ou refuse une demande liée au voyage, le chat bascule sur une recherche locale de lieux ; les réponses conversationnelles générales restent désactivées.

Les fonctions utilisent la clé anon et le JWT de l’utilisateur ; les politiques RLS et la vérification explicite du propriétaire du voyage s’appliquent aux lectures et écritures.

## Excursions multiples

La table `excursions` permet de créer plusieurs excursions par voyage, avec un titre, une ville, un quartier, un jour et un horaire optionnels. Les colonnes `suggestions.excursion_id` et `planning_items.excursion_id` relient chaque recherche et chaque activité à l’excursion choisie. Le portail permet de créer les excursions et de sélectionner celle utilisée pour la prochaine recherche.

Les anciennes colonnes `trips.excursion_destination` et `trips.excursion_neighborhood` sont conservées pour la compatibilité et migrées vers une excursion « Zone principale ». Pour une base existante, rejouer tout `supabase/schema.sql` : le script est idempotent et crée la table, les liens, les index et la politique RLS sans supprimer les données.

## Vérifications

```bash
cd mobile
npm run typecheck
npx expo export --platform android --output-dir dist

cd ..
npx deno fmt --check supabase/functions
npx deno check supabase/functions/chat/index.ts supabase/functions/suggestions/index.ts supabase/functions/_shared/schema_test.ts supabase/functions/_shared/chatIntents_test.ts
npx deno test --allow-env --allow-read supabase/functions/_shared/
npx deno lint supabase/functions
```

Les tests unitaires simulent Google Places, Nominatim et Photon : aucun appel externe ni secret réel n’est nécessaire.

## Intégration continue

Le workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) exécute ces vérifications sur les pull requests, sur `main` et manuellement. Les jobs **Mobile** et **Supabase Functions** utilisent respectivement Node.js 22.24.0 et Deno 2.9.9, avec des permissions GitHub limitées à la lecture du contenu.

## Sources et vérification des informations

- Google Places Texte et Nearby, côté Supabase : identité du lieu, adresse, coordonnées et lien Google Maps.
- OpenStreetMap via Photon puis Nominatim, uniquement dans le secours depuis le téléphone : complément de lieux, adresse, cuisine, horaires et accessibilité renseignés par la communauté.
- Mistral AI : idées et rédaction contextualisée, clairement distinguées des fiches sourcées.

Les horaires, prix et disponibilités peuvent changer. L’utilisateur doit les revérifier avant le départ.
