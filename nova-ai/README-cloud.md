# NOVA AI — bêta cloud Supabase + Qwen3

Cette bêta utilise le projet Supabase NOVA existant (ref `swcvqjwepzzaekolkxao`).

## Architecture
- Supabase Auth : identité et session.
- Postgres : mémoire de connaissances, règles par rôle et journal d'événements.
- Supabase Storage : bucket privé `nova-ai-models`, fichiers archivés (50 Mo max).
- Edge Function `nova-ai` : vérifie le JWT et le rôle `owner/admin`, récupère les connaissances et appelle le moteur d'inférence.
- Hugging Face Inference Providers : héberge l'inférence Qwen3 via une API compatible OpenAI.
- NOVA Admin : conversation, ajout de connaissances et administration.

Les comptes, rôles, mémoire et fichiers restent dans Supabase. Le fournisseur d'inférence reçoit le prompt, les derniers messages de la conversation et les extraits de mémoire pertinents afin de générer la réponse. Il ne devient pas la base de données de NOVA.

## Configuration des secrets d'inférence

Dans le Dashboard Supabase du projet NOVA, ouvre **Edge Functions → Secrets** et ajoute :

| Secret | Valeur |
| --- | --- |
| `NOVA_AI_INFERENCE_KEY` | Token du fournisseur avec permission d'appeler les Inference Providers |
| `NOVA_AI_INFERENCE_BASE_URL` | `https://router.huggingface.co/v1` |
| `NOVA_AI_MODEL` | `Qwen/Qwen3-4B` (ou l'identifiant Qwen3 effectivement proposé par le catalogue du fournisseur) |

Ne place jamais le token d'inférence dans le frontend, dans GitHub Actions, dans un fichier `.env` commité ou dans le dépôt public. La clé doit rester dans les secrets Edge Functions de Supabase. Ne crée pas de clé `service_role` pour cette intégration.

Le modèle et le fournisseur doivent être disponibles sur le compte choisi. Les fournisseurs, modèles proposés, limites et tarifs peuvent évoluer ; vérifie l'identifiant exact et les conditions du fournisseur avant d'activer des appels réels. L'API Hugging Face utilisée ici est l'endpoint de chat compatible OpenAI `/chat/completions`.

## Fonctionnement de l'apprentissage

1. Dans **Apprendre à NOVA**, colle une connaissance, une procédure ou un texte fiable.
2. NOVA enregistre le contenu dans `public.nova_ai_memory` sur Supabase.
3. Lors d'une question, l'Edge Function cherche quelques entrées correspondantes et les ajoute au contexte envoyé à Qwen3.
4. La réponse indique combien de connaissances ont été retrouvées.

C'est une première version RAG simplifiée par correspondance de mots-clés. Elle enrichit le contexte de Qwen3 sans modifier ses paramètres. Ce n'est pas du fine-tuning. L'import PDF/fichiers, les embeddings vectoriels et la recherche sémantique sont des améliorations futures.

## Actions Edge Function

`health`, `stats`, `chat`, `memory_list`, `memory_add`, `memory_delete`, `model_list`, `model_register`, `policy_list`, `policy_update`, `event_list`.

Les actions sont réservées aux comptes présents dans `public.nova_admins` avec le rôle `owner` ou `admin`. La fonction vérifie la session Supabase et s'appuie sur RLS. Les règles ne peuvent pas désactiver `core_safety`; seul le propriétaire peut modifier la configuration Owner.

## Limites et sécurité
- Cette intégration n'est pas encore active tant que les secrets d'inférence ne sont pas ajoutés et que la fonction Edge n'est pas déployée.
- Les messages et extraits de mémoire envoyés à Qwen transitent par le fournisseur d'inférence. N'y colle pas de mots de passe, secrets ou données personnelles sensibles.
- Les journaux enregistrent l'action, le modèle et le nombre de mémoires utilisées, pas le texte brut de la conversation.
- Les protections fondamentales restent actives.
- Les fichiers de modèle archivés dans Storage ne sont pas exécutés automatiquement.
- Le niveau Public reste préparatoire et n'est pas exposé aux utilisateurs finaux.

## Migration de stockage
La migration `20261216165023_nova_ai_private_model_storage.sql` a été appliquée au projet Supabase de test. Vérifier la liste des migrations avant de l'appliquer à un autre projet.
