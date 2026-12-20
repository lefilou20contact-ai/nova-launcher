# NOVA Launcher 0.3.0 — préversion multiplateforme

NOVA est un launcher de jeux léger basé sur Tauri 2 et Svelte 5. Le projet est conçu pour fonctionner sur des machines modestes et ses builds officiels passent par GitHub Actions.

## Fonctionnalités présentes

- Bibliothèque locale persistante : ajout manuel, recherche, lancement et retrait sans supprimer les fichiers du jeu.
- Icônes personnalisées par URL pour les jeux ajoutés manuellement ; le catalogue peut fournir `iconUrl` ou `coverUrl`.
- Catalogue JSON distant en HTTPS et installation d'archives ZIP.
- Vérification SHA-256 facultative (recommandée).
- Installation ZIP avec contrôle des chemins, limite de téléchargement de 1 Gio et extraction limitée à 2 Gio.
- Mise à jour d'un jeu avec installation dans un dossier temporaire puis remplacement de l'ancienne version, pour ne pas effacer l'installation précédente avant validation de la nouvelle.
- Réglage de manette par jeu : lancement direct ou lancement via Steam `-applaunch` avec un AppID Steam.
- Catalogue dynamique piloté par `config/nova-sources.json` : les manifestes `nova-app.json` et les releases GitHub sont lus à l'ouverture (recherche, catégories, filtres, repli hors ligne). Sous Linux, Plume s'installe en `.deb` (AppImage en secours), avec progression, vérification et lancement. Voir `docs/CATALOGUE.md`.
- Icônes de projets via le champ facultatif `iconUrl` dans `nova-app.json`.
- Compteur facultatif de sessions actives avec Supabase, basé sur un identifiant UUID aléatoire et un consentement local explicite. Une session est dite active si son dernier signal date de moins de 5 minutes.
- Vérification des mises à jour NOVA via `https://lefilou20contact-ai.github.io/nova-launcher/latest.json`.
- Builds GitHub Actions : Linux `.deb` et `.AppImage`, Windows `.exe` et `.msi`, macOS `.dmg` pour Intel et Apple Silicon.

## Démarrage en aperçu web

```bash
npm ci
npm run dev
```

L'aperçu navigateur permet de vérifier l'interface et de manipuler une bibliothèque locale de démonstration, et de consulter le catalogue (téléchargement seulement). Le lancement réel des jeux, l'installation depuis le catalogue et les mises à jour nécessitent l'application Tauri.

## Développement et compilation

La compilation officielle de NOVA se fait exclusivement avec GitHub Actions. Aucun Rust/Cargo local n'est nécessaire sur la machine de développement.

Pour tester uniquement l'interface web, Node.js 22 est nécessaire :

```bash
npm ci
npm run dev
```

Pour produire les installateurs, pousse les modifications sur `main` : le workflow CI construit les artefacts de test. Pour publier une version, crée et pousse un tag `vX.Y.Z` correspondant aux versions déclarées dans les fichiers du projet. Le workflow `release.yml` construit les installateurs et publie la GitHub Release.

## Compteur Supabase

1. Crée un projet Supabase.
2. Ouvre **SQL Editor** et exécute `supabase/nova-presence.sql`.
3. Copie `.env.example` vers `.env`.
4. Renseigne `VITE_SUPABASE_URL` et la clé publique `anon`/publishable du projet.
5. Redémarre le serveur de développement ou relance le build.

Pour intégrer Supabase dans le paquet publié, ajoute aussi les variables de dépôt GitHub `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` dans **Settings → Secrets and variables → Actions → Variables**. La clé `anon`/publishable est publique et peut être incluse dans l'application ; ne mets jamais une clé `service_role` dans l'application. La table n'est pas directement accessible depuis le client : les deux fonctions SQL contrôlent les écritures et le comptage. Le partage de présence reste désactivé tant que l'utilisateur n'a pas coché la case dans NOVA. L'identifiant aléatoire local n'est pas un compte utilisateur ni une identité réelle.

Le compteur compte les sessions ayant envoyé un signal au cours des 5 dernières minutes. Il ne représente donc pas un nombre exact d'utilisateurs connectés à la seconde.

## Mise à jour NOVA

Le workflow `.github/workflows/release.yml` se déclenche avec un tag de version et construit les installateurs Linux (`.deb` + `.AppImage`), Windows et macOS, par exemple :

```bash
git tag v0.3.1
git push origin v0.3.1
```

Il construit les installateurs, crée une GitHub Release, puis publie `latest.json` sur GitHub Pages. Ce fichier contient le lien `.deb` utilisé par le contrôle de mise à jour Linux. Des métadonnées signées Windows/macOS peuvent y être ajoutées, mais la mise à jour intégrée de ces deux systèmes n'est pas encore implémentée. Dans le dépôt GitHub, configure **Settings → Pages → Build and deployment → Source : GitHub Actions**. La première publication ne sera disponible qu'après activation de Pages et réussite du workflow.

