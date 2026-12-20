# NOVA AI — architecture hybride open-weight

## Décision d'architecture

NOVA AI utilise un modèle dont les poids sont librement téléchargeables et personnalisables, pas une API de modèle commercial. Le premier modèle cible est **Qwen3-4B** (checkpoint conversationnel) ; sa fiche indique une licence Apache 2.0 et un poids publié d'environ 8,06 Go au format présenté. Les poids sont chargés sur une machine GPU distante dédiée. Le PC de développement de NOVA ne télécharge pas et n'exécute pas ce modèle.

- Modèle : [Qwen3-4B](https://huggingface.co/Qwen/Qwen3-4B).
- Point de départ pour pré-entraînement/fine-tuning plus bas niveau : [Qwen3-4B-Base](https://huggingface.co/Qwen/Qwen3-4B-Base).
- Supabase : identité, rôles, mémoire, règles, événements, registre et tâches d'entraînement.
- Runtime privé : sert le modèle open-weight via une API compatible OpenAI (endpoint `/v1/chat/completions`).
- Worker GPU : exécute les fine-tunings LoRA/PEFT et renvoie le chemin d'adaptateur et les métriques.
- NOVA Admin : configure le modèle, la personnalité, la mémoire et les jeux d'exemples, puis suit les tâches.

## Flux

1. NOVA Desktop envoie la demande à l'Edge Function Supabase avec le JWT de la session.
2. L'Edge Function vérifie la session et le rôle `owner/admin`, lit les politiques et les connaissances pertinentes dans Supabase.
3. Elle appelle le runtime privé configuré par `NOVA_AI_RUNTIME_URL`. Le serveur charge les poids Qwen3 et, si une version adaptée est activée, l'adaptateur LoRA associé.
4. Supabase continue de conserver les comptes, rôles, mémoire et journaux. Le fournisseur GPU ne devient pas la base de données des utilisateurs.
5. Pour personnaliser les paramètres du modèle, NOVA Admin transmet un dataset validé à l'Edge Function. Celle-ci crée une tâche Supabase puis l'envoie au worker GPU. Le worker produit un adaptateur LoRA versionné ; il ne remplace jamais automatiquement le modèle actif.

## Secrets Supabase Edge Functions

Configurer uniquement lorsque les services privés existent :

| Secret | Rôle |
| --- | --- |
| `NOVA_AI_RUNTIME_URL` | URL HTTPS de base du runtime privé compatible OpenAI, sans `/chat/completions` final |
| `NOVA_AI_RUNTIME_TOKEN` | Jeton d'accès privé au runtime |
| `NOVA_AI_MODEL` | Identifiant/alias du modèle servi, par défaut `Qwen/Qwen3-4B` |
| `NOVA_AI_TRAINING_URL` | URL HTTPS du worker GPU de fine-tuning |
| `NOVA_AI_TRAINING_TOKEN` | Jeton privé du worker GPU |

Aucun secret ne doit être placé dans Svelte, Tauri, le dépôt public ou les variables `VITE_*`. L'Edge Function est le seul intermédiaire.

## Contrat du runtime

Le serveur doit exposer une API compatible OpenAI :

- `GET /v1/models` pour vérifier le modèle chargé.
- `POST /v1/chat/completions` pour les conversations.
- Authentification Bearer avec le jeton privé.

Le runtime charge les poids depuis le dépôt officiel Qwen/Hugging Face ou un cache privé vérifié. Le modèle de base n'est pas copié dans Supabase Storage : Qwen3-4B publié pèse environ 8,06 Go, alors que le bucket de stockage privé NOVA existant est limité à 50 Mo. Supabase stocke seulement les métadonnées et les chemins des artefacts.

## Contrat du worker d'entraînement

L'Edge Function appelle `POST {NOVA_AI_TRAINING_URL}/jobs` avec un Bearer token et un JSON de la forme :

```json
{
  "job_id": "UUID créé par Supabase",
  "base_model": "Qwen/Qwen3-4B",
  "dataset": [
    { "instruction": "Question ou consigne", "input": "", "output": "Réponse cible" }
  ],
  "config": { "method": "lora", "epochs": 1, "rank": 16, "learning_rate": 0.0001 }
}
```

Le worker répond `202` avec `{"job_id":"identifiant-worker"}`. Il doit ensuite mettre à jour le statut de la tâche par un callback authentifié ou par un endpoint de synchronisation à implémenter avant le déploiement. À la fin, il enregistre l'adaptateur LoRA dans un stockage privé d'artefacts et renvoie son chemin, les métriques et la version du modèle. La promotion d'un adaptateur en production reste une action manuelle Owner.

## Ce qui est réellement personnalisable

- **Personnalité et comportement** : règles système configurées dans NOVA Admin ; effet immédiat, sans entraînement.
- **Connaissances** : textes et documents dans la mémoire Supabase ; récupération contextuelle (RAG), sans modification des poids.
- **Comportement appris** : dataset de paires instruction/réponse puis fine-tuning LoRA ; produit un adaptateur distinct et versionné.
- **Modèle de base** : possibilité de changer le checkpoint et de revenir à une version précédente après tests.

Le fine-tuning ne garantit pas que le modèle retienne parfaitement chaque exemple. Pour les faits qui doivent rester exacts et modifiables, la mémoire/RAG Supabase reste la meilleure source.

## Sécurité et limites

- Les protections fondamentales restent actives et ne sont pas désactivables dans les politiques.
- Les tâches de fine-tuning sont réservées aux rôles Owner/Admin et les entrées sont limitées en taille.
- Le worker doit exécuter les jobs dans des conteneurs isolés, sans privilèges root, avec quotas CPU/RAM/GPU, timeout et accès réseau minimal. Ne jamais exécuter de scripts arbitraires contenus dans un dataset.
- Les jeux d'exemples ne doivent pas contenir de secrets ni de données personnelles sensibles.
- Les poids de modèle sont des artefacts volumineux : ils ne sont pas stockés dans le bucket Supabase limité à 50 Mo.
- Le runtime et le worker GPU ne sont pas déployés par cette PR. Aucun fournisseur, compte payant ou achat de GPU n'est choisi. Le système reste en mode non activé tant que ces deux services et leurs secrets ne sont pas configurés.
- Le laptop NOVA avec 4 Go de RAM ne peut pas faire tourner confortablement Qwen3-4B ni entraîner ce modèle. L'interface et les données restent légères localement ; calcul distant nécessaire.


## Connexions aux fournisseurs externes

NOVA Admin peut enregistrer plusieurs connexions API externes et choisir le moteur utilisé dans la conversation. Le moteur Qwen3 privé reste disponible comme option native.

Fournisseurs intégrés :
- OpenAI : `https://api.openai.com/v1/chat/completions`.
- Anthropic Claude : `https://api.anthropic.com/v1/messages`, avec les en-têtes API Anthropic.
- Mistral : endpoint compatible OpenAI `https://api.mistral.ai/openai/v1/chat/completions`.
- xAI Grok : `https://api.x.ai/v1/chat/completions`.
- Fournisseur personnalisé : toute API HTTPS publique compatible avec le format OpenAI Chat Completions, avec URL de base terminant par `/v1`.

La connexion personnalisée permet d'ajouter un service comme Muse seulement s'il expose réellement une API compatible. Si Muse utilise un protocole différent, il faudra développer un adaptateur dédié plutôt que prétendre que le connecteur générique fonctionne.

### Protection des clés

- La clé est envoyée à l'Edge Function via HTTPS puis chiffrée avec AES-GCM avant stockage.
- La table `nova_ai_providers` n'accorde aucun accès direct à `anon` ou `authenticated`; seul le rôle serveur `service_role` peut la lire.
- L'interface ne reçoit jamais la clé après enregistrement.
- La clé de chiffrement doit rester dans les secrets Edge Function, jamais dans le frontend ou le dépôt.
- Les URL personnalisées doivent être des hôtes HTTPS publics ; les adresses locales/privées, ports non standards et URL avec identifiants sont rejetés. N'ajouter que des fournisseurs de confiance.

### Secrets supplémentaires à configurer

- `NOVA_AI_CREDENTIALS_ENCRYPTION_KEY` : secret aléatoire d'au moins 32 caractères utilisé pour dériver la clé AES-GCM. Il doit être sauvegardé de manière sécurisée ; si tu le perds, les anciennes clés API chiffrées ne pourront plus être déchiffrées.
- `SUPABASE_SERVICE_ROLE_KEY` : secret serveur Supabase utilisé par l'Edge Function pour accéder à la table privée. Ne jamais le placer dans l'application.

### Limites

- Ces connexions utilisent les API développeur, pas les sessions de connexion aux sites web ChatGPT, Claude ou Grok.
- Les abonnements aux applications grand public ne donnent pas automatiquement des crédits API.
- Les appels API peuvent entraîner des coûts selon le fournisseur et le modèle ; la personne responsable du compte et de la facturation doit vérifier les conditions avant activation.
- Aucun appel n'est envoyé à un fournisseur externe tant que l'administrateur n'a pas enregistré sa connexion puis sélectionné ce moteur.
- Les conversations envoyées à un fournisseur externe lui transmettent le message, l'historique récent et le contexte mémoire NOVA ajouté au prompt. Ne pas y inclure de secrets ou de données personnelles sensibles.
