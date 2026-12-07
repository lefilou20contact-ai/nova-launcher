# CI/CD de NOVA Launcher 0.3.0

## Workflows

| Fichier | Rôle |
|---|---|
| `.github/workflows/ci.yml` | Vérifie Svelte/TypeScript et Rust ; construit les installateurs sur `main` et sur lancement manuel |
| `.github/workflows/_bundle.yml` | Workflow réutilisable de packaging Linux, Windows et macOS |
| `.github/workflows/release.yml` | Sur tag `vX.Y.Z`, construit les installateurs, crée la GitHub Release, génère les sommes SHA-256 et publie `latest.json` |
| `.github/workflows/deploy-website.yml` | Déploie le site vitrine complet et récupère le `latest.json` de la dernière release |
| `.github/actions/linux-deps/` | Dépendances système Linux pour Tauri |
| `scripts/check-versions.mjs` | Vérifie la cohérence des versions applicatives et Tauri |
| `scripts/collect-artifacts.sh` | Renomme les installateurs sous des noms stables |
| `scripts/make-latest-json.mjs` | Génère le manifeste de mise à jour |

Le frontend est contrôlé et compilé une seule fois par le job frontend. Les bundles réutilisent ensuite le dossier `dist`.

## Installateurs de release

| Système | Fichiers |
|---|---|
| Linux x64 | `nova-launcher_X.Y.Z_linux-amd64.deb` et `nova-launcher_X.Y.Z_linux-amd64.AppImage` |
| Windows x64 | `nova-launcher_X.Y.Z_windows-x64-setup.exe` et `nova-launcher_X.Y.Z_windows-x64.msi` |
| macOS Apple Silicon | `nova-launcher_X.Y.Z_macos-arm64.dmg` |
| macOS Intel | `nova-launcher_X.Y.Z_macos-x64.dmg` |

NOVA génère maintenant un `.deb` et un `.AppImage` sur le runner Linux. Les applications externes, notamment Plume Launcher, gardent leurs propres formats déclarés dans leur manifeste.

## Publier une version

1. Mettre à jour la version dans `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock` et `src-tauri/tauri.conf.json`.
2. Vérifier les versions avec `node scripts/check-versions.mjs`.
3. Commiter et pousser sur `main`, puis attendre la réussite de CI.
4. Créer et pousser un tag, par exemple `git tag v0.3.1 && git push origin v0.3.1`.

Un tag qui ne correspond pas à la version des fichiers fait échouer la release avant la compilation.

## Manifeste de mise à jour

À chaque release, `latest.json` est joint à la GitHub Release et déployé à la racine du site GitHub Pages. Il contient `deb_url` et `release_url` pour le panneau de mise à jour Linux. Si les secrets de signature Tauri sont configurés, il peut aussi contenir les métadonnées signées Windows/macOS ; l'application ne les consomme pas encore pour une mise à jour automatique.

Pour activer les signatures Tauri, configurer `TAURI_SIGNING_PRIVATE_KEY` et éventuellement `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` dans les secrets du dépôt. Ne jamais commiter la clé privée.

Le déploiement du site et celui du manifeste utilisent le même groupe de concurrence GitHub Pages et publient le site complet afin que `latest.json` ne remplace pas la page d'accueil.

## Signature des installateurs

Les installateurs ne sont pas signés avec des certificats de distribution Windows ou Apple. SmartScreen et Gatekeeper peuvent donc afficher un avertissement au premier lancement.
