# NOVA AI — architecture hybride open-weight

NOVA AI cible un modèle à poids ouverts exécuté sur un runtime GPU privé, avec Supabase pour l'identité, les rôles, la mémoire, les politiques et les tâches de fine-tuning.

## Architecture
- Supabase Auth : identité et session.
- Postgres : mémoire, règles, événements, registre et tâches LoRA.
- Supabase Storage : bucket privé actuel limité à 50 Mo ; ne pas y placer les poids Qwen3.
- Edge Function `nova-ai` : vérifie le JWT et le rôle `owner/admin`, récupère les connaissances et relaie les conversations vers le runtime privé.
- Runtime privé : serveur compatible OpenAI (par exemple vLLM) chargeant les poids officiels Qwen3.
- Worker GPU séparé : fine-tuning LoRA/PEFT et production d'adaptateurs versionnés.
- NOVA Admin : conversation, mémoire, règles et préparation des jeux d'entraînement.

## Modèle de départ
- `Qwen/Qwen3-4B` : checkpoint conversationnel open-weight sous licence Apache 2.0.
- `Qwen/Qwen3-4B-Base` : checkpoint de base pour les expérimentations de fine-tuning plus bas niveau.
- Les poids publiés de Qwen3-4B représentent environ 8,06 Go dans le format consulté. Le stockage Supabase existant n'est pas adapté à ces fichiers.

## Secrets Edge Function
Configurer seulement après déploiement des services privés :
- `NOVA_AI_RUNTIME_URL` : URL HTTPS de base du runtime, par exemple `https://runtime.example/v1`.
- `NOVA_AI_RUNTIME_TOKEN` : jeton privé du runtime.
- `NOVA_AI_MODEL` : identifiant du modèle chargé, par défaut `Qwen/Qwen3-4B`.
- `NOVA_AI_TRAINING_URL` : URL HTTPS du worker GPU.
- `NOVA_AI_TRAINING_TOKEN` : jeton privé du worker.

Ne jamais placer ces secrets dans le frontend, les variables `VITE_*`, GitHub ou le dépôt public.

## Apprentissage
- Ajouter une connaissance à la mémoire Supabase = RAG : le modèle reçoit le texte pertinent dans son contexte, ses poids ne changent pas.
- Fine-tuning LoRA = le worker GPU entraîne un adaptateur à partir d'exemples instruction/réponse. L'adaptateur doit être testé et validé avant activation.
- Le worker doit encore implémenter le callback de statut et le stockage d'artefacts privés avant que le fine-tuning soit opérationnel.

## État
Cette PR prépare le routage vers le runtime privé, la table de suivi des tâches et l'interface d'envoi des jeux d'exemples. Elle ne déploie ni le runtime GPU ni le worker. Aucune dépense ni aucun fournisseur payant n'a été choisi. La migration SQL doit être revue puis appliquée au projet Supabase avant d'utiliser la liste des tâches.
