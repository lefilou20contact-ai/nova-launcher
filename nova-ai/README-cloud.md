# NOVA AI — bêta cloud Supabase

Cette bêta utilise le projet Supabase NOVA existant (ref `swcvqjwepzzaekolkxao`).

## Architecture
- Supabase Auth : identité et session.
- Postgres : mémoire, règles par rôle, registre des modèles et journal d'événements.
- Supabase Storage : bucket privé `nova-ai-models`, fichiers limités à 50 Mo.
- Edge Function `nova-ai` : API d'administration authentifiée (JWT requis).
- NOVA Admin : interface du laboratoire cloud.

Le client utilise uniquement `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` (clé publique/publishable). Ne jamais ajouter une clé `service_role` ou `sb_secret_...` au frontend ou au dépôt.

## Actions Edge Function
`health`, `stats`, `memory_list`, `memory_add`, `memory_delete`, `model_list`, `model_register`, `policy_list`, `policy_update`, `event_list`.

Les actions sont réservées aux comptes présents dans `public.nova_admins` avec le rôle `owner` ou `admin`. La fonction vérifie la session Supabase et s'appuie sur RLS. Les règles ne peuvent pas désactiver `core_safety`; seul le propriétaire peut modifier la configuration Owner.

## Limites de cette bêta
Cette version gère le stockage cloud, la mémoire et les politiques. Elle ne contient pas encore de moteur conversationnel LLM et n'exécute pas les fichiers de modèle téléversés. Le modèle d'origine est un classificateur TF-IDF / régression logistique, pas un modèle conversationnel comparable à ChatGPT. Ne charge jamais un fichier Joblib provenant d'une source non fiable : le format pickle peut exécuter du code lors du chargement.

Le niveau Public est stocké comme configuration préparatoire et n'est pas encore exposé aux utilisateurs finaux.

## Migration de stockage
La migration `20261216165023_nova_ai_private_model_storage.sql` a été appliquée au projet Supabase de test. Vérifier la liste des migrations avant de l'appliquer à un autre projet.