NOVA ne remplace pas automatiquement le paquet système. Sous Linux, le bouton de mise à jour ouvre le téléchargement GitHub ; l'utilisateur installe ensuite le `.deb` avec le gestionnaire de paquets. Windows et macOS utilisent les installateurs publiés dans GitHub Releases.

## Format du catalogue

Héberger un JSON en HTTPS :

```json
{
  "games": [{
    "id": "mon-jeu",
    "title": "Mon jeu",
    "version": "1.0.0",
    "description": "Description du jeu",
    "downloadUrl": "https://exemple.org/mon-jeu.zip",
    "sha256": "HASH_SHA256_64_CARACTERES",
    "executable": "mon-jeu.x86_64",
    "coverUrl": "https://exemple.org/cover.jpg",
    "iconUrl": "https://exemple.org/icon.png",
    "platform": "Linux"
  }]
}
```

Le ZIP doit contenir le chemin d'exécutable déclaré. N'ajouter au catalogue que des jeux distribués avec autorisation. Le manifeste est une source de confiance : NOVA exécute l'exécutable qu'il déclare. Les applications externes sont déclarées séparément dans `config/nova-sources.json` et doivent publier un `nova-app.json` avec les motifs d'assets compatibles.

Les applications externes ne sont **pas** des entrées `games` : leur dépôt doit être inscrit dans `config/nova-sources.json` et publier un `nova-app.json` à sa racine. NOVA lit alors sa dernière GitHub Release et propose les fichiers déclarés par le manifeste. Cela évite de traiter un `.deb`, `.AppImage`, `.exe`, `.msi` ou `.dmg` comme une archive ZIP.

## Manettes : limite importante

Le réglage **Steam Input** est propre à chaque jeu et lance le jeu avec `steam -applaunch APPID`. Steam doit être installé, le jeu doit être présent dans le compte Steam utilisé et son AppID doit être correct. Ce mode ne transforme pas un jeu non compatible en jeu compatible et ne crée pas de mapping universel. Le mode par défaut lance directement l'exécutable et laisse la prise en charge à Linux et au jeu.

## Limites connues

- Le projet est une préversion : les workflows doivent encore être validés sur le dépôt GitHub réel et le premier tag de release doit être testé.
- Le compteur Supabase ne s'affichera qu'après configuration des variables `.env`, exécution du SQL et consentement de l'utilisateur.
- Les logos externes nécessitent des URLs HTTPS accessibles ; les manifestes distants doivent publier `iconUrl` pour afficher leur logo (sinon NOVA utilise une icône de remplacement).
- La compatibilité manette n'est pas universelle : seul le lancement Steam Input par AppID est intégré à cette étape.
- Le panneau Téléchargements n'affiche pas encore de progression en direct.
- L'installation prend en charge les archives ZIP avec un exécutable déclaré ; pas les installateurs Windows, stores propriétaires, DRM ou gestionnaires de dépendances.
- La zone « Administration » est une séparation d'affichage, pas une authentification ni une protection d'accès.
- NOVA AI dispose d'une architecture hybride open-weight en préparation ; le runtime privé et le worker GPU restent à déployer.
- Les builds de release visent Linux `.deb`/`.AppImage`, Windows `.exe`/`.msi` et macOS `.dmg` ; le workflow doit être validé sur GitHub Actions après intégration.


## Administration et manette

- Configuration de l'espace propriétaire et des administrateurs : [docs/ADMINISTRATION.md](docs/ADMINISTRATION.md).
- Mapping du joystick gauche vers ZQSD, WASD ou flèches : [docs/MANETTE.md](docs/MANETTE.md).


## NOVA AI hybride open-weight

L'architecture cible utilise Qwen3-4B en poids ouverts sur un runtime privé, avec Supabase pour les comptes, rôles, mémoire, règles, événements et tâches de fine-tuning LoRA. Le PC local ne porte pas les poids du modèle. Voir [docs/NOVA_AI_HYBRID_OPEN_WEIGHT.md](docs/NOVA_AI_HYBRID_OPEN_WEIGHT.md). Le runtime GPU et le worker de fine-tuning ne sont pas encore déployés ; aucun service payant n'a été activé.


### Fournisseurs IA externes

NOVA Admin peut enregistrer des connexions API OpenAI, Anthropic Claude, Mistral, xAI Grok et des API personnalisées compatibles OpenAI Chat Completions. Les clés API sont chiffrées côté serveur et ne sont jamais intégrées au frontend. Voir [la documentation de l'architecture et des connexions IA](docs/NOVA_AI_HYBRID_OPEN_WEIGHT.md). Les abonnements aux applications grand public ne remplacent pas les accès API développeur.
