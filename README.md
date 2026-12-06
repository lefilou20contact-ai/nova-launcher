# NOVA Launcher 0.2.0 — MVP

Launcher indépendant Tauri 2 + Svelte 5. Conçu pour rester léger sur des machines modestes.

## Fonctionnalités présentes
- Bibliothèque locale persistante (ajout manuel, recherche, lancement, retrait sans effacer les fichiers).
- Catalogue JSON distant configurable.
- Installation d'archives ZIP depuis une URL HTTPS.
- Vérification SHA-256 facultative (fortement recommandée).
- Protection contre les chemins ZIP `../`, limite de téléchargement 1 Gio et extraction 2 Gio.
- Installation dans le dossier de données NOVA ou dans un dossier choisi.
- Jeux installés lançables hors ligne.
- Paramètres de source et stockage.
- CI/CD GitHub Actions : contrôles Svelte/TypeScript/Rust et installateurs Windows (`.exe`, `.msi`), macOS (`.dmg`), Linux (`.deb`) — voir `docs/CI-CD.md`.

## Linux Mint
```bash
sudo apt update
sudo apt install -y build-essential curl wget file libssl-dev libgtk-3-dev libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev
```
Installer Node.js 22 LTS et Rust stable, puis :
```bash
npm install
npm run check
npm run tauri dev
```
Créer le paquet :
```bash
npm run tauri build
```
Le `.deb` sera dans `src-tauri/target/release/bundle/deb/`.

## Format du catalogue
Héberger un fichier JSON en HTTPS :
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
    "platform": "Linux"
  }]
}
```
Le ZIP doit contenir le chemin d'exécutable déclaré. N'ajouter au catalogue que des jeux distribués avec autorisation. Le manifeste est une source de confiance : NOVA exécute l'exécutable qu'il déclare.

## Limites honnêtes de cette version
- Le catalogue est vide tant qu'une URL de manifeste réelle n'est pas configurée.
- L'installation gère les archives ZIP avec un exécutable déclaré ; pas les installateurs Windows, stores propriétaires, DRM ou gestionnaires de dépendances.
- Le panneau Téléchargements n'affiche pas encore de progression en direct.
- Le bouton installer remplace la version précédente du même identifiant : sauvegarder les données de jeu avant mise à jour.
- Les installateurs publiés par la CI ne sont pas signés (avertissement SmartScreen / Gatekeeper) ; les mises à jour automatiques ne sont pas encore intégrées à l'application.
- `npm install` génère un `package-lock.json` adapté à la machine et à la version de Node.
