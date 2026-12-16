# NOVA AI Beta — service local

Ce service expose le classificateur existant à NOVA Admin, sans API externe.
Il écoute uniquement sur `127.0.0.1` et fournit :

- `GET /health` : état du service, du modèle et de la mémoire ;
- `GET /stats` : statistiques agrégées de la mémoire ;
- `POST /predict` : classification d'un texte ;
- `POST /ingest` : ajoute un exemple classé à la mémoire locale ;
- `POST /train` : entraîne le modèle à partir de la mémoire locale ;
- `POST /reload` : recharge un modèle que l'Atelier Linux vient de mettre à jour.

## Lancer sous Linux

Python 3.10+ est recommandé. Installe les dépendances dans un environnement virtuel
local, puis lance le service :

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r nova-ai/requirements.txt
NOVA_AI_DATA_DIR="$HOME/.local/share/nova-ai" python nova-ai/service.py
```

Le dossier de données doit contenir les deux fichiers produits par l'Atelier IA :

- `memoire_adaptative.jsonl`
- `mini_routeur_ia.joblib`

Pour réutiliser un dossier de données existant, définis `NOVA_AI_DATA_DIR` vers ce dossier.
Exemple (à adapter à ton ordinateur) :

```bash
NOVA_AI_DATA_DIR="/chemin/vers/ton/dossier/ia" python nova-ai/service.py
```

Dans NOVA Admin, ouvre « Laboratoire IA » et vérifie que le service est indiqué en ligne.
Le service doit rester lancé pendant l'utilisation du panneau. Dans cette première bêta, il se lance séparément dans un terminal ; le démarrage automatique depuis NOVA et l'empaquetage du moteur Python dans l'installateur seront ajoutés dans une étape suivante.

## Confidentialité et sécurité

- Le service écoute sur l'interface locale uniquement : il n'est pas exposé au réseau.
- Aucun texte, fichier, modèle ou historique n'est envoyé à Supabase ou à un fournisseur d'IA.
- Les données d'entraînement et le modèle restent sur l'ordinateur.
- Ne publie jamais `.venv`, `memoire_adaptative.jsonl` ou `mini_routeur_ia.joblib` dans Git.
- Ne charge que des fichiers modèle que tu as créés et auxquels tu fais confiance : les fichiers joblib/pickle ne sont pas sûrs s'ils proviennent d'une source inconnue.

Le panneau NOVA Admin reprend les fonctions essentielles de l'Atelier (ajout d'exemples, entraînement et tests). L'application Tkinter d'origine reste utilisable séparément ; si elle entraîne le modèle, utilise « Recharger le modèle de l'Atelier Linux » dans NOVA Admin.

Cette bêta ne génère pas encore des réponses comme un grand modèle de langage.
Elle expose le classificateur TF-IDF / régression logistique déjà présent dans l'Atelier IA.
