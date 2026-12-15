# Catalogue dynamique de NOVA

Le catalogue n'est pas une liste écrite à la main : il est reconstruit à partir des dépôts GitHub déclarés.

## Fonctionnement

1. `config/nova-sources.json` liste les sources (`type: "github-repo"`).
2. Pour chaque source, NOVA lit `nova-app.json` (branche par défaut) puis les 5 dernières releases (API GitHub).
3. Le manifeste est validé (`src/lib/catalog/core.ts`) : dépôt cohérent, motifs d'assets sûrs, URLs HTTPS…
4. Les entrées sont dédoublonnées (même `id` **ou** même dépôt : la première gagne, le doublon est signalé).
5. Repli en cas d'échec d'une source : dernière lecture réussie (cache local, 10 min de fraîcheur) → instantané publié
   (`snapshotUrl`, c'est-à-dire `website/catalog.json` sur GitHub Pages) → entrée marquée « Source indisponible ».
   Toute donnée non « directe » est signalée à l'écran avec sa date ; on ne présente jamais un cache comme à jour.

Le code de lecture (`src/lib/catalog/*.ts`, hors Svelte/Tauri) est partagé par l'application, le script de génération
du site et les tests : une seule logique.

## Ajouter une source

Ajouter une entrée dans `config/nova-sources.json` :

```json
{ "id": "mon-app", "type": "github-repo", "repository": "owner/repo", "enabled": true, "category": "Applications" }
```

`category` et `publisher` sont facultatifs : ils ne servent que si le `nova-app.json` distant ne les déclare pas.
Le dépôt doit publier un `nova-app.json` à sa racine (voir `README.md`). Champs facultatifs ajoutés au schéma 1 :
`publisher`, `category`, `tags` (≤ 10), `iconUrl`, `homepage`. Les types de source inconnus sont ignorés avec un avertissement.
Pour un nouveau type de source, ajouter un lecteur à côté de `scanSource` (`src/lib/catalog/github.ts`).

Le backend Rust n'installe **que** des fichiers provenant de dépôts présents dans ce fichier (il est embarqué à la compilation).

## Choix du fichier à installer

Ordre défini par le manifeste : `preferredAsset`, puis `fallbackAsset`. Pour Plume sous Linux : `.deb` d'abord ; l'AppImage
est choisie automatiquement si le `.deb` n'est pas installable ici (pas de `pkexec`/`apt-get`/`dpkg`).

| Format | Linux | Windows | macOS |
|---|---|---|---|
| `.deb` | installé via `pkexec apt-get install`, état vérifié par `dpkg-query`, suivi et lançable | – | – |
| `.AppImage` | copiée dans le dossier de données de NOVA, vérifiée (ELF + type 2), suivie et lançable | – | – |
| `.exe` / `.msi` | – | téléchargé puis **ouvert** : l'utilisateur termine l'installation, NOVA ne la suit pas | – |
| `.dmg` | – | – | téléchargé puis **ouvert**, idem |

Sécurité : HTTPS uniquement, hôte `github.com`, chemin `/{dépôt}/releases/download/…`, redirections HTTPS seulement,
nom de fichier restreint, limite 2 Gio, taille et SHA-256 (quand GitHub le publie) contrôlés avant toute installation.
Sans SHA-256 publié, l'interface le dit (« intégrité non vérifiée »).

Une application n'apparaît « installée » que si la vérification ci-dessus a réussi ; l'état est relu sur la machine à chaque affichage.
`autoInstall` du manifeste n'est pas interprété : NOVA ne fait **jamais** d'installation sans clic de l'utilisateur.

## Site web

`deploy-website.yml` exécute `scripts/build-catalog.mjs` (donc le même code) puis `scripts/check-catalog.mjs --strict`
avant chaque déploiement, et chaque jour (les releases changent sans commit). Si une source échoue, le déploiement
s'arrête et le catalogue précédent reste en ligne. `website/catalog.json` versionné est un gabarit vide valide :
la version publiée est générée. La clé `games` (archives ZIP) est conservée telle quelle pour l'ancienne commande `fetch_catalog`.

## Vérifications

- `npm run test:catalog` : logique, manifestes, sélection d'assets, erreurs réseau/limite de débit.
- `npm run check:catalog` : cohérence config ⇄ `website/catalog.json` (`-- --strict` après génération).
- `cargo test` (CI) : validation d'URL, AppImage, téléchargement vérifié (SHA-256, taille, annulation).
