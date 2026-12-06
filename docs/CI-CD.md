# CI/CD de NOVA Launcher

## Vue d'ensemble

| Fichier | Rôle |
|---|---|
| `.github/workflows/ci.yml` | PR, push sur `main`, lancement manuel : contrôles + installateurs (hors PR) |
| `.github/workflows/release.yml` | Tag `vX.Y.Z` : build, release GitHub, `SHA256SUMS.txt`, `latest.json` (optionnel) |
| `.github/workflows/_bundle.yml` | Workflow réutilisable : empaquetage des 3 systèmes |
| `.github/actions/linux-deps/` | Dépendances APT de Tauri (Linux) |
| `scripts/check-versions.mjs` | Cohérence des versions (et du tag) |
| `scripts/collect-artifacts.sh` | Renommage normalisé des installateurs |
| `scripts/make-latest-json.mjs` | Génération de `latest.json` |
| `src-tauri/tauri.ci*.conf.json` | Surcharges CI (frontend déjà compilé, signatures de mise à jour) |

Le frontend est vérifié et compilé **une seule fois** (`svelte-check` puis `vite build`) ; les bundles
réutilisent ce `dist`. Sur `main`, le bundle complet remplace le `cargo check` des PR.

## Formats produits

| Système | Fichiers |
|---|---|
| Windows x64 | `nova-launcher_X.Y.Z_windows-x64-setup.exe` (NSIS), `nova-launcher_X.Y.Z_windows-x64.msi` |
| macOS Apple Silicon | `nova-launcher_X.Y.Z_macos-arm64.dmg` |
| macOS Intel | `nova-launcher_X.Y.Z_macos-x64.dmg` |
| Linux x64 | `nova-launcher_X.Y.Z_linux-amd64.deb` (jamais d'AppImage) |

## Publier une version

1. Choisir `X.Y.Z` et le mettre **partout** : `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`,
   `src-tauri/Cargo.lock` (obtenu avec `cargo update -p nova-launcher` dans `src-tauri`) et `src-tauri/tauri.conf.json`.
2. Vérifier : `node scripts/check-versions.mjs`
3. Commiter, pousser sur `main`, attendre une CI verte.
4. `git tag vX.Y.Z && git push origin vX.Y.Z`

Un tag qui ne correspond pas aux fichiers fait échouer la release **avant** toute compilation.
Seul le format `vX.Y.Z` est accepté (le MSI de Windows refuse les pré-versions alphabétiques).

## Mises à jour automatiques (désactivées par défaut)

Prérequis, à faire une fois :

1. `npx tauri signer generate -w ~/.tauri/nova.key` (garder la clé privée hors du dépôt).
2. Secrets du dépôt : `TAURI_SIGNING_PRIVATE_KEY` (contenu de la clé) et, si définie,
   `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.
3. Réglages > Pages > Source : **GitHub Actions**.
4. Variable du dépôt `NOVA_UPDATER_ENABLED` = `true`.

Effet : les bundles Windows/macOS produisent des `.sig`, la release reçoit `latest.json`, et GitHub Pages
publie `https://<propriétaire>.github.io/<dépôt>/latest.json`.

Limites : Pages ne servira **que** `latest.json` (un déploiement remplace tout le site) ; Linux est absent du
manifeste car l'updater Tauri 2 ne met pas à jour un `.deb` ; l'application n'embarque pas encore
`tauri-plugin-updater` ni la clé publique (`plugins.updater` dans `tauri.conf.json`).

## Signature des installateurs

Non configurée : SmartScreen (Windows) et Gatekeeper (macOS) afficheront un avertissement. Les certificats
Windows et Apple ne sont pas fournis ; ne pas les ajouter comme variables vides (Tauri les interpréterait comme définis).
